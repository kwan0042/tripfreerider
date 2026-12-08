'use strict';
/* Pages without a trip session: landing (#/), create (#/new), join (#/j/<id>), public trip (#/p/<id>). */

/* starter items used by "create trip" and the checklist / packing "從範本加入" buttons */
const TEMPLATES = {
  basic: {
    label: '基本', desc: '證件、保險、貨幣等通用項目',
    todo: ['檢查護照有效期', '購買旅遊保險', '預訂機票', '預訂住宿', '兌換外幣或準備信用卡', '下載離線地圖'],
    pack: [['證件及金錢', ['護照', '信用卡', '少量現金', '保險文件']], ['電子產品', ['手機充電器', '流動電源', '萬用轉換插頭']], ['盥洗及個人', ['牙刷及牙膏', '護膚品', '個人常用藥']], ['衣物', ['替換衣物', '外套', '舒適步行鞋']]],
    group: [['急救包', 1], ['萬用轉換插頭', 2]]
  },
  drive: {
    label: '自駕', desc: '租車、駕照、油卡、車用物品',
    todo: ['檢查護照有效期', '購買旅遊保險（包括租車）', '預訂租車', '申請國際駕駛執照', '了解當地交通規則及路況網站', '下載離線地圖', '準備可用 PIN 碼的信用卡（油站）', '預訂住宿'],
    pack: [['證件及金錢', ['護照', '駕駛執照', '國際駕駛執照', '信用卡兩張']], ['電子產品', ['手機充電器', '流動電源']], ['衣物', ['防水外套', '保暖中層', '防水鞋']], ['盥洗及個人', ['牙刷及牙膏', '眼罩', '個人常用藥', '暈車藥']]],
    group: [['車用 USB 充電器', 2], ['車用手機架', 1], ['急救包', 1], ['保溫水壺', 2], ['摺疊購物袋', 3]]
  },
  city: {
    label: '城市漫遊', desc: '交通卡、景點門票、步行裝備',
    todo: ['檢查護照有效期', '購買旅遊保險', '預訂機票及住宿', '購買交通卡或通行證', '預約熱門餐廳及景點門票', '下載離線地圖'],
    pack: [['證件及金錢', ['護照', '信用卡', '交通卡']], ['電子產品', ['手機充電器', '流動電源', '萬用轉換插頭']], ['衣物', ['舒適步行鞋', '雨傘']], ['盥洗及個人', ['牙刷及牙膏', '個人常用藥']]],
    group: [['急救包', 1]]
  }
};
/* add a template's items to the open trip (skips items whose text already exists) */
function applyTemplate(key, what) {
  const t = TEMPLATES[key]; if (!t) return 0;
  let n = 0;
  if (what !== 'pack') {
    const have = new Set(T.all('todo').filter(x => !x.hidden).map(x => x.text));
    for (const text of t.todo) if (!have.has(text)) { T.set('todo', uid(), { text, scope: 'g', who: '', due: '', done: false }); n++; }
  }
  if (what !== 'todo') {
    const have = new Set(T.all('pack').filter(x => !x.hidden).map(x => x.name + '|' + x.scope));
    for (const [cat, items] of t.pack) for (const name of items) if (!have.has(name + '|p')) { T.set('pack', uid(), { name, qty: '1', scope: 'p', cat, done: false, note: '' }); n++; }
    for (const [name, qty] of t.group) if (!have.has(name + '|g')) { T.set('pack', uid(), { name, qty: String(qty), scope: 'g', who: '', cat: '', done: false, note: '' }); n++; }
  }
  return n;
}

