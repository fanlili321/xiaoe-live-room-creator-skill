#!/bin/zsh
# 一次连续跑完建直播间 + 准备发群物料（一个 Tabbit 程序内完成，避免任务过期，也省去重复加载）。任何一步失败立即停止。
# 用法: create_room.sh <期数> <YYYY-MM-DD> '<直播名称>' '<直播简介>' '<小助手编号逗号分隔 如 6,8,3>' '<本期大纲链接>'
set -e
S="${0:A:h}"; T=$(date +%Y%m%d-%H%M%S)
# 加锁：同一时间只允许一个建直播间流程（定时运行和手动运行撞车会重复建）
LOCK="$S/../state/create.lock"; mkdir -p "$S/../state"
if ! mkdir "$LOCK" 2>/dev/null; then echo "已有一个建直播间流程在运行（$LOCK），本次不执行"; exit 4; fi
trap 'rmdir "$LOCK" 2>/dev/null' EXIT
# 一期只建一次（12-03 教训）：开建前当场重新读列表、重新算计划，本期必须正好在待建清单里、日期和名称一致，否则退出
GATE="$S/../runs/gate-$1-$T.json"; mkdir -p "$S/../runs"
"$S/run_step.sh" list_rooms '{}' "gate-$T" > "$GATE" 2>&1 || { echo "开建前读列表失败，已停止"; exit 5; }
python3 "$S/plan.py" "$GATE" | python3 -c '
import sys,json
d=json.load(sys.stdin); issue,date,name=int(sys.argv[1]),sys.argv[2],sys.argv[3]
ok=[t for t in d["todo"] if t["issue"]==issue and t["date"]==date and t["name"]==name and not t["warnings"]]
if not ok:
    print("SAFETY: 当场重新计算的待建清单里没有这一期（可能已经建过、正在建或条件不满足），不建。", json.dumps({"todo":[(t["issue"],t["date"]) for t in d["todo"]],"skipped":[x["reason"] for x in d["skipped"]]},ensure_ascii=False)); sys.exit(5)
' "$1" "$2" "$3" || exit 5
ISSUE="$1"; DATE="$2"; NAME="$3"; INTRO="$4"; ASSIST="$5"; OUTLINE="${6:?缺少本期大纲链接}"
OUT="$S/../runs/$ISSUE-$T"; mkdir -p "$OUT"
mkdir -p "$S/../state"; ALLOW="$S/../state/copied_ids.txt"; : > "$ALLOW"   # 一次性白名单：开始前清空
ARGS=$(python3 -c 'import json,sys;print(json.dumps({"date":sys.argv[1],"name":sys.argv[2],"intro":sys.argv[3],"assistants":sys.argv[4].split(","),"outDir":sys.argv[5]},ensure_ascii=False))' "$DATE" "$NAME" "$INTRO" "$ASSIST" "$OUT")
step() { echo "const $1 = await (async (ARGS) => {"; cat "$S/js/$2.js"; echo "})($3);"; }
JS="$OUT/create_all.js"
{
  echo "const ARGS = $ARGS;"
  cat "$S/js/_prelude.js"
  echo 'const P = ARGS;'
  step L0 list_rooms '{}'
  step C copy_template '{name: P.name}'
  step D copy_dialog '{date: P.date, save: true}'
  echo 'if (!D.saved) return {stage: "copy_dialog", L0, D};'
  step F new_form '{name: P.name, intro: P.intro, date: P.date, save: true}'
  echo 'if (!F.saved || !F.newId || F.newId === TEMPLATE_ID) return {stage: "new_form", L0, F};'
  step A add_assistants '{roomId: F.newId, expectName: P.name, assistants: P.assistants, save: true}'
  echo 'if (!A.ok) return {stage: "add_assistants", roomId: F.newId, L0, A};'
  step V verify_room '{roomId: F.newId}'
  step M materials '{roomId: F.newId, outDir: P.outDir, assistants: P.assistants}'
  step L1 list_rooms '{}'
  echo 'return {stage: "done", roomId: F.newId, before: L0, after: L1, verify: V, materials: M, assist: A};'
} > "$JS"
source "$S/tab.sh"; claim_xiaoe_tab
RC=0; ~/.local/bin/tabbit-cli nodejs --task "小鹅通直播间" --request-id "create-$ISSUE-$T" --timeout-ms 600000 < "$JS" > "$OUT/result.json" 2>&1 || RC=$?
~/.local/bin/tabbit-cli finish --task "小鹅通直播间" >/dev/null 2>&1 || true
python3 - "$OUT" "$NAME" "$INTRO" "$DATE" "$ASSIST" "$ALLOW" "$ISSUE" "$OUTLINE" "$S" <<'PY'
import json,sys,subprocess
out,name,intro,date,assist,allow,issue,outline,sdir=sys.argv[1:10]
raw=open(f"{out}/result.json").read(); raw=raw[raw.index("{"):]
d=json.loads(raw.split("\n")[0]) if raw.count("\n{")==0 else json.loads(raw.split("\n")[0])
r=d.get("result",{})
if "error" in r or r.get("value",{}).get("stage")!="done":
    print(json.dumps({"ok":False,"stage":r.get("value",{}).get("stage"),"error":r.get("error"),"value":r.get("value")},ensure_ascii=False)[:3000]); sys.exit(2)
v=r["value"]; room=v["roomId"]; open(allow,"a").write(room+"\n")
ver=v["verify"]; nums=["1"]+assist.split(",")
want_roles=sorted(["银行螺丝钉/主播"]+[f"螺丝钉小助手{n}号/助理" for n in nums])
checks={"总条数+1":v["after"]["total"]==v["before"]["total"]+1,
 "模板仍在":any(x["name"].startswith("AI建立直播间复制用") for x in v["after"]["rows"]),
 "名称":ver["name"]==name,"简介":ver["intro"]==intro,
 "时间":ver["header"]==f"直播时间：{date} 19:00:00 至 {date} 21:00:00",
 "角色":sorted(ver["roles"])==want_roles,
 "标签":all(ver["tags"].get(f"螺丝钉小助手{n}号")=="小助手" for n in nums),
 "打赏关":all(ver["rewards"].get(f"螺丝钉小助手{n}号")=="关" for n in nums)}
json.dump(v["materials"],open(f"{out}/materials.json","w"),ensure_ascii=False)
mk=subprocess.run(["python3", f"{sdir}/make_images.py", f"{out}/materials.json", out],capture_output=True,text=True)
pv=subprocess.run(["python3", f"{sdir}/post_draft.py", out, issue, date, v["materials"]["link"], outline],capture_output=True,text=True)
print(json.dumps({"ok":all(checks.values()) and mk.returncode==0,"room_id":room,"total":f'{v["before"]["total"]}→{v["after"]["total"]}',"checks":checks,
 "link":f"https://admin.xiaoe-tech.com/t/live_management#/baseSetting?id={room}&tabName=baseInfo","outDir":out,
 "images_error":mk.stderr[-500:] if mk.returncode else None},ensure_ascii=False,indent=1))
print("\n===== 待你确认后发群的消息 =====\n"+pv.stdout)
sys.exit(0 if all(checks.values()) and mk.returncode==0 else 3)
PY
