(() => {
'use strict';
/* tripfreerider v2 — core: helpers, storage, Supabase RPC, trip store + sync, router, shell.
   Pages register themselves in PAGES (see p_*.js). Everything is plain DOM, no framework. */

const SB = 'https://gxpprixomvlkwqqlbuiu.supabase.co';
const SBK = 'sb_publishable_mCKiEiIk7m_cEN1QMNGPcA_DGthWRj2';
const PAGES = {};          // name -> function (main element) ; trip pages get T loaded
const UI = {};             // per-page UI state that survives re-renders, e.g. UI.itin = {day: 0}

/* ---------- tiny helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'indeterminate', 'open']);
function h(tag, a, ...kids) {
  const el = tag === 'svg' || tag === 'path' || tag === 'circle' ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  if (a) for (const k in a) {
    const v = a[k];
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.setAttribute('class', v);
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'html') el.innerHTML = v;          // trusted static markup only (icons)
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  return add(el, kids);
}
function add(el, kids) {
  for (const k of kids.flat(9)) if (k != null && k !== false) el.append(k.nodeType ? k : String(k));
  return el;
}
function icon(d, size = 16) {
  return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, h('path', { d }));
}
const uid = () => Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* quota */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } }
};

/* ---------- dates (all 'YYYY-MM-DD' strings, treated as calendar dates) ---------- */
const WD = ['日', '一', '二', '三', '四', '五', '六'];
const D = {
  p(s) { const [y, m, d] = String(s || '').split('-').map(Number); return new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1)); },
  s(dt) { return dt.toISOString().slice(0, 10); },
  add(s, n) { const x = D.p(s); x.setUTCDate(x.getUTCDate() + n); return D.s(x); },
  diff(a, b) { return Math.round((D.p(b) - D.p(a)) / 864e5); },          // b - a in days
  today() { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); },
  md(s) { const x = D.p(s); return (x.getUTCMonth() + 1) + '月' + x.getUTCDate() + '日'; },
  ymd(s) { const x = D.p(s); return x.getUTCFullYear() + '年' + D.md(s); },
  wd(s) { return '（' + WD[D.p(s).getUTCDay()] + '）'; },
  short(s) { const x = D.p(s); return (x.getUTCMonth() + 1) + '/' + x.getUTCDate(); },
  valid(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || ''); },
  range(a, b) { if (!D.valid(a)) return ''; if (!D.valid(b) || a === b) return D.ymd(a); return D.ymd(a) + ' 至 ' + (a.slice(0, 4) === b.slice(0, 4) ? D.md(b) : D.ymd(b)); }
};
const hm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.round(m) % 60).padStart(2, '0');
const toMin = s => { const [a, b] = String(s || '0:0').split(':').map(Number); return (a || 0) * 60 + (b || 0); };
const dur = m => { m = Math.round(m || 0); return (m >= 60 ? Math.floor(m / 60) + ' 小時' : '') + (m % 60 ? (m >= 60 ? ' ' : '') + (m % 60) + ' 分鐘' : (m ? '' : '0 分鐘')); };

/* ---------- money ---------- */
const CCY = {
  HKD: ['港幣', 'HK$'], CAD: ['加幣', 'CA$'], ISK: ['冰島克朗', 'ISK '], EUR: ['歐元', '€'], USD: ['美元', 'US$'],
  JPY: ['日圓', '¥'], GBP: ['英鎊', '£'], TWD: ['新台幣', 'NT$'], CNY: ['人民幣', 'CN¥'], AUD: ['澳元', 'A$'],
  KRW: ['韓圜', '₩'], THB: ['泰銖', '฿'], SGD: ['新加坡元', 'S$'], CHF: ['瑞士法郎', 'CHF '], NOK: ['挪威克朗', 'NOK '],
  NZD: ['紐西蘭元', 'NZ$'], MYR: ['馬幣', 'RM ']
};
const NODEC = new Set(['ISK', 'JPY', 'KRW']);
function money(v, ccy, exact) {
  v = Number(v) || 0;
  const dec = NODEC.has(ccy) ? 0 : (exact && Math.abs(v) < 1000 && v % 1 ? 2 : 0);
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  return (v < 0 ? '−' : '') + ((CCY[ccy] || [0, ccy + ' '])[1]) + s;
}
const ccyOptions = sel => Object.keys(CCY).map(c => h('option', { value: c, selected: c === sel }, CCY[c][0] + ' ' + c));

