// 「复制直播」点确定后跳到的新建表单（URL 含 manage/new 且 live=模板id）：只改直播名称、直播简介，核对日期时间后保存。
// ARGS: {name, intro, date, save}
const u = page.url();
if (!u.includes("/manage/new") || !u.includes("live=" + TEMPLATE_ID)) throw new Error("SAFETY: 当前不是从模板复制出来的新建表单，已停止: " + u.slice(0, 120));
const nameIn = page.locator('input[placeholder^="请输入直播名称"]').first();
if (!(await nameIn.inputValue()).startsWith(TEMPLATE_PREFIX)) throw new Error("SAFETY: 表单名称不是模板，已停止");
async function setText(loc, val) {
  await loc.click(); await loc.press("Meta+A"); await loc.press("Backspace"); await loc.fill(val);
  if ((await loc.inputValue()) !== val) { await loc.press("Meta+A"); await loc.press("Backspace"); await loc.pressSequentially(val, {delay: 30}); }
}
await setText(nameIn, ARGS.name);
await setText(page.locator('input[placeholder="请输入直播简介"], textarea[placeholder="请输入直播简介"]').first(), ARGS.intro);
const st = await page.evaluate(() => ({
  name: document.querySelector('input[placeholder^="请输入直播名称"]').value,
  intro: (document.querySelector('input[placeholder="请输入直播简介"]') || document.querySelector('textarea[placeholder="请输入直播简介"]')).value,
  vals: [...document.querySelectorAll('input')].filter(i => i.offsetParent && i.type === "text").map(i => i.value),
  agree: [...document.querySelectorAll('input[type=checkbox]')].filter(i => (i.closest('label')?.innerText || '').includes('我已阅读')).map(i => i.checked)
}));
const ok = st.name === ARGS.name && st.intro === ARGS.intro && st.vals.includes(`${ARGS.date} 19:00:00`) && st.vals.includes("21:00:00") && st.vals.includes("2小时") && st.agree.every(Boolean);
if (!ok) return {saved: false, reason: "回读不一致，未保存", st};
if (!ARGS.save) return {saved: false, reason: "预览", st};
await safeClick(page.locator("button:visible", {hasText: /^\s*保存\s*$/}).last(), "保存");
await page.waitForURL(/live_management.*id=l_/, {timeout: 30000}).catch(() => {});
await page.waitForTimeout(800);
const msgs0 = await page.evaluate(() => [...document.querySelectorAll(".ss-message, .ss-message-box, .ss-dialog")].filter(e => e.offsetParent).map(e => e.innerText.slice(0, 300)));
const newId = (page.url().match(/id=(l_\w+)/) || [])[1] || null;
const msgs = msgs0;
return {saved: !!newId && newId !== TEMPLATE_ID, newId, st, urlAfter: page.url(), pages: page.context().pages().map(p => p.url()), msgs};
