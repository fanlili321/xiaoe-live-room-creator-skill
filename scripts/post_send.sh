#!/bin/zsh
# 用户在对话里明确确认后才能运行：用「直播小助理」机器人（profile live-poster-bot，App ID cli_a94b5144b1381cb3）
# 上传 3 张图并发到「内容|PPT制作群」@李浩旻、@郭凤强。同一期只发一次（防重复编号 + state 记录）。发后回读核对发送者。
# 用法: post_send.sh <outDir>
set -e
OUT="${1:?缺少 outDir}"; S="${0:A:h}"; mkdir -p "$S/../state"; STATE="$S/../state/posted.txt"; touch "$STATE"
LC=("${LARK_CLI:-lark-cli}" --profile live-poster-bot)
D="$OUT/post_draft.json"; [[ -f "$D" ]] || { echo "没有草稿 $D"; exit 2; }
KEY=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["idempotency_key"])' "$D")
grep -qx "$KEY" "$STATE" && { echo "这一期已经发过（$KEY），不重复发送"; exit 0; }
APP=$("${LC[@]}" auth status 2>/dev/null | python3 -c 'import sys,json;print(json.load(sys.stdin).get("appId",""))')
[[ "$APP" == "cli_a94b5144b1381cb3" ]] || { echo "SAFETY: live-poster-bot 档案不是直播小助理（$APP），不发送"; exit 2; }
cd "$OUT"
KEYS=()
for f in 1_小程序码.jpg 2_基本信息.png 3_角色设置.png; do
  [[ -f "$f" ]] || { echo "缺少图片 $f"; exit 2; }
  K=$("${LC[@]}" im images create --data '{"image_type":"message"}' --file "image=./$f" --as bot | sed -n '/^{/,$p' | python3 -c 'import sys,json;d=json.load(sys.stdin);print((d.get("data") or d).get("image_key",""))')
  [[ "$K" == img_* ]] || { echo "图片上传失败: $f"; exit 2; }
  KEYS+=("$K")
done
CONTENT=$(python3 - "$D" "${KEYS[@]}" <<'PY'
import json,sys
d=json.load(open(sys.argv[1])); ks=sys.argv[2:]
c=[[{"tag":"at","user_id":d["at_open_id"]},{"tag":"text","text":d["line1"]},{"tag":"a","href":d["link"],"text":d["link"]}],
   [{"tag":"text","text":d["line2"]}]]+[[{"tag":"img","image_key":k}] for k in ks]+\
  [[{"tag":"text","text":""}],[{"tag":"text","text":""}],
   [{"tag":"at","user_id":d["at2_open_id"]},{"tag":"text","text":d["line3"]},{"tag":"a","href":d["outline"],"text":d["outline"]}]]
print(json.dumps({"zh_cn":{"title":"","content":c}},ensure_ascii=False))
PY
)
CHAT=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["chat_id"])' "$D")
MID=$("${LC[@]}" im +messages-send --chat-id "$CHAT" --msg-type post --content "$CONTENT" --idempotency-key "$KEY" --as bot | sed -n '/^{/,$p' | python3 -c 'import sys,json;d=json.load(sys.stdin);print((d.get("data") or d).get("message_id",""))')
[[ "$MID" == om_* ]] || { echo "发送失败"; exit 2; }
echo "$KEY" >> "$STATE"
# 回读核对：发送者必须是直播小助理应用
"${LC[@]}" im +messages-mget --message-ids "$MID" --as bot 2>/dev/null | sed -n '/^{/,$p' | python3 -c '
import sys,json;d=json.load(sys.stdin);m=(d.get("data") or {}).get("messages",[{}])[0];s=m.get("sender",{})
ok=s.get("sender_type")=="app" and s.get("id")=="cli_a94b5144b1381cb3"
print("已发送 message_id:",m.get("message_id"),"| 发送者:",s.get("name"),s.get("id"),"| 核对:","通过" if ok else "不通过")'