/* ---------- people ---------- */
const PAL = ['#1D6FB0', '#B4530A', '#2F7D4F', '#6B4FA0', '#A23B5B', '#0F766E', '#7A5C12', '#475569'];
function colorOf(name) { let x = 0; for (const c of String(name || '')) x = (x * 31 + c.codePointAt(0)) >>> 0; return PAL[x % PAL.length]; }
const ini = n => Array.from(String(n || '?'))[0].toUpperCase();
const avatar = (n, size = 24) => h('span', { class: 'av', title: n, style: `width:${size}px;height:${size}px;font-size:${Math.round(size * .45)}px;background:${colorOf(n)}` }, ini(n));

/* ---------- toast / modal ---------- */
function toast(msg, kind) {
  const t = h('div', { class: 'toast' + (kind ? ' ' + kind : ''), role: 'status' }, msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 3800);
}
function modal(title, body, actions) {
  const prev = document.activeElement;
  const close = () => { bg.remove(); document.removeEventListener('keydown', esc); if (prev && prev.focus) prev.focus(); };
  const esc = e => { if (e.key === 'Escape') close(); };
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('h2', null, title), body,
    h('div', { class: 'row end', style: 'margin-top:14px' }, (actions || []).map(a => h('button', {
      type: 'button', class: 'btn ' + (a.cls || ''), onclick: async () => { if (a.fn && (await a.fn()) === false) return; close(); }
    }, a.label))));
  const bg = h('div', { class: 'modal-bg', onclick: e => { if (e.target === bg) close(); } }, box);
  document.body.append(bg);
  document.addEventListener('keydown', esc);
  const f = box.querySelector('input,select,textarea,button'); if (f) f.focus();
  return close;
}
function confirmBox(title, text, okLabel, fn, danger) {
  modal(title, h('p', null, text), [{ label: '取消' }, { label: okLabel, cls: danger ? 'danger' : 'pri', fn }]);
}

/* ---------- Supabase RPC ---------- */
const ERR = {
  bad_session: '登入已失效，請重新輸入密碼。', read_only: '你只有檢視權限。', locked: '嘗試次數過多，請 15 分鐘後再試。',
  bad_pass: '密碼需為 4 至 100 個字元。', not_yours: '這是其他成員的個人項目，不能修改。', too_large: '資料太大，未能儲存。',
  too_many: '此旅程的項目數量已達上限。', offline: '未能連線，變更已暫存於此裝置。', bad_confirm: '輸入的名稱不符。',
  no_request: '目前沒有公開申請。', last_editor: '旅程最少要有一位可編輯的成員。', bad_data: '資料格式不正確。', try_again: '請再試一次。',
  not_found: '找不到項目。'
};
const errText = e => ERR[e && e.message] || ('發生錯誤：' + ((e && e.message) || e));
async function rpc(fn, args) {
  let r;
  try {
    r = await fetch(SB + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: SBK, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) });
  } catch (e) { const x = new Error('offline'); x.offline = true; throw x; }
  const t = await r.text();
  let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { }
  if (!r.ok) {
    const x = new Error((j && j.message) || ('http_' + r.status)); x.status = r.status;
    if (r.status >= 500 && !(j && j.code === 'P0001')) x.offline = true;
    throw x;
  }
  return j;
}

/* ---------- trips remembered on this device ---------- */
const MY = {
  list() { return LS.get('tfr.trips', []); },
  put(t) { const l = MY.list().filter(x => x.id !== t.id); l.unshift(Object.assign({}, MY.get(t.id) || {}, t)); LS.set('tfr.trips', l.slice(0, 50)); },
  get(id) { return MY.list().find(x => x.id === id); },
  drop(id) { LS.set('tfr.trips', MY.list().filter(x => x.id !== id)); LS.del('tfr.s.' + id); LS.del('tfr.c.' + id); LS.del('tfr.q.' + id); },
  session(id) { return LS.get('tfr.s.' + id); },
  setSession(id, s) { LS.set('tfr.s.' + id, s); }
};

