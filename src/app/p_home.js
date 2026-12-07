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

function topBar() {
  return h('header', { class: 'top' }, h('a', { href: '#/', class: 'brand' }, 'TripFreeRider'), h('span', { class: 'grow' }),
    h('a', { class: 'btn ghost', href: '#/', onclick: e => { const j = $('#join'); if (j) { e.preventDefault(); j.scrollIntoView({ behavior: 'smooth' }); $('#j-code').focus(); } } }, '以邀請碼加入'),
    h('a', { class: 'btn pri', href: '#/new' }, '＋ 建立新旅程'));
}

function countdown(t) {
  const today = D.today();
  if (!D.valid(t.start)) return '';
  const n = D.diff(today, t.start);
  if (n > 0) return '出發前 ' + n + ' 天';
  if (D.diff(today, t.end || t.start) >= 0) return '旅程進行中';
  return '已完成';
}

/* ---------- login form (used on landing and #/j/<id>) ---------- */
function joinForm(code) {
  const err = h('p', { class: 'err small', role: 'alert' });
  const c = h('input', { class: 'in', id: 'j-code', value: code || '', placeholder: '例如 k3xq9z2a', autocomplete: 'off', required: true });
  const p = h('input', { class: 'in', id: 'j-pass', type: 'password', autocomplete: 'current-password', required: true });
  const n = h('input', { class: 'in', id: 'j-name', value: LS.get('tfr.name', ''), placeholder: '同行者會看到這個名稱', maxlength: 30, required: true });
  const btn = h('button', { class: 'btn pri', type: 'submit' }, '進入旅程');
  return h('form', { class: 'card col join', id: 'join', onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const id = tripCode(c.value);
    if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(id)) { err.textContent = '旅程代碼格式不正確。'; return; }
    if (!n.value.trim()) { err.textContent = '請輸入你的名稱。'; return; }
    btn.disabled = true;
    try {
      const r = await rpc('tfr_login', { p_trip: id, p_pass: p.value, p_name: n.value.trim() });
      if (!r || !r.ok) { err.textContent = '旅程代碼或密碼不正確。'; return; }
      LS.set('tfr.name', n.value.trim());
      MY.setSession(r.trip, { token: r.token, name: r.name, role: r.role });
      MY.put({ id: r.trip, role: r.role });
      App.go('#/t/' + r.trip + '/overview');
    } catch (x) { err.textContent = errText(x); } finally { btn.disabled = false; }
  } },
  h('h2', null, '加入旅程'), h('p', { class: 'muted small' }, '輸入同行者分享的旅程代碼及密碼。'),
  field('旅程連結或代碼', c), field('旅程密碼', p), field('你的名稱', n), err, btn);
}

/* ---------- landing ---------- */
PAGES.home = page => {
  const mine = MY.list();
  add(page, [
    topBar(),
    h('section', { class: 'hero' },
      h('div', { class: 'intro' },
        h('span', { class: 'k' }, '自由行規劃工具'),
        h('h1', null, '與同行者一起規劃', h('br'), '每一段旅程'),
        h('p', { class: 'muted', style: 'max-width:520px' }, '行程、日曆、待辦、行李、預算與地圖集中於同一處。毋須註冊帳戶，把旅程連結及密碼分享給同行者，即可共同編輯並即時同步。'),
        h('div', { class: 'row wrap' }, h('a', { class: 'btn pri', href: '#/new' }, '建立新旅程'),
          h('a', { class: 'btn', href: '#explore', onclick: e => { e.preventDefault(); $('#explore').scrollIntoView({ behavior: 'smooth' }); } }, '探索公開行程'))),
      h('div', { class: 'join' }, joinForm(''))),
    h('section', { class: 'col', style: 'margin-top:18px' },
      h('div', { class: 'ph' }, h('div', null, h('h2', { style: 'font-size:16px' }, '我的旅程'), h('p', { class: 'muted small' }, '旅程記錄只儲存於此裝置，清除瀏覽器資料後需重新輸入密碼。'))),
      h('div', { class: 'grid tripcards' },
        mine.map(t => h('a', { class: 'card tcard', href: MY.session(t.id) ? '#/t/' + t.id + '/overview' : '#/j/' + t.id },
          h('div', { class: 'row' }, h('span', { class: 'daypill' }, countdown(t) || '規劃中'), h('span', { class: 'grow' }),
            !MY.session(t.id) ? h('span', { class: 'pill p' }, '需重新登入') : t.role === 'view' ? h('span', { class: 'pill' }, '只可檢視') : null),
          h('h3', null, t.name || t.id),
          h('span', { class: 'muted small' }, D.valid(t.start) ? D.range(t.start, t.end) + '・' + (D.diff(t.start, t.end) + 1) + ' 天' + (t.n ? '・' + t.n + ' 位成員' : '') : '代碼 ' + t.id))),
        h('a', { class: 'card newcard', href: '#/new' }, h('b', { style: 'font-size:15px;color:var(--ink)' }, '＋ 建立新旅程'), h('span', { class: 'small' }, '可由範本開始，或複製公開行程')))),
    exploreSection()
  ]);
};

