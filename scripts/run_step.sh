#!/bin/zsh
# 用法: run_step.sh <步骤名> '<ARGS JSON>' [request-id]
# 硬性规则：只允许在模板直播间上复制；只允许修改 find_copy 确认过的、从模板复制出来的直播间（白名单 state/copied_ids.txt）。
set -e
DIR="${0:A:h}"
STEP="$1"; ARGS="${2:-{\}}"; RID="${3:-$STEP-$(date +%s)}"
mkdir -p "$DIR/../state"; ALLOW="$DIR/../state/copied_ids.txt"; touch "$ALLOW"
TEMPLATE_ID="l_6b0d2e34e4b0694c355f63e9"
case "$STEP" in
  list_rooms|verify_room|copy_dialog|new_form|materials) ;;
  copy_template) : > "$ALLOW" ;;   # 白名单一次性：每次复制前清空，旧副本不能再被修改
  add_assistants)
    RID_ROOM=$(python3 -c 'import json,sys;print(json.loads(sys.argv[1]).get("roomId",""))' "$ARGS")
    if [[ -z "$RID_ROOM" || "$RID_ROOM" == "$TEMPLATE_ID" ]] || ! grep -qx "$RID_ROOM" "$ALLOW"; then
      echo "SAFETY: $RID_ROOM 不是 find_copy 确认过的模板副本，拒绝执行 $STEP" >&2; exit 3; fi ;;
  *) echo "SAFETY: 未知步骤 $STEP，拒绝执行" >&2; exit 3 ;;
esac
source "$DIR/tab.sh"; claim_xiaoe_tab
TMP=$(mktemp -t xe_step).js
{ echo "const ARGS = $ARGS;"; cat "$DIR/js/_prelude.js" "$DIR/js/$STEP.js"; } > "$TMP"
RC=0; OUT=$(~/.local/bin/tabbit-cli nodejs --task "小鹅通直播间" --request-id "$RID" --timeout-ms 150000 < "$TMP" 2>&1) || RC=$?
echo "$OUT"
[[ $RC -ne 0 ]] && exit $RC
if [[ "$STEP" == "new_form" ]]; then
  # 从模板复制出的新建表单保存成功后，跳转地址里的 id 就是新直播间，记入一次性白名单
  echo "$OUT" | python3 -c '
import json,re,sys
for line in sys.stdin:
    line=line.strip()
    if line.startswith("{"):
        v=json.loads(line).get("result",{}).get("value",{})
        m=re.search(r"id=(l_\w+)", v.get("urlAfter",""))
        if v.get("saved") and m and v.get("newId")==m.group(1) and m.group(1)!="l_6b0d2e34e4b0694c355f63e9": print(m.group(1))
' >> "$ALLOW"
fi
if [[ "$STEP" == "find_copy" ]]; then
  echo "$OUT" | python3 -c '
import json,sys
for line in sys.stdin:
    line=line.strip()
    if line.startswith("{"):
        d=json.loads(line); c=d.get("result",{}).get("value",{}).get("copies",[])
        if len(c)==1 and c[0]["id"]: print(c[0]["id"])
' >> "$ALLOW"
fi