/* ---------- the open trip (store + sync) ---------- */
const T = {
  id: null, token: null, me: '', role: 'view', rev: 0, docs: {}, members: [], pub: null, hasView: false, q: [],
  status: 'ok', syncedAt: 0, busy: false,
  get canEdit() { return this.role === 'edit'; },
  open(id) {
    const s = MY.session(id);
    if (!s) return false;
    if (this.id === id && this.token === s.token) return true;
    const c = LS.get('tfr.c.' + id, {});
    Object.assign(this, { id, token: s.token, me: s.name, role: s.role, rev: c.rev || 0, docs: c.docs || {}, members: c.members || [], pub: c.pub || null, hasView: !!c.hasView, q: LS.get('tfr.q.' + id, []), status: 'ok', syncedAt: c.at || 0 });
    return true;
  },
  close() { this.id = null; this.token = null; },
  persist() { LS.set('tfr.c.' + this.id, { rev: this.rev, docs: this.docs, members: this.members, pub: this.pub, hasView: this.hasView, at: this.syncedAt }); LS.set('tfr.q.' + this.id, this.q); },
  doc(c, i) { const x = this.docs[c + '/' + i]; return x && x.d ? x.d : null; },
  info(c, i) { return this.docs[c + '/' + i] || null; },          // {d, r, b (by), u (updated), p (pending)}
  all(c) {
    const out = [];
    for (const k in this.docs) {
      const x = this.docs[k];
      if (!x.d || k.slice(0, k.indexOf('/')) !== c) continue;
      out.push(Object.assign({}, x.d, { id: k.slice(c.length + 1), _by: x.b, _at: x.u }));
    }
    return out.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  },
  meta() { return this.doc('meta', 'trip') || { name: '未命名旅程', start: D.today(), end: D.today(), cur: 'HKD' }; },
  days() { return this.all('day'); },
  dayDate(i) { return D.add(this.meta().start, i); },
  people() {                                   // joined members + names planned at creation
    const s = new Set(this.members.map(m => m.name));
    for (const n of (this.meta().people || [])) s.add(n);
    return Array.from(s);
  },
  write(c, i, data, mode = 'set') {
    if (!this.canEdit) { toast(ERR.read_only, 'err'); return; }
    const k = c + '/' + i, old = this.docs[k];
    let nd = mode === 'delete' ? null : mode === 'update' ? Object.assign({}, (old && old.d) || {}, data) : data;
    if (nd && (c === 'todo' || c === 'pack') && nd.scope === 'p') nd = Object.assign({}, nd, { owner: this.me });
    this.docs[k] = { d: nd, r: old ? old.r : 0, b: this.me, u: new Date().toISOString(), p: 1 };
    this.q.push({ c, i, d: mode === 'delete' ? null : data, m: mode });
    this.persist();
    App.changed();
    this.flush();
  },
  set(c, i, d) { this.write(c, i, d, 'set'); },
  update(c, i, d) { this.write(c, i, d, 'update'); },
  del(c, i) { this.write(c, i, null, 'delete'); },
  async flush() {
    if (this.flushing || !this.q.length) return;
    this.flushing = true; const id = this.id;
    try {
      while (this.q.length && this.id === id) {
        const w = this.q[0];
        try {
          const rev = await rpc('tfr_write', { p_token: this.token, p_coll: w.c, p_id: w.i, p_data: w.d, p_mode: w.m });
          if (this.id !== id) break;
          this.q.shift();
          const x = this.docs[w.c + '/' + w.i];
          if (x && !this.q.some(o => o.c === w.c && o.i === w.i)) { x.r = rev; delete x.p; }
          this.status = 'ok';
        } catch (e) {
          if (e.offline) { this.status = 'offline'; break; }
          this.q.shift();
          toast(errText(e), 'err');
          if (e.message === 'bad_session') { this.expired(); break; }
          this.rev = 0;                       // server refused: reload everything to undo the local change
        }
        this.persist();
      }
    } finally { this.flushing = false; }
    App.sidebarStatus();
    if (this.rev === 0) this.sync();
  },
  async sync() {
    if (!this.id || this.busy) return;
    if (this.q.length) { await this.flush(); if (this.q.length) return; }
    this.busy = true; const id = this.id;
    try {
      const since = this.rev;
      const r = await rpc('tfr_sync', { p_token: this.token, p_since: since });
      if (this.id !== id) return;
      let changed = false;
      if (since === 0) { this.docs = {}; changed = true; }
      for (const x of r.docs) {
        const k = x.c + '/' + x.i, cur = this.docs[k];
        if (cur && cur.p) continue;                 // our newer local write is still queued
        this.docs[k] = { d: x.d, r: x.r, b: x.b, u: x.u };
        changed = true;
      }
      if (JSON.stringify(r.members) !== JSON.stringify(this.members) || JSON.stringify(r.pub) !== JSON.stringify(this.pub) || r.role !== this.role) changed = true;
      Object.assign(this, { rev: r.rev, members: r.members, pub: r.pub, hasView: r.hasView, role: r.role, me: r.name, status: 'ok', syncedAt: Date.now() });
      MY.setSession(id, { token: this.token, name: r.name, role: r.role });
      const m = this.meta();
      MY.put({ id, name: m.name, dest: m.dest, start: m.start, end: m.end, n: this.people().length, role: r.role });
      this.persist();
      if (changed) App.changed(true);
    } catch (e) {
      if (e.message === 'bad_session') this.expired();
      else this.status = 'offline';
    } finally { this.busy = false; App.sidebarStatus(); }
  },
  expired() {
    LS.del('tfr.s.' + this.id);
    const id = this.id; this.close();
    toast(ERR.bad_session, 'err');
    App.go('#/j/' + id);
  }
};