function exploreSection() {
  const st = UI.explore = UI.explore || { q: '', f: 'all' };
  const list = h('div', { class: 'grid', style: '--min:260px' }, h('p', { class: 'muted' }, '載入中…'));
  const q = h('input', { class: 'in', type: 'search', placeholder: '搜尋目的地或旅程名稱', value: st.q, style: 'min-width:220px' });
  const chips = h('div', { class: 'chips', role: 'tablist', 'aria-label': '篩選' });
  const F = [['all', '全部'], ['drive', '自駕'], ['short', '7 天或以下'], ['long', '8 天或以上']];
  let data = [];
  const draw = () => {
    chips.textContent = '';
    add(chips, F.map(([v, l]) => h('button', { type: 'button', class: 'chip', role: 'tab', 'aria-selected': st.f === v ? 'true' : 'false', onclick: () => { st.f = v; draw(); } }, l)));
    const rows = data.filter(t => st.f === 'all' || (st.f === 'drive' ? t.transport === '自駕' : st.f === 'short' ? t.days.length <= 7 : t.days.length >= 8));
    list.textContent = '';
    if (!rows.length) { list.append(h('p', { class: 'empty' }, data.length ? '沒有符合篩選的行程。' : '暫時未有公開行程。你可以在「成員與設定」申請公開自己的旅程。')); return; }
    add(list, rows.map(t => {
      const km = t.days.reduce((a, d) => a + (+d.km || 0), 0), n = t.days.reduce((a, d) => a + d.stops.length, 0);
      return h('a', { class: 'card tcard', href: '#/p/' + t.id },
        h('div', { class: 'row' }, h('span', { class: 'daypill' }, t.days.length + ' 天'), t.transport ? h('span', { class: 'pill' }, t.transport) : null),
        h('h3', null, t.name || t.dest || '旅程'),
        h('span', { class: 'muted small' }, [t.dest, t.month ? (+t.month.slice(5, 7)) + '月出發' : '', km ? '約 ' + km.toLocaleString() + ' 公里' : '', n + ' 個地點'].filter(Boolean).join('・')),
        h('span', { class: 'small ell' }, t.days.slice(0, 4).map(d => d.title).filter(Boolean).join('・')),
        t.budget ? h('span', { class: 'small' }, '每人約 ' + money(t.budget.lo, t.budget.cur) + ' – ' + Number(t.budget.hi).toLocaleString()) : null,
        h('span', { class: 'tiny muted' }, t.author ? '由 ' + t.author + ' 分享' : '由匿名旅人分享'));
    }));
  };
  const load = async () => {
    try { data = await rpc('tfr_public_list', { p_q: st.q, p_offset: 0 }) || []; } catch (e) { data = []; list.textContent = ''; list.append(h('p', { class: 'muted' }, errText(e))); return; }
    draw();
  };
  load();
  return h('section', { id: 'explore', class: 'col', style: 'margin-top:22px' },
    h('div', { class: 'ph' }, h('div', null, h('h2', { style: 'font-size:16px' }, '探索公開行程'),
      h('p', { class: 'muted small', style: 'max-width:640px' }, '由其他旅人分享，可一鍵複製到你的旅程再修改。公開行程只顯示每日景點及路線；預約資料、待辦、行李、支出明細及成員資料一律不會公開。')),
    h('form', { class: 'row', onsubmit: e => { e.preventDefault(); st.q = q.value; load(); } }, h('label', { class: 'sr' }, '搜尋目的地'), q, h('button', { class: 'btn', type: 'submit' }, '搜尋'))),
    chips, list);
}

