#!/usr/bin/env python3
"""把 materials.js 截的大图裁成「基本信息」「角色设置」两张，并下载小程序码。用法: make_images.py <materials结果json> <outDir>"""
import json, sys, urllib.request
from PIL import Image
v, out = json.load(open(sys.argv[1])), sys.argv[2]
def crop(src, cssW, box):
    im = Image.open(src); k = im.width / cssW
    return im.crop(tuple(int(round(x * k)) for x in box))
b = v["basicCrop"]; crop(f"{out}/_basic_full.png", b["cssW"], b["box"]).save(f"{out}/2_基本信息.png")
r = v["rolesCrop"]; parts = [crop(f"{out}/_roles_full.png", r["cssW"], (r["left"], y0, r["right"], y1)) for y0, y1 in r["rows"]]
W, H = max(p.width for p in parts), sum(p.height for p in parts)
canvas = Image.new("RGB", (W, H), "white"); y = 0
for p in parts: canvas.paste(p, (0, y)); y += p.height
canvas.save(f"{out}/3_角色设置.png")
urllib.request.urlretrieve(v["codeSrc"], f"{out}/1_小程序码.jpg")
print(json.dumps({"code": f"{out}/1_小程序码.jpg", "basic": f"{out}/2_基本信息.png", "roles": f"{out}/3_角色设置.png", "link": v["link"]}, ensure_ascii=False))