/* ---------- route signature (must match tools/seed_iceland.py) ---------- */
function fnv(s) {
  let h1 = 0x811c9dc5;
  const b = new TextEncoder().encode(s);
  for (let i = 0; i < b.length; i++) { h1 ^= b[i]; h1 = Math.imul(h1, 0x01000193) >>> 0; }
  return h1.toString(16).padStart(8, '0');
}
/* start point of day index i: day.from, else previous day's stay */
function dayStart(days, i) { return (days[i] && days[i].from) || (i > 0 && days[i - 1].stay) || null; }
function dayPoints(days, i) {
  const d = days[i], s = dayStart(days, i), pts = [];
  if (s && s.lon != null) pts.push([s.lon, s.lat]);
  for (const x of d.stops || []) if (x.lon != null) pts.push([x.lon, x.lat]);
  if (d.stay && d.stay.lon != null) pts.push([d.stay.lon, d.stay.lat]);
  return pts;
}
const routeSig = pts => fnv(pts.map(p => Number(p[0]).toFixed(5) + ',' + Number(p[1]).toFixed(5)).join(';'));

/* ---------- app: router + shell ---------- */
const NAV = [
  ['規劃', [['overview', '總覽', 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z'],
    ['itinerary', '行程', 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01'],
    ['calendar', '日曆', 'M4 6h16v14H4zM4 10h16M9 3v4M15 3v4'],
    ['map', '地圖', 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14']]],
  ['準備', [['checklist', '待辦清單', 'M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11'],
    ['packing', '行李', 'M6 7h12v13H6zM9 7V4h6v3M6 12h12'],
    ['budget', '預算', 'M3 7h18v12H3zM3 11h18M7 15h4']]],
  ['共享', [['info', '資訊', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01'],
    ['members', '成員與設定', 'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8']]]
];
const TITLES = { overview: '總覽', itinerary: '行程', calendar: '日曆', map: '地圖', checklist: '待辦清單', packing: '行李', budget: '預算', info: '資訊', members: '成員與設定' };

const App = {
  route: { name: 'home', args: [] },
  pending: false,
  go(hash) { if (location.hash === hash) App.render(); else location.hash = hash; },
  parse() {
    const p = (location.hash || '#/').replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    if (!p.length) return { name: 'home', args: [] };
    if (p[0] === 'new') return { name: 'create', args: [] };
    if (p[0] === 'p' && p[1]) return { name: 'public', args: [p[1]] };
    if (p[0] === 'j' && p[1]) return { name: 'join', args: [p[1]] };
    if (p[0] === 't' && p[1]) return { name: TITLES[p[2]] ? p[2] : 'overview', trip: p[1], args: p.slice(3) };
    return { name: 'home', args: [] };
  },
  render() {
    const r = App.route = App.parse();
    const root = $('#app');
    App.pending = false;
    if (r.trip) {
      if (!T.open(r.trip)) { App.go('#/j/' + r.trip); return; }
      document.title = TITLES[r.name] + '・' + T.meta().name + '・TripFreeRider';
      let main = $('#main');
      if (!main || root.dataset.shell !== T.id) {
        root.textContent = '';
        root.dataset.shell = T.id;
        add(root, [
          h('div', { class: 'topbar' },
            h('button', { type: 'button', class: 'btn ghost sm', 'aria-label': '開啟選單', onclick: () => document.body.classList.toggle('nav-open') }, icon('M4 6h16M4 12h16M4 18h16')),
            h('b', { id: 'topname' })),
          h('nav', { id: 'side', 'aria-label': '旅程導覽' }),
          h('main', { id: 'main', tabindex: '-1' })]);
        main = $('#main');
        T.sync();
      }
      document.body.classList.remove('nav-open');
      App.sidebar();
      const keep = App.lastPage === r.name + r.trip ? window.scrollY : 0;
      main.textContent = '';
      const page = h('div', { class: 'page page-' + r.name });
      main.append(page);
      try { PAGES[r.name](page, r.args); } catch (e) { console.error(e); page.append(h('p', { class: 'err' }, '此頁未能顯示：' + e.message)); }
      window.scrollTo(0, keep);
      App.lastPage = r.name + r.trip;
    } else {
      T.close();
      root.dataset.shell = '';
      root.textContent = '';
      const page = h('div', { class: 'page solo page-' + r.name });
      root.append(page);
      document.title = 'TripFreeRider・自由行規劃';
      try { PAGES[r.name](page, r.args); } catch (e) { console.error(e); page.append(h('p', { class: 'err' }, '此頁未能顯示：' + e.message)); }
      App.lastPage = r.name;
    }
  },
  /* data changed: re-render unless the user is typing in the page */
  changed(fromServer) {
    if (!T.id || !App.route.trip) return;
    const a = document.activeElement;
    if (fromServer && a && $('#main') && $('#main').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox') { App.pending = true; return; }
    App.render();
  },
  sidebar() {
    const nav = $('#side'); if (!nav) return;
    const m = T.meta(), r = App.route;
    const todos = T.all('todo').filter(t => !t.done && (t.scope !== 'p' || t.owner === T.me)).length;
    const pack = T.all('pack').filter(t => !t.hidden && !t.done && (t.scope !== 'p' || t.owner === T.me)).length;
    const badges = { itinerary: T.days().length + ' 天', checklist: todos || '', packing: pack || '' };
    $('#topname').textContent = m.name;
    nav.textContent = '';
    add(nav, [
      h('a', { href: '#/', class: 'brand' }, 'TripFreeRider'),
      h('a', { href: '#/', class: 'tripcard', title: '切換旅程' },
        h('b', null, m.name),
        h('span', null, (D.valid(m.start) ? D.md(m.start) + ' – ' + D.md(m.end) : '') + '・' + T.people().length + ' 人')),
      NAV.map(([sec, items]) => h('div', { class: 'navsec' }, h('div', { class: 'navh' }, sec),
        items.map(([id, label, d]) => h('a', { href: '#/t/' + T.id + '/' + id, 'aria-current': r.name === id ? 'page' : null },
          icon(d), h('span', { class: 'grow' }, label), h('span', { class: 'badge' }, badges[id] || ''))))),
      h('div', { class: 'grow' }),
      h('div', { class: 'navfoot' },
        h('div', { id: 'syncst', class: 'syncst' }),
        h('div', { class: 'row' }, avatar(T.me, 28), h('span', { class: 'grow', style: 'font-weight:500' }, T.me, T.canEdit ? '' : h('span', { class: 'muted small' }, '（只可檢視）')),
          h('button', { type: 'button', class: 'btn link sm', onclick: () => confirmBox('登出此旅程', '登出後此裝置會刪除這個旅程的記錄，下次需重新輸入密碼。', '登出', async () => { try { await rpc('tfr_logout', { p_token: T.token }); } catch (e) { } MY.drop(T.id); T.close(); App.go('#/'); }) }, '登出')))
    ]);
    App.sidebarStatus();
  },
  sidebarStatus() {
    const el = $('#syncst'); if (!el) return;
    const n = T.q.length;
    let cls = 'ok', txt = '已同步・' + ago(T.syncedAt);
    if (T.status === 'offline') { cls = 'off'; txt = '離線' + (n ? '・' + n + ' 項未上載' : '・顯示已儲存資料'); }
    else if (n) { cls = 'busy'; txt = '同步中…'; }
    el.className = 'syncst ' + cls;
    el.textContent = '';
    add(el, [h('i'), txt]);
  }
};
function ago(t) {
  if (!t) return '未同步';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return '剛剛';
  if (s < 3600) return Math.floor(s / 60) + ' 分鐘前';
  if (s < 86400) return Math.floor(s / 3600) + ' 小時前';
  return Math.floor(s / 86400) + ' 日前';
}
function agoIso(iso) { return iso ? ago(Date.parse(iso)) : ''; }

/* shared page header */
function pageHead(title, sub, ...actions) {
  return h('div', { class: 'ph' }, h('div', null, h('h1', null, title), sub ? h('p', { class: 'sub' }, sub) : null),
    actions.length ? h('div', { class: 'row wrap' }, actions) : null);
}
/* segmented control: opts [[value,label]], cur, onpick */
function seg(opts, cur, onpick, label) {
  return h('div', { class: 'seg', role: 'tablist', 'aria-label': label || '' }, opts.map(([v, l]) =>
    h('button', { type: 'button', role: 'tab', 'aria-selected': v === cur ? 'true' : 'false', onclick: () => onpick(v) }, l)));
}
function field(label, input, hint) {
  return h('label', { class: 'f' }, h('span', null, label), input, hint ? h('small', { class: 'muted' }, hint) : null);
}
function readOnlyNote() { return T.canEdit ? null : h('p', { class: 'note' }, '你以「只可檢視」身份登入，不能修改內容。'); }

/* ---------- boot ---------- */
window.addEventListener('hashchange', App.render);
document.addEventListener('focusout', () => setTimeout(() => {
  const a = document.activeElement;
  if (App.pending && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) App.render();
}, 150));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && T.id) T.sync(); });
window.addEventListener('online', () => { if (T.id) T.sync(); });
setInterval(() => { if (T.id && document.visibilityState === 'visible') T.sync(); }, 20000);
setInterval(() => App.sidebarStatus(), 30000);
document.addEventListener('DOMContentLoaded', () => {
  App.render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => { });
});

'use strict';
/* Mapbox (cost-minimised) and exchange rates. */

/* ---------- Mapbox ----------
   Billing notes (keep usage low):
   - Static Images: one image per day card, lazy-loaded, deterministic URL (browser cache hits are free).
   - Directions: only when a day's route signature changes; the result is stored in the day doc for everyone.
   - Search Box /forward: only when the user presses search (never per keystroke).
   - GL JS: only on the Map page, one map per page load (MB.gl() reuses it). */
const MB = {
  STYLE: 'mapbox/light-v11',
  _tok: null,
  async token() {
    if (MB._tok) return MB._tok;
    const c = LS.get('tfr.mbt');
    if (c && c.t && Date.now() - c.at < 7 * 864e5) return (MB._tok = c.t);
    try { const r = await rpc('tfr_config'); if (r && r.mapbox_token) { LS.set('tfr.mbt', { t: r.mapbox_token, at: Date.now() }); return (MB._tok = r.mapbox_token); } } catch (e) { }
    return (MB._tok = c && c.t) || null;
  },
  /* static map URL for a day: route polyline + numbered pins. size w x h (CSS px), @2x */
  staticUrl(tok, day, start, w, h) {
    const ov = [];
    if (day.route && day.route.poly) ov.push('path-4+1D6FB0-0.85(' + encodeURIComponent(day.route.poly) + ')');
    const pin = (p, label, col) => p && p.lon != null && ov.push('pin-s' + (label ? '-' + label : '') + '+' + col + '(' + (+p.lon).toFixed(4) + ',' + (+p.lat).toFixed(4) + ')');
    pin(start, '', '59646D');
    (day.stops || []).slice(0, 30).forEach((s, i) => pin(s, String(i + 1), s.tag === 'opt' ? '8A93A0' : '1D6FB0'));
    pin(day.stay, 'lodging', 'B4530A');
    if (!ov.length) return null;
    const pos = ov.length === 1 && !(day.route && day.route.poly) ? (+((day.stops || [])[0] || day.stay || start).lon).toFixed(4) + ',' + (+((day.stops || [])[0] || day.stay || start).lat).toFixed(4) + ',9' : 'auto';
    return 'https://api.mapbox.com/styles/v1/' + MB.STYLE + '/static/' + ov.join(',') + '/' + pos + '/' + Math.round(w) + 'x' + Math.round(h) + '@2x?padding=36&logo=false&access_token=' + tok;
  },
  /* make sure day i has an up-to-date route; writes it back (edit role only) */
  _inflight: {},
  async ensureRoute(i) {
    const days = T.days(), d = days[i];
    if (!d || !T.canEdit) return;
    const pts = dayPoints(days, i), sig = routeSig(pts);
    if (d.route && d.route.sig === sig) return;
    if (pts.length < 2) { if (d.route) T.update('day', d.id, { route: null }); return; }
    if (pts.length > 25 || MB._inflight[d.id] === sig || !navigator.onLine) return;
    MB._inflight[d.id] = sig;
    try {
      const tok = await MB.token(); if (!tok) return;
      const u = 'https://api.mapbox.com/directions/v5/mapbox/driving/' + pts.map(p => (+p[0]).toFixed(5) + ',' + (+p[1]).toFixed(5)).join(';') +
        '?geometries=polyline&overview=simplified&access_token=' + tok;
      const r = await fetch(u).then(x => x.json());
      const rt = r.routes && r.routes[0];
      const cur = T.days()[i];
      if (!cur || cur.id !== d.id || routeSig(dayPoints(T.days(), i)) !== sig) return;   // changed meanwhile
      if (!rt) { T.update('day', d.id, { route: { sig, km: 0, min: 0, legs: [], poly: '', err: r.code || 'NoRoute' } }); return; }
      T.update('day', d.id, { route: { sig, km: Math.round(rt.distance / 1000), min: Math.round(rt.duration / 60), legs: rt.legs.map(l => [Math.round(l.distance / 1000), Math.round(l.duration / 60)]), poly: rt.geometry } });
    } catch (e) { /* offline: try again next time */ } finally { delete MB._inflight[d.id]; }
  },
  /* place search, only on submit */
  async search(q, near) {
    const tok = await MB.token(); if (!tok || !q.trim()) return [];
    let u = 'https://api.mapbox.com/search/searchbox/v1/forward?limit=6&q=' + encodeURIComponent(q.trim()) + '&access_token=' + tok;
    if (near) u += '&proximity=' + (+near[0]).toFixed(3) + ',' + (+near[1]).toFixed(3);
    const r = await fetch(u).then(x => x.json());
    return (r.features || []).map(f => ({ name: f.properties.name, addr: f.properties.place_formatted || f.properties.full_address || '', lon: +f.geometry.coordinates[0].toFixed(5), lat: +f.geometry.coordinates[1].toFixed(5), kind: f.properties.feature_type }));
  },
  /* lazy-load Mapbox GL JS once */
  _glp: null,
  gl() {
    if (MB._glp) return MB._glp;
    const V = 'https://api.mapbox.com/mapbox-gl-js/v3.15.0/';
    MB._glp = new Promise((res, rej) => {
      document.head.append(h('link', { rel: 'stylesheet', href: V + 'mapbox-gl.css' }));
      const s = h('script', { src: V + 'mapbox-gl.js' });
      s.onload = () => res(window.mapboxgl); s.onerror = () => { MB._glp = null; rej(new Error('Mapbox 載入失敗')); };
      document.head.append(s);
    });
    return MB._glp;
  },
  /* one static image for a whole trip: all routes (downsampled) + a numbered pin per day.
     days: day docs (route.poly) or public days (poly). */
  overviewUrl(tok, days, w, h) {
    let all = [];
    const segs = days.map(d => MB.decode((d.route && d.route.poly) || d.poly || ''));
    const total = segs.reduce((a, s) => a + s.length, 0), step = Math.max(1, Math.ceil(total / 300));
    for (const sgm of segs) sgm.forEach((p, i) => { if (i % step === 0 || i === sgm.length - 1) all.push(p); });
    const ov = [];
    if (all.length > 1) ov.push('path-3+1D6FB0-0.85(' + encodeURIComponent(MB.encode(all)) + ')');
    days.forEach((d, i) => { const s = (d.stops || [])[0]; if (s && s.lon != null && i < 99) ov.push('pin-s-' + (i + 1) + '+1D6FB0(' + (+s.lon).toFixed(3) + ',' + (+s.lat).toFixed(3) + ')'); });
    if (!ov.length) return null;
    return 'https://api.mapbox.com/styles/v1/' + MB.STYLE + '/static/' + ov.join(',') + '/auto/' + Math.round(w) + 'x' + Math.round(h) + '@2x?padding=30&logo=false&access_token=' + tok;
  },
  encode(coords) {           // [[lon,lat]] -> Google polyline precision 5
    let out = '', pl = 0, pn = 0;
    const e = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
    for (const [lon, lat] of coords) { const a = Math.round(lat * 1e5), b = Math.round(lon * 1e5); out += e(a - pl) + e(b - pn); pl = a; pn = b; }
    return out;
  },
  /* decode Google polyline (precision 5) -> [[lon,lat]] */
  decode(str) {
    const out = []; let i = 0, lat = 0, lon = 0;
    while (i < (str || '').length) {
      for (const k of [0, 1]) {
        let b, shift = 0, res = 0;
        do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
        const v = res & 1 ? ~(res >> 1) : res >> 1;
        if (k === 0) lat += v; else lon += v;
      }
      out.push([lon / 1e5, lat / 1e5]);
    }
    return out;
  },
  navUrl(p) { return 'https://www.google.com/maps/dir/?api=1&destination=' + (+p.lat).toFixed(5) + ',' + (+p.lon).toFixed(5); }
};

/* ---------- exchange rates (Frankfurter = ECB, free, no key; cached once per day) ---------- */
const FX = {
  _p: null,
  /* -> {date, src, rates: {EUR:1, HKD:.., CAD:.., ISK:..}} (EUR based) */
  load() {
    const c = LS.get('tfr.fx');
    if (c && c.day === D.today() && c.rates) return Promise.resolve(c);
    if (FX._p) return FX._p;
    const srcs = [
      ['https://api.frankfurter.dev/v1/latest?base=EUR', j => ({ date: j.date, rates: j.rates, src: '歐洲央行（Frankfurter）' })],
      ['https://api.frankfurter.app/latest?from=EUR', j => ({ date: j.date, rates: j.rates, src: '歐洲央行（Frankfurter）' })],
      ['https://open.er-api.com/v6/latest/EUR', j => ({ date: (j.time_last_update_utc || '').slice(5, 16), rates: j.rates, src: 'ExchangeRate-API' })]
    ];
    FX._p = (async () => {
      for (const [u, f] of srcs) {
        try {
          const j = await fetch(u).then(r => { if (!r.ok) throw 0; return r.json(); });
          const v = f(j); if (!v.rates) continue;
          v.rates = Object.assign({}, v.rates, { EUR: 1 }); v.day = D.today();
          LS.set('tfr.fx', v); return v;
        } catch (e) { }
      }
      if (c && c.rates) return Object.assign({ stale: true }, c);   // offline: last known rates
      return null;
    })().finally(() => { FX._p = null; });
    return FX._p;
  },
  /* rate to multiply an amount in `from` to get `to`; null if unknown */
  rate(fx, from, to) {
    if (from === to) return 1;
    if (!fx || !fx.rates[from] || !fx.rates[to]) return null;
    return fx.rates[to] / fx.rates[from];
  }
};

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

window.TFR = { T, App, MB, FX, D, LS, MY, rpc, routeSig, dayPoints };
})();
