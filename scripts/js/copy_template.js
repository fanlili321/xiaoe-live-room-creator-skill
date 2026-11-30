// 复制模板直播间。只点模板那一行「…」菜单里 data-auth-id=330 且文字等于「复制」的项。
// 点完不做任何后续操作，只把页面状态返回，由下一步根据实际情况处理。
const rows = await readList(page);
const idx = rows.findIndex(r => r.name.startsWith(TEMPLATE_PREFIX));
if (idx < 0) throw new Error("列表第一页没找到模板直播间「" + TEMPLATE_PREFIX + "」，已停止");
const before = rows.filter(r => r.name.startsWith(TEMPLATE_PREFIX)).length;
if (before !== 1) throw new Error(`列表里有 ${before} 个模板名称的直播间（可能上次复制的副本还没改名），已停止`);

// 硬性规则：只允许在模板直播间上操作。复制前先点该行「管理」核对 id 必须等于模板 id。
const c1 = await templateRowControls(page);
const popupP = page.context().waitForEvent("page", {timeout: 20000}).catch(() => null);
await page.mouse.click(c1.manage.x, c1.manage.y);
await popupP;
let mp = null;
for (let t = 0; t < 40 && !mp; t++) { mp = page.context().pages().find(x => /live_management.*id=l_/.test(x.url())); if (!mp) await page.waitForTimeout(250); }
const rowId = mp ? (mp.url().match(/id=(l_\w+)/) || [])[1] : null;
if (mp) await mp.close();
if (rowId !== TEMPLATE_ID) throw new Error(`SAFETY: 将要复制的行 id=${rowId}，不是模板 ${TEMPLATE_ID}，已停止`);
await page.waitForTimeout(1500);
const {more} = await templateRowControls(page);
if (Math.abs(more.y - c1.more.y) > 2) throw new Error("SAFETY: 核对后模板行位置变了，已停止");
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
