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
/* strips that scroll sideways: on desktop ‹ › buttons at both ends (phones swipe). A button is disabled at its end,
   both hide when everything fits, and each press scrolls ~80 % of the visible width. The selected item is centred. */
const CHEVL = 'M15 5l-7 7 7 7', CHEVR = 'M9 5l7 7-7 7';
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function hscroll(el, what) {
  const mk = dir => h('button', { type: 'button', class: 'hsbtn noprint', 'aria-label': (dir < 0 ? '向左捲動' : '向右捲動') + (what || ''), title: (dir < 0 ? '向左捲動' : '向右捲動') + (what || ''),
    onclick: () => el.scrollBy({ left: dir * Math.max(80, el.clientWidth * 0.8), behavior: reduceMotion() ? 'auto' : 'smooth' }) }, icon(dir < 0 ? CHEVL : CHEVR, 20));
  const L = mk(-1), R = mk(1);
  const w = h('div', { class: 'hs' }, L, el, R);
  const upd = () => {
    const max = el.scrollWidth - el.clientWidth;
    w.classList.toggle('over', max > 2);
    L.disabled = el.scrollLeft <= 1; R.disabled = el.scrollLeft >= max - 1;
  };
  w._hs = upd;
  el.addEventListener('scroll', upd, { passive: true });
  requestAnimationFrame(() => {
    const sel = el.querySelector('[aria-selected=true],[aria-current=page]');
    if (sel && el.scrollWidth > el.clientWidth) {
      const a = sel.offsetLeft - el.offsetLeft, want = a - (el.clientWidth - sel.offsetWidth) / 2;
      if (a < el.scrollLeft || a + sel.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = Math.max(0, want);
    }
    upd();
  });
  return w;
}
window.addEventListener('resize', debounce(() => document.querySelectorAll('.hs').forEach(w => w._hs && w._hs()), 120));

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
  NZD: ['紐西蘭元', 'NZ$'], MYR: ['馬幣', 'RM '], MOP: ['澳門元', 'MOP$'], SEK: ['瑞典克朗', 'SEK '], DKK: ['丹麥克朗', 'DKK '],
  CZK: ['捷克克朗', 'Kč '], HUF: ['匈牙利福林', 'Ft '], PLN: ['波蘭茲羅提', 'zł '], RON: ['羅馬尼亞列伊', 'lei '], RSD: ['塞爾維亞第納爾', 'RSD '],
  GEL: ['格魯吉亞拉里', '₾'], TRY: ['土耳其里拉', '₺'], VND: ['越南盾', '₫'], IDR: ['印尼盾', 'Rp '], PHP: ['菲律賓披索', '₱'],
  KHR: ['柬埔寨瑞爾', 'KHR '], LAK: ['老撾基普', '₭'], MMK: ['緬甸元', 'MMK '], INR: ['印度盧比', '₹'], LKR: ['斯里蘭卡盧比', 'LKR '],
  NPR: ['尼泊爾盧比', 'NPR '], MVR: ['馬爾代夫拉菲亞', 'MVR '], MNT: ['蒙古圖格里克', '₮'], AED: ['阿聯酋迪拉姆', 'AED '], QAR: ['卡塔爾里亞爾', 'QAR '],
  JOD: ['約旦第納爾', 'JOD '], ILS: ['以色列新謝克爾', '₪'], EGP: ['埃及鎊', 'E£'], MAD: ['摩洛哥迪拉姆', 'MAD '], ZAR: ['南非蘭特', 'R '],
  KES: ['肯亞先令', 'KSh '], TZS: ['坦桑尼亞先令', 'TSh '], MXN: ['墨西哥披索', 'MX$'], BRL: ['巴西雷亞爾', 'R$'], ARS: ['阿根廷披索', 'AR$'],
  CLP: ['智利披索', 'CLP '], PEN: ['秘魯索爾', 'S/ '], COP: ['哥倫比亞披索', 'COL$'], CRC: ['哥斯達黎加科朗', '₡'], FJD: ['斐濟元', 'FJ$']
};
const NODEC = new Set(['ISK', 'JPY', 'KRW', 'VND', 'IDR', 'KHR', 'LAK', 'MMK', 'MNT', 'CLP', 'COP', 'TZS', 'HUF', 'CRC']);
/* destination countries: [ISO code, 中文名, local name, English (search only), local currency] */
const COUNTRIES = [
  ['IS', '冰島', 'Ísland', 'Iceland', 'ISK'], ['JP', '日本', '日本', 'Japan', 'JPY'], ['KR', '韓國', '대한민국', 'South Korea', 'KRW'],
  ['TW', '台灣', '臺灣', 'Taiwan', 'TWD'], ['CN', '中國內地', '中国', 'China', 'CNY'], ['HK', '香港', '香港', 'Hong Kong', 'HKD'],
  ['MO', '澳門', '澳門', 'Macao', 'MOP'], ['TH', '泰國', 'ประเทศไทย', 'Thailand', 'THB'], ['SG', '新加坡', 'Singapore', 'Singapore', 'SGD'],
  ['MY', '馬來西亞', 'Malaysia', 'Malaysia', 'MYR'], ['VN', '越南', 'Việt Nam', 'Vietnam', 'VND'], ['ID', '印尼', 'Indonesia', 'Indonesia', 'IDR'],
  ['PH', '菲律賓', 'Pilipinas', 'Philippines', 'PHP'], ['KH', '柬埔寨', 'កម្ពុជា', 'Cambodia', 'KHR'], ['LA', '老撾', 'ລາວ', 'Laos', 'LAK'],
  ['MM', '緬甸', 'မြန်မာ', 'Myanmar', 'MMK'], ['IN', '印度', 'भारत', 'India', 'INR'], ['LK', '斯里蘭卡', 'ශ්‍රී ලංකාව', 'Sri Lanka', 'LKR'],
  ['NP', '尼泊爾', 'नेपाल', 'Nepal', 'NPR'], ['MV', '馬爾代夫', 'ދިވެހިރާއްޖެ', 'Maldives', 'MVR'], ['MN', '蒙古', 'Монгол', 'Mongolia', 'MNT'],
  ['AE', '阿聯酋', 'الإمارات', 'United Arab Emirates', 'AED'], ['QA', '卡塔爾', 'قطر', 'Qatar', 'QAR'], ['JO', '約旦', 'الأردن', 'Jordan', 'JOD'],
  ['IL', '以色列', 'ישראל', 'Israel', 'ILS'], ['TR', '土耳其', 'Türkiye', 'Turkey', 'TRY'], ['EG', '埃及', 'مصر', 'Egypt', 'EGP'],
  ['MA', '摩洛哥', 'المغرب', 'Morocco', 'MAD'], ['ZA', '南非', 'South Africa', 'South Africa', 'ZAR'], ['KE', '肯亞', 'Kenya', 'Kenya', 'KES'],
  ['TZ', '坦桑尼亞', 'Tanzania', 'Tanzania', 'TZS'], ['GB', '英國', 'United Kingdom', 'United Kingdom UK', 'GBP'], ['IE', '愛爾蘭', 'Éire', 'Ireland', 'EUR'],
  ['FR', '法國', 'France', 'France', 'EUR'], ['DE', '德國', 'Deutschland', 'Germany', 'EUR'], ['IT', '意大利', 'Italia', 'Italy', 'EUR'],
  ['ES', '西班牙', 'España', 'Spain', 'EUR'], ['PT', '葡萄牙', 'Portugal', 'Portugal', 'EUR'], ['NL', '荷蘭', 'Nederland', 'Netherlands', 'EUR'],
  ['BE', '比利時', 'België', 'Belgium', 'EUR'], ['LU', '盧森堡', 'Lëtzebuerg', 'Luxembourg', 'EUR'], ['AT', '奧地利', 'Österreich', 'Austria', 'EUR'],
  ['CH', '瑞士', 'Schweiz', 'Switzerland', 'CHF'], ['GR', '希臘', 'Ελλάδα', 'Greece', 'EUR'], ['HR', '克羅地亞', 'Hrvatska', 'Croatia', 'EUR'],
  ['SI', '斯洛文尼亞', 'Slovenija', 'Slovenia', 'EUR'], ['MT', '馬耳他', 'Malta', 'Malta', 'EUR'], ['FI', '芬蘭', 'Suomi', 'Finland', 'EUR'],
  ['EE', '愛沙尼亞', 'Eesti', 'Estonia', 'EUR'], ['LV', '拉脫維亞', 'Latvija', 'Latvia', 'EUR'], ['LT', '立陶宛', 'Lietuva', 'Lithuania', 'EUR'],
  ['SK', '斯洛伐克', 'Slovensko', 'Slovakia', 'EUR'], ['BG', '保加利亞', 'България', 'Bulgaria', 'EUR'], ['ME', '黑山', 'Crna Gora', 'Montenegro', 'EUR'],
  ['NO', '挪威', 'Norge', 'Norway', 'NOK'], ['SE', '瑞典', 'Sverige', 'Sweden', 'SEK'], ['DK', '丹麥', 'Danmark', 'Denmark', 'DKK'],
  ['CZ', '捷克', 'Česko', 'Czechia', 'CZK'], ['HU', '匈牙利', 'Magyarország', 'Hungary', 'HUF'], ['PL', '波蘭', 'Polska', 'Poland', 'PLN'],
  ['RO', '羅馬尼亞', 'România', 'Romania', 'RON'], ['RS', '塞爾維亞', 'Србија', 'Serbia', 'RSD'], ['GE', '格魯吉亞', 'საქართველო', 'Georgia', 'GEL'],
  ['US', '美國', 'United States', 'United States USA', 'USD'], ['CA', '加拿大', 'Canada', 'Canada', 'CAD'], ['MX', '墨西哥', 'México', 'Mexico', 'MXN'],
  ['BR', '巴西', 'Brasil', 'Brazil', 'BRL'], ['AR', '阿根廷', 'Argentina', 'Argentina', 'ARS'], ['CL', '智利', 'Chile', 'Chile', 'CLP'],
  ['PE', '秘魯', 'Perú', 'Peru', 'PEN'], ['CO', '哥倫比亞', 'Colombia', 'Colombia', 'COP'], ['CR', '哥斯達黎加', 'Costa Rica', 'Costa Rica', 'CRC'],
  ['AU', '澳洲', 'Australia', 'Australia', 'AUD'], ['NZ', '紐西蘭', 'Aotearoa New Zealand', 'New Zealand', 'NZD'], ['FJ', '斐濟', 'Fiji', 'Fiji', 'FJD']
];
const COUNTRY = Object.fromEntries(COUNTRIES.map(c => [c[0], c]));
const countryTxt = code => COUNTRY[code] ? COUNTRY[code][1] + (COUNTRY[code][2] !== COUNTRY[code][1] ? '（' + COUNTRY[code][2] + '）' : '') : '';
const ccyTxt = c => (CCY[c] ? CCY[c][0] + ' ' : '') + c;
/* older trips only have a typed destination: match it to the list */
const tripCountry = m => m.country || (COUNTRIES.find(c => c[1] === String(m.dest || '').trim() || c[3] === String(m.dest || '').trim()) || [''])[0];
const tripLccy = m => m.lccy || (COUNTRY[tripCountry(m)] || [])[4] || m.cur || 'HKD';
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
const narrow = () => window.matchMedia('(max-width: 860px)').matches;
function modal(title, body, actions, focusFirst) {
  const prev = document.activeElement;
  const close = () => { bg.remove(); document.removeEventListener('keydown', esc); if (prev && prev.focus) prev.focus(); };
  const esc = e => { if (e.key === 'Escape') close(); };
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' },
    h('h2', null, title), body,
    h('div', { class: 'row end', style: 'margin-top:14px' }, (actions || []).map(a => h('button', {
      type: 'button', class: 'btn ' + (a.cls || ''), onclick: async () => { if (a.fn && (await a.fn()) === false) return; close(); }
    }, a.label))));
  const bg = h('div', { class: 'modal-bg', onclick: e => { if (e.target === bg) close(); } }, box);
  document.body.append(bg);
  document.addEventListener('keydown', esc);
  const f = focusFirst || !narrow() ? box.querySelector('input,select,textarea,button') : null;
  (f || box).focus();
  return close;
}
function confirmBox(title, text, okLabel, fn, danger) {
  modal(title, h('p', null, text), [{ label: '取消' }, { label: okLabel, cls: danger ? 'danger' : 'pri', fn }]);
}