/* ---------- #/j/<id> ---------- */
PAGES.join = (page, [id]) => {
  if (MY.session(id)) { App.go('#/t/' + id + '/overview'); return; }
  add(page, [topBar(), h('div', { style: 'max-width:420px;margin:24px auto;width:100%' }, joinForm(id))]);
  setTimeout(() => $('#j-pass') && $('#j-pass').focus(), 50);
};

/* ---------- #/new ---------- */
PAGES.create = page => {
  const st = UI.create = UI.create || { step: 1, name: '', dest: '', start: '', end: '', cur: 'HKD', transport: '自駕', tpl: 'drive', me: LS.get('tfr.name', ''), people: [], pass: '', vpass: '' };
  const err = h('p', { class: 'err small', role: 'alert' });
  const bind = (k, a) => h('input', Object.assign({ class: 'in', value: st[k], oninput: e => { st[k] = e.target.value; } }, a || {}));
  const sel = (k, opts) => h('select', { class: 'in', onchange: e => { st[k] = e.target.value; } }, opts.map(o => Array.isArray(o) ? h('option', { value: o[0], selected: st[k] === o[0] }, o[1]) : o));
  let body;
  if (st.step === 1) {
    body = h('div', { class: 'col' },
      h('div', { class: 'grid', style: '--min:220px' },
        field('旅程名稱', bind('name', { placeholder: '例如：冰島環島九日', maxlength: 60 })),
        field('目的地', bind('dest', { placeholder: '例如：冰島', maxlength: 40 })),
        field('出發日期', bind('start', { type: 'date' })),
        field('回程日期', bind('end', { type: 'date' })),
        field('結算貨幣', sel('cur', ccyOptions(st.cur))),
        field('交通方式', sel('transport', [['自駕', '自駕'], ['公共交通', '公共交通'], ['步行為主', '步行為主'], ['其他', '其他']]))),
      h('h3', { style: 'margin-top:6px' }, '由範本開始'),
      h('div', { class: 'grid', style: '--min:180px' }, [['none', '空白', '不加入任何項目']].concat(Object.keys(TEMPLATES).map(k => [k, TEMPLATES[k].label, TEMPLATES[k].desc])).map(([k, l, d]) =>
        h('label', { class: 'card row top', style: 'cursor:pointer' + (st.tpl === k ? ';border-color:var(--pri);background:var(--priL)' : '') },
          h('input', { type: 'radio', name: 'tpl', checked: st.tpl === k, onchange: () => { st.tpl = k; App.render(); } }),
          h('span', null, h('b', null, l), h('span', { class: 'small muted', style: 'display:block' }, d))))),
      h('p', { class: 'small muted' }, '想參考別人的行程？可到首頁「探索公開行程」直接複製。'));
  } else if (st.step === 2) {
    const nn = h('input', { class: 'in grow', placeholder: '新增成員名稱', maxlength: 30 });
    const addP = () => { const v = nn.value.trim(); if (v && !st.people.includes(v) && v !== st.me) st.people.push(v); App.render(); setTimeout(() => $('#np') && $('#np').focus(), 0); };
    nn.id = 'np';
    nn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addP(); } });
    body = h('div', { class: 'col' },
      field('你的名稱', bind('me', { maxlength: 30, placeholder: '同行者會看到這個名稱' })),
      h('h3', { style: 'margin-top:6px' }, '同行成員'),
      h('p', { class: 'small muted' }, '先輸入名稱，方便分配待辦、行李及分帳。成員之後以連結及密碼加入時，輸入相同名稱即可。'),
      h('ul', { class: 'list' }, st.people.map(n => h('li', null, avatar(n), h('span', { class: 'grow' }, n),
        h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { st.people = st.people.filter(x => x !== n); App.render(); } }, '移除')))),
      h('div', { class: 'row' }, nn, h('button', { type: 'button', class: 'btn', onclick: addP }, '新增')));
  } else {
    body = h('div', { class: 'col' },
      h('p', { class: 'small muted' }, '旅程以密碼保護。任何人持有旅程代碼及密碼即可加入；你可另設「只供檢視」密碼。旅程頁面不會被搜尋器收錄。'),
      field('編輯密碼（必填，最少 4 個字元）', bind('pass', { type: 'password', autocomplete: 'new-password' })),
      field('檢視密碼（選填）', bind('vpass', { type: 'password', autocomplete: 'new-password' }), '持有檢視密碼的人只能查看，不能修改。'));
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
    if (st.pass.length < 4) return err.textContent = '編輯密碼最少 4 個字元。';
    if (st.vpass && st.vpass.length < 4) return err.textContent = '檢視密碼最少 4 個字元。';
    if (st.vpass && st.vpass === st.pass) return err.textContent = '檢視密碼不能與編輯密碼相同。';
    btn.disabled = true;
    try {
      const meta = { name: st.name.trim(), dest: st.dest.trim(), start: st.start, end: st.end, cur: st.cur, transport: st.transport, people: st.people, budget: { total: 0, cats: {} } };
      const r = await rpc('tfr_create', { p_pass: st.pass, p_name: st.me.trim(), p_meta: meta });
      LS.set('tfr.name', st.me.trim());
      MY.setSession(r.trip, { token: r.token, name: r.name, role: r.role });
      MY.put({ id: r.trip, name: meta.name, dest: meta.dest, start: meta.start, end: meta.end, n: st.people.length + 1, role: 'edit' });
      if (st.vpass) await rpc('tfr_set_pass', { p_token: r.token, p_kind: 'view', p_new: st.vpass }).catch(() => toast('檢視密碼未能設定，可稍後於「成員與設定」再設定。', 'err'));
      T.open(r.trip);
      T.docs['meta/trip'] = { d: meta, r: 1, b: r.name, u: new Date().toISOString() };
      const n = D.diff(st.start, st.end) + 1;
      for (let i = 0; i < n; i++) T.set('day', 'd' + String(i + 1).padStart(2, '0'), { title: '', start: '09:00', note: '', stops: [] });
      if (st.tpl !== 'none') applyTemplate(st.tpl);
      UI.create = null;
      App.go('#/t/' + r.trip + '/overview');
      shareModal(r.trip, true);
    } catch (x) { err.textContent = errText(x); btn.disabled = false; }
  };
  add(page, [
    topBar(),
    h('div', { class: 'card col', style: 'max-width:760px;width:100%;margin:8px auto;gap:14px;padding:18px 20px' },
      h('div', { class: 'row between wrap' }, h('a', { href: '#/' }, '‹ 返回我的旅程'), h('span', { class: 'muted small' }, '步驟 ' + st.step + ' / 3')),
      h('div', null, h('h1', null, '建立新旅程'), h('p', { class: 'muted' }, '只需填寫基本資料，其餘可於建立後隨時修改。')),
      h('div', { class: 'steps' }, ['基本資料', '同行成員', '分享與私隱'].map((l, i) => h('span', { 'aria-current': st.step === i + 1 ? 'step' : null }, '第 ' + (i + 1) + ' 步 ' + l))),
      body, err,
      h('div', { class: 'row between' },
        st.step > 1 ? h('button', { type: 'button', class: 'btn', onclick: () => { st.step--; App.render(); } }, '上一步') : h('span'),
        st.step < 3 ? h('button', { type: 'button', class: 'btn pri', onclick: next }, '下一步') : h('button', { type: 'button', class: 'btn pri', onclick: e => create(e.currentTarget) }, '建立旅程')))
  ]);
};