/* accepts "abc123", ".../#/t/abc123/...", ".../#/j/abc123" */
function tripCode(s) {
  s = String(s || '').trim();
  const m = s.match(/#\/(?:t|j|p)\/([a-z0-9-]+)/i);
  return (m ? m[1] : s).toLowerCase();
}
const shareLink = id => location.origin + '/#/j/' + id;

/* top bar of the pages outside a trip; back = href of a ‹ button (then no buttons at the right) */
function topBar(back) {
  const goJoin = e => { const j = $('#join'); if (j) { e.preventDefault(); j.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth' }); $('#j-code').focus(); } };
  return h('header', { class: 'top' },
    back ? h('a', { class: 'btn ghost icon tback', href: back, 'aria-label': '返回', title: '返回' }, ic('chevl', 22)) : null,
    h('a', { href: '#/', class: 'brand' }, logo(34), h('span', null, 'TripFreeRider')), h('span', { class: 'grow' }),
    back ? null : h('a', { class: 'btn tjoin', href: '#/', 'aria-label': '以邀請碼加入', title: '以邀請碼加入', onclick: goJoin }, ic('link', 18), h('span', { class: 'dsk' }, '以邀請碼加入')),
    back ? null : h('a', { class: 'btn pri tnew', href: '#/new' }, ic('plus', 18), h('span', null, '建立', h('span', { class: 'dsk' }, '新旅程'))));
}
/* ---------- entry: trip code + trip password (landing and #/j/<id>) -> gate -> 「你是誰？」 ---------- */
function joinForm(code) {
  const err = h('p', { class: 'err small', role: 'alert' });
  const c = h('input', { class: 'in', id: 'j-code', value: code || '', placeholder: '旅程連結或代碼', 'aria-label': '旅程連結或代碼', autocomplete: 'off', required: true });
  const p = h('input', { class: 'in', id: 'j-pass', type: 'password', placeholder: '旅程密碼', 'aria-label': '旅程密碼', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn pri big jgo', type: 'submit' }, '下一步', ic('chevr', 18));
  const ib = infoBtn('輸入同行者分享的旅程連結（或代碼）及旅程密碼，下一步選擇你的名稱及輸入 PIN。', '關於進入旅程');
  return h('form', { class: 'card col join', id: 'join', onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const id = tripCode(c.value);
    if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(id)) { err.textContent = '旅程代碼格式不正確。'; return; }
    btn.disabled = true;
    try {
      const r = await rpc('tfr_gate', { p_trip: id, p_pass: p.value });
      if (!r || !r.ok) { err.textContent = '旅程代碼或旅程密碼不正確。'; return; }
      const g = Object.assign({ at: Date.now() }, r);
      MY.setGate(r.trip, g);
      UI.who = { id: r.trip, view: 'list', name: '', fresh: g };
      App.go('#/j/' + r.trip);
    } catch (x) { err.textContent = errText(x); } finally { btn.disabled = false; }
  } },
  cardHead('key', 'blue', '進入旅程', ib), ib._tip, icoIn('link', c), icoIn('lock', p), err, btn);
}

const pinInput = (label, id) => h('input', { class: 'in pin', id, type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 4, autocomplete: 'off', 'aria-label': label });
/* checks two PIN boxes; returns an error text or '' */
function pinCheck(a, b) {
  if (!/^\d{4}$/.test(a.value)) return 'PIN 必須為 4 位數字。';
  if (b && a.value !== b.value) return '兩次輸入的 PIN 不相同。';
  return '';
}
const lockText = until => '輸入錯誤次數過多，此成員已暫時鎖定，請於 ' + hm(new Date(until).getHours() * 60 + new Date(until).getMinutes()) + ' 後再試。';
/* after any successful login: remember the session on this device and open the trip */
function loggedIn(r) {
  MY.setSession(r.trip, { token: r.token, name: r.name, role: r.role, owner: r.owner });
  MY.put({ id: r.trip, role: r.role });
  MY.dropGate(r.trip);
  LS.set('tfr.name', r.name);
  UI.who = null;
  App.go('#/t/' + r.trip + '/overview');
}

/* 4 PIN boxes over a real (transparent) input; pad = also draw a number pad that types into the boxes */
function pinBoxes(inp, label) {
  const cells = [0, 1, 2, 3].map(() => h('span', { class: 'pb', 'aria-hidden': 'true' }));
  const draw = () => { const n = inp.value.length, f = document.activeElement === inp; cells.forEach((c, i) => { c.classList.toggle('on', i < n); c.classList.toggle('cur', f && i === Math.min(n, 3)); }); };
  inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 4); draw(); });
  inp.addEventListener('focus', draw); inp.addEventListener('blur', draw);
  inp._draw = draw; draw();
  return h('div', { class: 'pinbox' }, label ? h('span', { class: 'pbl' }, ic('key', 15), label) : null, h('div', { class: 'pbs' }, cells, inp));
}
function pinPad(inputs) {
  const target = back => back ? inputs.slice().reverse().find(x => x.value) || inputs[0] : inputs.find(x => x.value.length < 4) || inputs[inputs.length - 1];
  const press = k => { const t = target(k === 'del'); t.value = k === 'del' ? t.value.slice(0, -1) : (t.value + k).slice(0, 4); t._draw(); };
  return h('div', { class: 'pinpad' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map(k => k === '' ? h('span')
    : h('button', { type: 'button', class: 'pk', 'aria-label': k === 'del' ? '刪除一位' : k, onclick: () => press(k) }, k === 'del' ? ic('backspace', 24) : k)));
}

/* 「你是誰？」: pick a name + PIN, or join as a new member */
function whoCard(id, g) {
  const st = UI.who;
  const err = h('p', { class: 'err small', role: 'alert' });
  const fail = x => {
    if (x && x.message === 'bad_gate') { MY.dropGate(id); UI.who = null; toast(ERR.bad_gate, 'err'); App.render(); return; }
    err.textContent = errText(x);
  };
  setMemColors(g.members);
  const trip = (MY.list().find(t => t.id === id) || {}).name || id;
  const tripLbl = h('div', { class: 'row wtrip' }, tile('mountain', coverOf(id), 30), h('b', { class: 'ell' }, trip));
  const back = label => h('button', { type: 'button', class: 'btn link wback', onclick: () => { st.view = 'list'; st.name = ''; App.render(); } }, ic('chevl', 16), label);
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const pinIn = (label, id_) => { const p = pinInput(label, id_); p.setAttribute('inputmode', coarse ? 'none' : 'numeric'); return p; };
  if (st.view === 'pin') {
    const m = g.members.find(x => x.name === st.name);
    if (!m) { st.view = 'list'; return whoCard(id, g); }
    const p1 = pinIn(m.pin ? 'PIN' : '設定 PIN', 'w-pin'), p2 = m.pin ? null : pinIn('再次輸入 PIN', 'w-pin2');
    const btn = h('button', { class: 'btn pri big wgo', type: 'submit' }, m.pin ? '登入' : '設定 PIN 並登入', ic('chevr', 18));
    if (!coarse) setTimeout(() => p1.focus(), 30);
    return h('form', { class: 'col wpin', onsubmit: async e => {
      e.preventDefault(); err.textContent = '';
      const bad = pinCheck(p1, p2); if (bad) { err.textContent = bad; return; }
      btn.disabled = true;
      try {
        const r = await rpc('tfr_pin_login', { p_gate: g.gate, p_name: m.name, p_pin: p1.value });
        if (r && r.ok) return loggedIn(r);
        p1.value = ''; p1._draw(); if (p2) { p2.value = ''; p2._draw(); }
        err.textContent = r && r.err === 'member_locked' ? lockText(r.until) : 'PIN 不正確，尚餘 ' + (r && r.left) + ' 次機會。';
        if (!coarse) p1.focus();
      } catch (x) { fail(x); } finally { btn.disabled = false; }
    } },
    tripLbl,
    h('div', { class: 'wme' }, avatar(m.name, 72), h('div', { class: 'row' }, h('b', null, m.name), m.name === g.owner ? tagIc('crown', 'amber', '擁有人', 18) : null)),
    m.pin ? pinBoxes(p1, 'PIN') : [h('p', { class: 'note' }, '第一次登入：請設定你的 4 位數字 PIN，之後每次登入都需要輸入。'), pinBoxes(p1, '設定 PIN'), pinBoxes(p2, '再次輸入')],
    pinPad(p2 ? [p1, p2] : [p1]), err, btn, back('不是我'));
  }
  if (st.view === 'new') {
    const n = h('input', { class: 'in', id: 'w-name', value: LS.get('tfr.name', ''), maxlength: 30, placeholder: '同行者會看到這個名稱', 'aria-label': '你的名稱' });
    const p1 = pinInput('PIN', 'w-npin'), p2 = pinInput('再次輸入 PIN', 'w-npin2');
    const btn = h('button', { class: 'btn pri big wgo', type: 'submit' }, '加入旅程', ic('chevr', 18));
    setTimeout(() => n.focus(), 30);
    return h('form', { class: 'col wnew', onsubmit: async e => {
      e.preventDefault(); err.textContent = '';
      const nm = n.value.trim();
      if (!nm) { err.textContent = '請輸入你的名稱。'; return; }
      if (g.members.some(x => x.name.toLowerCase() === nm.toLowerCase())) { err.textContent = '名單上已有「' + nm + '」。如果這是你，請返回名單選擇自己的名稱。'; return; }
      const bad = pinCheck(p1, p2); if (bad) { err.textContent = bad; return; }
      btn.disabled = true;
      try { loggedIn(await rpc('tfr_pin_join', { p_gate: g.gate, p_name: nm, p_pin: p1.value })); }
      catch (x) { fail(x); } finally { btn.disabled = false; }
    } },
    tripLbl, h('div', { class: 'row' }, tile('userplus', 'green', 40), h('h1', null, '我是新成員')),
    icoIn('user', n), pinBoxes(p1, '設定 4 位數字 PIN'), pinBoxes(p2, '再次輸入 PIN'),
    h('p', { class: 'lockln' }, ic('lock', 13), 'PIN 用來確認身份，請勿與他人分享。'), err, btn, back('返回名單'));
  }
  const mark = m => m.name === g.owner ? tagIc('crown', 'amber', '擁有人', 18) : m.pin ? tagIc('key', 'green', '已設定 PIN', 18) : tagIc('sparkle', 'packing', '首次登入時設定 PIN', 18);
  return h('div', { class: 'col wlist' }, tripLbl, h('h1', null, '你是誰？'),
    h('div', { class: 'whogrid' },
      g.members.map(m => h('button', { type: 'button', class: 'card whobtn', onclick: () => { st.view = 'pin'; st.name = m.name; App.render(); } },
        h('span', { class: 'wmark' }, mark(m)), avatar(m.name, 64), h('b', null, m.name))),
      g.join ? h('button', { type: 'button', class: 'card whonew', onclick: () => { st.view = 'new'; App.render(); } }, tile('userplus', 'green', 64), h('b', null, '我是新成員')) : null),
    g.members.length ? null : h('p', { class: 'muted small' }, '此旅程未有成員。'),
    g.join ? null : h('p', { class: 'note' }, '擁有人已關閉自行加入。如你是新成員，請聯絡擁有人為你開戶。'),
    h('div', { class: 'row wfoot' },
      h('button', { type: 'button', class: 'btn link', onclick: () => { st.view = 'recover'; App.render(); } }, ic('buoy', 16), '擁有人忘記 PIN？'),
      h('button', { type: 'button', class: 'btn link', onclick: () => { MY.dropGate(id); UI.who = null; App.go('#/'); } }, ic('swap', 16), '使用其他旅程')));
}

/* owner: trip code + recovery code -> new PIN */
function recoverCard(id) {
  const err = h('p', { class: 'err small', role: 'alert' });
  const c = h('input', { class: 'in', id: 'r-code', autocomplete: 'off', placeholder: 'XXXX-XXXX-XXXX-XXXX', style: 'font-family:ui-monospace,monospace;text-transform:uppercase' });
  const p1 = pinInput('新 PIN', 'r-pin'), p2 = pinInput('再次輸入新 PIN', 'r-pin2');
  const btn = h('button', { class: 'btn pri', type: 'submit' }, '重設 PIN 並登入');
  setTimeout(() => c.focus(), 30);
  return h('form', { class: 'card col', onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    if (c.value.replace(/[^a-z0-9]/gi, '').length !== 16) { err.textContent = '復原碼共 16 個字元。'; return; }
    const bad = pinCheck(p1, p2); if (bad) { err.textContent = bad; return; }
    btn.disabled = true;
    try {
      const r = await rpc('tfr_owner_recover', { p_trip: id, p_code: c.value, p_pin: p1.value });
      if (!r || !r.ok) { err.textContent = '復原碼不正確。'; return; }
      toast('已重設 PIN'); loggedIn(r);
    } catch (x) { err.textContent = errText(x); } finally { btn.disabled = false; }
  } },
  cardHead('buoy', 'red', '以復原碼重設 PIN'),
  h('p', { class: 'muted small' }, '只限旅程擁有人。輸入建立旅程時取得的擁有人復原碼，再設定新的 PIN。重設後，擁有人在其他裝置的登入會失效。'),
  field('旅程代碼', h('input', { class: 'in', value: id, readonly: true })), field('擁有人復原碼', c), field('新的 4 位數字 PIN', p1), field('再次輸入新 PIN', p2), err, btn,
  h('button', { type: 'button', class: 'btn link sm wback', onclick: () => { UI.who.view = 'list'; App.render(); } }, ic('chevl', 15), '返回'));
}

