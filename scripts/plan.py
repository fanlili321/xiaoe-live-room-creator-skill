#!/usr/bin/env python3
"""找出需要新建直播间的已确认大纲，并算出期数、日期、小助手。只读，不改任何东西。

用法:
  plan.py <rooms.json>            # rooms.json = run_step.sh list_rooms 的输出
  plan.py --mark <doc_token> <issue> <room_id>   # 建好后记账（同时记下「今天已完成」）
  plan.py --today-done                          # 只看本地标记，不联网：今天的直播间已建好就输出 DONE
输出 JSON: {"todo": [...], "skipped": [...]}
"""
import json, re, subprocess, sys, datetime, pathlib

HERE = pathlib.Path(__file__).resolve().parent
STATE = HERE.parent / "state" / "processed.json"
FOLDER = "IscSfJSjXl1nvIdActdcwwAKnDg"
SHEET, SHEET_ID = "E1UqsTcGfhSRQOtk9VOcBN6RnUd", "8c44f7"
WEEK = "一二三四五六日"


def lark(args):
    out = subprocess.run(["lark-cli", *args, "--as", "user"], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def load_state():
    return json.loads(STATE.read_text()) if STATE.exists() else {"processed": {}}


def save_state(s):
    STATE.parent.mkdir(exist_ok=True)
    STATE.write_text(json.dumps(s, ensure_ascii=False, indent=2))


def confirmed_outlines():
    files, token = [], None
    while True:
        p = {"folder_token": FOLDER, "page_size": 50, "order_by": "EditedTime", "direction": "DESC"}
        if token:
            p["page_token"] = token
        d = lark(["api", "GET", "/open-apis/drive/v1/files", "--params", json.dumps(p)])["data"]
        files += d["files"]
        if not d.get("has_more") or len(files) >= 100:
            break
        token = d["next_page_token"]
    out = []
    for f in files:
        n = f["name"]
        if f.get("type") != "docx" or "已确认" not in n:
            continue
        if not re.search(r"第\s*\w+\s*期直播大纲", n) or "高净值" in n:
            continue  # 只处理每周公募直播大纲；高净值、线下活动不处理
        m = re.search(r"】\s*(.+?)\s*[（(][^（(]*已确认[^）)]*[）)]\s*$", n)
        title = (m.group(1) if m else re.sub(r"^【[^】]*】|[（(][^（(]*已确认.*$", "", n)).strip()
        num = re.search(r"第\s*(\d+)\s*期", n)
        out.append({"token": f["token"], "doc_name": n, "title": title,
                    "outline_issue": int(num.group(1)) if num else None,
                    "url": f.get("url"), "modified": f.get("modified_time")})
    return out


def schedule():
    d = lark(["sheets", "+csv-get", "--spreadsheet-token", SHEET, "--sheet-id", SHEET_ID, "--format", "json"])["data"]
    csv = d.get("annotated_csv") or d.get("csv")
    slots, year, month = [], None, None
    for line in csv.splitlines():
        cells = re.sub(r"^\[row=\d+\]\s*", "", line).split(",")
        ym = re.match(r"(\d{4})年(\d{1,2})月", cells[0])
        if ym:
            year, month = int(ym.group(1)), int(ym.group(2))
            continue
        if not year:
            continue
        for i in range(1, len(cells) - 1, 2):
            dm = re.match(r"(\d{1,2})\.(\d{1,2})周(.)", cells[i].strip())
            if not dm:
                continue
            mo, dd = int(dm.group(1)), int(dm.group(2))
            y = year + (1 if mo < month - 6 else 0)
            nums = re.findall(r"\d+", cells[i + 1].split("（")[0])
            slots.append({"date": f"{y:04d}-{mo:02d}-{dd:02d}", "weekday": "周" + dm.group(3), "assistants": nums})
    return sorted(slots, key=lambda s: s["date"])


DONE_FILE = STATE.parent / "done_dates.txt"


def mark_today_done(note):
    """记下「今天的任务已完成」：同一天后面每 15 分钟的运行直接结束，不再读飞书、不开浏览器。"""
    STATE.parent.mkdir(exist_ok=True)
    today = datetime.date.today().isoformat()
    lines = DONE_FILE.read_text().splitlines() if DONE_FILE.exists() else []
    if not any(l.startswith(today) for l in lines):
        with open(DONE_FILE, "a") as f:
            f.write(f"{today} {note}\n")


def main():
    if sys.argv[1:2] == ["--today-done"]:
        today = datetime.date.today().isoformat()
        lines = DONE_FILE.read_text().splitlines() if DONE_FILE.exists() else []
        hit = [l for l in lines if l.startswith(today)]
        print(("DONE " + hit[0]) if hit else "NOT_DONE")
        return
    if sys.argv[1:2] == ["--mark"]:
        s = load_state()
        tok, issue, room = sys.argv[2], sys.argv[3], sys.argv[4]
        s["processed"][tok] = {"issue": int(issue), "room_id": room, "at": datetime.datetime.now().isoformat(timespec="seconds")}
        save_state(s)
        mark_today_done(f"第{issue}期已建好 {room}")
        print("marked")
        return

    raw = pathlib.Path(sys.argv[1]).read_text()
    raw = raw[raw.index("{"):]            # 去掉 Tabbit 输出开头的 TABBIT_PLAYWRIGHT_INSTANCE=... 一行
    rooms = json.loads(raw.split("\n")[0] if raw.count("\n{") == 0 and raw.strip().count("\n") > 0 and not raw.strip().endswith("}") else raw)
    rooms = rooms.get("result", {}).get("value", rooms).get("rows", rooms) if isinstance(rooms, dict) else rooms
    real = [r for r in rooms if not r["name"].startswith("AI建立直播间复制用")]
    issues = [int(m.group(1)) for r in real for m in [re.search(r"螺丝钉专属直播课第\s*(\d+)\s*期", r["name"])] if m]
    last_issue = max(issues)
    last_start = max(r["start"] for r in real if r["start"])[:10]
    titles = {re.sub(r"\s*[｜|].*$", "", r["name"]).strip() for r in real}

    state = load_state()
    done_tokens = {t for t, v in state["processed"].items() if v.get("room_id")}
    todo, skipped = [], []
    today = datetime.date.today().isoformat()
    # 今天（周一/周四）要准备的明天那场直播已经在小鹅通里了（无论是本流程建的还是人工建的）：今天的任务结束
    td0 = datetime.date.today()
    if td0.weekday() in (0, 3) and last_start >= (td0 + datetime.timedelta(days=1)).isoformat():
        mark_today_done(f"明天（{(td0 + datetime.timedelta(days=1)).isoformat()}）的直播间已存在")
    slots = [s for s in schedule() if s["date"] > last_start]
    # 触发条件：文件名含「已确认」+ 期数是数字且大于小鹅通最新一期。历史大纲、「第4xx期」备用选题都不触发。
    cands = [o for o in confirmed_outlines() if o["outline_issue"] and o["outline_issue"] > last_issue]
    cands.sort(key=lambda o: o["outline_issue"])
    expect = last_issue + 1
    for o in cands:
        if o["token"] in done_tokens:
            skipped.append({**o, "reason": "已建过（state 记录）"}); continue
        if o["title"] in titles:
            # 列表里有同名直播间但没有完成记录：可能是建了一半，提醒用户人工检查（12-03 教训，不能沉默）
            skipped.append({**o, "reason": "小鹅通已有同名直播间，但没有完成记录，可能建了一半，需要人工检查（不要再建）", "warn": True}); continue
        if o["outline_issue"] != expect:
            skipped.append({**o, "reason": f"期数不连续：应先建第{expect}期，本份是第{o['outline_issue']}期，暂不建"}); break
        if not slots:
            skipped.append({**o, "reason": "排期表里没有下一个可用场次"}); break
        # 用户规则（2026-12-01）：只在周一、周四执行。周一建本周二的直播，周四建本周五的直播（提前一天准备）。
        td = datetime.date.today(); wdi = td.weekday()
        nxt = slots[0]["date"]
        if nxt < td.isoformat():
            skipped.append({**o, "reason": f"排期表下一场 {nxt} 已经过了，需要人工确认", "warn": True}); break
        target = (td + datetime.timedelta(days=1)).isoformat() if wdi in (0, 3) else None
        if nxt != target:
            skipped.append({**o, "reason": f"未到建立时间：下一场是 {nxt}，只在周一建周二、周四建周五", "wait": True}); break
        slot = slots.pop(0)
        y, mo, dd = map(int, slot["date"].split("-"))
        wd = "周" + WEEK[datetime.date(y, mo, dd).weekday()]
        warn = []
        if wd not in ("周二", "周五"):
            warn.append(f"排期表下一场是{slot['date']}{wd}，不是周二/周五")
        if wd != slot["weekday"]:
            warn.append(f"排期表写的是{slot['weekday']}，日历是{wd}")
        if len(slot["assistants"]) != 3:
            warn.append(f"排期表小助手不是3位：{slot['assistants']}")
        todo.append({**o, "issue": expect, "date": slot["date"], "weekday": wd, "assistants": slot["assistants"],
                     "name": f"{o['title']}｜ 螺丝钉专属直播课第{expect}期",
                     "intro": f"{mo}月{dd}日晚7点，螺丝钉来跟大家详细分析一下",
                     "warnings": warn})
        expect += 1
    print(json.dumps({"last_issue": last_issue, "last_start": last_start, "todo": todo, "skipped": skipped}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
