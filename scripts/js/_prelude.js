// 每个步骤脚本前都会拼上本文件（run_step.sh 负责），ARGS 由 run_step.sh 注入。
// 铁律：只新增，不删除。所有点击都必须走 safeClick，它会拒绝任何带危险字样的元素。
const LIST_URL = "https://admin.xiaoe-tech.com/t/live#/list?resource_type=4";
const TEMPLATE_PREFIX = "AI建立直播间复制用";
const TEMPLATE_ID = "l_6b0d2e34e4b0694c355f63e9";
const BANNED = /删除|下架|移除|停售|清空|封禁|批量|解散|注销|撤回/;

async function safeClick(loc, expectText) {
  const el = loc.first();
  await el.waitFor({state: "visible", timeout: 15000});
  const txt = ((await el.innerText().catch(() => "")) || "").trim();
  const attr = (await el.getAttribute("data-auth-id").catch(() => null)) || "";
  if (BANNED.test(txt)) throw new Error("SAFETY: 拒绝点击含危险字样的元素: " + txt);
  if (["332", "333"].includes(attr)) throw new Error("SAFETY: 拒绝点击删除/下架菜单项 data-auth-id=" + attr);
  if (expectText !== undefined && txt !== expectText) throw new Error(`SAFETY: 期望点击「${expectText}」，实际是「${txt}」，已停止`);
  await el.click();
}

async function dismissPrompts(p) {
  const later = p.getByText("稍后再说", {exact: true});
  if (await later.isVisible().catch(() => false)) await safeClick(later, "稍后再说");
  const warn = p.locator(".ss-message-box-wrapper__warning .ss-message-close");
  if (await warn.isVisible().catch(() => false)) await warn.click();
}

function mgmtPage() {
  return page.context().pages().find(x => x.url().includes("live_management"));
}

// 读列表第一页（按开始时间倒序）的名称+开始时间。名称表和操作表是两张固定列表格，按行序对齐。
async function readList(p, size) {
  await p.goto(LIST_URL, {waitUntil: "domcontentloaded"});
  await p.reload({waitUntil: "domcontentloaded"});   // 清掉上次的筛选条件和残留弹窗
  await p.waitForFunction(() => /共\s*\d+\s*条/.test(document.body.innerText) && document.querySelectorAll(".sense-icon-more").length > 0, null, {timeout: 30000});
  await p.waitForTimeout(1200);
  await dismissPrompts(p);
  return await p.evaluate(() => {
    const rows = [...document.querySelectorAll("tr")].map(tr => tr.innerText.replace(/\s+/g, " ").trim());
    const times = rows.filter(r => /^视频直播|^语音直播|^录播直播/.test(r)).map(r => (r.match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/) || [""])[0]);
    const names = rows.filter(r => /(免费|加密|付费|指定用户) \/ /.test(r)).map(r => r.replace(/^修改 /, "").replace(/ (免费|加密|付费|指定用户) \/ .*$/, ""));
    return names.map((n, i) => ({name: n, start: times[i] || ""}));
  });
}

// 按屏幕纵坐标找到模板那一行，返回该行真正在最上层的「…」和「管理」的屏幕中心坐标。
// 操作列是独立固定表格，主表里还有被盖住的隐藏副本，所以不能按行序或 DOM 顺序取；Vue 会重绘，所以只取坐标。
async function templateRowControls(p) {
  for (let t = 0; t < 4; t++) {
    try { return await _templateRowControls(p); }
    catch (e) { if (t === 3) throw e; await dismissPrompts(p); await p.keyboard.press("Escape").catch(() => {}); await p.waitForTimeout(2500); }
  }
}
async function _templateRowControls(p) {
  const res = await p.evaluate((prefix) => {
    const center = (e) => { const b = e.getBoundingClientRect(); return {x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height}; };
    const top = (e) => { const c = center(e); if (!c.w || !c.h) return false; const hit = document.elementFromPoint(c.x, c.y); return !!hit && (e === hit || e.contains(hit) || hit.contains(e)); };
    const names = [...document.querySelectorAll("*")].filter(e => e.children.length === 0 && e.textContent.trim().startsWith(prefix) && top(e));
    if (names.length !== 1) return {err: `模板名称可见元素 ${names.length} 个`};
    const nb = names[0].closest("tr").getBoundingClientRect();
    const inRow = (e) => { const c = center(e); return c.y > nb.y && c.y < nb.y + nb.height && top(e); };
    const more = [...document.querySelectorAll(".sense-icon-more")].filter(inRow).map(center);
    const manage = [...document.querySelectorAll("span")].filter(e => e.children.length === 0 && e.textContent.trim() === "管理" && inRow(e)).map(center);
    return {more, manage, rowY: [nb.y, nb.y + nb.height]};
  }, TEMPLATE_PREFIX);
  if (res.err) throw new Error(res.err + "，已停止");
  if (res.more.length !== 1 || res.manage.length !== 1) throw new Error(`模板行按钮不唯一：…=${res.more.length} 管理=${res.manage.length}，已停止`);
  return {more: res.more[0], manage: res.manage[0]};
}