/* recovery code box (shown once): the button only works after the tick */
function recoveryBox(code, onDone, label) {
  const cb = h('input', { type: 'checkbox', id: 'rc-ok' });
  const btn = h('button', { type: 'button', class: 'btn pri', disabled: true, onclick: onDone }, label || '完成');
  cb.addEventListener('change', () => { btn.disabled = !cb.checked; });
  const copy = () => (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(() => toast('已複製'), () => toast('請手動抄低'));
  return h('div', { class: 'col' },
    h('p', null, '這是你作為擁有人的復原碼，', h('b', null, '只會顯示這一次'), '。如你忘記自己的 PIN，可以用「旅程代碼＋復原碼」重設。'),
    h('div', { class: 'row' }, h('code', { class: 'rcode grow', id: 'rcode' }, code), h('button', { type: 'button', class: 'btn', onclick: copy }, '複製')),
    h('p', { class: 'small muted' }, '請把復原碼抄低或儲存在安全的地方，不要分享給同行者。伺服器只儲存加密後的版本，之後無法再次顯示；如遺失，可在「成員與設定」產生新的復原碼。'),
    h('label', { class: 'row' }, cb, '我已抄低或儲存復原碼'),
    h('div', { class: 'row end' }, btn));
}
/* a dialog that cannot be dismissed until the code is confirmed */
function recoveryModal(code, then) {
  const bg = h('div', { class: 'modal-bg' });
  bg.append(h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '擁有人復原碼' },
    h('h2', null, '擁有人復原碼'), recoveryBox(code, () => { bg.remove(); if (then) then(); })));
  document.body.append(bg);
  setTimeout(() => $('#rc-ok') && $('#rc-ok').focus(), 30);
}

