// 只读：返回直播总条数 + 列表第一页的直播名称与开始时间
const rows = await readList(page);
const total = await page.evaluate(() => { const m = document.body.innerText.match(/共\s*(\d+)\s*条/); return m ? +m[1] : null; });
return {total, count: rows.length, rows};