// 读角色列表：先点「展开」（只是展开折叠），再从整页文字中去重提取
async function readRolesFull(p) {
  // 角色表在「添加角色」按钮出现后还会再加载一会儿：等到真的出现角色再读（12-03 预检发现）
  await p.waitForFunction(() => /(主播|助理|嘉宾)\n(螺丝钉小助手\d+号|银行螺丝钉)|(螺丝钉小助手\d+号|银行螺丝钉)\n(主播|助理|嘉宾)/.test(document.body.innerText), null, {timeout: 20000}).catch(() => {});
  const ex = p.getByText("展开", {exact: true});
  if (await ex.count()) { await ex.last().click().catch(() => {}); await p.waitForTimeout(1200); }
  const t = await p.evaluate(() => document.body.innerText);
  const s = t.indexOf("添加用户成为主播");
  // 页面文字顺序有两种：「名字\n角色」（旧）和「角色\n名字」（2026-12-03 起），两种都认
  const seg = t.slice(s);
  const a = (seg.match(/(螺丝钉小助手\d+号|银行螺丝钉)\n(主播|助理|嘉宾)/g) || []).map(x => x.split("\n"));
  const b = (seg.match(/(主播|助理|嘉宾)\n(螺丝钉小助手\d+号|银行螺丝钉)/g) || []).map(x => x.split("\n").reverse());
  return [...new Set([...a, ...b].map(([n, r]) => `${n}/${r}`))].sort();
}

// 角色表里某人那一行的「标签设置」列：返回标签文字与铅笔图标坐标（表格是 div 结构，按同一水平位置匹配）
async function expandRoles(p) {
  const ex = p.getByText("展开", {exact: true});
  if (await ex.count()) { await ex.last().click().catch(() => {}); await p.waitForTimeout(1200); }
}
async function roleTagInfo(p, name) {
  return await p.evaluate((name) => {
    const own = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
    const C = e => { const b = e.getBoundingClientRect(); return {x: b.x + b.width / 2, y: b.y + b.height / 2, h: b.height}; };
    const hdr = [...document.querySelectorAll("*")].find(e => own(e) === "标签设置" && e.offsetParent);
    const u = [...document.querySelectorAll("*")].filter(e => own(e) === name && e.offsetParent).map(C).sort((a, b) => a.x - b.x)[0];
    if (!hdr || !u) return null;
    const hx = C(hdr).x;
    const w = [...document.querySelectorAll(".editWrap")].filter(e => e.offsetParent && Math.abs(C(e).y - u.y) < 12).sort((a, b) => Math.abs(C(a).x - hx) - Math.abs(C(b).x - hx))[0];
    if (!w) return null;
    const img = w.querySelector("img, i, svg");
    return {tag: w.innerText.trim(), pencil: img ? C(img) : null};
  }, name);
}
async function readTags(p, names) {
  const out = {};
  for (const n of names) { const r = await roleTagInfo(p, n); out[n] = r ? r.tag : null; }
  return out;
}

// 进入某直播间的「角色设置」：先进基本设置页（直接进开播设置偶尔会报"暂无该页面权限"），再切过去；等元素出现而不是死等
async function openRoleTab(p, roomId) {
  await p.goto(`https://admin.xiaoe-tech.com/t/live_management#/baseSetting?id=${roomId}&tabName=baseInfo`, {waitUntil: "domcontentloaded"});
  await p.locator('input[placeholder^="请输入直播名称"]').first().waitFor({timeout: 30000});
  await p.goto(`https://admin.xiaoe-tech.com/t/live_management#/playSetting?id=${roomId}&tabName=teacherSet`, {waitUntil: "domcontentloaded"});
  await p.reload({waitUntil: "domcontentloaded"});
  const tab = p.getByText("角色设置", {exact: true}).first();
  await tab.waitFor({timeout: 30000});
  await dismissPrompts(p);
  await tab.click();   // 导航标签，不是操作按钮
  await p.getByText("添加角色", {exact: true}).first().waitFor({timeout: 30000});
  await p.waitForTimeout(800);
}

// 角色表里某人那一行的「接受打赏」开关：返回是否开启与开关坐标
async function roleRewardInfo(p, name) {
  return await p.evaluate((name) => {
    const own = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
    const C = e => { const b = e.getBoundingClientRect(); return {x: b.x + b.width / 2, y: b.y + b.height / 2}; };
    const hdr = [...document.querySelectorAll("*")].find(e => own(e) === "接受打赏" && e.offsetParent);
    const u = [...document.querySelectorAll("*")].filter(e => own(e) === name && e.offsetParent).map(C).sort((a, b) => a.x - b.x)[0];
    if (!hdr || !u) return null;
    const hx = C(hdr).x;
    const sw = [...document.querySelectorAll(".ss-switch")].filter(e => e.offsetParent && Math.abs(C(e).y - u.y) < 12).sort((a, b) => Math.abs(C(a).x - hx) - Math.abs(C(b).x - hx))[0];
    if (!sw || Math.abs(C(sw).x - hx) > 80) return null;
    return {on: sw.classList.contains("is-checked") || !!sw.querySelector("input:checked"), cls: sw.className, pos: C(sw)};
  }, name);
}
