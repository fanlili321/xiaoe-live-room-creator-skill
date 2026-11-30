// 只读：回读一个直播间的名称、简介、时间、角色
// ARGS: {roomId}
await page.goto(`https://admin.xiaoe-tech.com/t/live_management#/baseSetting?id=${ARGS.roomId}&tabName=baseInfo`, {waitUntil: "domcontentloaded"});
await page.waitForFunction(() => (document.querySelector('input[placeholder^="请输入直播名称"]')?.value || '').length > 0, null, {timeout: 30000});
await dismissPrompts(page);
const base = await page.evaluate(() => ({
  name: document.querySelector('input[placeholder^="请输入直播名称"]')?.value,
  intro: (document.querySelector('input[placeholder="请输入直播简介"]') || document.querySelector('textarea[placeholder="请输入直播简介"]'))?.value,
  header: (document.body.innerText.match(/直播时间：[^\n]+/) || [""])[0]
}));
await openRoleTab(page, ARGS.roomId);
const roles = await readRolesFull(page);
const tags = await readTags(page, [...new Set(roles.map(r => r.split("/")[0]))]);
const rewards = {};
for (const n of [...new Set(roles.map(r => r.split("/")[0]))]) { const r = await roleRewardInfo(page, n); rewards[n] = r ? (r.on ? "开" : "关") : null; }
return {...base, roles, tags, rewards};
