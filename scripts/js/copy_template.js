// 复制模板直播间。只点模板那一行「…」菜单里 data-auth-id=330 且文字等于「复制」的项。
// 点完不做任何后续操作，只把页面状态返回，由下一步根据实际情况处理。
const rows = await readList(page);
// 防重复（2026-12-03 第492期建了两个的教训）：列表里已有本期同名直播间就停下
if (ARGS.name && rows.some(r => r.name.replace(/\s+/g, "") === ARGS.name.replace(/\s+/g, ""))) throw new Error("SAFETY: 列表里已经有「" + ARGS.name + "」，不重复建，已停止");
const idx = rows.findIndex(r => r.name.startsWith(TEMPLATE_PREFIX));
if (idx < 0) throw new Error("列表第一页没找到模板直播间「" + TEMPLATE_PREFIX + "」，已停止");
const before = rows.filter(r => r.name.startsWith(TEMPLATE_PREFIX)).length;
if (before !== 1) throw new Error(`列表里有 ${before} 个模板名称的直播间（可能上次复制的副本还没改名），已停止`);

// 硬性规则：只允许在模板直播间上操作。像人工一样，先在「直播名称」里搜模板名并点「筛选」，
// 列表里只剩模板这一条，再点它的「…」→「复制」。不打开「管理」（会新开标签页）。
// 保存前 new_form.js 还会核对表单地址里的来源 id 必须等于模板 id。
const search = page.locator('input[placeholder="请输入直播名称"]:visible').first();
await search.click(); await search.fill(TEMPLATE_PREFIX);
await safeClick(page.locator("button:visible", {hasText: /^\s*筛选\s*$/}).first(), "筛选");
await page.waitForFunction((prefix) => {
  const rows = [...document.querySelectorAll("tr")].map(tr => tr.innerText).filter(t => /(免费|加密|付费|指定用户)\s*\/\s*长期有效/.test(t));
  return rows.length === 1 && rows[0].includes(prefix) && /共\s*1\s*条/.test(document.body.innerText);
}, TEMPLATE_PREFIX, {timeout: 20000});
await page.waitForTimeout(800);
const {more} = await templateRowControls(page);
await page.mouse.move(more.x, more.y);
await page.waitForTimeout(1500);
if ((await page.locator(".MenuOperation__menu:visible").count()) !== 1) throw new Error("展开的菜单不是唯一一个，已停止");
const menu = page.locator(".MenuOperation__menu:visible").first();
const items = await menu.locator("li").allInnerTexts();
const copyItem = menu.locator('li.ss-dropdown-item[data-auth-id="330"]');
if ((await copyItem.count()) !== 1) throw new Error("菜单里没有唯一的「复制」项: " + JSON.stringify(items));
const urlBefore = page.url();
await safeClick(copyItem, "复制");
await page.locator(".ss-dialog:visible", {hasText: "复制直播"}).first().waitFor({timeout: 15000}).catch(() => {});
await page.waitForTimeout(800);
const dialogs = await page.evaluate(() => [...document.querySelectorAll(".ss-dialog, [role=dialog], .ss-message, .ss-message-box")].filter(d => d.offsetParent).map(d => d.innerText.slice(0, 600)));
return {
  templateRowIndex: idx, templateCountBefore: before, menuItems: items,
  urlBefore, urlAfter: page.url(), pages: page.context().pages().map(x => x.url()), dialogs,
  bodyHead: (await page.evaluate(() => document.body.innerText)).slice(0, 1500)
};
