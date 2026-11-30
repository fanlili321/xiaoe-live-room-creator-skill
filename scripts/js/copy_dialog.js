// 在 copy_template 打开的「复制直播」对话框里：单场复制、数量1、开始 ARGS.date 19:00、结束 21:00(2小时)、可选复制项全选。
// 回读一致才点「确定」。ARGS: {date: "YYYY-MM-DD", save: true|false}
const d = page.locator(".ss-dialog:visible", {hasText: "复制直播"}).last();
if ((await d.count()) !== 1) throw new Error("没有打开的「复制直播」对话框，已停止");

// 单场复制
const single = d.locator(".ss-tabs-v2__item", {hasText: /^\s*单场复制\s*$/}).first();
if (!(await single.getAttribute("class")).includes("is-active")) await safeClick(single, "单场复制");

const inputs = d.locator("input.ss-input-inner:visible");
// 数量
const qty = inputs.nth(0);
if ((await qty.inputValue()) !== "1") { await qty.fill("1"); }

// 开始日期（第一个日期框）
const startDate = d.locator('input[placeholder="请输入内容"]:visible').nth(0);
await startDate.click(); await startDate.press("Meta+A"); await startDate.fill(ARGS.date); await startDate.press("Enter");
await page.waitForTimeout(800);
await d.locator(".ss-dialog__title, .ss-dialog__header").first().click().catch(() => {});

// 时间框是可直接输入的 el-date-editor 时间选择器（下拉不弹出），直接输入后回车
async function pickTime(idx, hhmmss) {
  const inp = d.locator("input.el-input__inner:visible").nth(idx);
  await inp.click(); await inp.press("Meta+A"); await inp.type(hhmmss, {delay: 40}); await inp.press("Enter");
  await page.waitForTimeout(1000);
  await d.locator(".ss-dialog__header, .ss-dialog__title").first().click().catch(() => {});
  await page.waitForTimeout(800);
  if ((await inp.inputValue()) !== hhmmss) throw new Error(`时间框 ${idx} 没设成 ${hhmmss}，已停止，未确定`);
}
await pickTime(0, "19:00:00");
// 结束日期跟着开始日期；确认后选结束时间 21:00
const endDate = d.locator('input[placeholder="请输入内容"]:visible').nth(2);
if ((await endDate.inputValue()) !== ARGS.date) { await endDate.click(); await endDate.press("Meta+A"); await endDate.fill(ARGS.date); await endDate.press("Enter"); await page.waitForTimeout(800); await d.locator(".ss-dialog__title, .ss-dialog__header").first().click().catch(() => {}); }
await pickTime(1, "21:00:00");

// 可选复制项全选
const all = d.locator(".ss-checkbox", {hasText: /^\s*全选\s*$/}).first();
if (!(await all.locator("input").isChecked())) await safeClick(all.locator(".ss-checkbox__input").first());
await page.waitForTimeout(500);

const state = await d.evaluate(el => ({
  tab: el.querySelector(".ss-tabs-v2__item.is-active")?.innerText.trim(),
  vals: [...el.querySelectorAll("input")].filter(i => i.offsetParent && i.type === "text").map(i => i.value),
  checks: [...el.querySelectorAll("input[type=checkbox]")].map(i => [i.value || "全选", i.checked])
}));
const ok = state.tab === "单场复制" && state.vals[0] === "1" && state.vals.includes(`${ARGS.date} 19:00:00`) &&
  state.vals.includes("19:00:00") && state.vals.includes("21:00:00") && state.vals.includes("2小时") &&
  state.checks.every(c => c[1]);
if (!ok) return {saved: false, reason: "回读不一致，未点确定（对话框保持打开）", state};
if (!ARGS.save) return {saved: false, reason: "save=false 仅预览", state};
await safeClick(d.locator("button:visible", {hasText: /^\s*确定\s*$/}).last(), "确定");
await page.waitForURL(/manage\/new/, {timeout: 20000}).catch(() => {});
await page.waitForFunction(() => (document.querySelector('input[placeholder^="请输入直播名称"]')?.value || '').length > 0, null, {timeout: 20000}).catch(() => {});
const msgs = await page.evaluate(() => [...document.querySelectorAll(".ss-message, .ss-message-box, .ss-dialog")].filter(e => e.offsetParent).map(e => e.innerText.slice(0, 200)));
return {saved: true, state, msgs};
