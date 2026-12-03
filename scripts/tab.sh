# 被 run_step.sh / create_room.sh 引用：让所有操作都在「同一个」小鹅通标签页里进行，像人工一样不多开窗口。
# 做法：任务已持有标签页就直接用；否则依次尝试接管 Tabbit 里已经开着的小鹅通页面；都接管不了才让 Tabbit 新开一个。
# 结束时用 finish（不加 --discard），把这个页面留给下次接着用。
TABBIT=~/.local/bin/tabbit-cli
TASK="小鹅通直播间"
claim_xiaoe_tab() {
  local owned
  owned=$("$TABBIT" diagnose --task "$TASK" 2>/dev/null | sed -n '/^{/,$p' | python3 -c '
import sys,json
d=json.load(sys.stdin)
for t in d.get("tasks",[]):
    if t.get("taskName")=="小鹅通直播间" and t.get("ownedTabIds"): print(t["ownedTabIds"][0]); break' 2>/dev/null) || owned=""   # Tabbit 重启后任务不存在：当作没有已持有页面，继续往下接管
  [[ -n "$owned" ]] && return 0
  local ids
  ids=($("$TABBIT" diagnose 2>/dev/null | sed -n '/^{/,$p' | python3 -c '
import sys,json
d=json.load(sys.stdin)
for t in d.get("available",{}).get("tabs",[]):
    if "admin.xiaoe-tech.com" in t.get("url",""): print(t["tabId"])' 2>/dev/null))
  for id in "${ids[@]}"; do
    if "$TABBIT" claim --task "$TASK" --claim "tab:$id" 2>/dev/null | grep -q '"ownedPageCount":1'; then return 0; fi
  done
  return 0   # 没有可接管的页面：下一次 nodejs 调用会新开一个
}
