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

/* ---------- entry: trip code + trip password (landing and #/j/<id>) -> gate -> 「你是誰？」 ---------- */
function joinForm(code) {
  const err = h('p', { class: 'err small', role: 'alert' });
  const c = h('input', { class: 'in', id: 'j-code', value: code || '', placeholder: '例如 k3xq9z2a', autocomplete: 'off', required: true });
  const p = h('input', { class: 'in', id: 'j-pass', type: 'password', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn pri', type: 'submit' }, '下一步');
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
  h('h2', null, '進入旅程'), h('p', { class: 'muted small' }, '輸入同行者分享的旅程代碼及旅程密碼，下一步選擇你的名稱。'),
  field('旅程連結或代碼', c), field('旅程密碼', p), err, btn);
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

/* 「你是誰？」: pick a name + PIN, or join as a new member */
function whoCard(id, g) {
  const st = UI.who;
  const err = h('p', { class: 'err small', role: 'alert' });
  const fail = x => {
    if (x && x.message === 'bad_gate') { MY.dropGate(id); UI.who = null; toast(ERR.bad_gate, 'err'); App.render(); return; }
    err.textContent = errText(x);
  };
  const back = h('button', { type: 'button', class: 'btn link sm', onclick: () => { st.view = 'list'; st.name = ''; App.render(); } }, '‹ 返回名單');
  let body;
  if (st.view === 'pin') {
    const m = g.members.find(x => x.name === st.name);
    if (!m) { st.view = 'list'; return whoCard(id, g); }
    const p1 = pinInput('PIN', 'w-pin'), p2 = m.pin ? null : pinInput('再次輸入 PIN', 'w-pin2');
    const btn = h('button', { class: 'btn pri', type: 'submit' }, m.pin ? '登入' : '設定 PIN 並登入');
    body = h('form', { class: 'col', onsubmit: async e => {
      e.preventDefault(); err.textContent = '';
      const bad = pinCheck(p1, p2); if (bad) { err.textContent = bad; return; }
      btn.disabled = true;
      try {
        const r = await rpc('tfr_pin_login', { p_gate: g.gate, p_name: m.name, p_pin: p1.value });
        if (r && r.ok) return loggedIn(r);
        p1.value = ''; if (p2) p2.value = '';
        err.textContent = r && r.err === 'member_locked' ? lockText(r.until) : 'PIN 不正確，尚餘 ' + (r && r.left) + ' 次機會。';
        p1.focus();
      } catch (x) { fail(x); } finally { btn.disabled = false; }
    } },
    h('div', { class: 'row' }, avatar(m.name, 36), h('div', { class: 'grow' }, h('b', { style: 'font-size:15px' }, m.name),
      m.name === g.owner ? h('span', { class: 'pill g', style: 'margin-left:6px' }, '擁有人') : null)),
    m.pin ? field('你的 4 位數字 PIN', p1)
      : [h('p', { class: 'note' }, '這是你第一次登入。請設定你的 4 位數字 PIN，之後每次登入都需要輸入。'), field('設定 PIN', p1), field('再次輸入 PIN', p2)],
    err, btn, back);
    setTimeout(() => p1.focus(), 30);
  } else if (st.view === 'new') {
    const n = h('input', { class: 'in', id: 'w-name', value: LS.get('tfr.name', ''), maxlength: 30, placeholder: '同行者會看到這個名稱' });
    const p1 = pinInput('PIN', 'w-npin'), p2 = pinInput('再次輸入 PIN', 'w-npin2');
    const btn = h('button', { class: 'btn pri', type: 'submit' }, '加入旅程');
    body = h('form', { class: 'col', onsubmit: async e => {
      e.preventDefault(); err.textContent = '';
      const nm = n.value.trim();
      if (!nm) { err.textContent = '請輸入你的名稱。'; return; }
      if (g.members.some(x => x.name.toLowerCase() === nm.toLowerCase())) { err.textContent = '名單上已有「' + nm + '」。如果這是你，請返回名單選擇自己的名稱。'; return; }
      const bad = pinCheck(p1, p2); if (bad) { err.textContent = bad; return; }
      btn.disabled = true;
      try { loggedIn(await rpc('tfr_pin_join', { p_gate: g.gate, p_name: nm, p_pin: p1.value })); }
      catch (x) { fail(x); } finally { btn.disabled = false; }
    } },
    h('h3', null, '我是新成員'), field('你的名稱', n), field('設定 4 位數字 PIN', p1, '登入時用來確認身份，請勿與他人分享。'), field('再次輸入 PIN', p2), err, btn, back);
    setTimeout(() => n.focus(), 30);
  } else {
    body = h('div', { class: 'col' },
      g.members.length ? h('ul', { class: 'list wholist' }, g.members.map(m => h('li', null,
        h('button', { type: 'button', class: 'whobtn', onclick: () => { st.view = 'pin'; st.name = m.name; App.render(); } },
          avatar(m.name, 32), h('span', { class: 'grow' }, h('b', null, m.name),
            m.pin ? null : h('span', { class: 'tiny muted', style: 'display:block' }, '未設定 PIN，首次登入時設定')),
          m.name === g.owner ? h('span', { class: 'pill g' }, '擁有人') : null, h('span', { class: 'muted', 'aria-hidden': 'true' }, '›')))))
        : h('p', { class: 'muted small' }, '此旅程未有成員。'),
      g.join ? h('button', { type: 'button', class: 'btn', onclick: () => { st.view = 'new'; App.render(); } }, '＋ 我是新成員')
        : h('p', { class: 'note' }, '擁有人已關閉自行加入。如你是新成員，請聯絡擁有人為你開戶。'));
  }
  return h('div', { class: 'card col' },
    h('div', null, h('h2', { style: 'font-size:16px' }, '你是誰？'),
      h('p', { class: 'muted small' }, st.view === 'list' ? '選擇你的名稱，再輸入你的 4 位數字 PIN。' : '旅程代碼 ' + id)),
    body,
    h('div', { class: 'row between wrap', style: 'margin-top:4px' },
      h('button', { type: 'button', class: 'btn link sm', onclick: () => { MY.dropGate(id); UI.who = null; App.go('#/'); } }, '使用其他旅程'),
      h('button', { type: 'button', class: 'btn link sm', onclick: () => { st.view = 'recover'; App.render(); } }, '擁有人忘記 PIN？')));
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
  h('h2', { style: 'font-size:16px' }, '以復原碼重設 PIN'),
  h('p', { class: 'muted small' }, '只限旅程擁有人。輸入建立旅程時取得的擁有人復原碼，再設定新的 PIN。重設後，擁有人在其他裝置的登入會失效。'),
  field('旅程代碼', h('input', { class: 'in', value: id, readonly: true })), field('擁有人復原碼', c), field('新的 4 位數字 PIN', p1), field('再次輸入新 PIN', p2), err, btn,
  h('button', { type: 'button', class: 'btn link sm', onclick: () => { UI.who.view = 'list'; App.render(); } }, '‹ 返回'));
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
PAGES.home = page => {
  const mine = MY.list();
  add(page, [
    topBar(),
    h('section', { class: 'hero' },
      h('div', { class: 'intro' },
        h('span', { class: 'k' }, '自由行規劃工具'),
        h('h1', null, '與同行者一起規劃', h('br'), '每一段旅程'),
        h('p', { class: 'muted', style: 'max-width:520px' }, '行程、日曆、待辦、行李、預算與地圖集中於同一處。毋須註冊帳戶，把旅程連結及密碼分享給同行者，各人以自己的名稱及 PIN 登入，即可共同編輯並即時同步。'),
        h('div', { class: 'row wrap' }, h('a', { class: 'btn pri', href: '#/new' }, '建立新旅程'),
          h('a', { class: 'btn', href: '#explore', onclick: e => { e.preventDefault(); $('#explore').scrollIntoView({ behavior: 'smooth' }); } }, '探索公開行程'))),
      h('div', { class: 'join' }, joinForm(''))),
    h('section', { class: 'col', style: 'margin-top:18px' },
      h('div', { class: 'ph' }, h('div', null, h('h2', { style: 'font-size:16px' }, '我的旅程'), h('p', { class: 'muted small' }, '旅程記錄只儲存於此裝置，清除瀏覽器資料後需重新輸入旅程密碼及 PIN。'))),
      h('div', { class: 'grid tripcards' },
        mine.map(t => h('a', { class: 'card tcard', href: MY.session(t.id) ? '#/t/' + t.id + '/overview' : '#/j/' + t.id },
          h('div', { class: 'row' }, h('span', { class: 'daypill' }, countdown(t) || '規劃中'), h('span', { class: 'grow' }),
            !MY.session(t.id) ? h('span', { class: 'pill p' }, '需要登入') : t.role === 'view' ? h('span', { class: 'pill' }, '只可檢視') : null),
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

/* ---------- #/j/<id>: trip password (if this device has no gate yet), then 「你是誰？」 ---------- */
PAGES.join = async (page, [id]) => {
  if (MY.session(id)) { App.go('#/t/' + id + '/overview'); return; }
  const st = UI.who && UI.who.id === id ? UI.who : (UI.who = { id, view: 'list', name: '' });
  const wrap = h('div', { style: 'max-width:440px;margin:24px auto;width:100%' });
  add(page, [topBar(), wrap]);
  if (st.view === 'recover') { wrap.append(recoverCard(id)); return; }
  const g = MY.gate(id);
  if (!g) {
    add(wrap, [joinForm(id), h('p', { class: 'small', style: 'text-align:center;margin-top:10px' },
      h('button', { type: 'button', class: 'btn link sm', onclick: () => { st.view = 'recover'; App.render(); } }, '擁有人忘記 PIN？以復原碼重設'))]);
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
  const sel = (k, opts) => h('select', { class: 'in', onchange: e => { st[k] = e.target.value; } }, opts.map(o => Array.isArray(o) ? h('option', { value: o[0], selected: st[k] === o[0] }, o[1]) : o));
  let body;
  if (st.step === 1) {
    body = h('div', { class: 'col' },
      h('div', { class: 'grid', style: '--min:220px' },
        field('旅程名稱', bind('name', { placeholder: '例如：冰島環島九日', maxlength: 60 })),
        field('目的地國家', countryBtn(st.country, c => { st.country = c[0]; st.dest = c[1]; st.lccy = c[4]; App.render(); }, 'c-country'),
          st.country ? '當地貨幣：' + ccyTxt(st.lccy) + '（自動）' : '選擇後會自動設定當地貨幣。'),
        field('出發日期', bind('start', { type: 'date' })),
        field('回程日期', bind('end', { type: 'date' })),
        field('結算貨幣', sel('cur', ccyOptions(st.cur)), '分帳及預算以此貨幣計算'),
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
      h('p', { class: 'small muted' }, '先輸入名稱，方便分配待辦、行李及分帳。建立後可在「成員與設定」為他們開戶，或讓他們以旅程連結及密碼自行加入。'),
      h('ul', { class: 'list' }, st.people.map(n => h('li', null, avatar(n), h('span', { class: 'grow' }, n),
        h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { st.people = st.people.filter(x => x !== n); App.render(); } }, '移除')))),
      h('div', { class: 'row' }, nn, h('button', { type: 'button', class: 'btn', onclick: addP }, '新增')));
  } else if (st.step === 3) {
    const pin = k => bind(k, { type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 4, autocomplete: 'off', class: 'in pin' });
    body = h('div', { class: 'col' },
      h('p', { class: 'small muted' }, '旅程密碼用來進入旅程，請連同旅程連結分享給同行者。每位成員另有自己的 4 位數字 PIN，用來確認身份。旅程頁面不會被搜尋器收錄。'),
      field('旅程密碼（最少 4 個字元）', bind('pass', { type: 'password', autocomplete: 'new-password' })),
      h('div', { class: 'grid', style: '--min:160px' },
        field('你的 PIN（4 位數字）', pin('pin'), '只有你知道，登入時使用。'), field('再次輸入 PIN', pin('pin2'))),
      h('p', { class: 'small muted' }, '你會成為此旅程的擁有人，可以為成員開戶、重設 PIN 及設定權限。'));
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
  add(page, [
    topBar(),
    h('div', { class: 'card col', style: 'max-width:760px;width:100%;margin:8px auto;gap:14px;padding:18px 20px' },
      h('div', { class: 'row between wrap' }, st.step === 4 ? h('span', { class: 'pill g' }, '旅程已建立') : h('a', { href: '#/' }, '‹ 返回我的旅程'), h('span', { class: 'muted small' }, '步驟 ' + st.step + ' / 4')),
      h('div', null, h('h1', null, '建立新旅程'), h('p', { class: 'muted' }, '只需填寫基本資料，其餘可於建立後隨時修改。')),
      h('div', { class: 'steps' }, ['基本資料', '同行成員', '密碼與 PIN', '復原碼'].map((l, i) => h('span', { 'aria-current': st.step === i + 1 ? 'step' : null }, '第 ' + (i + 1) + ' 步 ' + l))),
      body, err,
      h('div', { class: 'row between' },
        st.step > 1 && st.step < 4 ? h('button', { type: 'button', class: 'btn', onclick: () => { st.step--; App.render(); } }, '上一步') : h('span'),
        st.step === 4 ? h('span') : st.step < 3 ? h('button', { type: 'button', class: 'btn pri', onclick: next }, '下一步') : h('button', { type: 'button', class: 'btn pri', onclick: e => create(e.currentTarget) }, '建立旅程')))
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
