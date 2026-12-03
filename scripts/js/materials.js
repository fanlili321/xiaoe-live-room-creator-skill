// 只读：为发 PPT 制作群准备物料——基本信息截图、角色设置截图、H5 分享短链、公共终端小程序码地址。
// ARGS: {roomId, outDir, assistants: ["6","8","3"]}
const out = {};
// 1) 基本信息截图：从「直播名称」到「结束时间」这一块
await page.goto(`https://admin.xiaoe-tech.com/t/live_management#/baseSetting?id=${ARGS.roomId}&tabName=baseInfo`, {waitUntil: "domcontentloaded"});
await page.reload({waitUntil: "domcontentloaded"});   // 清掉残留的弹窗
await page.waitForFunction(() => (document.querySelector('input[placeholder^="请输入直播名称"]')?.value || '').length > 0, null, {timeout: 30000});
await dismissPrompts(page);
const nameIn = page.locator('input[placeholder^="请输入直播名称"]').first();
await nameIn.scrollIntoViewIfNeeded();
await page.waitForTimeout(500);
const clip1 = await page.evaluate(() => {
  const own = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
  const lab = t => [...document.querySelectorAll("*")].find(e => e.offsetParent && own(e).replace(/[*：:\s]/g, "") === t);
  const a = lab("直播名称"), z = lab("结束时间"), inp = document.querySelector('input[placeholder^="请输入直播名称"]');
  if (!a || !z || !inp) return null;
  let anc = a; while (anc && !(anc.contains(z) && anc.contains(inp))) anc = anc.parentElement;
  anc.setAttribute("data-ai-shot", "basic");
  const R = anc.getBoundingClientRect(), ba = a.getBoundingClientRect(), bz = z.getBoundingClientRect(), bi = inp.getBoundingClientRect();
  return {cssW: R.width, box: [Math.max(0, ba.left - 40 - R.left), Math.max(0, ba.top - 18 - R.top), Math.min(R.width, bi.right + 90 - R.left), Math.min(R.height, bz.bottom + 22 - R.top)]};
});
if (!clip1) throw new Error("基本信息区域没定位到");
await page.locator('[data-ai-shot="basic"]').first().screenshot({path: `${ARGS.outDir}/_basic_full.png`});
out.basicCrop = clip1;

// 2) 角色设置截图：1 号 + 本期 3 位那几行，横向截到「接受打赏」列
await openRoleTab(page, ARGS.roomId);
await expandRoles(page);
const names = ["螺丝钉小助手1号", ...ARGS.assistants.map(n => `螺丝钉小助手${n}号`)];
await page.evaluate((n) => {   // 只滚动到看得见的那个（页面上还有隐藏的同名元素）
  const own = e => [...e.childNodes].filter(x => x.nodeType === 3).map(x => x.textContent).join("").trim();
  const el = [...document.querySelectorAll("*")].find(e => own(e) === n && e.offsetParent && e.getBoundingClientRect().width > 0);
  if (el) el.scrollIntoView({block: "center"});
}, names[0]);
await page.waitForTimeout(500);
const clip2 = await page.evaluate((names) => {
  const own = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
  const els = names.map(n => [...document.querySelectorAll("*")].filter(e => e.offsetParent && own(e) === n).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[0]);
  if (els.some(e => !e)) return null;
  const hdrR = [...document.querySelectorAll("*")].find(e => e.offsetParent && own(e) === "接受打赏");
  if (!hdrR) return null;
  let anc = els[0]; while (anc && !(els.every(e => anc.contains(e)) && anc.contains(hdrR))) anc = anc.parentElement;
  anc.setAttribute("data-ai-shot", "roles");
  const R = anc.getBoundingClientRect();
  const rowH = 62;
  const rows = els.map(e => { const b = e.getBoundingClientRect(); const cy = b.top + b.height / 2; return [Math.max(0, cy - rowH / 2 - R.top), Math.min(R.height, cy + rowH / 2 - R.top)]; });
  // 左边界取表头「用户」那一列（页面结构会变，不按名字元素定位）
  const hdrU = [...anc.querySelectorAll("*")].find(e => e.offsetParent && own(e) === "用户");
  const left = Math.max(0, (hdrU ? hdrU.getBoundingClientRect().left - 24 : els[0].getBoundingClientRect().left - 90) - R.left);
  const right = Math.min(R.width, hdrR.getBoundingClientRect().right - 16 - R.left);
  return {cssW: R.width, left, right, rows};
}, names);
if (!clip2) throw new Error("角色设置区域没定位到");
await page.locator('[data-ai-shot="roles"]').first().screenshot({path: `${ARGS.outDir}/_roles_full.png`});
out.rolesCrop = clip2;

// 3) 分享：H5 短链 + 公共终端「鹅直播小程序」码
await page.goto(`https://admin.xiaoe-tech.com/t/live_management#/baseSetting?id=${ARGS.roomId}&tabName=baseInfo`, {waitUntil: "domcontentloaded"});
await page.reload({waitUntil: "domcontentloaded"});   // 清掉残留的弹窗
await page.waitForFunction(() => (document.querySelector('input[placeholder^="请输入直播名称"]')?.value || '').length > 0, null, {timeout: 30000});
await dismissPrompts(page);
await safeClick(page.getByText("分享", {exact: true}).first(), "分享");
const dlg = page.locator(".xe-share-dialog__content:visible").first();
await dlg.waitFor({timeout: 15000});
await page.waitForFunction(() => /点击观看：\s*https?:\/\/\S+/.test(document.querySelector(".xe-share-dialog__content")?.innerText || ""), null, {timeout: 15000});
out.link = ((await dlg.innerText()).match(/点击观看：\s*(https?:\/\/[^\s复]+)/) || [])[1] || null;
await dlg.getByText("公共终端", {exact: true}).first().click();   // 切换标签，不是操作
await page.waitForTimeout(1500);
out.codeSrc = await dlg.evaluate(d => { const i = [...d.querySelectorAll("img")].filter(i => i.offsetParent && i.getBoundingClientRect().width > 100)[0]; return i ? i.src : null; });
const codeEl = dlg.locator("img:visible").filter({hasNot: page.locator("xx")});
for (let i = 0; i < await codeEl.count(); i++) { const b = await codeEl.nth(i).boundingBox(); if (b && b.width > 100 && b.width < 400) { await codeEl.nth(i).screenshot({path: `${ARGS.outDir}/1_小程序码_截图.png`}); break; } }
await page.reload({waitUntil: "domcontentloaded"});   // 关掉分享框
if (!out.link || !out.codeSrc) throw new Error("分享短链或小程序码没取到: " + JSON.stringify(out));
return out;
