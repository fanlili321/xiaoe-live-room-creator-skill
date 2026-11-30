#!/usr/bin/env python3
"""按用户 2026-11-30 在「内容|PPT制作群」发的格式，生成通知李浩旻的消息草稿（不发送）。
用法: post_draft.py <outDir> <期数> <YYYY-MM-DD> <直播间短链> <本期大纲链接>
输出 <outDir>/post_draft.json 和给用户确认用的预览文字。"""
import json, sys, datetime
out, issue, date, link, outline = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4], sys.argv[5]
wd = "周" + "一二三四五六日"[datetime.date.fromisoformat(date).weekday()]
draft = {
  "chat_id": "oc_918c9be8ab6950e746bc308c8c32a334", "chat_name": "内容|PPT制作群",
  "at_open_id": "ou_f6d082a1ed9a1edfce9748b3bbd591af", "at_name": "李浩旻",
  "line1": f" {wd}直播物料可以开始准备了", "link": link,
  "line2": "这几个图，可以参考之前几期，放在对应地方",
  "at2_open_id": "ou_4dfd03cd1901b89f3080b4bd7b1c5845", "at2_name": "郭凤强",
  "line3": " 关注文章安排", "outline": outline,
  "images": [f"{out}/1_小程序码.jpg", f"{out}/2_基本信息.png", f"{out}/3_角色设置.png"],
  "issue": issue, "date": date, "idempotency_key": f"live-room-ppt-notice-{issue}",
}
json.dump(draft, open(f"{out}/post_draft.json", "w"), ensure_ascii=False, indent=1)
print(f"由「直播小助理」机器人发到「{draft['chat_name']}」：\n@李浩旻{draft['line1']}{link}\n{draft['line2']}\n[图1 小程序码] [图2 基本信息截图] [图3 角色设置截图]\n\n\n@郭凤强{draft['line3']}{outline}\n图片文件：{out}")