/* ---------- Supabase RPC ---------- */
const ERR = {
  bad_session: '登入已失效，請重新登入。', bad_gate: '驗證已逾時，請重新輸入旅程密碼。', bad_pin_format: 'PIN 必須為 4 位數字。',
  name_taken: '已有成員使用這個名稱，請改用其他名稱。', join_closed: '擁有人已關閉自行加入，請聯絡擁有人為你開戶。', not_owner: '只有擁有人可以進行此操作。',
  owner_fixed: '不能更改或移除擁有人。', bad_name: '請輸入名稱。', too_many_members: '成員人數已達上限（50 人）。', bad_role: '權限設定不正確。', read_only: '你只有檢視權限。', locked: '嘗試次數過多，請 15 分鐘後再試。',
  bad_pass: '密碼需為 4 至 100 個字元。', not_yours: '這是其他成員的個人項目或你不在其中的共享清單，不能修改。', not_member: '共享清單必須包括你自己。', too_large: '資料太大，未能儲存。',
  too_many: '此旅程的項目數量已達上限。', offline: '未能連線，變更已暫存於此裝置。', bad_confirm: '輸入的名稱不符。',
  no_request: '目前沒有公開申請。', last_editor: '旅程最少要有一位可編輯的成員。', bad_data: '資料格式不正確。', try_again: '請再試一次。',
  not_found: '找不到項目。', files_full: '此旅程的收據相已達上限，請先移除一些。', bad_image: '未能讀取這張相片，請改用 JPG 或 PNG 相片。'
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
  drop(id) { LS.set('tfr.trips', MY.list().filter(x => x.id !== id)); MY.signOut(id); MY.dropGate(id); },
  session(id) { return LS.get('tfr.s.' + id); },
  setSession(id, s) { LS.set('tfr.s.' + id, s); },
  /* gate = trip password already checked on this device: {gate, at, owner, join, members} (valid 2 h on the server) */
  gate(id) { const g = LS.get('tfr.g.' + id); if (g && Date.now() - (g.at || 0) < 115 * 60000) return g; LS.del('tfr.g.' + id); return null; },
  setGate(id, g) { LS.set('tfr.g.' + id, g); },
  dropGate(id) { LS.del('tfr.g.' + id); },
  /* forget who is logged in here (and that person's cached data); the trip stays in 我的旅程 */
  signOut(id) { LS.del('tfr.s.' + id); LS.del('tfr.c.' + id); LS.del('tfr.q.' + id); }
};