/* share dialog: link + code (password is never shown) */
function shareModal(id, fresh) {
  const link = shareLink(id);
  const copy = txt => { (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast('已複製'), () => toast('請手動複製')); };
  modal(fresh ? '旅程已建立' : '邀請同行者', h('div', { class: 'col' },
    h('p', null, '把以下連結及密碼分享給同行者。對方打開連結後輸入密碼及自己的名稱即可加入。'),
    field('旅程連結', h('div', { class: 'row' }, h('input', { class: 'in grow', readonly: true, value: link, onfocus: e => e.target.select() }), h('button', { type: 'button', class: 'btn', onclick: () => copy(link) }, '複製'))),
    field('旅程代碼', h('div', { class: 'row' }, h('input', { class: 'in grow', readonly: true, value: id }), h('button', { type: 'button', class: 'btn', onclick: () => copy(id) }, '複製'))),
    h('p', { class: 'small muted' }, '密碼不會顯示在這裏，請另行告知同行者。')), [{ label: '完成', cls: 'pri' }]);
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
  const err = h('p', { class: 'err small', role: 'alert' });
  modal('複製此行程', h('div', { class: 'col' },
    h('p', { class: 'small muted' }, '只會複製每日景點、次序及路線。複製後成為你自己的私人旅程，可自由修改。'),
    field('旅程名稱', nm), field('新的出發日期', sd), field('你的名稱', me), field('編輯密碼（最少 4 個字元）', pw), err),
  [{ label: '取消' }, { label: '確認複製', cls: 'pri', fn: async () => {
    err.textContent = '';
    if (!D.valid(sd.value)) { err.textContent = '請選擇出發日期。'; return false; }
    if (!me.value.trim()) { err.textContent = '請輸入你的名稱。'; return false; }
    if (pw.value.length < 4) { err.textContent = '密碼最少 4 個字元。'; return false; }
    try {
      const end = D.add(sd.value, Math.max(t.days.length, 1) - 1);
      const meta = { name: nm.value.trim() || t.name || '旅程', dest: t.dest || '', start: sd.value, end, cur: (t.budget && t.budget.cur) || 'HKD', transport: t.transport || '', people: [], budget: { total: 0, cats: {} }, copiedFrom: t.id };
      const r = await rpc('tfr_create', { p_pass: pw.value, p_name: me.value.trim(), p_meta: meta });
      LS.set('tfr.name', me.value.trim());
      MY.setSession(r.trip, { token: r.token, name: r.name, role: r.role });
      MY.put({ id: r.trip, name: meta.name, start: meta.start, end, n: 1, role: 'edit' });
      T.open(r.trip);
      T.docs['meta/trip'] = { d: meta, r: 1, b: r.name, u: new Date().toISOString() };
      t.days.forEach((d, i) => T.set('day', 'd' + String(i + 1).padStart(2, '0'), {
        title: d.title || '', start: '09:00', note: '', stay: d.stay ? { name: d.stay } : null,
        stops: d.stops.map((s, j) => ({ id: uid(), name: s.name, lon: s.lon, lat: s.lat, dur: s.dur || 60, tag: '', note: s.note || '', done: false }))
      }));
      App.go('#/t/' + r.trip + '/itinerary');
      toast('已複製到你的旅程');
    } catch (x) { err.textContent = errText(x); return false; }
  } }]);
}
