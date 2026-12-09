'use strict';
/* Trip pages for preparation and sharing: checklist (待辦), packing (行李), budget (預算與分帳), info (資訊), members (成員與設定).
   Personal items (scope 'p') of other members arrive from the server as {scope:'p', owner, done, hidden:true}: only progress is shown. */

/* ---------- shared helpers ---------- */
const isMine = x => x.scope === 'p' && !x.hidden && (!x.owner || x.owner === T.me);
const canTouch = x => T.canEdit && !x.hidden && (x.scope !== 'p' || !x.owner || x.owner === T.me);
const pct = (a, b) => b > 0 ? Math.round(a / b * 100) : 0;
const bar = (a, b, cls) => h('div', { class: 'prog' + (cls ? ' ' + cls : ''), role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': b, 'aria-valuenow': a }, h('i', { style: 'width:' + clamp(pct(a, b), 0, 100) + '%' }));
const sel = (opts, cur, a) => h('select', Object.assign({ class: 'in' }, a || {}), opts.map(o => Array.isArray(o) ? h('option', { value: o[0], selected: o[0] === cur }, o[1]) : h('option', { value: o, selected: o === cur }, o)));
const scopePill = s => h('span', { class: 'pill ' + (s === 'p' ? 'p' : 'g') }, s === 'p' ? '個人' : '全團');
const whoPill = n => h('span', { class: 'who', style: 'background:' + colorOf(n), title: n }, n);
const claimBtn = fn => h('button', { type: 'button', class: 'claim', onclick: fn }, '由我負責');
const moreBtn = (label, fn) => penBtn(label, fn);   // edit = pen icon on the right of the item
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function resync() { for (let i = 0; i < 30 && T.busy; i++) await sleep(150); await T.sync(); }
/* progress of other members' personal items (hidden on the server): [[owner, done, total]] */
function othersProgress(coll) {
  const m = {}, docs = T.all(coll);
  for (const x of docs) if (x.scope === 'p' && x.owner && x.owner !== T.me) { const o = m[x.owner] = m[x.owner] || [0, 0]; o[1]++; if (x.done) o[0]++; }
  const rows = Object.keys(m).sort().map(k => [k, m[k][0], m[k][1]]);
  /* shared lists I am not in: only members + progress arrive */
  if (coll === 'pack') for (const l of T.all('plist').filter(l => l.hidden)) {
    const its = docs.filter(x => x.scope === 's' && x.list === l.id);
    rows.push([(l.members || []).join('、') + ' 的共享清單', its.filter(x => x.done).length, its.length, (l.members || [])[0]]);
  }
  return rows;
}
function emptyBox(text) { return h('div', { class: 'card empty' }, text); }

/* ======================= 待辦清單 ======================= */
const SCOPE_IC = { g: ['users', 'overview', '全團'], p: ['user', 'checklist', '個人（只有你看到內容）'], b: ['ticket', 'red', '須預約景點'] };
const scopeTile = k => { const s = SCOPE_IC[k]; return h('span', { class: 'scope' }, tile(s[0], s[1], 28, s[2])); };
const lockIc = (label, size) => h('span', { class: 'lockic', role: 'img', 'aria-label': label, title: label }, ic('lock', size || 15));
/* progress rings for 全團 and 我的 (also used on phones above the list) */
function todoRings(G, P, cls) {
  const gd = G.filter(x => x.done).length, pd = P.filter(x => x.done).length;
  const one = (d, t, col, name, sec, label) => h('div', { class: 'rg c-' + sec, role: 'img', 'aria-label': label + '：完成 ' + d + ' / ' + t },
    ring(t ? d / t : 0, col, 54, d + '/' + t, 6), h('b', null, ic(name, 16), label));
  return h('div', { class: 'card rings ' + (cls || '') }, one(gd, G.length, '#1D6FB0', 'users', 'overview', '全團'), one(pd, P.length, '#B4530A', 'user', 'checklist', '我的'));
}
function othersRings(coll, title, col) {
  const rows = othersProgress(coll);
  if (!rows.length) return null;
  return h('div', { class: 'card col', style: 'gap:6px' }, h('div', { class: 'row', style: 'gap:10px' }, tile('users', 'members', 32), h('h2', null, title)),
    h('ul', { class: 'list others' }, rows.map(([n, d, t, av]) => h('li', null, avatar(av || n, 28), h('span', { class: 'grow ell' }, n), lockIc('內容只有本人看到'),
      h('span', { role: 'img', 'aria-label': '完成 ' + d + ' / ' + t, title: '完成 ' + d + ' / ' + t }, ring(t ? d / t : 0, d === t && t ? '#2F7D4F' : col || '#B4530A', 36, d + '/' + t, 4))))));
}
/* templates: a card on desktop, one dashed button (opening a sheet) on phones */
function tplBlock(what, intro) {
  const keys = Object.keys(TEMPLATES);
  const pickEl = () => sel(keys.map(k => [k, TEMPLATES[k].label + '：' + TEMPLATES[k].desc]), UI.tpl || keys[0], { 'aria-label': '範本', onchange: e => { UI.tpl = e.target.value; } });
  const run = v => { const n = applyTemplate(v, what); toast(n ? '已加入 ' + n + ' 個項目' : '範本中的項目已全部存在，沒有新增項目'); };
  const s = pickEl();
  const card = h('div', { class: 'card col deskonly', style: 'gap:10px' }, h('div', { class: 'row', style: 'gap:10px' }, tile('sparkle', 'checklist', 32), h('h2', { class: 'grow' }, '範本'), infoBtn(intro, '關於範本')),
    h('div', { class: 'row' }, h('div', { class: 'grow tplsel', style: 'min-width:0' }, s), h('button', { type: 'button', class: 'btn', onclick: () => run(s.value) }, ic('plus', 17), '加入')));
  const tip = card.querySelector('.infob'); if (tip) card.append(tip._tip);
  const btn = h('button', { type: 'button', class: 'btn tplbtn mobonly', onclick: () => {
    const s2 = pickEl();
    modal('從範本加入', h('div', { class: 'col' }, h('p', { class: 'small muted' }, intro), s2), [{ label: '取消' }, { label: '加入', cls: 'pri', fn: () => run(s2.value) }]);
  } }, ic('sparkle', 18), '從範本加入');
  return [card, btn];
}

PAGES.checklist = page => {
  const st = UI.checklist = UI.checklist || { tab: 'all' };
  const today = D.today();
  const all = T.all('todo');
  const G = all.filter(x => x.scope !== 'p' && x.scope !== 's').concat(T.bookings()), P = all.filter(isMine);   // 須預約 stops join the group list
  const vis = st.tab === 'g' ? G : st.tab === 'p' ? P : G.concat(P);

  /* add bar: text + scope toggle + date + add */
  let addForm = null;
  if (T.canEdit) {
    if (!st.newScope) st.newScope = st.tab === 'p' ? 'p' : 'g';
    const t = h('input', { class: 'in grow', id: 'td-text', placeholder: '新增待辦', maxlength: 200, enterkeyhint: 'done' });
    const scBtn = h('button', { type: 'button', class: 'btn icon big scopebtn' });
    const drawSc = () => { const p = st.newScope === 'p'; scBtn.className = 'btn icon big scopebtn c-' + (p ? 'checklist' : 'overview');
      scBtn.replaceChildren(ic(p ? 'user' : 'users', 20)); const l = '類別：' + (p ? '個人' : '全團') + '（按一下改為' + (p ? '全團' : '個人') + '）'; scBtn.setAttribute('aria-label', l); scBtn.title = l; };
    scBtn.onclick = () => { st.newScope = st.newScope === 'p' ? 'g' : 'p'; drawSc(); };
    drawSc();
    const du = h('input', { class: 'duein', type: 'date', tabindex: -1, 'aria-hidden': 'true' });
    const duBtn = h('button', { type: 'button', class: 'btn big dueb' });
    const drawDu = () => { duBtn.replaceChildren(...[ic('cal', 19), du.value ? h('span', null, D.short(du.value)) : null].filter(Boolean));
      const l = du.value ? '期限：' + D.md(du.value) + '（按一下更改）' : '加期限'; duBtn.setAttribute('aria-label', l); duBtn.title = l; duBtn.classList.toggle('icon', !du.value); };
    du.onchange = drawDu; drawDu();
    duBtn.onclick = () => { try { du.showPicker(); } catch (e) { du.removeAttribute('aria-hidden'); du.tabIndex = 0; du.classList.add('show'); du.focus(); } };
    addForm = h('form', { class: 'card addbar todoadd', onsubmit: e => {
      e.preventDefault();
      const text = t.value.trim(); if (!text) { t.focus(); return; }
      const scope = st.newScope;
      T.set('todo', uid(), scope === 'p' ? { text, scope, owner: T.me, who: '', due: du.value || '', done: false } : { text, scope, who: '', due: du.value || '', done: false });
      setTimeout(() => { const n = $('#td-text'); if (n) n.focus(); }, 0);
    } }, h('label', { class: 'sr', for: 'td-text' }, '新增待辦'), t, scBtn, h('span', { class: 'duewrap' }, duBtn, du),
      h('button', { type: 'submit', class: 'btn pri icon big', 'aria-label': '新增', title: '新增' }, ic('plus', 22)));
  }

  const sorted = vis.slice().sort((a, b) => (a.done - b.done) || String(a.due || '9').localeCompare(String(b.due || '9')) || String(a.text).localeCompare(String(b.text)));
  const whoEl = (x, claim) => x.who ? h('span', { class: 'whoav' }, avatar(x.who, 28), h('span', { class: 'sr' }, '負責：' + x.who))
    : claim ? h('button', { type: 'button', class: 'claim', 'aria-label': '由我負責「' + (x.name || x.text) + '」', title: '由我負責', onclick: claim }, ic('hand', 15), '認領')
    : h('span', { class: 'muted small' }, x.done ? '' : '未分配');
  const dueEl = x => {
    if (x.done) return h('span', { class: 'duecol ok', role: 'img', 'aria-label': x.book ? '已預約' : '完成', title: x.book ? '已預約' : '完成' }, ic('checkc', 18));
    if (!D.valid(x.due)) return h('span', { class: 'duecol' });
    const over = x.due < today;
    return h('span', { class: 'duecol' + (over ? ' over' : '') }, ic(over ? 'alert' : 'cal', 14), h('span', { class: 'sr' }, over ? '已過期：' : '期限：'), D.short(x.due));
  };
  /* a stop to book: tick = 已預約 (untick = 須預約 again); the text opens that day of the itinerary */
  const bookRow = x => {
    const can = T.canEdit;
    return h('li', { class: 'trow bkrow' },
      h('input', { type: 'checkbox', class: 'cb', checked: !!x.done, disabled: !can, 'aria-label': x.text, onchange: () => T.setStop(x.dayId, x.stop, { tag: x.done ? 'need' : 'bk' }) }),
      h('a', { class: 'txt grow plain' + (x.done ? ' done-text' : ''), href: '#/t/' + T.id + '/itinerary/' + (x.day + 1) }, '預約 ' + x.name, ' ', dayBadge(x.day, 20), h('span', { class: 'sr' }, '（第 ' + (x.day + 1) + ' 天）')),
      scopeTile('b'),
      h('span', { class: 'whocol' }, whoEl(x, can && !x.done ? () => T.setStop(x.dayId, x.stop, { bkwho: T.me }) : null)),
      dueEl(x),
      h('span', { class: 'morepad' }));
  };
  const row = x => {
    if (x.book) return bookRow(x);
    const can = canTouch(x);
    const edit = () => editTodo(x);
    return h('li', { class: 'trow' },
      h('input', { type: 'checkbox', class: 'cb', checked: !!x.done, disabled: !can, 'aria-label': x.text, onchange: () => T.update('todo', x.id, { done: !x.done }) }),
      can ? h('button', { type: 'button', class: 'txt grow' + (x.done ? ' done-text' : ''), onclick: edit }, x.text)
        : h('span', { class: 'txt grow' + (x.done ? ' done-text' : '') }, x.text),
      scopeTile(x.scope === 'p' ? 'p' : 'g'),
      h('span', { class: 'whocol' }, x.scope === 'p' ? lockIc('只有你看到') : whoEl(x, can && !x.done ? () => T.update('todo', x.id, { who: T.me }) : null)),
      dueEl(x),
      can ? moreBtn('編輯「' + x.text + '」', edit) : h('span', { class: 'morepad' }));
  };
  const list = sorted.length ? h('section', { class: 'card tgroup' }, h('h2', { class: 'sr' }, '待辦'), h('ul', { class: 'list' }, sorted.map(row))) : null;
  const ftab = (v, label, content) => h('button', { type: 'button', class: 'chip ftab', role: 'tab', 'aria-selected': st.tab === v ? 'true' : 'false', 'aria-label': label, title: label,
    onclick: () => { st.tab = v; if (v !== 'all') st.newScope = v; App.render(); } }, content);
  const tabs = h('div', { class: 'row ftabs', role: 'tablist', 'aria-label': '篩選' },
    ftab('all', '全部 ' + (G.length + P.length) + ' 項', ['全部', h('b', null, G.length + P.length)]),
    ftab('g', '全團 ' + G.length + ' 項', [h('span', { class: 'c-overview tagic' }, ic('users', 16)), h('b', null, G.length)]),
    ftab('p', '我的個人 ' + P.length + ' 項', [h('span', { class: 'c-checklist tagic' }, ic('user', 16)), h('b', null, P.length)]));
  const tpl = T.canEdit ? tplBlock('todo', '加入範本中的常用待辦，已有的項目會自動略過。') : [];
  add(page, [
    pageHead('待辦', '「全團」由大家分工完成；「個人」只屬於你，其他成員只會看到完成進度。行程中標記為「須預約」的景點會自動列入，剔選即改為「已預約」。', tabs),
    readOnlyNote(),
    todoRings(G, P, 'mobonly'),
    h('div', { class: 'split' },
      h('div', { class: 'main' }, addForm,
        list || emptyBox(st.tab === 'p' ? '你未有個人待辦。個人待辦只有你看到內容。' : '未有待辦事項。' + (T.canEdit ? '可在上方新增，或從範本加入常用項目。' : ''))),
      h('aside', { class: 'aside' }, todoRings(G, P, 'deskonly'), othersRings('todo', '其他成員'), tpl[0], tpl[1]))
  ]);
};

function editTodo(x) {
  const t = h('input', { class: 'in', value: x.text, maxlength: 200 });
  const sc = sel([['g', '全團'], ['p', '個人（只有你看到）']], x.scope === 'p' ? 'p' : 'g');
  const people = T.people();
  const who = sel([['', '未分配']].concat(people.map(n => [n, n])).concat(x.who && !people.includes(x.who) ? [[x.who, x.who]] : []), x.who || '');
  const whoF = field('負責人', who);
  const du = h('input', { class: 'in', type: 'date', value: x.due || '' });
  const dn = h('input', { type: 'checkbox', checked: !!x.done });
  const sync = () => { whoF.style.display = sc.value === 'p' ? 'none' : ''; };
  sc.addEventListener('change', sync); sync();
  modal('編輯待辦', h('div', { class: 'col' }, field('內容', t), h('div', { class: 'grid', style: '--min:150px' }, field('類別', sc), whoF, field('期限', du)),
    h('label', { class: 'row' }, dn, '已完成')), [
    { label: '刪除', cls: 'danger', fn: () => { T.del('todo', x.id); toast('已刪除待辦'); } },
    { label: '取消' },
    { label: '儲存', cls: 'pri', fn: () => {
      const text = t.value.trim(); if (!text) { t.focus(); return false; }
      const d = { text, scope: sc.value, who: sc.value === 'p' ? '' : who.value, due: du.value || '', done: dn.checked };
      if (sc.value === 'p') d.owner = T.me;
      T.update('todo', x.id, d);
    } }]);
}

/* ======================= 行李 ======================= */
const PACK_CATS = ['證件及金錢', '衣物', '電子產品', '盥洗及個人', '藥物', '其他'];
/* one icon + colour per packing category (custom categories get a tag icon) */
const PACK_CI = { '證件及金錢': ['idcard', 'amber'], '衣物': ['shirt', 'rasp'], '電子產品': ['plug', 'indigo'], '盥洗及個人': ['drop', 'cyan'], '藥物': ['pill', 'red'], '其他': ['box', 'gray'] };
const packCi = c => PACK_CI[c] || ['tag', 'gray'];
/* category picker: a compact icon button with the native select laid over it (keyboard and screen readers use the select) */
function catPicker(cur, cats) {
  const NEW = '__new';
  const list = Array.from(new Set(cats.concat(cur ? [cur] : []).concat(['其他'])));
  const s = sel(list.map(c => [c, c]).concat([[NEW, '＋ 新類別…']]), cur || list[0], { 'aria-label': '類別', title: '類別', class: 'catsel' });
  const face = h('span', { class: 'catface', 'aria-hidden': 'true' });
  const nw = h('input', { class: 'in', placeholder: '新類別名稱', maxlength: 30, 'aria-label': '新類別名稱', style: 'display:none;flex:1 1 130px' });
  const draw = () => { const k = s.value === NEW ? ['plus', 'gray'] : packCi(s.value); face.className = 'catface c-' + k[1]; face.replaceChildren(ic(k[0], 18), ic('chevd', 14)); };
  s.addEventListener('change', () => { nw.style.display = s.value === NEW ? '' : 'none'; if (s.value === NEW) nw.focus(); draw(); });
  draw();
  return { el: h('span', { class: 'row catpick' }, h('span', { class: 'catbtn' }, face, s), nw), get value() { return s.value === NEW ? (nw.value.trim() || '其他') : s.value; } };
}
PAGES.packing = page => {
  const st = UI.packing = UI.packing || { tab: 'g' };
  const all = T.all('pack');
  /* shared lists I belong to (others arrive hidden: progress only) */
  const lists = T.all('plist').filter(l => !l.hidden).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const G = all.filter(x => x.scope !== 'p' && x.scope !== 's'), P = all.filter(isMine);
  const S = id => all.filter(x => x.scope === 's' && x.list === id && !x.hidden);
  let list = null;
  if (String(st.tab).startsWith('s:')) { list = lists.find(l => 's:' + l.id === st.tab) || null; if (!list) st.tab = 'p'; }
  const isG = st.tab === 'g';
  const cur = isG ? G : list ? S(list.id) : P, done = cur.filter(x => x.done).length;
  const usedCats = Array.from(new Set((isG ? P : cur).map(x => x.cat || '其他')));
  const cats = Array.from(new Set(PACK_CATS.filter(c => usedCats.includes(c)).concat(usedCats).concat(PACK_CATS)));
  const qtyEl = x => x.qty && String(x.qty).trim() !== '1' ? h('span', { class: 'qx' }, h('span', { class: 'sr' }, '數量 '), '×' + x.qty) : null;

  let addRow = null;
  if (T.canEdit) {
    const n = h('input', { class: 'in grow', id: 'pk-name', placeholder: isG ? '新增全團物品' : list ? '新增到「' + list.name + '」' : '新增個人物品', maxlength: 100, enterkeyhint: 'done' });
    const q = h('input', { class: 'in qty', value: '1', maxlength: 10, inputmode: 'numeric', 'aria-label': '數量', title: '數量' });
    const cp = isG ? null : catPicker(st.lastCat || usedCats[0] || '證件及金錢', cats);
    addRow = h('form', { class: 'addbar', onsubmit: e => {
      e.preventDefault();
      const name = n.value.trim(); if (!name) { n.focus(); return; }
      const qty = q.value.trim() || '1';
      if (isG) T.set('pack', uid(), { name, qty, scope: 'g', who: '', cat: '', done: false, note: '' });
      else {
        st.lastCat = cp.value;
        if (list) T.set('pack', uid(), { name, qty, scope: 's', list: list.id, members: list.members, who: '', cat: cp.value, done: false, note: '' });
        else T.set('pack', uid(), { name, qty, scope: 'p', owner: T.me, who: '', cat: cp.value, done: false, note: '' });
      }
      setTimeout(() => { const x = $('#pk-name'); if (x) x.focus(); }, 0);
    } }, h('label', { class: 'sr', for: 'pk-name' }, '新增物品'), n, q, cp ? cp.el : null,
      h('button', { type: 'submit', class: 'btn pri icon big', 'aria-label': '新增', title: '新增' }, ic('plus', 22)));
  }

  const row = (x, withWho) => {
    const can = canTouch(x), edit = () => editPack(x, cats);
    return h('li', { class: 'prow' },
      h('input', { type: 'checkbox', class: 'cb', checked: !!x.done, disabled: !can, 'aria-label': x.name, onchange: () => T.update('pack', x.id, { done: !x.done }) }),
      h('span', { class: 'grow', style: 'min-width:0' }, can ? h('button', { type: 'button', class: 'txt' + (x.done ? ' done-text' : ''), onclick: edit }, x.name) : h('span', { class: x.done ? 'done-text' : '' }, x.name),
        x.note ? h('span', { class: 'tiny muted', style: 'display:block' }, x.note) : null,
        list && x._by && x._by !== T.me ? h('span', { class: 'tiny muted', style: 'display:block' }, x._by + ' 加入') : null),
      qtyEl(x),
      withWho ? h('span', { class: 'whocol' }, x.who ? h('span', { class: 'whoav' }, avatar(x.who, 28), h('span', { class: 'sr' }, '負責攜帶：' + x.who))
        : can && !x.done ? h('button', { type: 'button', class: 'claim', 'aria-label': '由我攜帶「' + x.name + '」', title: '由我攜帶', onclick: () => T.update('pack', x.id, { who: T.me }) }, ic('hand', 15), '認領')
        : h('span', { class: 'muted small' }, x.done ? '' : '未有人認領')) : null,
      can ? moreBtn('編輯「' + x.name + '」', edit) : h('span', { class: 'morepad' }));
  };
  let body;
  if (isG) {
    const items = G.slice().sort((a, b) => (a.done - b.done) || String(a.name).localeCompare(String(b.name)));
    body = items.length ? h('section', { class: 'card plist' }, h('h2', { class: 'sr' }, '全團物品'), h('ul', { class: 'list' }, items.map(x => row(x, true))))
      : emptyBox('未有全團物品。全團物品是大家共用的東西，例如急救包、車用充電器，由一人認領攜帶。');
  } else {
    const byCat = {};
    for (const x of cur) (byCat[x.cat || '其他'] = byCat[x.cat || '其他'] || []).push(x);
    const order = cats.filter(c => byCat[c]);
    body = order.length ? h('section', { class: 'pgrid' }, order.map(c => {
      const items = byCat[c].sort((a, b) => (a.done - b.done) || String(a.name).localeCompare(String(b.name)));
      const k = packCi(c), d = items.filter(x => x.done).length;
      return h('div', { class: 'card pcat c-' + k[1] },
        h('div', { class: 'row pch' }, tile(k[0], k[1], 30), h('h2', { class: 'grow' }, c), h('span', { class: 'pcn', role: 'img', 'aria-label': '已準備 ' + d + ' / ' + items.length }, d + '/' + items.length)),
        h('ul', { class: 'list' }, items.map(x => row(x, false))));
    })) : emptyBox(list ? '「' + list.name + '」未有物品。成員加入的物品，清單內每位成員都會看到，任何一人都可以剔選。'
      : '你未有個人行李項目。可在上方新增，或從範本加入常用物品。個人物品只有你看到內容。');
  }

  /* list chips: 全團 / 個人 / my shared lists / ＋ */
  const tab = (k, name, sec, label, n) => h('button', { type: 'button', class: 'chip ftab', role: 'tab', 'aria-selected': st.tab === k ? 'true' : 'false', onclick: () => { st.tab = k; App.render(); } },
    h('span', { class: 'tagic c-' + sec }, ic(name, 16)), label, h('b', { class: 'cnt' }, ' ' + n));
  const tabs = hscroll(h('div', { class: 'listtabs', role: 'tablist', 'aria-label': '行李清單' },
    tab('g', 'users', 'overview', '全團', G.length), tab('p', 'user', 'checklist', '個人', P.length), lists.map(l => tab('s:' + l.id, 'heart', 'packing', l.name, S(l.id).length)),
    T.canEdit ? h('button', { type: 'button', class: 'chip add', 'aria-label': '新增共享清單', title: '新增共享清單', onclick: () => editList(null) }, ic('plus', 18)) : null), '清單');
  const sub = isG ? h('span', { class: 'row psub' }, ic('users', 14), '大家共用，一人認領攜帶')
    : list ? h('span', { class: 'row psub' }, lockIc('只有清單成員看到', 14), avStack(list.members || [], 22), h('span', { class: 'sr' }, '成員：' + (list.members || []).join('、')))
    : h('span', { class: 'row psub' }, lockIc('只有你看到內容', 14), '只有你看到');
  add(page, [
    pageHead('行李', '「全團」是大家共用的物品，由一人認領攜帶；「個人」只有你看到；「共享清單」只有清單成員看到，適合與家人或伴侶一起執行李。', tabs),
    readOnlyNote(),
    h('div', { class: 'card packbar' },
      h('div', { class: 'row phead2' }, h('span', { role: 'img', 'aria-label': '已準備 ' + done + ' / ' + cur.length }, ring(cur.length ? done / cur.length : 0, '#B3306B', 46, done + '/' + cur.length, 5)),
        h('div', { class: 'grow', style: 'min-width:0' }, h('b', { class: 'ell', style: 'display:block;font-size:15px' }, isG ? '全團物品' : list ? list.name : '我的個人物品'), sub),
        !T.canEdit ? null : list ? h('button', { type: 'button', class: 'btn ghost icon big', 'aria-label': '共享清單設定', title: '共享清單設定', onclick: () => editList(list) }, ic('pen', 18))
          : h('button', { type: 'button', class: 'btn icon big tplic', 'aria-label': '從範本加入', title: '從範本加入', onclick: packTemplateModal }, ic('sparkle', 19))),
      addRow),
    body,
    othersRings('pack', '其他成員的個人行李', '#B3306B')
  ]);
};
/* create / edit a shared list: name + members (me always included) */
function editList(l) {
  const isNew = !l;
  const nm = h('input', { class: 'in', id: 'sl-name', value: (l && l.name) || '', maxlength: 40, placeholder: '例如：家庭、我和伴侶' });
  const people = T.people();
  const mem = (l && l.members) || [T.me];
  const boxes = people.concat(mem.filter(n => !people.includes(n))).map(n => [n, h('input', { type: 'checkbox', checked: n === T.me || mem.includes(n), disabled: n === T.me, 'aria-label': n })]);
  const items = l ? T.all('pack').filter(x => x.scope === 's' && x.list === l.id && !x.hidden) : [];
  modal(isNew ? '建立共享清單' : '共享清單設定', h('div', { class: 'col' }, field('清單名稱', nm),
    h('div', { class: 'f' }, h('span', null, '成員'), h('div', { class: 'col', style: 'gap:0' }, boxes.map(([n, cb]) =>
      h('label', { class: 'row mrow' }, cb, avatar(n, 26), h('span', { class: 'grow' }, n, n === T.me ? h('span', { class: 'muted small' }, '（你）') : null))))),
    h('p', { class: 'tiny muted' }, '只有成員看到清單內容，任何成員都可以新增及剔選物品；其他人只會看到完成進度。')),
  (isNew ? [] : [{ label: '刪除清單', cls: 'danger', fn: () => confirmBox('刪除共享清單', '刪除「' + l.name + '」及其中 ' + items.length + ' 件物品？', '刪除', () => {
    for (const x of items) T.del('pack', x.id);
    T.del('plist', l.id); UI.packing.tab = 'p'; toast('已刪除共享清單');
  }, true) }]).concat([{ label: '取消' }, { label: isNew ? '建立' : '儲存', cls: 'pri', fn: () => {
    const name = nm.value.trim(); if (!name) { nm.focus(); return false; }
    const members = boxes.filter(([, cb]) => cb.checked).map(([n]) => n);
    if (members.length < 2) { toast('請最少揀選一位其他成員', 'err'); return false; }
    if (isNew) { const id = uid(); T.set('plist', id, { name, members }); UI.packing = Object.assign(UI.packing || {}, { tab: 's:' + id }); App.render(); return; }
    if (JSON.stringify(members) !== JSON.stringify(l.members || [])) for (const x of items) T.update('pack', x.id, { members });
    T.update('plist', l.id, { name, members });
  } }]), true);
}
function packTemplateModal() {
  const keys = Object.keys(TEMPLATES);
  const s = sel(keys.map(k => [k, TEMPLATES[k].label + '：' + TEMPLATES[k].desc]), UI.tpl || keys[0]);
  modal('從範本加入', h('div', { class: 'col' }, field('範本', s), h('p', { class: 'small muted' }, '範本包括全團物品及你的個人物品；已有的項目會自動略過。')), [
    { label: '取消' },
    { label: '加入', cls: 'pri', fn: () => { UI.tpl = s.value; const n = applyTemplate(s.value, 'pack'); toast(n ? '已加入 ' + n + ' 個項目' : '範本中的項目已全部存在，沒有新增項目'); } }]);
}
function editPack(x, cats) {
  const n = h('input', { class: 'in', value: x.name, maxlength: 100 });
  const q = h('input', { class: 'in', value: x.qty || '1', maxlength: 10 });
  const note = h('input', { class: 'in', value: x.note || '', maxlength: 200, placeholder: '例如：冰島使用歐洲 F 型插座' });
  const dn = h('input', { type: 'checkbox', checked: !!x.done });
  const isP = x.scope === 'p' || x.scope === 's';
  const people = T.people();
  const who = sel([['', '未有人認領']].concat(people.map(p => [p, p])).concat(x.who && !people.includes(x.who) ? [[x.who, x.who]] : []), x.who || '');
  const cp = isP ? catPicker(x.cat || '其他', cats) : null;
  modal('編輯物品', h('div', { class: 'col' }, field('物品', n), h('div', { class: 'grid', style: '--min:140px' }, field('數量', q), isP ? field('類別', cp.el) : field('負責攜帶', who)),
    field('備註', note), h('label', { class: 'row' }, dn, '已準備')), [
    { label: '刪除', cls: 'danger', fn: () => { T.del('pack', x.id); toast('已刪除物品'); } },
    { label: '取消' },
    { label: '儲存', cls: 'pri', fn: () => {
      const name = n.value.trim(); if (!name) { n.focus(); return false; }
      const d = { name, qty: q.value.trim() || '1', note: note.value.trim(), done: dn.checked };
      if (isP) d.cat = cp.value; else d.who = who.value;
      T.update('pack', x.id, d);
    } }]);
}

/* ======================= 預算與分帳 ======================= */
const round2 = v => Math.round((Number(v) || 0) * 100) / 100;
const sym = c => (CCY[c] || [0, c + ' '])[1];
const baseOf = e => Number.isFinite(Number(e.base)) && e.base !== '' && e.base != null ? Number(e.base) : round2((Number(e.amt) || 0) * (Number(e.rate) || 0));
const splitOf = e => e.split === 'self' || e.split === 'settle' ? e.split : 'all';
function rateTxt(v) {
  const a = Math.abs(v);
  return a >= 1000 ? Math.round(v).toLocaleString('en-US') : a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : a >= 1 ? v.toFixed(2) : String(Number(v.toPrecision(3)));
}
const EXP_CATS = ['住宿', '交通', '租車及油費', '餐飲', '活動及門票', '購物', '其他'];
/* exchange rates: cached copy right away, today's rates once per page load */
const FXS = { fx: undefined, req: false };
function fxGet() {
  if (FXS.fx === undefined) { const c = LS.get('tfr.fx'); FXS.fx = c && c.rates ? Object.assign({}, c, c.day === D.today() ? {} : { stale: true }) : null; }
  if (!FXS.req) {
    FXS.req = true;
    FX.load().then(v => { FXS.fx = v || FXS.fx || null; if (App.route.trip && ['budget', 'overview', 'info'].includes(App.route.name)) App.changed(true); });
  }
  return FXS.fx;
}
/* 今日匯率 (總覽, 資訊): one unit of the member's display currency (else the settle currency) in the trip's local currency.
   conv = add a two-way converter. null when both currencies are the same. */
function rateCard(conv) {
  const m = T.meta(), cur = m.cur || 'HKD', loc = tripLccy(m), fx = fxGet();
  const want = LS.get('tfr.dccy.' + T.id, cur);
  const home = FX.rate(fx, cur, want) ? want : cur;
  if (!CCY[home] || !CCY[loc] || home === loc) return null;
  const r = FX.rate(fx, home, loc);
  const num = v => Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : v.toFixed(2);
  const card = h('section', { class: 'card ratec' + (conv ? ' conv' : ''), 'aria-label': '今日匯率' });
  const when = fx ? (D.valid(fx.date) ? D.md(fx.date) : fx.date || '') : '';
  const kick = h('div', { class: 'rk' }, fx && fx.stale ? '上次取得的匯率' : '今日匯率', when ? h('span', null, '・' + when + (conv && fx && /央行/.test(fx.src || '') ? '・歐洲央行' : '')) : null);
  if (!r) {
    card.append(tile('swap', 'budget', 40), h('div', { class: 'grow' }, h('div', { class: 'rk' }, '今日匯率'), h('p', { class: 'small muted', style: 'margin:2px 0 0' }, '未能取得匯率（可能已離線）。')),
      h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': '重新取得匯率', title: '重新取得匯率', onclick: () => { FXS.req = false; App.render(); } }, ic('refresh', 17)));
    return card;
  }
  /* home unit: 1 (or 10/100… when one unit is worth very little); reverse line in a round local amount */
  const hu = r < 0.1 ? Math.pow(10, Math.ceil(-Math.log10(r))) : 1;
  const lu = r >= 10 ? Math.pow(10, Math.ceil(Math.log10(r)) + 1) : Math.pow(10, Math.max(0, Math.ceil(Math.log10(r))));
  const main = sym(home) + hu.toLocaleString('en-US') + ' = ' + sym(loc) + num(r * hu);
  const back = sym(loc) + lu.toLocaleString('en-US') + ' ≈ ' + sym(home) + num(lu / r);
  const stale = fx.stale ? h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': '匯率未能更新，重新取得', title: '匯率未能更新，重新取得', onclick: () => { FXS.req = false; App.render(); } }, ic('refresh', 17)) : null;
  if (!conv) {
    card.append(tile('swap', 'budget', 40), h('div', { class: 'grow', style: 'min-width:0' }, kick, h('div', { class: 'rv' }, main)),
      stale || h('div', { class: 'rr' }, sym(loc) + lu.toLocaleString('en-US'), h('br'), h('b', null, '≈ ' + sym(home) + num(lu / r))));
    return card;
  }
  const st = UI.rate = UI.rate || { a: 50 };
  const parse = v => Number(String(v).replace(/[^0-9.]/g, ''));
  const fmt = (v, c) => v ? (NODEC.has(c) || v >= 1000 ? Math.round(v).toLocaleString('en-US') : String(Math.round(v * 100) / 100)) : '';
  const box = (c, lab) => { const i = h('input', { class: 'num', inputmode: 'decimal', autocomplete: 'off', 'aria-label': lab }); return [h('label', { class: 'in rin' }, h('b', null, sym(c).trim()), i), i]; };
  const [bA, iA] = box(home, CCY[home][0] + '金額'), [bB, iB] = box(loc, CCY[loc][0] + '金額');
  iA.value = fmt(st.a, home); iB.value = fmt(st.a * r, loc);
  iA.addEventListener('input', () => { st.a = parse(iA.value); iB.value = fmt(st.a * r, loc); });
  iB.addEventListener('input', () => { st.a = parse(iB.value) / r; iA.value = fmt(st.a, home); });
  card.append(h('div', { class: 'row', style: 'gap:10px;align-items:center' }, tile('swap', 'budget', 40),
    h('div', { class: 'grow', style: 'min-width:0' }, kick, h('div', { class: 'rv' }, main), h('div', { class: 'rs' }, back)), stale),
    h('div', { class: 'row rconv' }, bA, h('span', { class: 'muted', 'aria-hidden': 'true', style: 'display:inline-flex' }, ic('swap', 18)), bB),
    h('p', { class: 'small muted', style: 'margin:6px 0 0' }, '輸入任何一邊，另一邊即時換算'));
  return card;
}
function expCats() {
  const b = (T.meta().budget || {}).cats || {};
  return Array.from(new Set(Object.keys(b).concat(T.all('exp').filter(e => splitOf(e) !== 'settle').map(e => e.cat).filter(Boolean)).concat(EXP_CATS)));
}
/* balances: paid (shared spending), net (+ = should receive), suggested transfers (greedy, fewest transfers) */
function settleCalc(exps, people) {
  const names = Array.from(new Set(people.concat(exps.filter(e => splitOf(e) !== 'self').flatMap(e => [e.payer, e.to]).filter(Boolean))));
  const paid = {}, net = {};
  names.forEach(p => { paid[p] = 0; net[p] = 0; });
  let total = 0;
  for (const e of exps) {
    const b = baseOf(e), s = splitOf(e);
    if (e.later) continue;                                   // 到場付: not paid yet
    if (s === 'all' && e.payer) { paid[e.payer] += b; net[e.payer] += b; total += b; }
    else if (s === 'settle' && e.payer && e.to) { net[e.payer] += b; net[e.to] -= b; }
  }
  const share = names.length ? total / names.length : 0;
  names.forEach(p => { net[p] -= share; });
  const cr = names.filter(p => net[p] >= 0.01).map(p => ({ n: p, v: net[p] }));
  const db = names.filter(p => net[p] <= -0.01).map(p => ({ n: p, v: -net[p] }));
  const out = [];
  for (let k = 0; k < 200; k++) {
    cr.sort((a, b) => b.v - a.v); db.sort((a, b) => b.v - a.v);
    if (!cr.length || !db.length || cr[0].v < 0.01 || db[0].v < 0.01) break;
    const x = Math.min(cr[0].v, db[0].v);
    out.push({ from: db[0].n, to: cr[0].n, amt: round2(x) });
    cr[0].v -= x; db[0].v -= x;
    if (cr[0].v < 0.01) cr.shift();
    if (db[0].v < 0.01) db.shift();
  }
  return { names, paid, net, share, total, transfers: out };
}

/* one icon + colour per expense category (custom categories get a tag icon) */
const EXP_CI = { '住宿': ['bed', 'orange'], '交通': ['car', 'teal'], '租車及油費': ['fuel', 'teal'], '餐飲': ['fork', 'rasp'], '活動及門票': ['ticket', 'violet'], '購物': ['bag', 'indigo'], '其他': ['box', 'gray'], '結算': ['swap', 'gray'] };
const expCi = c => EXP_CI[c] || ['tag', 'gray'];
PAGES.budget = page => {
  const st = UI.budget = UI.budget || { tab: 'l', more: false };
  const m = T.meta(), cur = m.cur || 'HKD', people = T.people(), n = Math.max(1, people.length);
  const fx = fxGet();
  const exps = T.all('exp').sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b._at || '').localeCompare(String(a._at || '')));
  const want = LS.get('tfr.dccy.' + T.id, cur);
  const dr0 = FX.rate(fx, cur, want), dr = dr0 || 1, dc = dr0 ? want : cur;
  const f = (v, exact) => money(v * dr, dc, exact);
  const used = Array.from(new Set(exps.map(e => e.ccy).filter(c => c && CCY[c])));

  /* display currency: one picker (native select laid over a compact button) */
  const opts = Array.from(new Set([cur, 'CAD', 'HKD', 'ISK', 'EUR', 'USD'].concat(used))).filter(c => CCY[c]);
  const csel = h('select', { 'aria-label': '顯示貨幣', title: '顯示貨幣', onchange: e => { LS.set('tfr.dccy.' + T.id, e.target.value); App.render(); } },
    opts.map(c => h('option', { value: c, selected: c === dc, disabled: c !== cur && !FX.rate(fx, cur, c) }, c + ' ' + CCY[c][0] + (c === cur ? '（結算貨幣）' : ''))));
  const dsel = h('span', { class: 'ccypick' }, h('span', { class: 'btn big ccyface', 'aria-hidden': 'true' }, ic('swap', 17), h('b', null, dc), ic('chevd', 15)), csel);

  /* today's rates */
  const rel = Array.from(new Set([cur].concat(used, ['CAD', 'EUR']))).filter(c => c !== dc).slice(0, 4);
  const pairs = rel.map(c => { const r = FX.rate(fx, c, dc); if (!r) return null; return r >= 0.1 ? sym(c) + '1 = ' + sym(dc) + rateTxt(r) : sym(dc) + '1 = ' + sym(c) + rateTxt(1 / r); }).filter(Boolean);
  const fxInfo = fx ? infoBtn('今日匯率・來源：' + fx.src + '・' + fx.date + (fx.stale ? '・未能更新，使用上次取得的匯率' : '・每日更新一次') + '。支出以原幣記錄，按當日匯率換算為結算貨幣（' + CCY[cur][0] + ' ' + cur + '）；每位成員可選擇自己的顯示貨幣。', '匯率說明') : null;
  const rateBar = h('div', { class: 'card ratebar' },
    h('span', { class: 'tagic c-budget', role: 'img', 'aria-label': '今日匯率', title: '今日匯率' }, ic('swap', 18)),
    fx ? pairs.map((p, i) => h('span', { class: 'nowrap' + (i ? '' : ' b') }, p)) : h('span', { class: 'err' }, '未能取得匯率（可能已離線），金額暫以結算貨幣 ' + cur + ' 顯示。'),
    fx && fx.stale ? h('span', { class: 'tagic c-red', role: 'img', 'aria-label': '匯率未能更新', title: '匯率未能更新' }, ic('alert', 16)) : null,
    h('span', { class: 'grow' }),
    (!fx || fx.stale) ? h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': '重新取得匯率', title: '重新取得匯率', onclick: () => { FXS.req = false; App.render(); } }, ic('refresh', 17)) : null,
    fxInfo, fxInfo ? fxInfo._tip : null);

  /* totals */
  const bud = m.budget || {}, total = Number(bud.total) || 0;
  const shared = exps.filter(e => splitOf(e) === 'all'), personal = exps.filter(e => splitOf(e) === 'self');
  const spent = shared.reduce((a, e) => a + baseOf(e), 0), pers = personal.reduce((a, e) => a + baseOf(e), 0);
  const later = exps.filter(e => e.later && splitOf(e) === 'all').reduce((a, e) => a + baseOf(e), 0);
  const left = total - spent;
  const stat = (lead, v, k, cls, act, note) => h('div', { class: 'card stat' }, lead, h('div', { class: 'sv' }, h('span', { class: 'v' + (cls ? ' ' + cls : '') }, v), h('span', { class: 'k' }, k), note ? h('span', { class: 's' }, note) : null), act || null);
  const p = total ? pct(spent, total) : 0;
  const stats = h('div', { class: 'stats4' },
    stat(tile('target', 'budget', 40), total ? f(total) : '未設定', '總預算', '', T.canEdit ? penBtn('修改總預算', editBudget) : null),
    stat(total ? h('span', { role: 'img', 'aria-label': '佔預算 ' + p + '%' }, ring(spent / total, p > 100 ? '#B42318' : '#9A6A00', 44, p + '%', 5)) : tile('wallet', 'budget', 40), f(spent), '已支出', '', null, later || pers ? [later ? h('span', { class: 'laterv' }, '含到場付 ' + f(later)) : null, later && pers ? '・' : null, pers ? '另有個人支出 ' + f(pers) : null] : null),
    stat(tile('pie', left < 0 ? 'red' : 'green', 40), total ? f(left) : '—', total && left < 0 ? '已超出預算' : '剩餘', total ? (left < 0 ? 'neg' : 'pos') : ''),
    stat(tile('users', 'members', 40), f(spent / n), '每人', '', null, n + ' 人平分'));

  /* by category */
  const bc = bud.cats || {};
  const catSpent = {};
  shared.forEach(e => { const c = e.cat || '其他'; catSpent[c] = (catSpent[c] || 0) + baseOf(e); });
  const catNames = Array.from(new Set(Object.keys(bc).concat(Object.keys(catSpent)))).sort((a, b) => (catSpent[b] || 0) - (catSpent[a] || 0));
  const maxS = Math.max(1, ...catNames.map(c => catSpent[c] || 0));
  const catCard = h('section', { class: 'card bcats' },
    h('div', { class: 'row', style: 'gap:10px' }, tile('grid', 'budget', 32), h('h2', { class: 'grow' }, '類別'), T.canEdit ? penBtn('設定類別預算', editBudget) : null),
    catNames.length ? catNames.map(c => {
      const s = catSpent[c] || 0, b = Number(bc[c]) || 0, k = expCi(c), over = b && s > b;
      const w = b ? Math.min(100, s / b * 100) : s / maxS * 100;
      return h('div', { class: 'bcat c-' + (over ? 'red' : k[1]) },
        h('div', { class: 'row', style: 'gap:10px' }, tile(k[0], k[1], 28), h('b', { class: 'grow ell' }, c), h('span', { class: 'bamt' }, h('b', null, f(s)), b ? h('span', { class: 'muted' }, ' / ' + f(b)) : null)),
        h('div', { class: 'cbar', role: 'img', 'aria-label': c + '：' + f(s) + (b ? '，預算 ' + f(b) + (over ? '，已超出' : '') : '') }, h('i', { style: 'width:' + (s > 0 ? Math.max(2, Math.round(w)) : 0) + '%' })));
    }) : h('p', { class: 'muted small' }, '新增全團支出或設定類別預算後，會在此按類別顯示。'));

  /* list / settle */
  const tabBtn = (v, name, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': st.tab === v ? 'true' : 'false', onclick: () => { st.tab = v; App.render(); } }, ic(name, 17), label);
  const tabs = h('div', { class: 'seg bseg', role: 'tablist', 'aria-label': '檢視' }, tabBtn('l', 'receipt', '明細'), tabBtn('s', 'scale', '結算'));
  let body;
  const LIMIT = 10;
  if (st.tab === 'l') {
    const rows = st.more ? exps : exps.slice(0, LIMIT);
    body = exps.length ? [h('ul', { class: 'list exps' }, rows.map(e => {
        const s = splitOf(e), b = baseOf(e), k = expCi(s === 'settle' ? '結算' : e.cat || '其他');
        const edit = () => s === 'settle' ? delSettle(e) : editExp(e);
        const split = s === 'all' ? h('span', { class: 'row xs' }, ic('users', 14), n, h('span', { class: 'sr' }, ' 人平分'))
          : s === 'self' ? h('span', { class: 'row xs' }, ic('user', 14), '個人') : null;
        return h('li', { class: 'exprow' + (s === 'settle' ? ' settle' : '') },
          tile(k[0], k[1], 36, s === 'settle' ? '結算' : e.cat || '其他'),
          h('div', { class: 'grow', style: 'min-width:0' },
            T.canEdit ? h('button', { type: 'button', class: 'txt ell eit', onclick: edit }, e.item || '（未命名）') : h('b', { class: 'ell eit' }, e.item || '（未命名）'),
            h('div', { class: 'row esub' }, h('span', null, D.valid(e.date) ? D.short(e.date) : '—'),
              s === 'settle' ? h('span', { class: 'row xs' }, avatar(e.payer, 20), ic('chevr', 13), avatar(e.to, 20), h('span', { class: 'sr' }, e.payer + ' 付給 ' + e.to))
                : h('span', { class: 'row xs' }, avatar(e.payer || '?', 20), h('span', { class: 'sr' }, '付款：' + (e.payer || '—'))), split,
              e.book ? h('span', { class: 'tag c-booking etag' }, ic('ticket', 11), '預訂') : null, e.later ? h('span', { class: 'tag c-amber etag' }, '到場付') : null)),
          h('div', { class: 'eamt' }, h('b', { class: 'it' }, f(b, true)), e.ccy && e.ccy !== dc ? h('span', { class: 'muted' }, money(e.amt, e.ccy, true)) : null),
          e.rcpt && e.rcpt.id ? h('button', { type: 'button', class: 'rcmini', 'aria-label': '查看「' + (e.item || '') + '」收據相', title: '查看收據相', onclick: () => viewExpRcpt(e) },
            e.rcpt.thumb ? h('img', { src: e.rcpt.thumb, alt: '' }) : icon(I_IMG, 18)) : h('span', { class: 'rcpad' }),
          T.canEdit ? h('span', { class: 'deskonly' }, moreBtn('編輯「' + (e.item || '') + '」', edit)) : null);
      })),
      exps.length > LIMIT ? h('button', { type: 'button', class: 'btn sm', style: 'align-self:center', onclick: () => { st.more = !st.more; App.render(); } }, st.more ? '只顯示最近 ' + LIMIT + ' 筆' : '顯示全部 ' + exps.length + ' 筆') : null]
      : h('p', { class: 'empty' }, '未有支出記錄。' + (T.canEdit ? '按「＋ 新增支出」開始記錄，可用任何貨幣輸入。' : ''));
  } else {
    const sc = settleCalc(exps, people);
    body = h('div', { class: 'col', style: 'gap:12px' },
      h('p', { class: 'small muted' }, '只計算「全團」支出，由 ' + sc.names.length + ' 人平分（每人 ' + f(sc.share, true) + '）；個人支出' + (later ? '及未付款的「到場付」預訂' : '') + '不計算在內。'),
      h('div', { class: 'grid', style: '--min:130px;gap:8px' }, sc.names.map(p => {
        const v = sc.net[p];
        return h('div', { class: 'bal' }, h('div', { class: 'row', style: 'gap:6px' }, avatar(p, 24), h('b', { class: 'ell' }, p)),
          h('div', { class: 'tiny muted' }, '已付 ' + f(sc.paid[p])),
          h('div', { class: 'b ' + (Math.abs(v) < 0.01 ? 'muted' : v > 0 ? 'pos' : 'owe') }, Math.abs(v) < 0.01 ? [ic('checkc', 15), ' 已結清'] : (v > 0 ? '應收 ' : '應付 ') + f(Math.abs(v), true)));
      })),
      h('h3', { class: 'row', style: 'gap:6px' }, ic('swap', 17), '建議轉賬（最少次數）'),
      sc.transfers.length ? sc.transfers.map(t => h('div', { class: 'xfer' },
        h('span', { class: 'xwho' }, avatar(t.from, 24), h('b', null, t.from), h('span', { role: 'img', 'aria-label': '付款予', class: 'muted' }, icon('M5 12h14M13 6l6 6-6 6', 18)), avatar(t.to, 24), h('b', null, t.to)),
        h('span', { class: 'xamt' }, h('b', { class: 'nowrap' }, f(t.amt, true)), dc !== cur ? h('span', { class: 'tiny muted nowrap' }, '（' + money(t.amt, cur, true) + '）') : null,
        T.canEdit ? h('button', { type: 'button', class: 'btn sm', onclick: () => confirmBox('標示已付', t.from + ' 已付給 ' + t.to + ' ' + money(t.amt, cur, true) + '？此結算記錄會加入支出明細，但不計入支出總額。', '確認已付', () => {
          T.set('exp', uid(), { date: D.today(), item: t.from + ' 付給 ' + t.to, cat: '結算', payer: t.from, to: t.to, amt: t.amt, ccy: cur, rate: 1, base: t.amt, split: 'settle' });
          toast('已記錄結算');
        }) }, ic('check', 15), '標示已付') : null)))
        : h('p', { class: 'muted' }, sc.total ? '所有人已結清，毋須轉賬。' : '未有全團支出。'));
  }

  add(page, [
    pageHead('預算', '支出以原幣記錄，按當日匯率換算為結算貨幣（' + CCY[cur][0] + ' ' + cur + '）；每位成員可選擇自己的顯示貨幣（只影響自己看到的金額）。',
      dsel, T.canEdit ? h('button', { type: 'button', class: 'btn pri big addexp', onclick: () => editExp(null) }, ic('plus', 19), h('span', null, h('span', { class: 'dsk' }, '新增'), '支出')) : null),
    readOnlyNote(),
    rateBar,
    !dr0 && want !== cur ? h('p', { class: 'note' }, '未能取得 ' + want + ' 匯率，暫以結算貨幣 ' + cur + ' 顯示。') : null,
    stats,
    h('div', { class: 'split budsplit' },
      catCard,
      h('section', { class: 'card col explist' },
        h('div', { class: 'row between' }, tabs, st.tab === 'l' && exps.length ? h('span', { class: 'small b muted' }, exps.length + ' 筆' + (exps.length > LIMIT && !st.more ? '・顯示最近 ' + LIMIT + ' 筆' : '')) : null),
        st.tab === 'l' && exps.some(e => e.book) ? h('div', { class: 'row bktip' }, ic('ticket', 15), h('span', { class: 'grow' }, '帶「預訂」標記的支出由預訂頁記入；在任何一邊修改金額，兩邊都會更新。')) : null,
        body))
  ]);
};

function delSettle(e) {
  confirmBox('刪除結算記錄', '刪除「' + (e.item || '') + '」（' + money(e.amt, e.ccy, true) + '）？刪除後結算會重新計算。', '刪除', () => { T.del('exp', e.id); toast('已刪除'); }, true);
}
/* ---------- receipt photos (收據相片): one optional photo per expense ---------- */
const I_CAM = 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z';
const I_IMG = 'M4 5h16v14H4zM4 15l5-5 5 5 2-2 4 4M15.5 9.5h.01';
const I_TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
const I_UP = 'M12 16V4M7 9l5-5 5 5M4 20h16', I_DL = 'M12 4v12M7 11l5 5 5-5M4 20h16';
const I_X = 'M6 6l12 12M18 6L6 18', I_EXP = 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';
const I_PLUS = 'M12 5v14M5 12h14', I_MINUS = 'M5 12h14';
const ibtn = (d, label, fn, cls, size) => h('button', { type: 'button', class: 'btn ghost icon ' + (cls || ''), 'aria-label': label, title: label, onclick: fn }, icon(d, size || 19));
function pickPhoto(cb) {
  const inp = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
  inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.remove(); if (f) cb(f); });
  inp.addEventListener('cancel', () => inp.remove());
  document.body.append(inp); inp.click();
}
/* full-screen viewer: o = {title, sub: [text], url?, id?, thumb?, date?, onRemove?, what? (default 收據相)} */
function rcptView(o) {
  const prev = document.activeElement;
  let z = 1, url = o.url || '';
  const W = o.what || '收據相';
  const img = h('img', { alt: W + '：' + o.title, src: url || o.thumb || '', class: url ? '' : 'lo' });
  const stage = h('div', { class: 'rvstage', tabindex: '0', 'aria-label': W + '，可捲動查看' }, img);
  const msg = h('p', { class: 'rvmsg', role: 'status' });
  const fname = ((o.what ? W : '收據') + '-' + o.title + (o.date ? '-' + o.date : '')).replace(/[\\/:*?"<>|\s]+/g, '-') + '.jpg';
  const dl = h('a', { class: 'btn ghost icon rvb', 'aria-label': '下載相片', title: '下載相片', download: fname, 'aria-disabled': url ? 'false' : 'true', href: url || '#',
    onclick: ev => { if (!url) ev.preventDefault(); } }, icon(I_DL, 21));
  const zout = ibtn(I_MINUS, '縮小', () => zoom(-1), 'rvb'), zin = ibtn(I_PLUS, '放大', () => zoom(1), 'rvb');
  function zoom(d) { z = Math.max(1, Math.min(4, z + d)); img.style.width = z > 1 ? (z * 100) + '%' : ''; stage.classList.toggle('zoomed', z > 1); zout.disabled = z <= 1; zin.disabled = z >= 4; }
  const rm = o.onRemove ? ibtn(I_TRASH, '移除' + W, () => confirmBox('移除' + W, o.what ? '移除「' + o.title + '」？' : '移除「' + o.title + '」的收據相？支出記錄會保留。', '移除', () => { close(); o.onRemove(); }, true), 'rvb', 20) : null;
  const box = h('div', { class: 'rview', role: 'dialog', 'aria-modal': 'true', 'aria-label': W + '：' + o.title },
    h('header', { class: 'rvbar' }, ibtn(I_X, '關閉', () => close(), 'rvb', 21),
      h('div', { class: 'grow', style: 'min-width:0' }, h('b', { class: 'ell', style: 'display:block' }, o.title),
        h('span', { class: 'rvsub' }, (o.sub || []).filter(Boolean).map(t => h('span', null, t)))),
      dl, rm),
    stage, msg, h('div', { class: 'rvzoom' }, zout, zin));
  const esc = ev => { if (ev.key === 'Escape' && !document.querySelector('.rview ~ .modal-bg')) { ev.stopPropagation(); close(); } };
  function close() { box.remove(); document.removeEventListener('keydown', esc, true); if (prev && prev.focus) prev.focus(); }
  const load = () => {
    msg.textContent = '正在載入…'; msg.className = 'rvmsg';
    RCPT.url(o.id).then(u => { url = u; img.src = u; img.classList.remove('lo'); dl.href = u; dl.setAttribute('aria-disabled', 'false'); msg.textContent = ''; })
      .catch(x => { msg.className = 'rvmsg err'; msg.replaceChildren((x.offline ? '未能載入' + W + '（可能已離線）。' : errText(x)) + ' ', h('button', { type: 'button', class: 'btn sm', onclick: load }, '重試')); });
  };
  document.addEventListener('keydown', esc, true);
  document.body.append(box);
  zoom(0);
  if (!url && o.id) load();
  box.querySelector('button').focus();
}
function viewExpRcpt(e) {
  const m = T.meta(), cur = m.cur || 'HKD';
  rcptView({ title: e.item || '收據相', date: e.date, id: e.rcpt.id, thumb: e.rcpt.thumb,
    sub: [D.valid(e.date) ? D.short(e.date) : '', money(baseOf(e), cur, true), e.ccy && e.ccy !== cur ? money(e.amt, e.ccy, true) : ''],
    onRemove: T.canEdit ? () => { const id = e.rcpt.id; T.update('exp', e.id, { rcpt: null }); RCPT.del(id); toast('已移除收據相'); } : null });
}

/* expense category grid: one coloured icon button per category, plus 「新類別」 */
function expCatGrid(cur, cats) {
  let val = cur;
  const nw = h('input', { class: 'in', placeholder: '新類別名稱', maxlength: 30, 'aria-label': '新類別名稱', style: 'display:none' });
  const list = Array.from(new Set(cats.concat(cur ? [cur] : []))).filter(c => c !== '結算');
  const btns = list.map(c => { const k = expCi(c);
    return h('button', { type: 'button', class: 'ecat c-' + k[1], 'aria-pressed': c === val ? 'true' : 'false', onclick: () => { val = c; nw.style.display = 'none'; draw(); } }, ic(k[0], 19), h('span', null, c)); });
  const add = h('button', { type: 'button', class: 'ecat new c-gray', 'aria-pressed': 'false', onclick: () => { val = null; nw.style.display = ''; nw.focus(); draw(); } }, ic('plus', 19), h('span', null, '新類別'));
  const draw = () => { btns.forEach((b, i) => b.setAttribute('aria-pressed', list[i] === val ? 'true' : 'false')); add.setAttribute('aria-pressed', val === null ? 'true' : 'false'); };
  return { el: h('div', { class: 'col', style: 'gap:6px' }, h('div', { class: 'ecats', role: 'group', 'aria-label': '類別' }, btns, add), nw),
    get value() { return val === null ? (nw.value.trim() || '其他') : val; } };
}
/* 全團 / 個人 toggle for an expense */
function splitSeg(cur) {
  let val = cur;
  const mk = (v, name, label) => h('button', { type: 'button', 'aria-pressed': v === val ? 'true' : 'false', onclick: () => { val = v; b1.setAttribute('aria-pressed', val === 'all' ? 'true' : 'false'); b2.setAttribute('aria-pressed', val === 'self' ? 'true' : 'false'); } }, ic(name, 18), label);
  const b1 = mk('all', 'users', '全團平分'), b2 = mk('self', 'user', '個人（不分攤）');
  return { el: h('div', { class: 'seg splitseg', role: 'group', 'aria-label': '分攤' }, b1, b2), get value() { return val; } };
}
function editExp(e) {
  const m = T.meta(), cur = m.cur || 'HKD', isNew = !e;
  e = e || {};
  const err = h('p', { class: 'err small', role: 'alert' });
  const date = h('input', { class: 'in', type: 'date', value: e.date || D.today(), 'aria-label': '日期' });
  const item = h('input', { class: 'in', value: e.item || '', maxlength: 100, placeholder: '例如：Bónus 超市' });
  const cp = expCatGrid(e.cat || '餐飲', expCats());
  const people = T.people();
  const payer = sel(people.concat(e.payer && !people.includes(e.payer) ? [e.payer] : []).map(p => [p, p]), e.payer || T.me);
  const amt = h('input', { class: 'in big', type: 'number', inputmode: 'decimal', min: '0', step: '0.01', value: e.amt != null ? e.amt : '', placeholder: '0' });
  const ccy = h('select', { class: 'in' }, ccyOptions(e.ccy || LS.get('tfr.lccy.' + T.id, tripLccy(m))));
  const split = splitSeg(e.split === 'self' ? 'self' : 'all');
  const bk = e.book ? T.doc('book', e.book) : null;
  const laterC = h('input', { type: 'checkbox', role: 'switch', class: 'swi', 'aria-label': '到場才付款' }); laterC.checked = !!e.later;
  const fromBk = bk || e.later ? h('div', { class: 'col bkfrom' }, bk ? h('div', { class: 'row', style: 'gap:6px' }, ic('ticket', 15), h('span', { class: 'grow' }, '來自預訂「' + (bk.name || '') + '」'),
      h('a', { href: '#/t/' + T.id + '/booking', onclick: () => { UI.book = Object.assign(UI.book || {}, { sel: e.book, panel: null }); document.querySelectorAll('.modal-bg').forEach(x => x.remove()); } }, '查看預訂')) : null,
    h('label', { class: 'row', style: 'gap:10px' }, h('span', { class: 'grow' }, h('b', null, '到場付'), h('span', { class: 'small muted', style: 'display:block' }, '未付款，結算時不計算')), laterC)) : null;
  const prev = h('p', { class: 'small muted' });
  const manual = h('input', { class: 'in', type: 'number', inputmode: 'decimal', min: '0', step: 'any' });
  const manualF = field('', manual, '未能取得今日匯率（可能已離線或沒有此貨幣的匯率），請手動輸入。');
  let rate = null;
  const upd = () => {
    const c = ccy.value, a = parseFloat(amt.value) || 0;
    const keep = !isNew && c === e.ccy && Number(e.rate) > 0;
    rate = c === cur ? 1 : keep ? Number(e.rate) : FX.rate(fxGet(), c, cur);
    manualF.firstChild.textContent = '匯率：1 ' + c + ' = ? ' + cur;
    manualF.style.display = rate ? 'none' : '';
    prev.textContent = c === cur ? '' : rate ? '≈ ' + money(a * rate, cur, true) + '（1 ' + c + ' = ' + rateTxt(rate) + ' ' + cur + '，' + (keep ? '記錄時的匯率' : '今日匯率') + '）' : '';
  };
  amt.addEventListener('input', upd); ccy.addEventListener('change', upd); upd();

  /* receipt photo: uploaded only when 儲存 is pressed, so a cancelled form leaves nothing behind */
  const wide = !narrow();
  const ph = { old: e.rcpt && e.rcpt.id ? e.rcpt : null, neu: null, gone: false, busy: false };
  const curPh = () => ph.neu ? { thumb: ph.neu.thumb, url: ph.neu.url } : !ph.gone && ph.old ? { thumb: ph.old.thumb, id: ph.old.id } : null;
  const phMsg = h('p', { class: 'small err', role: 'alert' });
  const phBox = h('div', { class: wide ? 'rcside' : 'rcwrap' });
  const take = async f => {
    phMsg.className = 'small muted'; phMsg.textContent = '正在處理相片…';
    try {
      const p = await RCPT.shrink(f);
      if (ph.neu) URL.revokeObjectURL(ph.neu.url);
      ph.neu = p; phMsg.textContent = '';
    } catch (x) { phMsg.className = 'small err'; phMsg.textContent = x.message === 'too_large' ? '相片太大，未能處理，請選擇其他相片。' : '未能讀取這張相片，請改用 JPG 或 PNG 相片。'; }
    drawPh();
  };
  const pick = () => pickPhoto(take);
  const removePh = () => { if (ph.neu) { URL.revokeObjectURL(ph.neu.url); ph.neu = null; } ph.gone = true; phMsg.textContent = ''; drawPh(); };
  const view = () => { const c = curPh(); if (c) rcptView({ title: item.value.trim() || '收據相', date: date.value, url: c.url, id: c.id, thumb: c.thumb,
    sub: [D.valid(date.value) ? D.short(date.value) : '', parseFloat(amt.value) > 0 ? money(parseFloat(amt.value), ccy.value, true) : ''], onRemove: removePh }); };
  const drawPh = () => {
    const c = curPh(), off = !navigator.onLine;
    const label = h('span', { class: 'row b grow rclabel' }, icon(I_IMG, 17), '收據相');
    let kids;
    if (wide) kids = c
      ? [h('button', { type: 'button', class: 'rcbig', 'aria-label': '放大收據相', title: '放大收據相', onclick: view }, h('img', { src: c.url || c.thumb, alt: '' })),
        h('div', { class: 'row', style: 'gap:6px' }, label, ibtn(I_EXP, '放大', view), ibtn(I_UP, '換一張相', pick), ibtn(I_TRASH, '移除收據相', removePh))]
      : [h('div', { class: 'rcdrop' + (off ? ' off' : '') }, h('span', { class: 'rctile' }, icon(I_IMG, 28)), h('b', null, '拖放收據相'),
          h('button', { type: 'button', class: 'btn', disabled: off, onclick: pick }, icon(I_UP, 17), '選擇相片'),
          off ? h('small', { class: 'muted' }, '離線時不能加收據相；支出仍可儲存。') : null)];
    else kids = c
      ? [h('div', { class: 'rcrow' }, h('button', { type: 'button', class: 'rcthumb', 'aria-label': '放大收據相', title: '放大收據相', onclick: view }, h('img', { src: c.thumb || c.url, alt: '' })),
          label, ibtn(I_CAM, '換一張相', pick), ibtn(I_TRASH, '移除收據相', removePh))]
      : [h('button', { type: 'button', class: 'rcadd', disabled: off, onclick: pick }, h('span', { class: 'rctile sm' }, icon(I_CAM, 18)), '加收據相'),
        off ? h('small', { class: 'muted' }, '離線時不能加收據相；支出仍可儲存。') : null];
    phBox.replaceChildren(...kids.filter(Boolean), phMsg);
  };
  phBox.addEventListener('dragover', ev => { if (navigator.onLine && ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files')) { ev.preventDefault(); phBox.classList.add('over'); } });
  phBox.addEventListener('dragleave', ev => { if (!phBox.contains(ev.relatedTarget)) phBox.classList.remove('over'); });
  phBox.addEventListener('drop', ev => { ev.preventDefault(); phBox.classList.remove('over'); const f = ev.dataTransfer.files && ev.dataTransfer.files[0]; if (f) take(f); });
  drawPh();

  const form = h('div', { class: 'col' },
    field('項目', item),
    h('div', { class: 'grid', style: '--min:120px' }, field('金額', amt), field('貨幣', ccy)),
    prev, manualF,
    wide ? null : phBox,
    h('div', { class: 'grid', style: '--min:150px' }, field('日期', date), field('付款人', payer)),
    h('div', { class: 'f' }, h('span', null, '類別'), cp.el),
    h('div', { class: 'f' }, h('span', null, '分攤'), split.el),
    fromBk,
    err);
  const body = wide ? h('div', { class: 'rcgrid' }, phBox, form) : form;
  const dropPhoto = () => { if (ph.old) RCPT.del(ph.old.id); };
  modal(isNew ? '新增支出' : '編輯支出', body, [
    isNew ? null : { label: '刪除', cls: 'danger', fn: () => { T.del('exp', e.id); dropPhoto(); if (bk && bk.exp === e.id) T.update('book', e.book, { exp: null, pay: 'none' }); toast('已刪除支出'); } },
    { label: '取消' },
    { label: '儲存', cls: 'pri', fn: async () => {
      if (ph.busy) return false;
      err.textContent = '';
      const a = parseFloat(amt.value), c = ccy.value;
      if (!item.value.trim()) { err.textContent = '請輸入項目。'; item.focus(); return false; }
      if (!(a > 0)) { err.textContent = '請輸入金額。'; amt.focus(); return false; }
      if (!D.valid(date.value)) { err.textContent = '請選擇日期。'; return false; }
      upd();
      let r = rate;
      if (!r) { r = parseFloat(manual.value); if (!(r > 0)) { err.textContent = '請輸入匯率。'; manual.focus(); return false; } }
      r = Number(Number(r).toPrecision(8));
      let rc = ph.gone ? null : ph.old;
      if (ph.neu) {
        ph.busy = true; err.className = 'small muted'; err.textContent = '正在上載收據相…';
        let fail = null;
        try { rc = await RCPT.put(ph.neu); }
        catch (x) {
          fail = x;
          if (x.offline) { try { rc = await RCPT.putLocal(ph.neu); fail = null; } catch (y) { } }   // offline: kept on this device, uploaded when back online
        }
        if (fail) {
          ph.busy = false; err.className = 'err small';
          err.textContent = fail.offline ? '未能上載收據相（可能已離線）。請稍後再試，或先移除相片再儲存。' : fail.message === 'files_full' ? '此旅程的收據相已達上限，請先移除一些。' : errText(fail);
          return false;
        }
        ph.busy = false; err.className = 'err small'; err.textContent = '';
      }
      LS.set('tfr.lccy.' + T.id, c);
      const d = { date: date.value, item: item.value.trim(), cat: cp.value, payer: payer.value, amt: round2(a), ccy: c, rate: r, base: round2(round2(a) * r), split: split.value, rcpt: rc || null };
      if (fromBk) d.later = laterC.checked;
      if (isNew) T.set('exp', uid(), d); else T.update('exp', e.id, d);
      if (ph.old && (!rc || rc.id !== ph.old.id)) RCPT.del(ph.old.id);
      toast(isNew ? '已新增支出' : '已更新支出');
    } }].filter(Boolean));
  if (wide) body.closest('.modal').classList.add('wide');
}
function editBudget() {
  const m = T.meta(), cur = m.cur || 'HKD', b = m.budget || {}, bc = b.cats || {};
  const tot = h('input', { class: 'in', type: 'number', min: '0', step: '1', value: b.total || '', placeholder: '0' });
  const names = Array.from(new Set(Object.keys(bc).concat(T.all('exp').filter(e => splitOf(e) === 'all').map(e => e.cat || '其他'))));
  const rows = names.map(c => ({ c, el: h('input', { class: 'in', type: 'number', min: '0', step: '1', value: bc[c] || '', placeholder: '未設定', 'aria-label': c + ' 預算' }) }));
  const nn = h('input', { class: 'in', placeholder: '新類別，例如「油費」', maxlength: 30, 'aria-label': '新類別名稱' });
  const nv = h('input', { class: 'in', type: 'number', min: '0', step: '1', placeholder: '金額', 'aria-label': '新類別預算' });
  modal('編輯預算', h('div', { class: 'col' },
    field('總預算（' + CCY[cur][0] + ' ' + cur + '）', tot, '留空則以各類別預算的總和計算。'),
    h('h3', null, '類別預算'),
    rows.map(r => h('div', { class: 'row' }, h('span', { class: 'grow' }, r.c), h('span', { style: 'width:140px' }, r.el))),
    h('div', { class: 'row' }, h('span', { class: 'grow' }, nn), h('span', { style: 'width:140px' }, nv)),
    h('p', { class: 'small muted' }, '金額以結算貨幣 ' + cur + ' 計算；把金額清空可移除該類別的預算。')), [
    { label: '取消' },
    { label: '儲存', cls: 'pri', fn: () => {
      const cats = {};
      rows.forEach(r => { const v = parseFloat(r.el.value); if (v > 0) cats[r.c] = round2(v); });
      if (nn.value.trim() && parseFloat(nv.value) > 0) cats[nn.value.trim()] = round2(parseFloat(nv.value));
      let total = parseFloat(tot.value);
      if (!(total > 0)) total = Object.values(cats).reduce((a, v) => a + v, 0);
      T.update('meta', 'trip', { budget: { total: round2(total), cats } });
      toast('已更新預算');
    } }]);
}

/* ======================= 資訊 ======================= */
const INFO_CATS = ['預約確認', '交通', '住宿', '實用資訊', '文件', '緊急聯絡'];
/* icon, colour and short chip name per category */
const INFO_CI = { '預約確認': ['ticket', 'violet', '預約'], '交通': ['car', 'teal', '交通'], '住宿': ['bed', 'orange', '住宿'], '實用資訊': ['bulb', 'amber', '實用'], '文件': ['doc', 'indigo', '文件'], '緊急聯絡': ['phone', 'red', '緊急'] };
const infoCi = c => INFO_CI[c] || ['info', 'gray', c || '其他'];
/* emergency numbers by destination (first = the 撥打 button); unknown countries fall back to 112 */
const SOS_NUM = {
  US: [['911', '緊急電話']], CA: [['911', '緊急電話']], MX: [['911', '緊急電話']],
  JP: [['119', '救護車・消防'], ['110', '警察']], TW: [['119', '救護車・消防'], ['110', '警察']], KR: [['119', '救護車・消防'], ['112', '警察']],
  CN: [['120', '救護車'], ['110', '警察'], ['119', '消防']], HK: [['999', '緊急電話']], MO: [['999', '緊急電話']],
  AU: [['000', '緊急電話']], NZ: [['111', '緊急電話']], SG: [['995', '救護車・消防'], ['999', '警察']], MY: [['999', '緊急電話']], TH: [['1669', '救護車'], ['191', '警察']]
};
const safeUrl = u => { u = String(u || '').trim(); if (!u) return ''; if (/^www\./i.test(u)) u = 'https://' + u; return /^https?:\/\/[^\s]+$/i.test(u) ? u : null; };
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
/* an input with a leading icon (the placeholder names it; aria-label for screen readers) */
const icoIn = (name, el) => h('label', { class: 'icoin' + (el.tagName === 'TEXTAREA' ? ' ta' : '') }, ic(name, 18), el);
function infoFields(x) {
  x = x || {};
  const cats = INFO_CATS.filter(k => k !== '預約確認' || x.cat === '預約確認');      // 預約確認 now lives in 預訂
  const c = h('select', { class: 'in', 'aria-label': '分類' }, cats.map(k => h('option', { value: k, selected: k === (x.cat || cats[0]) }, k)));
  const cIc = h('span', { class: 'cic' });
  const drawC = () => { const k = infoCi(c.value); cIc.className = 'cic c-' + k[1]; cIc.replaceChildren(ic(k[0], 18)); };
  c.addEventListener('change', drawC); drawC();
  const t = h('input', { class: 'in', value: x.title || '', maxlength: 100, placeholder: '標題', 'aria-label': '標題' });
  const b = h('textarea', { class: 'in', rows: 4, maxlength: 4000, placeholder: '內容', 'aria-label': '內容' }, x.body || '');
  const u = h('input', { class: 'in', type: 'text', inputmode: 'url', autocomplete: 'off', value: x.url || '', maxlength: 500, placeholder: '連結（例如雲端硬碟的確認書）', 'aria-label': '連結（選填）' });
  const err = h('p', { class: 'err small', role: 'alert' });
  const read = () => {
    err.textContent = '';
    if (!t.value.trim()) { err.textContent = '請輸入標題。'; t.focus(); return null; }
    const url = safeUrl(u.value);
    if (url === null) { err.textContent = '連結需以 http:// 或 https:// 開頭。'; u.focus(); return null; }
    return { cat: c.value, title: t.value.trim(), body: b.value.trim(), url, pin: !!x.pin };
  };
  return { els: [h('label', { class: 'icoin sel' }, cIc, c), icoIn('tag', t), icoIn('doc', b), icoIn('link', u),
    h('p', { class: 'row nosecret' }, ic('lock', 15), '勿存密碼或證件號碼'), err], read, reset: () => { t.value = ''; b.value = ''; u.value = ''; } };
}
function addInfoSheet() {
  const F = infoFields(null);
  modal('新增資訊', h('div', { class: 'col' }, F.els), [{ label: '取消' }, { label: '儲存', cls: 'pri', fn: () => { const d = F.read(); if (!d) return false; T.set('info', uid(), d); toast('已儲存'); } }]);
}
PAGES.info = page => {
  const st = UI.info = UI.info || { cat: '全部', q: '', open: {} };
  st.open = st.open || {};
  const all = T.all('info').sort((a, b) => (!!b.pin - !!a.pin) || String(b._at || '').localeCompare(String(a._at || '')));
  const grid = h('section', { class: 'infogrid' });
  const cnt = {}; all.forEach(x => { const c = INFO_CATS.includes(x.cat) ? x.cat : '其他'; cnt[c] = (cnt[c] || 0) + 1; });
  const cats = INFO_CATS.concat(['其他']).filter(c => cnt[c]);
  if (st.cat !== '全部' && !cnt[st.cat]) st.cat = '全部';
  /* one card: collapsed = icon, title, first line, link icon; open = full text, link, who/when, edit */
  const card = (x, force) => {
    const can = T.canEdit, k = infoCi(x.cat), url = safeUrl(x.url), open = force || !!st.open[x.id];
    const first = String(x.body || '').split('\n').map(l => l.trim()).find(Boolean) || '';
    const bid = 'ib-' + x.id;
    const head = h('button', { type: 'button', class: 'ihead', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': bid,
      onclick: force ? null : () => { st.open[x.id] = !st.open[x.id]; draw(); } },
      tile(k[0], k[1], 34, x.cat || '其他'),
      h('span', { class: 'grow ihx' }, h('b', { class: 'ell' }, x.title, x.pin ? h('span', { class: 'pinic', role: 'img', 'aria-label': '已置頂', title: '已置頂' }, ic('pinned', 14)) : null),
        open || !first ? null : h('span', { class: 'ell iprev' }, first)),
      !open && url ? h('span', { class: 'ilnk', role: 'img', 'aria-label': '有連結', title: '有連結' }, ic('link', 15)) : null,
      force ? null : h('span', { class: 'chev', 'aria-hidden': 'true' }, ic('chevd', 20)));
    if (!open) return h('article', { class: 'card icard' + (x.pin ? ' pinned' : '') }, head);
    const menu = can ? h('details', { class: 'menu' }, h('summary', { 'aria-label': '更多操作', title: '更多操作' }, ic('more', 18)),
      h('div', { class: 'menu-pop' },
        h('button', { type: 'button', onclick: () => T.update('info', x.id, { pin: !x.pin }) }, ic('pinned', 16), x.pin ? '取消置頂' : '置頂'),
        h('button', { type: 'button', class: 'err', onclick: () => confirmBox('刪除資訊', '刪除「' + x.title + '」？', '刪除', () => { T.del('info', x.id); toast('已刪除'); }, true) }, ic('trash', 16), '刪除'))) : null;
    return h('article', { class: 'card icard open' + (x.pin ? ' pinned' : '') + ' c-' + k[1] }, head,
      h('div', { class: 'ibx', id: bid },
        x.body ? h('p', { class: 'ibody' }, x.body) : null,
        url ? h('a', { class: 'ilink', href: url, target: '_blank', rel: 'noopener noreferrer', title: hostOf(url) }, ic('link', 15), '開啟連結', h('span', { class: 'ihost' }, '（' + hostOf(url) + '）')) : null,
        h('div', { class: 'row iby' }, x._by ? avatar(x._by, 20) : null, h('span', { class: 'grow' }, (x._by ? x._by + '・' : '') + (x._at ? agoIso(x._at) : '')),
          can ? penBtn('修改「' + x.title + '」', () => editInfo(x)) : null, menu)));
  };
  const allBtn = h('button', { type: 'button', class: 'btn ghost iall' });
  const draw = () => {
    const q = st.q.trim().toLowerCase();
    const rows = all.filter(x => (st.cat === '全部' || x.cat === st.cat || (st.cat === '其他' && !INFO_CATS.includes(x.cat))) && (!q || [x.title, x.body, x.url, x.cat].join(' ').toLowerCase().includes(q)));
    const anyClosed = rows.some(x => !st.open[x.id]);
    allBtn.replaceChildren(ic(anyClosed ? 'chevd' : 'chevu', 16), anyClosed ? '全部展開' : '全部收起');
    allBtn.onclick = () => { rows.forEach(x => { if (anyClosed) st.open[x.id] = true; else delete st.open[x.id]; }); draw(); };
    allBtn.hidden = !!q || !rows.length;
    cntEl.textContent = rows.length ? rows.length + ' 項' : '';
    grid.textContent = '';
    if (!rows.length) { grid.append(h('p', { class: 'empty' }, all.length ? '沒有符合的資訊。' : '未有資訊。可加入航班、住宿地址、交通及緊急聯絡等資料。')); return; }
    if (q) { add(grid, rows.map(x => card(x, true))); return; }   // search: flat, opened
    if (st.cat !== '全部') { add(grid, rows.map(x => card(x))); return; }
    const groups = [];
    const pins = rows.filter(x => x.pin);
    if (pins.length) groups.push(['已置頂', 'orange', pins]);
    cats.forEach(c => { const xs = rows.filter(x => !x.pin && (INFO_CATS.includes(x.cat) ? x.cat : '其他') === c); if (xs.length) groups.push([c, infoCi(c)[1], xs]); });
    add(grid, groups.map(([t, col, xs]) => h('section', { class: 'igrp' },
      h('h2', { class: 'igh c-' + col }, t, h('span', null, cnt[t] != null && t !== '已置頂' ? cnt[t] : xs.length)), xs.map(x => card(x)))));
  };
  const cntEl = h('span', { class: 'small muted' });
  const chips = hscroll(h('div', { class: 'chips ichips', role: 'tablist', 'aria-label': '分類' }, ['全部'].concat(cats).map(c => {
    const k = infoCi(c), lab = c === '全部' ? null : c, n = c === '全部' ? all.length : cnt[c];
    return h('button', { type: 'button', class: 'chip ftab', role: 'tab', 'aria-selected': st.cat === c ? 'true' : 'false', 'aria-label': (lab || '全部') + '（' + n + ' 項）', title: lab, onclick: () => { st.cat = c; App.render(); } },
      c === '全部' ? null : h('span', { class: 'tagic c-' + k[1] }, ic(k[0], 16)), c === '全部' ? '全部' : k[2], h('span', { class: 'ccount', 'aria-hidden': 'true' }, n));
  })), '分類');
  const listBar = h('div', { class: 'row ibar' }, cntEl, h('span', { class: 'grow' }), allBtn);
  draw();
  const sIn = h('input', { type: 'search', placeholder: '搜尋', 'aria-label': '搜尋資訊', value: st.q, oninput: e => { st.q = e.target.value; draw(); } });
  const search = h('label', { class: 'search' + (st.open || st.q ? ' open' : '') }, ic('search', 17), sIn);
  const sBtn = h('button', { type: 'button', class: 'btn icon big mobonly sbtn', 'aria-label': '搜尋資訊', title: '搜尋資訊', 'aria-expanded': st.open || st.q ? 'true' : 'false',
    onclick: () => { st.open = !st.open; if (!st.open) st.q = ''; App.render(); if (st.open) setTimeout(() => { const i = $('.search input'); if (i) i.focus(); }, 0); } }, ic(st.open || st.q ? 'x' : 'search', 19));
  let form = null;
  if (T.canEdit) {
    const F = infoFields(null);
    form = h('form', { class: 'card col deskonly iform', onsubmit: e => {
      e.preventDefault();
      const d = F.read(); if (!d) return;
      T.set('info', uid(), d); F.reset(); toast('已儲存');
    } }, h('div', { class: 'row', style: 'gap:10px' }, tile('plus', 'info', 32), h('h2', null, '新增資訊')), F.els,
      h('div', { class: 'row end' }, h('button', { type: 'submit', class: 'btn pri big' }, '儲存')));
  }
  /* SOS: the destination's emergency number(s) with a call button; 緊急聯絡 items stay in the list */
  const nums = SOS_NUM[tripCountry(T.meta())] || [['112', '緊急電話']];
  const sos = h('div', { class: 'card sosc' },
    h('span', { class: 'tile c-red solid', style: 'width:44px;height:44px;border-radius:14px' }, ic('phone', 22)),
    h('div', { class: 'grow', style: 'min-width:0' }, h('div', { class: 'row', style: 'gap:8px;align-items:baseline' }, h('b', { class: 'sosn' }, nums[0][0]), h('span', { class: 'sosl' }, nums[0][1])),
      nums.length > 1 ? h('div', { class: 'row sosx' }, nums.slice(1).map(n => h('a', { href: 'tel:' + n[0] }, n[1] + ' ' + n[0]))) : null),
    h('a', { class: 'btn big sosbtn', href: 'tel:' + nums[0][0], 'aria-label': '撥打 ' + nums[0][0] + '（' + nums[0][1] + '）' }, ic('phone', 17), '撥打'));
  add(page, [
    pageHead('資訊', '交通、實用資訊、文件及緊急聯絡等資料集中於此，所有成員可查看及新增，離線時亦可閱讀。卡片預設收起，按一下查看全部內容。', search, sBtn),
    readOnlyNote(),
    h('div', { class: 'mobonly', style: 'flex-direction:column;gap:12px' }, sos, rateCard(true)),
    all.length ? chips : null,
    all.length ? listBar : null,
    h('div', { class: 'split' },
      h('div', { class: 'main' }, grid),
      h('aside', { class: 'aside' }, h('div', { class: 'deskonly', style: 'display:flex;flex-direction:column;gap:12px' }, sos.cloneNode(true), rateCard(true)), form,
        T.canEdit ? null : h('p', { class: 'row nosecret' }, ic('lock', 15), '請勿在此儲存護照號碼、密碼等敏感資料。')))
  ]);
  if (T.canEdit) page.append(h('button', { type: 'button', class: 'fab noprint', 'aria-label': '新增資訊', title: '新增資訊', onclick: addInfoSheet }, ic('plus', 24)));
};
function editInfo(x) {
  const F = infoFields(x);
  modal('編輯資訊', h('div', { class: 'col' }, F.els), [
    { label: '取消' },
    { label: '儲存', cls: 'pri', fn: () => { const d = F.read(); if (!d) return false; T.update('info', x.id, d); toast('已更新'); } }]);
}

/* ======================= 成員與設定 ======================= */
/* ---------- 成員與設定 ---------- */
/* a real checkbox drawn as a switch */
const swIn = a => h('input', Object.assign({ type: 'checkbox', role: 'switch', class: 'swi' }, a));
/* one settings row: tile (lite rows: a plain coloured icon) + label (+ ⓘ) + control */
function setRow(icName, sec, label, ctl, info, forId, lite) {
  const ib = info ? infoBtn(info, '關於「' + label + '」') : null;
  return h('div', { class: 'srow' + (lite ? ' lite' : '') },
    lite ? h('span', { class: 'sic c-' + secOf(sec), 'aria-hidden': 'true' }, ic(icName, 20)) : tile(icName, sec, 32),
    h(forId ? 'label' : 'span', { class: 'grow sl', for: forId || null }, label), ib, ctl, ib ? ib._tip : null);
}
/* an input / select with a coloured icon at its left */
const icoF = (name, sec, el, isSel) => { const l = icoIn(name, el); l.classList.add('c-' + secOf(sec)); if (isSel) l.classList.add('sel'); return l; };
const MEM_ROLE = { edit: ['pen', '可編輯'], view: ['eye', '只可檢視'] };

PAGES.members = page => {
  const m = T.meta(), ed = T.canEdit, own = T.isOwner;
  const joined = T.members.slice();
  const planned = (m.people || []).filter(n => !joined.some(x => x.name === n));
  const fail = e => toast(errText(e), 'err');
  const setRole = async (name, role) => {
    try { await rpc('tfr_member_set', { p_token: T.token, p_name: name, p_role: role }); if (role === null) dropPlanned(name); toast(role === null ? '已移除 ' + name : '已更新權限'); }
    catch (e) { fail(e); }
    await resync(); App.render();
  };
  const dropPlanned = name => { const p = T.meta().people || []; if (p.includes(name)) T.update('meta', 'trip', { people: p.filter(x => x !== name) }); };
  const rolePick = x => {
    const r = MEM_ROLE[x.role] || MEM_ROLE.edit;
    return h('span', { class: 'rolepick' }, h('span', { class: 'btn sm roleface', 'aria-hidden': 'true' }, ic(r[0], 14), h('span', null, r[1]), ic('chevd', 14)),
      sel([['edit', '可編輯'], ['view', '只可檢視']], x.role, { class: 'rsel', 'aria-label': x.name + ' 的權限', onchange: e => setRole(x.name, e.target.value) }));
  };
  const memRow = x => {
    const me = x.name === T.me, isOwn = x.name === T.owner;
    return h('li', { class: 'mrow3' }, avatar(x.name, 36),
      h('span', { class: 'mn' }, h('b', null, x.name), me ? h('span', { class: 'muted small' }, '（你）') : null,
        me ? null : h('span', { class: 'msub' }, ic('clock', 12), h('span', { class: 'sr' }, '最後上線：'), agoIso(x.seen) || '—')),
      h('span', { class: 'mic' },
        isOwn ? tagIc('crown', 'amber', '擁有人') : null,
        me ? tagIc('device', 'gray', '此裝置') : null,
        x.locked ? h('span', { class: 'tag c-red' }, ic('lock', 12), '暫時鎖定')
          : x.pin === false ? h('span', { class: 'tag c-gray' }, '未設定 PIN') : me ? null : tagIc('key', 'green', '已設定 PIN'),
        !own && !isOwn && x.role === 'view' ? h('span', { class: 'tag c-gray' }, ic('eye', 12), '只可檢視') : null),
      own && !isOwn ? h('span', { class: 'mact' }, rolePick(x),
        h('button', { type: 'button', class: 'btn icon', 'aria-label': '重設「' + x.name + '」的 PIN', title: '重設 PIN', onclick: () => resetPin(x.name) }, ic('key', 17)),
        h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': '移除 ' + x.name, title: '移除成員', onclick: () => confirmBox('移除成員', '移除「' + x.name + '」？對方的所有裝置會即時登出。如自行加入仍然開啟，對方知道旅程密碼便可以新成員身份再次加入。對方的個人待辦及行李項目會保留。', '移除', () => setRole(x.name, null), true) }, ic('x', 17))) : null);
  };
  const planRow = n => h('li', { class: 'mrow3 plan' }, h('span', { class: 'av dash', style: 'width:36px;height:36px;font-size:16px', 'aria-hidden': 'true' }, ini(n)),
    h('span', { class: 'mn' }, h('b', null, n)),
    h('span', { class: 'mic' }, h('span', { class: 'tag c-gray' }, '未開戶')),
    own || ed ? h('span', { class: 'mact' },
      own ? h('button', { type: 'button', class: 'btn sm', 'aria-label': '為「' + n + '」開戶', title: '為「' + n + '」開戶', onclick: () => addMember(n) }, ic('key', 15), '開戶') : null,
      ed ? h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': '移除 ' + n, title: '移除', onclick: () => confirmBox('移除預計同行者', '從成員名單移除「' + n + '」？', '移除', () => dropPlanned(n), true) }, ic('x', 17)) : null) : null);
  let addPlanned = null;
  if (ed) {
    const nn = h('input', { class: 'in', id: 'mem-add', placeholder: '新增同行者名稱', maxlength: 30, 'aria-label': '新增同行者名稱' });
    addPlanned = h('form', { class: 'memadd', onsubmit: e => {
      e.preventDefault();
      const v = nn.value.trim(); if (!v) { nn.focus(); return; }
      if (T.people().includes(v)) { toast('名單中已有「' + v + '」'); return; }
      T.update('meta', 'trip', { people: (T.meta().people || []).concat([v]) });
    } }, nn, h('button', { type: 'submit', class: 'btn icon big', 'aria-label': '新增同行者', title: '新增同行者' }, ic('plus', 20)));
  }
  const n = joined.length + planned.length;
  const mib = infoBtn('新增同行者名稱，方便分配待辦及分帳；' + (own ? '按「開戶」為對方建立登入。' : '') + '每位成員以自己的名稱及 PIN 登入。' +
    (own ? '' : '只有擁有人（' + (T.owner || '—') + '）可以開戶、重設 PIN、更改權限及移除成員。'), '關於成員');
  const membersCard = h('section', { class: 'card memc', style: 'order:1' },
    cardHead('users', 'members', '成員', h('span', { class: 'tag c-members' }, h('span', { class: 'sr' }, '共 '), n, h('span', { class: 'sr' }, ' 位')), mib), mib._tip,
    h('ul', { class: 'list mlist' }, joined.map(memRow), planned.map(planRow)), addPlanned);

  const link = shareLink(T.id);
  const copy = () => (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => toast('已複製連結'), () => toast('請手動複製連結'));
  const invite = h('section', { class: 'card col invc', style: 'order:2' }, cardHead('share', 'blue', '邀請'),
    h('div', { class: 'row' }, h('span', { class: 'linkf grow' }, ic('link', 16), h('code', { class: 'ell' }, link)),
      h('button', { type: 'button', class: 'btn icon big', 'aria-label': '複製連結', title: '複製連結', onclick: copy }, ic('copy', 18))),
    h('div', { class: 'row between' }, h('p', { class: 'lockln' }, ic('lock', 13), '另需旅程密碼'),
      h('button', { type: 'button', class: 'btn pri', onclick: () => shareModal(T.id) }, ic('share', 17), '分享')));

  add(page, [
    pageHead('成員與設定', '管理同行成員、登入方式、分享及旅程資料。'),
    readOnlyNote(),
    h('div', { class: 'split memsplit' },
      h('div', { class: 'main' }, membersCard, own ? ownerCard() : null, ed ? settingsCard() : tripSummary(), publicCard()),
      h('aside', { class: 'aside' }, invite, myPinCard(),
        h('section', { class: 'card col mycc deskonly', style: 'order:3' }, cardHead('palette', 'members', '我的顏色'), colorBlocks()),
        dangerCard()))
  ]);
};
function addMember(name) {
  const n = h('input', { class: 'in', value: name || '', maxlength: 30 });
  const r = sel([['edit', '可編輯'], ['view', '只可檢視']], 'edit');
  const p = h('input', { class: 'in pin', type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 4, autocomplete: 'off' });
  const err = h('p', { class: 'err small', role: 'alert' });
  modal('為成員開戶', h('div', { class: 'col' }, field('名稱', n), field('權限', r),
    field('起始 PIN（選填，4 位數字）', p, '留空則由對方第一次登入時自行設定。如有填寫，請另行告知對方。'), err), [
    { label: '取消' },
    { label: '開戶', cls: 'pri', fn: async () => {
      err.textContent = '';
      if (!n.value.trim()) { err.textContent = '請輸入名稱。'; return false; }
      if (p.value && !/^\d{4}$/.test(p.value)) { err.textContent = 'PIN 必須為 4 位數字。'; return false; }
      try { const x = await rpc('tfr_member_add', { p_token: T.token, p_name: n.value.trim(), p_pin: p.value, p_role: r.value }); toast('已為「' + x.name + '」開戶'); }
      catch (e) { err.textContent = errText(e); return false; }
      await resync(); App.render();
    } }]);
  setTimeout(() => (name ? p : n).focus(), 30);
}
/* owner: reset someone's PIN (blank = they set a new one at their next login) */
function resetPin(name) {
  const p = h('input', { class: 'in pin', type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 4, autocomplete: 'off' });
  const err = h('p', { class: 'err small', role: 'alert' });
  modal('重設「' + name + '」的 PIN', h('div', { class: 'col' },
    h('p', { class: 'small' }, '重設後，「' + name + '」在所有裝置的登入會失效，鎖定亦會解除。'),
    field('新 PIN（選填，4 位數字）', p, '留空則由對方下次登入時自行設定新的 PIN。'), err), [
    { label: '取消' },
    { label: '重設 PIN', cls: 'pri', fn: async () => {
      err.textContent = '';
      if (p.value && !/^\d{4}$/.test(p.value)) { err.textContent = 'PIN 必須為 4 位數字。'; return false; }
      try { await rpc('tfr_pin_reset', { p_token: T.token, p_name: name, p_pin: p.value }); toast('已重設「' + name + '」的 PIN'); }
      catch (e) { err.textContent = errText(e); return false; }
      await resync(); App.render();
    } }]);
}
/* owner: self-join switch, trip password, recovery code */
function ownerCard() {
  const join = swIn({ id: 'allow-join', checked: T.join, onchange: async e => {
    const v = e.target.checked;
    try { await rpc('tfr_trip_settings', { p_token: T.token, p_allow_join: v }); toast(v ? '已允許新成員自行加入' : '已關閉自行加入，只可由擁有人開戶'); }
    catch (x) { toast(errText(x), 'err'); }
    await resync(); App.render();
  } });
  const changePass = () => {
    const p1 = h('input', { class: 'in', type: 'password', autocomplete: 'new-password' });
    const p2 = h('input', { class: 'in', type: 'password', autocomplete: 'new-password' });
    const err = h('p', { class: 'err small', role: 'alert' });
    modal('更改旅程密碼', h('div', { class: 'col' },
      h('p', { class: 'small' }, '旅程密碼用來進入旅程（之後再選擇名稱及輸入 PIN）。更改後，已登入的成員不受影響；新裝置需要輸入新密碼。請記得把新密碼告知同行者。'),
      field('新旅程密碼（最少 4 個字元）', p1), field('再次輸入新密碼', p2), err), [
      { label: '取消' },
      { label: '更改密碼', cls: 'pri', fn: async () => {
        err.textContent = '';
        if (p1.value.length < 4) { err.textContent = '旅程密碼最少 4 個字元。'; return false; }
        if (p1.value !== p2.value) { err.textContent = '兩次輸入的密碼不相同。'; return false; }
        try { await rpc('tfr_set_pass', { p_token: T.token, p_new: p1.value }); toast('已更改旅程密碼'); }
        catch (e) { err.textContent = errText(e); return false; }
      } }]);
  };
  const newCode = () => confirmBox('產生新的復原碼', '產生後，舊的復原碼會即時失效。新的復原碼只會顯示一次。', '產生', async () => {
    try { const r = await rpc('tfr_recovery_new', { p_token: T.token }); recoveryModal(r.recovery); }
    catch (e) { toast(errText(e), 'err'); }
  });
  return h('section', { class: 'card col setc', style: 'order:4' },
    cardHead('crown', 'amber', '擁有人設定', tagIc('eye', 'gray', '只有你（擁有人）看到此部分')),
    setRow('userplus', 'green', '新成員可自行加入', join, '開啟：持有旅程連結及密碼的人可以「我是新成員」加入（預設為可編輯）。關閉：只可由擁有人開戶。', 'allow-join'),
    setRow('lock', 'indigo', '旅程密碼', h('button', { type: 'button', class: 'btn sm', 'aria-label': '更改旅程密碼', title: '更改旅程密碼', onclick: changePass }, ic('pen', 14), '更改')),
    setRow('buoy', 'red', '復原碼', h('button', { type: 'button', class: 'btn sm', 'aria-label': '產生新的復原碼', title: '產生新的復原碼', onclick: newCode }, ic('refresh', 14), '產生'),
      '擁有人忘記 PIN 時，可用「旅程代碼＋復原碼」重設。產生新的復原碼後，舊的會即時失效。'));
}
/* every member: change own PIN */
function myPinCard() {
  const change = () => {
    const pin = () => h('input', { class: 'in pin', type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 4, autocomplete: 'off' });
    const o = pin(), p1 = pin(), p2 = pin();
    const err = h('p', { class: 'err small', role: 'alert' });
    modal('更改我的 PIN', h('div', { class: 'col' }, field('目前的 PIN', o), field('新 PIN（4 位數字）', p1), field('再次輸入新 PIN', p2),
      h('p', { class: 'tiny muted' }, '更改後，你在其他裝置的登入會失效。'), err), [
      { label: '取消' },
      { label: '更改 PIN', cls: 'pri', fn: async () => {
        err.textContent = '';
        if (!/^\d{4}$/.test(p1.value)) { err.textContent = 'PIN 必須為 4 位數字。'; return false; }
        if (p1.value !== p2.value) { err.textContent = '兩次輸入的新 PIN 不相同。'; return false; }
        try {
          const r = await rpc('tfr_set_pin', { p_token: T.token, p_old: o.value, p_new: p1.value });
          if (!r || !r.ok) { err.textContent = r && r.err === 'member_locked' ? '輸入錯誤次數過多，暫時鎖定，請 15 分鐘後再試。' : '目前的 PIN 不正確，尚餘 ' + (r && r.left) + ' 次機會。'; return false; }
          toast('已更改 PIN');
        } catch (e) { err.textContent = errText(e); return false; }
      } }]);
  };
  const ib = infoBtn('忘記 PIN？請擁有人為你重設。更改 PIN 後，你在其他裝置的登入會失效。', '關於 PIN');
  return h('section', { class: 'card col accc', style: 'order:3' }, cardHead('user', 'violet', '我的帳戶', ib), ib._tip,
    h('div', { class: 'row' }, avatar(T.me, 36), h('b', { class: 'grow ell' }, T.me),
      T.canEdit ? null : h('span', { class: 'tag c-gray' }, ic('eye', 12), '只可檢視'),
      h('button', { type: 'button', class: 'btn', onclick: change }, ic('key', 16), '更改 PIN')),
    h('a', { class: 'mobonly mclink', href: '#/t/' + T.id + '/mycolor' }, tile('palette', 'members', 30), h('b', { class: 'grow' }, '我的顏色'),
      h('span', { class: 'swdot', style: 'background:' + colorOf(T.me), 'aria-hidden': 'true' }), ic('chevr', 18)));
}
/* view-only members: the trip settings as icon rows */
function tripSummary() {
  const m = T.meta();
  const r = (icn, sec, label, ...v) => h('div', { class: 'kvi c-' + secOf(sec) }, ic(icn, 18), h('span', { class: 'sr' }, label + '：'), h('span', { class: 'grow ell' }, v));
  return h('section', { class: 'card col setc', style: 'order:5' }, cardHead('sliders', 'gray', '旅程設定'),
    h('div', { class: 'sgrid' },
      r('tag', 'gray', '旅程名稱', m.name || '—'),
      r('globe', 'teal', '目的地', countryTxt(tripCountry(m)) || m.dest || '—', ' ', h('span', { class: 'tag c-cyan' }, h('span', { class: 'sr' }, '當地貨幣 '), tripLccy(m))),
      r('cal', 'violet', '日期', D.range(m.start, m.end)),
      r('car', 'teal', '交通方式', m.transport || '—'),
      r('wallet', 'amber', '結算貨幣', ccyTxt(m.cur || 'HKD'))));
}
function settingsCard() {
  const m = T.meta();
  const days = Math.max(1, D.valid(m.start) && D.valid(m.end) ? D.diff(m.start, m.end) + 1 : T.days().length || 1);
  const name = h('input', { class: 'in', value: m.name || '', maxlength: 60, placeholder: '旅程名稱', 'aria-label': '旅程名稱' });
  let country = tripCountry(m);
  const lface = h('span', { class: 'tag c-cyan lface' });
  const lccy = h('select', { class: 'lsel', 'aria-label': '當地貨幣', onchange: () => { lface.textContent = lccy.value; } }, ccyOptions(tripLccy(m)));
  lface.textContent = lccy.value;
  const cwrap = h('div', { class: 'icoin cfield c-teal' });
  const drawC = () => cwrap.replaceChildren(ic('globe', 18),
    countryBtn(country, c => { country = c[0]; lccy.value = c[4]; lface.textContent = lccy.value; drawC(); }, 's-country'),
    h('span', { class: 'lpick', title: '當地貨幣' }, lface, lccy));
  drawC();
  const start = h('input', { class: 'duein', type: 'date', value: m.start || '', tabindex: -1, 'aria-hidden': 'true' });
  const dface = h('span', { class: 'grow ell' });
  const dbtn = h('button', { type: 'button', class: 'in datef', onclick: () => { try { start.showPicker(); } catch (e) { start.removeAttribute('aria-hidden'); start.tabIndex = 0; start.classList.add('show'); start.focus(); } } },
    dface, h('span', { class: 'dn' }, days + ' 天'));
  const drawD = () => {
    const ok = D.valid(start.value);
    dface.textContent = ok ? D.range(start.value, D.add(start.value, days - 1)) : '選擇出發日期';
    dbtn.setAttribute('aria-label', '出發日期：' + (ok ? D.md(start.value) : '未選擇') + '（共 ' + days + ' 天，回程日期自動計算）');
  };
  start.addEventListener('input', drawD); start.addEventListener('change', drawD); drawD();
  const tr = sel(Array.from(new Set(['自駕', '公共交通', '步行為主', '其他'].concat(m.transport ? [m.transport] : []))), m.transport || '自駕', { class: 'in', 'aria-label': '交通方式' });
  const cur = h('select', { class: 'in', 'aria-label': '結算貨幣' }, ccyOptions(m.cur || 'HKD'));
  const err = h('p', { class: 'err small', role: 'alert' });
  const btn = h('button', { type: 'submit', class: 'btn pri' }, '儲存');
  const save = async () => {
    err.textContent = '';
    const nm = name.value.trim();
    if (!nm) { err.textContent = '請輸入旅程名稱。'; return; }
    if (!D.valid(start.value)) { err.textContent = '請選擇出發日期。'; return; }
    const d = { name: nm, dest: COUNTRY[country] ? COUNTRY[country][1] : (m.dest || ''), country, lccy: lccy.value, start: start.value, end: D.add(start.value, days - 1), transport: tr.value };
    const old = m.cur || 'HKD', nc = cur.value;
    if (nc === old) { T.update('meta', 'trip', d); toast('已儲存設定'); return; }
    confirmBox('更改結算貨幣', '所有支出、結算記錄及預算會按今日匯率由 ' + old + ' 重新換算為 ' + nc + '。確定更改？', '更改並重新換算', async () => {
      btn.disabled = true;
      const fx = await FX.load();
      btn.disabled = false;
      const exps = T.all('exp');
      const need = Array.from(new Set(exps.map(e => e.ccy || old).concat([old])));
      const miss = need.filter(c => !FX.rate(fx, c, nc));
      if (miss.length) { toast('未能取得今日匯率（' + miss.join('、') + '），暫時不能更改結算貨幣。請連線後再試。', 'err'); return; }
      const k = FX.rate(fx, old, nc);
      for (const e of exps) {
        const r = Number(Number(FX.rate(fx, e.ccy || old, nc)).toPrecision(8));
        T.update('exp', e.id, { rate: r, base: round2((Number(e.amt) || 0) * r) });
      }
      const b = m.budget || {}, cats = {};
      for (const c in b.cats || {}) cats[c] = Math.round((Number(b.cats[c]) || 0) * k);
      T.update('meta', 'trip', Object.assign(d, { cur: nc, budget: { total: Math.round((Number(b.total) || 0) * k), cats } }));
      LS.set('tfr.lccy.' + T.id, nc);
      toast('已更改結算貨幣並重新換算 ' + exps.length + ' 筆記錄');
    });
  };
  const ib = infoBtn('國家旁的貨幣是當地貨幣，新增支出時預設用此貨幣。更改出發日期後，每日行程的日期會一併移動（回程日期按行程日數自動計算）；待辦期限及支出日期維持不變。錢包一欄是結算貨幣：分帳以此貨幣計算，更改後所有支出會按今日匯率重新換算。', '關於旅程設定');
  return h('form', { class: 'card col setc', style: 'order:5', onsubmit: e => { e.preventDefault(); save(); } }, cardHead('sliders', 'gray', '旅程設定', ib), ib._tip,
    h('div', { class: 'sgrid' }, icoF('tag', 'gray', name), cwrap, h('div', { class: 'icoin c-violet' }, ic('cal', 18), dbtn, start),
      icoF('car', 'teal', tr, true), icoF('wallet', 'amber', cur, true)),
    err, h('div', { class: 'row end' }, btn));
}
function publicCard() {
  const p = T.pub || {}, ed = T.canEdit;
  const opts = p.opts;
  const editors = T.members.filter(x => x.role === 'edit').map(x => x.name);
  const votes = p.votes || {};
  const agreed = editors.filter(n => votes[n] === true).length;
  const status = !opts ? h('span', { class: 'tag c-gray' }, ic('lock', 12), '私人')
    : p.public ? h('span', { class: 'tag c-green' }, ic('globe', 12), '已公開')
    : h('span', { class: 'tag c-amber' }, ic('hourglass', 12), '等待同意 ' + agreed + ' / ' + editors.length);
  const never = h('p', { class: 'lockln' }, ic('lock', 13), '預約編號、待辦、行李、支出明細、資訊、成員及密碼一律不公開');
  const doRpc = async (fn, args, msg) => {
    try { await rpc(fn, Object.assign({ p_token: T.token }, args)); if (msg) toast(msg); } catch (e) { toast(errText(e), 'err'); }
    await resync(); App.render();
  };
  let body;
  if (!opts) {
    const st = UI.pubForm = UI.pubForm || { notes: true, stays: false, author: 'anon', budget: 'none' };
    const sw = (k, id) => swIn({ id, checked: !!st[k], disabled: !ed, onchange: e => { st[k] = e.target.checked; } });
    const author = sel([['anon', '匿名旅人'], ['name', T.me]], st.author, { class: 'in', 'aria-label': '公開時作者顯示為', onchange: e => { st.author = e.target.value; } });
    body = [
      setRow('route', 'green', '每日景點及路線', [lockIc('必定公開', 14), swIn({ id: 'pub-route', checked: true, disabled: true })], null, 'pub-route', true),
      setRow('doc', 'indigo', '景點備註', sw('notes', 'pub-notes'), null, 'pub-notes', true),
      setRow('house', 'orange', '住宿名稱', sw('stays', 'pub-stays'), null, 'pub-stays', true),
      setRow('wallet', 'amber', '每人預算範圍', swIn({ id: 'pub-bud', checked: st.budget === 'range', disabled: !ed, onchange: e => { st.budget = e.target.checked ? 'range' : 'none'; } }),
        '只顯示每人大約金額範圍，例如「每人約 $1,000 – 1,500」，不顯示實際金額及明細。', 'pub-bud', true),
      ed ? h('div', { class: 'row pubgo' }, icoF('user', 'gray', author, true),
        h('button', { type: 'button', class: 'btn pri', onclick: () => doRpc('tfr_pub_request', { p_opts: { notes: !!st.notes, stays: !!st.stays, author: st.author, budget: st.budget } }, '已提出公開申請，等待其他成員同意') }, ic('globe', 17), '申請公開'))
        : h('p', { class: 'small muted' }, '只有可編輯的成員可以申請公開。'),
      never];
  } else {
    const myVote = votes[T.me];
    const isEditor = editors.includes(T.me);
    const inc = [['route', 'green', '每日景點及路線'], opts.notes && ['doc', 'indigo', '景點備註'], opts.stays && ['house', 'orange', '住宿名稱'],
      opts.budget === 'range' && ['wallet', 'amber', '每人預算範圍'], ['user', 'gray', '作者：' + (opts.author === 'name' ? (p.by || '') : '匿名旅人')]].filter(Boolean);
    body = [
      h('p', { class: 'small muted' }, (p.by || '有成員') + ' 已申請公開此旅程。' + (p.public ? '全體可編輯成員已同意，行程現已公開。' : '必須全體可編輯成員同意才會公開。')),
      h('div', { class: 'pubinc' }, h('span', { class: 'sr' }, '公開內容：'), inc.map(([i, c, t]) => h('span', { class: 'tag c-' + c }, ic(i, 13), t))),
      h('div', { class: 'votes' }, h('span', { class: 'sr' }, '成員同意（' + agreed + ' / ' + editors.length + '）：'), editors.map(n => {
        const v = votes[n];
        const [vi, vc, vt] = v === true ? ['checkc', 'green', '已同意'] : v === false ? ['x', 'red', '不同意'] : ['hourglass', 'amber', '待回覆'];
        return h('span', { class: 'vote c-' + vc }, avatar(n, 24), h('span', null, n), tagIc(vi, vc, vt, 15), n === p.by ? h('span', { class: 'tiny' }, '申請人') : null);
      })),
      never,
      h('div', { class: 'row wrap' },
        isEditor && myVote !== true ? h('button', { type: 'button', class: 'btn pri', onclick: () => doRpc('tfr_pub_vote', { p_agree: true }, '已同意公開') }, ic('check', 16), '同意') : null,
        isEditor && myVote !== false ? h('button', { type: 'button', class: 'btn', onclick: () => doRpc('tfr_pub_vote', { p_agree: false }, '已表示不同意') }, ic('x', 16), '不同意') : null,
        p.public ? h('a', { class: 'btn', href: '#/p/' + T.id, target: '_blank', rel: 'noopener' }, ic('ext', 16), '預覽公開頁面') : null,
        ed ? h('button', { type: 'button', class: 'btn danger', onclick: () => confirmBox('撤回公開', '撤回後行程會即時轉回私人，所有同意記錄會清除。', '撤回', () => doRpc('tfr_pub_request', { p_opts: null }, '已撤回，行程現為私人'), true) }, p.public ? '撤回公開' : '撤回申請') : null)];
  }
  const ib = infoBtn('公開後，其他人可在首頁「探索公開行程」查看並複製你的行程。必須全體可編輯成員同意才會公開；任何可編輯成員可隨時撤回，行程會即時轉回私人。', '關於公開分享');
  return h('section', { class: 'card col pubc', style: 'order:6' }, cardHead('globe', 'info', '公開分享', status, ib), ib._tip, body);
}
function dangerCard() {
  const out = App.askLogout;
  const forget = () => confirmBox('從此裝置移除旅程', '登出並從此裝置的「我的旅程」移除這個旅程。之後需要旅程代碼、旅程密碼及 PIN 才可再次進入。', '移除', async () => {
    try { await rpc('tfr_logout', { p_token: T.token }); } catch (e) { }
    MY.drop(T.id); T.close(); App.go('#/');
  }, true);
  const del = () => {
    const name = T.meta().name || '';
    const inp = h('input', { class: 'in', autocomplete: 'off', 'aria-label': '輸入旅程名稱' });
    const err = h('p', { class: 'err small', role: 'alert' });
    modal('刪除旅程', h('div', { class: 'col' },
      h('p', null, '旅程的所有資料（行程、待辦、行李、支出、資訊及成員）會永久刪除，所有成員都不能再進入，無法復原。'),
      field('請輸入旅程名稱「' + name + '」確認', inp), err), [
      { label: '取消' },
      { label: '永久刪除', cls: 'danger', fn: async () => {
        err.textContent = '';
        if (inp.value.trim() !== name.trim()) { err.textContent = ERR.bad_confirm; return false; }
        try { await rpc('tfr_delete', { p_token: T.token, p_confirm: inp.value.trim() }); }
        catch (e) { err.textContent = errText(e); return false; }
        const id = T.id; MY.drop(id); T.close(); toast('旅程已刪除'); App.go('#/');
      } }]);
  };
  const ib = infoBtn('登出：返回「你是誰？」，可換另一位成員登入。從此裝置移除：之後需要旅程代碼、旅程密碼及 PIN 才可再次進入。' +
    (T.isOwner ? '刪除旅程需輸入旅程名稱確認，所有成員的資料會一併永久刪除。' : '只有擁有人可以刪除旅程。'), '關於危險區域');
  return h('section', { class: 'card col dzone', style: 'order:7' }, cardHead('alert', 'red', '危險區域', ib), ib._tip,
    h('button', { type: 'button', class: 'btn dzb', onclick: out }, ic('logout', 17), '登出'),
    h('button', { type: 'button', class: 'btn dzb', onclick: forget }, ic('device', 17), '從此裝置移除旅程'),
    T.isOwner ? h('button', { type: 'button', class: 'btn dzb danger', onclick: del }, ic('trash', 17), '刪除此旅程') : null);
}

/* ---------- 我的顏色: avatar colour (everyone sees it) + icon theme (only your screens) ---------- */
async function saveStyle(color, theme) {
  const m = T.members.find(x => x.name === T.me);
  const old = { color: m ? m.color || null : null, theme: T.theme };
  const put = (c, th) => { if (m) m.color = c; T.theme = th; setMemColors(T.members); applyTheme(th); T.persist(); App.render(); };
  put(color, theme);
  try { await rpc('tfr_member_style', { p_token: T.token, p_color: color || '', p_theme: theme }); }
  catch (e) { put(old.color, old.theme); toast(errText(e), 'err'); }
}
const swatches = (cur, pick, label) => h('div', { class: 'swgrid', role: 'radiogroup', 'aria-label': label },
  SWATCH.map(([n, c]) => h('button', { type: 'button', class: 'swb', role: 'radio', 'aria-checked': c === cur ? 'true' : 'false', 'aria-label': n, title: n, style: '--sw:' + c,
    onclick: () => { if (c !== cur) pick(c); } }, c === cur ? ic('check', 20) : null)));
/* [avatar block, icon block] */
function colorBlocks() {
  const m = T.members.find(x => x.name === T.me) || {};
  const color = m.color || null, th = T.theme || null, mode = th ? th.mode : 'fun';
  const avB = h('div', { class: 'col mcb' },
    h('div', { class: 'row cardhead' }, avatar(T.me, 30), h('h2', null, '頭像'), h('span', { class: 'tag c-gray' }, ic('users', 12), '全團看到')),
    swatches(color, c => saveStyle(c, th), '頭像顏色'));
  const setMode = v => saveStyle(color, v === 'fun' ? null : v === 'mono' ? { mode: 'mono', mono: (th && th.mono) || (SWATCH.some(s => s[1] === colorOf(T.me)) ? colorOf(T.me) : '#1D6FB0') }
    : { mode: 'custom', custom: (th && th.custom) || {} });
  const seg = h('div', { class: 'seg2 seg3', role: 'group', 'aria-label': '圖示顏色' }, [['fun', '繽紛', 'sparkle'], ['mono', '單色', 'drop'], ['custom', '自訂', 'sliders']].map(([v, l, i]) =>
    h('button', { type: 'button', class: 'segbtn', 'aria-pressed': mode === v ? 'true' : 'false', onclick: () => { if (mode !== v) setMode(v); } }, ic(i, 16), l)));
  let body;
  if (mode === 'mono') body = swatches(th.mono, c => saveStyle(color, { mode: 'mono', mono: c }), '圖示顏色');
  else if (mode === 'custom') {
    const cu = th.custom || {}, k = UI.mcSec = UI.mcSec || 'overview', name = (SECS9.find(x => x[0] === k) || [])[1];
    body = [h('div', { class: 'secgrid', role: 'group', 'aria-label': '選擇分頁' }, SECS9.map(([s, l]) =>
        h('button', { type: 'button', class: 'secb', 'aria-pressed': s === k ? 'true' : 'false', onclick: () => { UI.mcSec = s; App.render(); } }, tile(SECI[s], s, 30), h('span', null, l)))),
      h('div', { class: 'divline' }),
      swatches(cu[k] || SEC_DEF[k], c => saveStyle(color, { mode: 'custom', custom: Object.assign({}, cu, { [k]: c }) }), '「' + name + '」的顏色')];
  } else body = h('div', { class: 'secprev', 'aria-hidden': 'true' }, SECS9.map(([s]) => tile(SECI[s], s, 34)));
  const icB = h('div', { class: 'col mcb' },
    h('div', { class: 'row cardhead' }, tile('sparkle', 'members', 30), h('h2', null, '圖示'), h('span', { class: 'tag c-gray' }, ic('user', 12), '只影響你')),
    seg, body,
    th ? h('button', { type: 'button', class: 'btn mcreset', onclick: () => saveStyle(color, null) }, ic('refresh', 16), '還原預設') : null);
  return [avB, icB];
}
PAGES.mycolor = page => {
  const [a, b] = colorBlocks();
  add(page, [pageHead('我的顏色', '頭像顏色全團都會看到；圖示顏色只會改變你自己的畫面（日子顏色、紅色「須預約」及按鈕顏色不會改變）。'),
    h('div', { class: 'mcpage' }, h('section', { class: 'card' }, a), h('section', { class: 'card' }, b))]);
};