/* ---------- the open trip (store + sync) ---------- */
const T = {
  id: null, token: null, me: '', role: 'view', rev: 0, docs: {}, members: [], pub: null, owner: '', join: true, q: [],
  status: 'ok', syncedAt: 0, busy: false,
  get canEdit() { return this.role === 'edit'; },
  get isOwner() { return !!this.me && this.owner === this.me; },
  open(id) {
    const s = MY.session(id);
    if (!s) return false;
    if (this.id === id && this.token === s.token) return true;
    const c = LS.get('tfr.c.' + id, {});
    Object.assign(this, { id, token: s.token, me: s.name, role: s.role, rev: c.rev || 0, docs: c.docs || {}, members: c.members || [], pub: c.pub || null, owner: c.owner || s.owner || '', join: c.join !== false, q: LS.get('tfr.q.' + id, []), status: 'ok', syncedAt: c.at || 0 });
    return true;
  },
  close() { this.id = null; this.token = null; },
  persist() { LS.set('tfr.c.' + this.id, { rev: this.rev, docs: this.docs, members: this.members, pub: this.pub, owner: this.owner, join: this.join, at: this.syncedAt }); LS.set('tfr.q.' + this.id, this.q); },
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
  /* stops tagged 須預約 / 已預約 shown as group todos in 待辦清單 (done = 已預約); a 須預約 stop already ticked 已去 is left out */
  bookings() {
    const out = [];
    this.days().forEach((d, i) => (d.stops || []).forEach(s => {
      if (s.tag !== 'bk' && !(s.tag === 'need' && !s.done)) return;
      out.push({ id: 'bk-' + d.id + '-' + s.id, book: 1, day: i, dayId: d.id, stop: s.id, name: s.name, scope: 'g',
        text: '預約 ' + s.name + '（第 ' + (i + 1) + ' 天）', due: this.dayDate(i), done: s.tag === 'bk', who: s.bkwho || '' });
    }));
    return out;
  },
  setStop(dayId, stopId, patch) {
    const d = this.doc('day', dayId); if (!d) return;
    this.update('day', dayId, { stops: (d.stops || []).map(y => y.id === stopId ? Object.assign({}, y, patch) : y) });
  },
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
      if (JSON.stringify(r.members) !== JSON.stringify(this.members) || JSON.stringify(r.pub) !== JSON.stringify(this.pub) || r.role !== this.role || r.owner !== this.owner || r.join !== this.join) changed = true;
      Object.assign(this, { rev: r.rev, members: r.members, pub: r.pub, owner: r.owner || '', join: r.join !== false, role: r.role, me: r.name, status: 'ok', syncedAt: Date.now() });
      MY.setSession(id, { token: this.token, name: r.name, role: r.role, owner: r.owner });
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
    MY.signOut(this.id);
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
const TITLES = { overview: '總覽', itinerary: '行程', calendar: '日曆', map: '地圖', checklist: '待辦清單', packing: '行李', budget: '預算', info: '資訊', members: '成員與設定', more: '更多' };
const NAVI = Object.fromEntries(NAV.flatMap(s => s[1]).map(x => [x[0], x[2]]));
/* phones: bottom tabs; 準備 and 更多 group the other pages */
const TABS = [['overview', '總覽', ['overview']], ['itinerary', '行程', ['itinerary']], ['map', '地圖', ['map']],
  ['checklist', '準備', ['checklist', 'packing', 'budget']], ['more', '更多', ['more', 'calendar', 'info', 'members']]];
const MORE_I = 'M5 12h.01M12 12h.01M19 12h.01';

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
            h('a', { class: 'btn ghost icon', href: '#/', 'aria-label': '所有旅程', title: '所有旅程' }, icon('M15 18l-6-6 6-6', 18)),
            h('b', { id: 'topname', class: 'grow ell' }),
            h('span', { id: 'topme' })),
          h('nav', { id: 'side', 'aria-label': '旅程導覽' }),
          h('main', { id: 'main', tabindex: '-1' }),
          h('nav', { id: 'tabs', 'aria-label': '主要分頁' })]);
        main = $('#main');
        T.sync();
      }
      document.body.classList.remove('nav-open');
      App.sidebar();
      const keep = App.lastPage === r.name + r.trip ? window.scrollY : 0;
      main.textContent = '';
      const page = h('div', { class: 'page page-' + r.name });
      main.append(page);
      /* phones: 準備 pages share one segment; 更多 pages get a way back */
      if (['checklist', 'packing', 'budget'].includes(r.name)) page.append(h('nav', { class: 'seg mobonly prepseg', 'aria-label': '準備' },
        [['checklist', '待辦'], ['packing', '行李'], ['budget', '預算']].map(([k, l]) => h('a', { href: '#/t/' + T.id + '/' + k, role: 'tab', 'aria-selected': k === r.name ? 'true' : 'false' }, l))));
      if (['calendar', 'info', 'members'].includes(r.name)) page.append(h('a', { class: 'mobonly backlnk', href: '#/t/' + T.id + '/more' }, '‹ 更多'));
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
    const todos = T.all('todo').filter(t => !t.hidden && !t.done && (t.scope !== 'p' || t.owner === T.me)).length + T.bookings().filter(b => !b.done).length;
    const pack = T.all('pack').filter(t => !t.hidden && !t.done && (t.scope !== 'p' || t.owner === T.me)).length;
    const badges = { itinerary: T.days().length + ' 天', checklist: todos || '', packing: pack || '' };
    $('#topname').textContent = m.name;
    const me = $('#topme'); if (me) { me.textContent = ''; me.append(avatar(T.me, 28)); }
    const tabs = $('#tabs');
    if (tabs) {
      tabs.textContent = '';
      const prepN = todos + pack;
      TABS.forEach(([k, label, group]) => tabs.append(h('a', { href: '#/t/' + T.id + '/' + k, 'aria-current': group.includes(r.name) ? 'page' : null },
        icon(NAVI[k] || MORE_I, 22), h('span', null, label), k === 'checklist' && prepN ? h('i', { class: 'tb' }, prepN > 99 ? '99+' : prepN) : null)));
    }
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
        h('div', { class: 'row' }, avatar(T.me, 28), h('span', { class: 'grow', style: 'font-weight:500' }, T.me, h('span', { class: 'muted small' }, T.isOwner ? '（擁有人）' : T.canEdit ? '' : '（只可檢視）')),
          h('button', { type: 'button', class: 'btn link sm', onclick: App.askLogout }, '登出')))
    ]);
    App.sidebarStatus();
  },
  /* log out this device: back to 「你是誰？」 with a fresh gate, so another member can log in without the trip password */
  askLogout() {
    confirmBox('登出', '登出後會返回「你是誰？」頁面，可以選擇其他成員登入。此裝置暫存的個人資料會一併清除。', '登出', App.logout);
  },
  async logout() {
    const id = T.id; if (!id) return;
    try { const g = await rpc('tfr_logout', { p_token: T.token }); if (g && g.gate) MY.setGate(id, Object.assign({ at: Date.now() }, g)); } catch (e) { }
    MY.signOut(id); T.close(); UI.who = null;
    App.go('#/j/' + id);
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
/* pen button: every editable value gets its own (no page-wide edit mode) */
const PEN = 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z';
const penBtn = (label, fn) => h('button', { type: 'button', class: 'pen noprint', 'aria-label': label, title: label, onclick: fn }, icon(PEN, 15));
/* edit one text value in a sheet */
function editText(title, val, ph, max, save, multi) {
  const inp = multi ? h('textarea', { class: 'in', rows: 4, maxlength: max, placeholder: ph || '', 'aria-label': title }, val || '')
    : h('input', { class: 'in', value: val || '', maxlength: max, placeholder: ph || '', 'aria-label': title, enterkeyhint: 'done' });
  let close;
  if (!multi) inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(inp.value.trim()); close(); } });
  close = modal(title, h('div', { class: 'col' }, inp), [{ label: '取消' }, { label: '儲存', cls: 'pri', fn: () => save(inp.value.trim()) }], true);
}
/* time picker sheet: big HH:MM, ±15 min, hour grid, minutes every 5 */
function timeSheet(title, val, save) {
  let m = toMin(val || '09:00');
  const big = h('div', { class: 'tbig', 'aria-live': 'polite' });
  const hb = [], mb = [];
  for (let x = 0; x < 24; x++) hb.push(h('button', { type: 'button', class: 'tcell', onclick: () => { m = x * 60 + m % 60; draw(); } }, String(x).padStart(2, '0')));
  for (let x = 0; x < 60; x += 5) mb.push(h('button', { type: 'button', class: 'tcell', onclick: () => { m = Math.floor(m / 60) * 60 + x; draw(); } }, ':' + String(x).padStart(2, '0')));
  const draw = () => {
    big.textContent = hm(m);
    hb.forEach((b, x) => { const on = Math.floor(m / 60) === x; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    mb.forEach((b, x) => { const on = m % 60 === x * 5; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  };
  const step = k => { m = (m + k + 1440) % 1440; draw(); };
  draw();
  modal(title, h('div', { class: 'col tsheet' },
    h('div', { class: 'row tbigrow' }, h('button', { type: 'button', class: 'btn', onclick: () => step(-15) }, '− 15 分'), big, h('button', { type: 'button', class: 'btn', onclick: () => step(15) }, '＋ 15 分')),
    h('div', { class: 'small muted' }, '小時'), h('div', { class: 'tgrid h' }, hb),
    h('div', { class: 'small muted' }, '分鐘'), h('div', { class: 'tgrid m' }, mb)),
  [{ label: '取消' }, { label: '儲存', cls: 'pri', fn: () => save(hm(m)) }]);
}
/* searchable country list (sheet); onPick(countryRow) */
function countrySheet(cur, onPick) {
  const q = h('input', { class: 'in', type: 'search', placeholder: '搜尋，例如：冰島、Iceland、ISK', 'aria-label': '搜尋國家或地區' });
  const ul = h('ul', { class: 'list clist', role: 'listbox', 'aria-label': '國家或地區' });
  let close = () => { };
  const draw = () => {
    const v = q.value.trim().toLowerCase();
    const rows = COUNTRIES.filter(c => !v || [c[0], c[1], c[2], c[3], c[4], (CCY[c[4]] || [''])[0]].join(' ').toLowerCase().includes(v));
    ul.textContent = '';
    rows.forEach(c => ul.append(h('li', null, h('button', { type: 'button', class: 'crow', role: 'option', 'aria-selected': c[0] === cur ? 'true' : 'false', onclick: () => { onPick(c); close(); } },
      h('span', { class: 'grow' }, h('b', null, c[1]), c[2] !== c[1] ? h('span', { class: 'muted small' }, '　' + c[2]) : null), h('span', { class: 'small muted nowrap' }, ccyTxt(c[4]))))));
    if (!rows.length) ul.append(h('li', { class: 'small muted' }, '找不到。可改用英文或當地名稱搜尋。'));
  };
  q.addEventListener('input', draw); draw();
  close = modal('選擇目的地國家', h('div', { class: 'col' }, q, ul), [{ label: '取消' }]);
}
/* field button that opens the country list */
const countryBtn = (code, onPick, id) => h('button', { type: 'button', class: 'in cbtn', id: id || null, onclick: () => countrySheet(code, onPick) },
  h('span', { class: 'grow ell' + (code ? '' : ' muted') }, countryTxt(code) || '選擇國家或地區…'), h('span', { class: 'muted', 'aria-hidden': 'true' }, '▾'));
function readOnlyNote() { return T.canEdit ? null : h('p', { class: 'note' }, '你以「只可檢視」身份登入，不能修改內容。'); }

/* 更多 (phones): the pages that are not bottom tabs + trip switch + log out */
PAGES.more = page => {
  const id = T.id, m = T.meta();
  const row = (href, d, label, sub) => h('a', { class: 'morerow', href }, icon(d, 20), h('span', { class: 'grow' }, h('b', null, label), h('span', { class: 'tiny muted' }, sub)), h('span', { class: 'muted' }, '›'));
  add(page, [pageHead('更多', m.name + (D.valid(m.start) ? '・' + D.range(m.start, m.end) : '')),
    h('div', { class: 'card pad0 morelist' },
      row('#/t/' + id + '/calendar', NAVI.calendar, '日曆', '時間軸及月曆，可加入手機日曆'),
      row('#/t/' + id + '/info', NAVI.info, '資訊', '航班、住宿確認、緊急聯絡等'),
      row('#/t/' + id + '/members', NAVI.members, '成員與設定', T.people().length + ' 位成員・旅程設定')),
    h('div', { class: 'card pad0 morelist' },
      row('#/', 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z', '所有旅程', '切換或建立旅程'),
      h('button', { type: 'button', class: 'morerow', onclick: App.askLogout }, icon('M15 4h4v16h-4M10 17l-5-5 5-5M5 12h11', 20),
        h('span', { class: 'grow' }, h('b', null, '登出'), h('span', { class: 'tiny muted' }, '目前身份：' + T.me + (T.isOwner ? '（擁有人）' : T.canEdit ? '' : '（只可檢視）'))), h('span', { class: 'muted' }, '›'))),
    h('div', { id: 'syncst2', class: 'small muted', style: 'text-align:center' }, T.q.length ? '同步中…' : '已同步・' + ago(T.syncedAt))]);
};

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