/* ---------- landing ---------- */
/* section title on the landing page: tile + h2 + ⓘ + anything at the right */
function secHead(icn, sec, title, info, ...right) {
  const ib = infoBtn(info, '關於「' + title + '」');
  return [h('div', { class: 'row sechead' }, tile(icn, sec, 36), h('h2', null, title), ib, h('span', { class: 'grow' }), right), ib ? ib._tip : null];
}
/* trip card cover: soft mountains in one of six colours (fixed per trip) */
const COVERS = ['itinerary', 'packing', 'overview', 'calendar', 'budget', 'map'];
const coverOf = id => COVERS[Array.from(String(id)).reduce((a, ch) => a + ch.charCodeAt(0), 0) % COVERS.length];
function cover(sec, badge) {
  const P = (d, o) => h('path', { d, fill: 'currentColor', opacity: o });
  return h('div', { class: 'cover c-' + secOf(sec) },
    h('svg', { viewBox: '0 0 360 64', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
      P('M0 64L70 36L140 64ZM150 64L250 12L345 64Z', 0.22), P('M90 64L180 18L270 64ZM235 64L320 32L400 64Z', 0.34), P('M-10 64L60 46L130 64ZM175 64L255 38L330 64Z', 0.5)),
    badge);
}
const FEATS = [['list', 'itinerary', '行程'], ['map', 'map', '地圖'], ['checksq', 'checklist', '待辦'], ['suitcase', 'packing', '行李'], ['wallet', 'budget', '預算'], ['info', 'info', '資訊']];
PAGES.home = page => {
  const mine = MY.list();
  const badge = t => {
    if (!MY.session(t.id)) return h('span', { class: 'cvtag' }, ic('lock', 13), '需要登入');
    if (!D.valid(t.start)) return h('span', { class: 'cvtag' }, ic('sparkle', 13), '規劃中');
    const n = D.diff(D.today(), t.start);
    if (n > 0) return h('span', { class: 'cvtag', title: '出發前 ' + n + ' 天' }, ic('plane', 13), h('span', { class: 'sr' }, '出發前 '), n + ' 天');
    if (D.diff(D.today(), t.end || t.start) >= 0) return h('span', { class: 'cvtag' }, ic('nav', 13), '旅程進行中');
    return h('span', { class: 'cvtag' }, ic('checkc', 13), '已完成');
  };
  const card = t => {
    const ok = D.valid(t.start), days = ok ? D.diff(t.start, t.end || t.start) + 1 : 0;
    return h('a', { class: 'card tcard', href: MY.session(t.id) ? '#/t/' + t.id + '/overview' : '#/j/' + t.id },
      cover(coverOf(t.id), badge(t)),
      h('div', { class: 'tbody' }, h('h3', { class: 'ell' }, t.name || t.id),
        h('div', { class: 'row tmeta' },
          ok ? h('span', { class: 'tm' }, ic('cal', 14), D.md(t.start) + '–' + D.md(t.end || t.start)) : h('span', { class: 'tm' }, ic('hash', 14), t.id),
          days ? h('span', { class: 'tm' }, ic('clock', 14), days + ' 天') : null,
          h('span', { class: 'grow' }),
          t.role === 'view' && MY.session(t.id) ? h('span', { class: 'tag c-gray' }, ic('eye', 12), '只可檢視') : null,
          t.n ? h('span', { class: 'tm' }, ic('users', 14), h('span', { class: 'sr' }, '成員 '), t.n) : null)));
  };
  add(page, [
    topBar(),
    h('section', { class: 'hero' },
      h('div', { class: 'intro' },
        h('h1', null, '與同行者', h('br'), '一起規劃旅程'),
        h('div', { class: 'row wrap htags' }, h('span', { class: 'tag c-green' }, ic('user', 13), '毋須註冊'), h('span', { class: 'tag c-blue' }, ic('cloudok', 13), '即時同步'),
          h('span', { class: 'tag c-violet' }, ic('key', 13), '各自 PIN 登入')),
        h('ul', { class: 'feats', 'aria-label': '功能' }, FEATS.map(([i, s, l]) => h('li', { class: 'c-' + secOf(s) }, tile(i, s, 48), h('span', null, l)))),
        h('div', { class: 'row wrap' }, h('a', { class: 'btn pri big', href: '#/new' }, ic('plus', 18), '建立新旅程'),
          h('a', { class: 'btn big', href: '#explore', onclick: e => { e.preventDefault(); $('#explore').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth' }); } }, ic('compass', 18), '探索'))),
      joinForm('')),
    h('section', { class: 'col homesec' },
      secHead('home', 'overview', '我的旅程', '旅程記錄只儲存於此裝置，清除瀏覽器資料後需重新輸入旅程密碼及 PIN。'),
      h('div', { class: 'grid tripcards' }, mine.map(card),
        h('a', { class: 'card newcard', href: '#/new' }, tile('plus', 'overview', 44), h('b', null, '建立新旅程')))),
    exploreSection()
  ]);
};

function exploreSection() {
  const st = UI.explore = UI.explore || { q: '', f: 'all' };
  const list = h('div', { class: 'grid xcards' }, h('p', { class: 'muted' }, '載入中…'));
  const q = h('input', { class: 'in', type: 'search', placeholder: '目的地或旅程名稱', 'aria-label': '搜尋目的地或旅程名稱', value: st.q });
  const chips = h('div', { class: 'chips xchips', role: 'tablist', 'aria-label': '篩選' });
  const F = [['all', '全部'], ['drive', '自駕', 'car', 'itinerary'], ['short', '7 天內', 'clock', 'calendar'], ['long', '8 天以上', 'cal', 'overview']];
  let data = [];
  const draw = () => {
    chips.textContent = '';
    add(chips, F.map(([v, l, i, s]) => h('button', { type: 'button', class: 'chip' + (s ? ' c-' + secOf(s) : ''), role: 'tab', 'aria-selected': st.f === v ? 'true' : 'false', onclick: () => { st.f = v; draw(); } }, i ? ic(i, 16) : null, l)));
    const rows = data.filter(t => st.f === 'all' || (st.f === 'drive' ? t.transport === '自駕' : st.f === 'short' ? t.days.length <= 7 : t.days.length >= 8));
    list.textContent = '';
    if (!rows.length) { list.append(h('p', { class: 'empty' }, data.length ? '沒有符合篩選的行程。' : '暫時未有公開行程。你可以在「成員與設定」申請公開自己的旅程。')); return; }
    add(list, rows.map(t => {
      const km = t.days.reduce((a, d) => a + (+d.km || 0), 0), n = t.days.reduce((a, d) => a + d.stops.length, 0);
      return h('a', { class: 'card xcard', href: '#/p/' + t.id },
        h('div', { class: 'row' }, h('span', { class: 'tag c-violet' }, ic('cal', 12), t.days.length + ' 天'),
          t.transport ? h('span', { class: 'tag c-teal' }, ic(t.transport === '自駕' ? 'car' : 'route', 12), t.transport) : null, h('span', { class: 'grow' }),
          t.month ? h('span', { class: 'small muted' }, h('span', { class: 'sr' }, '出發月份：'), (+t.month.slice(5, 7)) + '月') : null),
        h('h3', { class: 'ell' }, t.name || t.dest || '旅程'),
        h('div', { class: 'row xmeta' },
          km ? h('span', { class: 'tm c-teal' }, ic('route', 14), h('span', { class: 'sr' }, '約 '), km.toLocaleString() + ' 公里') : null,
          h('span', { class: 'tm c-calendar' }, ic('pin', 14), h('span', { class: 'sr' }, '地點 '), n),
          t.budget ? h('span', { class: 'tm c-budget' }, ic('wallet', 14), h('span', { class: 'sr' }, '每人約 '), money(t.budget.lo, t.budget.cur) + '–' + Number(t.budget.hi).toLocaleString()) : null,
          h('span', { class: 'grow' }),
          h('span', { class: 'tm' }, ic('user', 14), h('span', { class: 'sr' }, '分享者：'), t.author || '匿名旅人')));
    }));
  };
  const load = async () => {
    try { data = await rpc('tfr_public_list', { p_q: st.q, p_offset: 0 }) || []; } catch (e) { data = []; list.textContent = ''; list.append(h('p', { class: 'muted' }, errText(e))); return; }
    draw();
  };
  load();
  return h('section', { id: 'explore', class: 'col homesec' },
    secHead('compass', 'map', '探索公開行程', '由其他旅人分享，可一鍵複製到你的旅程再修改。公開行程只顯示每日景點及路線；預約資料、待辦、行李、支出明細及成員資料一律不會公開。',
      h('form', { class: 'xsearch', role: 'search', onsubmit: e => { e.preventDefault(); st.q = q.value; load(); } }, h('label', { class: 'sinp' }, ic('search', 18), q))),
    chips, list);
}

/* ---------- #/j/<id>: trip password (if this device has no gate yet), then 「你是誰？」 ---------- */
PAGES.join = async (page, [id]) => {
  if (MY.session(id)) { App.go('#/t/' + id + '/overview'); return; }
  const st = UI.who && UI.who.id === id ? UI.who : (UI.who = { id, view: 'list', name: '' });
  const wrap = h('div', { class: 'whowrap' });
  add(page, [topBar('#/'), wrap]);
  if (st.view === 'recover') { wrap.append(recoverCard(id)); return; }
  const g = MY.gate(id);
  if (!g) {
    add(wrap, [joinForm(id), h('p', { class: 'small', style: 'text-align:center;margin-top:10px' },
      h('button', { type: 'button', class: 'btn link sm', onclick: () => { st.view = 'recover'; App.render(); } }, ic('buoy', 15), '擁有人忘記 PIN？以復原碼重設'))]);
    setTimeout(() => $('#j-pass') && $('#j-pass').focus(), 50);
    return;
  }
  if (!st.fresh || st.fresh.gate !== g.gate) {                 // refresh the member list once per visit
    wrap.append(h('p', { class: 'muted' }, '載入中…'));
    try {
      const r = await rpc('tfr_whois', { p_gate: g.gate });
      if (!r || !r.ok) throw new Error('bad_gate');
      st.fresh = Object.assign({}, r, { at: g.at }); MY.setGate(id, st.fresh);
    } catch (x) {
      if (x.message === 'bad_gate') { MY.dropGate(id); st.fresh = null; }
      else { wrap.textContent = ''; wrap.append(h('p', { class: 'err' }, errText(x))); return; }
    }
    if (App.route.name === 'join' && App.route.args[0] === id) App.render();
    return;
  }
  wrap.append(whoCard(id, st.fresh));
};

/* ---------- #/new ---------- */
PAGES.create = page => {
  const st = UI.create = UI.create || { step: 1, name: '', dest: '', country: '', lccy: '', start: '', end: '', cur: 'CAD', transport: '自駕', tpl: 'drive', me: LS.get('tfr.name', ''), people: [], pass: '', pin: '', pin2: '', code: '', trip: '' };
  const err = h('p', { class: 'err small', role: 'alert' });
  const bind = (k, a) => h('input', Object.assign({ class: 'in', value: st[k], oninput: e => { st[k] = e.target.value; } }, a || {}));
  const sel = (k, opts, label) => h('select', { class: 'in', 'aria-label': label || null, onchange: e => { st[k] = e.target.value; } }, opts.map(o => Array.isArray(o) ? h('option', { value: o[0], selected: st[k] === o[0] }, o[1]) : o));
  const TPL_IC = { none: ['box', 'gray'], basic: ['idcard', 'violet'], drive: ['car', 'teal'], city: ['building', 'indigo'] };
  let body;
  if (st.step === 1) {
    const tipT = [['none', '空白', '不加入任何項目']].concat(Object.keys(TEMPLATES).map(k => [k, TEMPLATES[k].label, TEMPLATES[k].desc]));
    const tib = infoBtn('範本會預先加入常用的待辦及行李項目：' + tipT.map(t => t[1] + '（' + t[2] + '）').join('；') + '。想參考別人的行程？可到首頁「探索公開行程」直接複製。', '關於範本');
    body = [h('div', { class: 'card cform' },
        icoIn('tag', bind('name', { placeholder: '例如：冰島環島九日', maxlength: 60, 'aria-label': '旅程名稱' })),
        h('div', { class: 'icoin cfield c-teal' }, ic('globe', 18), countryBtn(st.country, c => { st.country = c[0]; st.dest = c[1]; st.lccy = c[4]; App.render(); }, 'c-country'),
          st.country ? h('span', { class: 'lpick', title: '當地貨幣（自動）' }, h('span', { class: 'tag c-cyan lface' }, st.lccy), h('span', { class: 'sr' }, '當地貨幣：' + ccyTxt(st.lccy) + '（自動）')) : null),
        h('div', { class: 'cf2' }, icoF('plane', 'blue', bind('start', { type: 'date', 'aria-label': '出發日期' })), icoF('house', 'orange', bind('end', { type: 'date', 'aria-label': '回程日期' }))),
        h('div', { class: 'cf2' }, icoF('wallet', 'amber', h('select', { class: 'in', 'aria-label': '結算貨幣（分帳及預算）', onchange: e => { st.cur = e.target.value; } }, ccyOptions(st.cur)), true),
          icoF('car', 'teal', sel('transport', [['自駕', '自駕'], ['公共交通', '公共交通'], ['步行為主', '步行為主'], ['其他', '其他']], '交通方式'), true))),
      h('div', { class: 'row sechead' }, tile('sparkle', 'orange', 32), h('h2', null, '範本'), tib), tib._tip,
      h('div', { class: 'tplgrid', role: 'radiogroup', 'aria-label': '範本' }, tipT.map(([k, l, d]) =>
        h('button', { type: 'button', class: 'card tplc', role: 'radio', 'aria-checked': st.tpl === k ? 'true' : 'false', title: d, onclick: () => { st.tpl = k; App.render(); } },
          tile(TPL_IC[k] ? TPL_IC[k][0] : 'doc', TPL_IC[k] ? TPL_IC[k][1] : 'gray', 40), h('b', null, l))))];
  } else if (st.step === 2) {
    const nn = h('input', { class: 'in', id: 'np', placeholder: '新增同行者名稱', maxlength: 30, 'aria-label': '新增同行者名稱' });
    const addP = () => { const v = nn.value.trim(); if (v && !st.people.includes(v) && v !== st.me) st.people.push(v); App.render(); setTimeout(() => $('#np') && $('#np').focus(), 0); };
    nn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addP(); } });
    const pib = infoBtn('先輸入名稱，方便分配待辦、行李及分帳。建立後可在「成員與設定」為他們開戶，或讓他們以旅程連結及密碼自行加入。', '關於同行成員');
    body = [h('div', { class: 'card cform' }, icoIn('user', bind('me', { maxlength: 30, placeholder: '同行者會看到這個名稱', 'aria-label': '你的名稱' }))),
      h('div', { class: 'card cform' }, h('div', { class: 'row cardhead' }, tile('users', 'members', 30), h('h2', null, '同行成員'), h('span', { class: 'grow' }), pib), pib._tip,
        st.people.length ? h('ul', { class: 'list' }, st.people.map(n => h('li', null, avatar(n, 32), h('b', { class: 'grow' }, n),
          h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': '移除 ' + n, title: '移除', onclick: () => { st.people = st.people.filter(x => x !== n); App.render(); } }, ic('x', 17))))) : null,
        h('div', { class: 'memadd' }, nn, h('button', { type: 'button', class: 'btn icon big', 'aria-label': '新增同行者', title: '新增同行者', onclick: addP }, ic('plus', 20))))];
  } else if (st.step === 3) {
    const pin = (k, label) => { const i = h('input', { class: 'in pin', type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 4, autocomplete: 'off', value: st[k], 'aria-label': label });
      const b = pinBoxes(i, label); i.addEventListener('input', () => { st[k] = i.value; }); return b; };
    const kib = infoBtn('旅程密碼用來進入旅程，請連同旅程連結分享給同行者。每位成員另有自己的 4 位數字 PIN，用來確認身份。你會成為此旅程的擁有人，可以為成員開戶、重設 PIN 及設定權限。旅程頁面不會被搜尋器收錄。', '關於密碼及 PIN');
    body = [h('div', { class: 'card cform' }, h('div', { class: 'row cardhead' }, tile('lock', 'indigo', 30), h('h2', null, '旅程密碼'), h('span', { class: 'grow' }), kib), kib._tip,
        icoIn('lock', bind('pass', { type: 'password', autocomplete: 'new-password', placeholder: '最少 4 個字元', 'aria-label': '旅程密碼（最少 4 個字元）' }))),
      h('div', { class: 'card cform cpins' }, pin('pin', '你的 PIN'), pin('pin2', '再次輸入 PIN'))];
  } else {
    body = recoveryBox(st.code, () => { const id = st.trip; UI.create = null; App.go('#/t/' + id + '/overview'); shareModal(id, true); }, '我已抄低，進入旅程');
  }
  const next = () => {
    err.textContent = '';
    if (st.step === 1) {
      if (!st.name.trim()) return err.textContent = '請輸入旅程名稱。';
      if (!D.valid(st.start) || !D.valid(st.end)) return err.textContent = '請選擇出發及回程日期。';
      if (D.diff(st.start, st.end) < 0) return err.textContent = '回程日期不能早於出發日期。';
      if (D.diff(st.start, st.end) > 89) return err.textContent = '旅程最長 90 天。';
    }
    if (st.step === 2 && !st.me.trim()) return err.textContent = '請輸入你的名稱。';
    st.step++; App.render();
  };
  const create = async btn => {
    err.textContent = '';
    if (st.pass.length < 4) return err.textContent = '旅程密碼最少 4 個字元。';
    if (!/^\d{4}$/.test(st.pin)) return err.textContent = 'PIN 必須為 4 位數字。';
    if (st.pin !== st.pin2) return err.textContent = '兩次輸入的 PIN 不相同。';
    btn.disabled = true;
    try {
      const meta = { name: st.name.trim(), dest: st.dest.trim(), country: st.country || '', lccy: st.lccy || st.cur, start: st.start, end: st.end, cur: st.cur, transport: st.transport, people: st.people, budget: { total: 0, cats: {} } };
      const r = await rpc('tfr_create', { p_pass: st.pass, p_name: st.me.trim(), p_pin: st.pin, p_meta: meta });
      LS.set('tfr.name', st.me.trim());
      MY.setSession(r.trip, { token: r.token, name: r.name, role: r.role, owner: r.owner });
      MY.put({ id: r.trip, name: meta.name, dest: meta.dest, start: meta.start, end: meta.end, n: st.people.length + 1, role: 'edit' });
      T.open(r.trip);
      T.docs['meta/trip'] = { d: meta, r: 1, b: r.name, u: new Date().toISOString() };
      const n = D.diff(st.start, st.end) + 1;
      for (let i = 0; i < n; i++) T.set('day', 'd' + String(i + 1).padStart(2, '0'), { title: '', start: '09:00', note: '', stops: [] });
      if (st.tpl !== 'none') applyTemplate(st.tpl);
      for (let i = 0; i < 80 && T.q.length && T.status !== 'offline'; i++) await new Promise(f => setTimeout(f, 150));   // upload the days first
      Object.assign(st, { step: 4, code: r.recovery, trip: r.trip, pass: '', pin: '', pin2: '' });
      App.render();
    } catch (x) { err.textContent = errText(x); btn.disabled = false; }
  };
  const STEPS = [['tag', '基本'], ['users', '成員'], ['lock', '密碼'], ['buoy', '復原碼']];
  add(page, [
    topBar('#/'),
    h('div', { class: 'col cwrap' },
      st.step === 4 ? h('span', { class: 'tag c-green', style: 'align-self:flex-start' }, ic('checkc', 13), '旅程已建立') : h('a', { class: 'clink', href: '#/' }, ic('chevl', 15), '我的旅程'),
      h('h1', null, '建立新旅程'),
      h('ol', { class: 'cstep' }, STEPS.map(([i, l], k) => h('li', { class: k + 1 < st.step ? 'done' : k + 1 === st.step ? 'cur' : null, 'aria-current': k + 1 === st.step ? 'step' : null },
        h('span', { class: 'sc', 'aria-hidden': 'true' }, ic(k + 1 < st.step ? 'check' : i, 18)), h('span', { class: 'stl' }, h('span', { class: 'sr' }, '第 ' + (k + 1) + ' 步：'), l, k + 1 < st.step ? h('span', { class: 'sr' }, '（已完成）') : null)))),
      body, err,
      st.step === 4 ? null : h('div', { class: 'row cnav' },
        st.step > 1 ? h('button', { type: 'button', class: 'btn big', onclick: () => { st.step--; App.render(); } }, ic('chevl', 18), '上一步') : null,
        st.step < 3 ? h('button', { type: 'button', class: 'btn pri big grow', onclick: next }, '下一步', ic('chevr', 18))
          : h('button', { type: 'button', class: 'btn pri big grow', onclick: e => create(e.currentTarget) }, ic('check', 18), '建立旅程')))
  ]);
};

/* share dialog: link + code (password is never shown) */
function shareModal(id, fresh) {
  const link = shareLink(id);
  const copy = txt => { (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast('已複製'), () => toast('請手動複製')); };
  modal(fresh ? '旅程已建立' : '邀請同行者', h('div', { class: 'col' },
    h('p', null, '把以下連結及旅程密碼分享給同行者。對方打開連結並輸入旅程密碼後，選擇自己的名稱及輸入 PIN 即可登入；新成員可以自行加入（擁有人可在「成員與設定」關閉）。'),
    field('旅程連結', h('div', { class: 'row' }, h('input', { class: 'in grow', readonly: true, value: link, onfocus: e => e.target.select() }), h('button', { type: 'button', class: 'btn', onclick: () => copy(link) }, '複製'))),
    field('旅程代碼', h('div', { class: 'row' }, h('input', { class: 'in grow', readonly: true, value: id }), h('button', { type: 'button', class: 'btn', onclick: () => copy(id) }, '複製'))),
    h('p', { class: 'small muted' }, '旅程密碼不會顯示在這裏，請另行告知同行者。')), [{ label: '完成', cls: 'pri' }]);
}

/* ---------- #/p/<id> public trip ---------- */
PAGES.public = async (page, [id]) => {
  page.append(topBar());
  const box = h('div', { class: 'col' }, h('p', { class: 'muted' }, '載入中…'));
  page.append(box);
  let t;
  try { t = await rpc('tfr_public_get', { p_trip: id }); } catch (e) { box.textContent = ''; box.append(h('p', { class: 'err' }, errText(e))); return; }
  box.textContent = '';
  if (!t) { add(box, [h('h1', null, '找不到公開行程'), h('p', { class: 'muted' }, '此行程不存在，或已轉回私人。'), h('a', { href: '#/' }, '返回首頁')]); return; }
  document.title = (t.name || '公開行程') + '・TripFreeRider';
  const km = t.days.reduce((a, d) => a + (+d.km || 0), 0), nStops = t.days.reduce((a, d) => a + d.stops.length, 0);
  const longest = t.days.reduce((m, d, i) => (+d.km || 0) > m[1] ? [i, +d.km] : m, [0, 0]);
  const stays = new Set(t.days.map(d => d.stay).filter(Boolean));
  const mapEl = h('div', { class: 'card pad0' });
  MB.token().then(tok => {
    if (!tok) return;
    const u = MB.overviewUrl(tok, t.days, 960, 520);
    if (u) mapEl.append(h('img', { class: 'mapimg', src: u, alt: '全程路線圖', loading: 'lazy', style: 'border-radius:0' }));
  });
  const copyLink = () => (navigator.clipboard ? navigator.clipboard.writeText(location.href) : Promise.reject()).then(() => toast('已複製連結'), () => toast('請手動複製網址'));
  add(box, [
    h('a', { href: '#/', onclick: e => { e.preventDefault(); App.go('#/'); setTimeout(() => $('#explore') && $('#explore').scrollIntoView(), 300); } }, '‹ 返回探索公開行程'),
    h('div', { class: 'ph' }, h('div', null, h('span', { class: 'pill g' }, '公開行程・唯讀'), h('h1', { style: 'margin-top:6px' }, t.name || '旅程'),
      h('p', { class: 'sub' }, [t.days.length + ' 天', t.month ? (+t.month.slice(5, 7)) + '月出發' : '', t.transport, km ? '約 ' + km.toLocaleString() + ' 公里' : '', nStops + ' 個地點', t.author ? '由 ' + t.author + ' 分享' : '由匿名旅人分享'].filter(Boolean).join('・'))),
    h('div', { class: 'row wrap' }, h('button', { type: 'button', class: 'btn', onclick: copyLink }, '複製連結'), h('button', { type: 'button', class: 'btn pri', onclick: () => copyPublic(t) }, '複製到我的旅程'))),
    h('div', { class: 'split' },
      h('div', { class: 'main' }, mapEl,
        t.days.map((d, i) => h('article', { class: 'card col', style: 'gap:6px' },
          h('div', { class: 'row wrap' }, h('b', null, '第 ' + (i + 1) + ' 天'), h('span', { class: 'b' }, d.title || ''), h('span', { class: 'grow' }),
            d.km ? h('span', { class: 'muted small' }, '駕駛 ' + d.km + ' 公里・' + dur(d.min)) : null),
          h('ol', { class: 'small', style: 'margin:0;padding-left:20px' }, d.stops.map(s => h('li', null, h('b', null, s.name), s.dur ? h('span', { class: 'muted' }, '・停留 ' + dur(s.dur)) : null, s.note ? h('div', { class: 'muted' }, s.note) : null))),
          d.stay ? h('div', { class: 'small muted' }, '住宿：' + d.stay) : null))),
      h('aside', { class: 'aside' },
        t.budget ? h('div', { class: 'card' }, h('h2', null, '預算參考'), h('p', { style: 'font-size:16px;font-weight:700;margin-top:6px' }, '每人約 ' + money(t.budget.lo, t.budget.cur) + ' – ' + Number(t.budget.hi).toLocaleString()),
          h('p', { class: 'small muted' }, '由分享者選擇以範圍顯示，不提供明細。')) : null,
        h('div', { class: 'card' }, h('h2', null, '行程概況'), h('ul', { class: 'list small' },
          longest[1] ? h('li', null, h('span', { class: 'grow' }, '最長車程'), '第 ' + (longest[0] + 1) + ' 天・' + longest[1] + ' 公里') : null,
          stays.size ? h('li', null, h('span', { class: 'grow' }, '住宿地點'), stays.size + ' 處') : null,
          h('li', null, h('span', { class: 'grow' }, '地點'), nStops + ' 個'))),
        h('div', { class: 'card warn' }, h('h2', null, '此頁不包含'), h('p', { class: 'small', style: 'margin-top:4px' }, '預約編號、確認書、待辦、行李、支出明細、資訊頁內容及成員資料均不會公開。')))
    )
  ]);
};

function copyPublic(t) {
  const nm = h('input', { class: 'in', value: t.name || '', maxlength: 60 });
  const sd = h('input', { class: 'in', type: 'date' });
  const me = h('input', { class: 'in', value: LS.get('tfr.name', ''), maxlength: 30 });
  const pw = h('input', { class: 'in', type: 'password', autocomplete: 'new-password' });
  const p1 = pinInput('PIN', 'c-pin'), p2 = pinInput('再次輸入 PIN', 'c-pin2');
  const err = h('p', { class: 'err small', role: 'alert' });
  modal('複製此行程', h('div', { class: 'col' },
    h('p', { class: 'small muted' }, '只會複製每日景點、次序及路線。複製後成為你自己的私人旅程，可自由修改。'),
    field('旅程名稱', nm), field('新的出發日期', sd), field('你的名稱', me), field('旅程密碼（最少 4 個字元）', pw),
    h('div', { class: 'grid', style: '--min:140px' }, field('你的 PIN（4 位數字）', p1), field('再次輸入 PIN', p2)), err),
  [{ label: '取消' }, { label: '確認複製', cls: 'pri', fn: async () => {
    err.textContent = '';
    if (!D.valid(sd.value)) { err.textContent = '請選擇出發日期。'; return false; }
    if (!me.value.trim()) { err.textContent = '請輸入你的名稱。'; return false; }
    if (pw.value.length < 4) { err.textContent = '旅程密碼最少 4 個字元。'; return false; }
    const bad = pinCheck(p1, p2); if (bad) { err.textContent = bad; return false; }
    try {
      const end = D.add(sd.value, Math.max(t.days.length, 1) - 1);
      const meta = { name: nm.value.trim() || t.name || '旅程', dest: t.dest || '', start: sd.value, end, cur: (t.budget && t.budget.cur) || 'CAD', transport: t.transport || '', people: [], budget: { total: 0, cats: {} }, copiedFrom: t.id };
      const r = await rpc('tfr_create', { p_pass: pw.value, p_name: me.value.trim(), p_pin: p1.value, p_meta: meta });
      LS.set('tfr.name', me.value.trim());
      MY.setSession(r.trip, { token: r.token, name: r.name, role: r.role, owner: r.owner });
      MY.put({ id: r.trip, name: meta.name, start: meta.start, end, n: 1, role: 'edit' });
      T.open(r.trip);
      T.docs['meta/trip'] = { d: meta, r: 1, b: r.name, u: new Date().toISOString() };
      t.days.forEach((d, i) => T.set('day', 'd' + String(i + 1).padStart(2, '0'), {
        title: d.title || '', start: '09:00', note: '', stay: d.stay ? { name: d.stay } : null,
        stops: d.stops.map((s, j) => ({ id: uid(), name: s.name, lon: s.lon, lat: s.lat, dur: s.dur || 60, tag: '', note: s.note || '', done: false }))
      }));
      App.go('#/t/' + r.trip + '/itinerary');
      recoveryModal(r.recovery, () => toast('已複製到你的旅程'));
    } catch (x) { err.textContent = errText(x); return false; }
  } }]);
}
