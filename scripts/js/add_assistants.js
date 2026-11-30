// 给本次新建的直播间添加当期 3 位小助手（助理角色），并把他们的标签改成和 1 号一样的「小助手」。
// 只添加、只改这 3 人的标签；不移除、不改其他任何角色。
// ARGS: {roomId, expectName, assistants: ["6","8","3"], save: true|false}
if (!ARGS.roomId || ARGS.roomId === TEMPLATE_ID) throw new Error("SAFETY: roomId 为空或是模板本身，拒绝修改");
if (!ARGS.expectName) throw new Error("SAFETY: 缺少 expectName，拒绝修改");
await openRoleTab(page, ARGS.roomId);
// 硬性规则：只允许修改本次从模板复制出来、且已改成本期名称的直播间。
const title = await page.evaluate(() => document.body.innerText);
if (!title.split("\n").some(l => l.trim() === ARGS.expectName)) throw new Error("SAFETY: 该直播间名称不是本期「" + ARGS.expectName + "」，拒绝修改");

const before = await readRolesFull(page);
const want = ARGS.assistants.map(n => `螺丝钉小助手${n}号`);
const toAdd = want.filter(n => !before.includes(`${n}/助理`));

if (toAdd.length) {
  await safeClick(page.getByText("添加角色", {exact: true}), "添加角色");
  await page.getByText("添加助理", {exact: true}).first().waitFor({timeout: 15000});
  await safeClick(page.getByText("添加助理", {exact: true}), "添加助理");
  const picker = page.locator(".ss-dialog:visible", {hasText: "选择需要添加的人"}).last();
  await picker.locator(".teacherList_one").first().waitFor({timeout: 15000});
  // 勾选前一次性记下每个人勾选框的 id（勾选后对话框文字会变，不能再按文字找）
  const ids = {};
  for (const n of toAdd) {
    const item = picker.locator(".teacherList_one").filter({has: page.locator(`[data-open-name="${n}"]`)});
    if ((await item.count()) !== 1) throw new Error("选人列表里没找到唯一的 " + n + "，已停止（未保存）");
    ids[n] = await item.locator("input[type=checkbox]").first().getAttribute("id");
    if (!ids[n]) throw new Error(n + " 的勾选框没有 id，已停止（未保存）");
  }
  for (const n of toAdd) {
    const checked = () => page.evaluate(id => document.getElementById(id)?.checked, ids[n]);
    if (!(await checked())) { await page.locator(`label[for="${ids[n]}"]`).first().click(); await page.waitForTimeout(400); }
    if (!(await checked())) throw new Error(n + " 勾选失败，已停止（未保存）");
  }
  if (!ARGS.save) { await page.reload(); return {added: [], before, preview: toAdd}; }
  // 选人框的「确认」是 .teacherBtnsWrapper 里的 span.addBtn（旁边的「清空」和 ⊗ 都不碰）
  await safeClick(page.locator(".teacherBtnsWrapper span.addBtn:visible"), "确认");
  await page.waitForTimeout(1500);
  // 右侧「角色设置」抽屉里点「保存」：取屏幕最右侧、可见的「保存」按钮
  const saves = page.locator("button:visible", {hasText: /^\s*保存\s*$/});
  const cnt = await saves.count(); let best = -1, bx = -1;
  for (let i = 0; i < cnt; i++) { const b = await saves.nth(i).boundingBox(); if (b && b.x > bx) { bx = b.x; best = i; } }
  if (best < 0) throw new Error("角色设置抽屉里没找到「保存」，已停止");
  await safeClick(saves.nth(best), "保存");
  await page.waitForTimeout(2500);
  await openRoleTab(page, ARGS.roomId);
}
const after = await readRolesFull(page);
const lost = before.filter(r => !after.includes(r));
if (!(want.every(n => after.includes(`${n}/助理`)) && !lost.length)) return {added: toAdd, before, after, lost, ok: false, reason: "加人后回读不一致，未改标签"};
if (!ARGS.save) return {added: [], before, after, preview: "save=false"};

// 标签改成和 1 号一样的「小助手」（系统默认是「助理」）。只点这 3 位那一行标签旁的铅笔。
await expandRoles(page);
const tagLog = {};
for (const n of want) {
  const info = await roleTagInfo(page, n);
  if (!info) throw new Error(n + " 的标签单元格没找到，已停止");
  if (info.tag === "小助手") { tagLog[n] = "已是小助手"; continue; }
  if (info.tag !== "助理" || !info.pencil) throw new Error(`${n} 标签是「${info.tag}」，不是预期的「助理」，已停止`);
  await page.mouse.click(info.pencil.x, info.pencil.y);
  await page.waitForTimeout(600);
  const inp = page.locator("input:focus");
  if ((await inp.count()) !== 1 || (await inp.inputValue()) !== "助理") throw new Error(n + " 标签输入框没打开或内容不对，已停止");
  await inp.press("Meta+A"); await inp.type("小助手", {delay: 30}); await inp.press("Enter");
  await page.locator(".ss-message:visible", {hasText: "操作成功"}).first().waitFor({timeout: 8000}).catch(() => {});
  await page.waitForTimeout(600);
  tagLog[n] = "已改";
}
await openRoleTab(page, ARGS.roomId);
await expandRoles(page);

// 「接受打赏」关掉，和 1 号一致（系统默认开启）。只点这 3 位那一行的开关。
const rewardLog = {};
for (const n of want) {
  const r = await roleRewardInfo(page, n);
  if (!r) throw new Error(n + " 的「接受打赏」开关没找到，已停止");
  if (!r.on) { rewardLog[n] = "已是关"; continue; }
  await page.mouse.click(r.pos.x, r.pos.y);
  await page.waitForTimeout(1000);
  const dlg = page.locator(".ss-dialog:visible, .ss-message-box:visible").last();
  if (await dlg.count()) {
    const t = (await dlg.innerText()).slice(0, 200);
    if (!/打赏/.test(t)) throw new Error(n + " 关打赏后出现未知弹窗：" + t + "，已停止");
    await safeClick(dlg.locator("button:visible", {hasText: /^\s*(确定|确认)\s*$/}).last());
    await page.waitForTimeout(1000);
  }
  rewardLog[n] = "已关";
}
await openRoleTab(page, ARGS.roomId);
await expandRoles(page);
const tags = await readTags(page, want);
const rewards = {};
for (const n of want) { const r = await roleRewardInfo(page, n); rewards[n] = r ? (r.on ? "开" : "关") : null; }
return {added: toAdd, before, after, lost, tagLog, tags, rewardLog, rewards,
  ok: want.every(n => tags[n] === "小助手" && rewards[n] === "关")};
