(() => {
'use strict';
/* tripfreerider v2 — core: helpers, storage, Supabase RPC, trip store + sync, router, shell.
   Pages register themselves in PAGES (see p_*.js). Everything is plain DOM, no framework. */

const SB = 'https://gxpprixomvlkwqqlbuiu.supabase.co';
const SBK = 'sb_publishable_mCKiEiIk7m_cEN1QMNGPcA_DGthWRj2';
const PAGES = {};          // name -> function (main element) ; trip pages get T loaded
const PLAN = {};           // itinerary form helpers p_book.js shares (filled at the end of p_plan.js)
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
/* icon set (24-viewBox stroke paths), shared with the 全站・少字多彩 design */
const IC = {
  alert: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0zM12 7.5v5.5M12 16.5h.01',
  bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  bed: 'M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-8v6M5.0 11.5a1.5 1.5 0 1 0 3.0 0a1.5 1.5 0 1 0 -3.0 0z',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
  bowl: 'M3 12h18a9 9 0 0 1-18 0zM9 8c0-2 1-3 2-4M13 8c0-2 1-3 2-4',
  box: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',
  building: 'M4 21V5l8-3v19M12 21V9l8 3v9M2 21h20M7 8h2M7 12h2M7 16h2M15 14h2M15 17h2',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z',
  buoy: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0zM8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6',
  cal: 'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 3v4M16 3v4',
  camera: 'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM8.5 13.5a3.5 3.5 0 1 0 7.0 0a3.5 3.5 0 1 0 -7.0 0z',
  car: 'M4 16v-4l2-5.2A1.5 1.5 0 0 1 7.4 5.8h9.2a1.5 1.5 0 0 1 1.4 1L20 12v4zM4 12h16M7.5 14h.01M16.5 14h.01M6 16v2.5M18 16v2.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  checkc: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0zM8 12.5l2.5 2.5L16 9.5',
  checksq: 'M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11',
  chevd: 'M6 9l6 6 6-6',
  chevu: 'M6 15l6-6 6 6',
  chevl: 'M15 5l-7 7 7 7',
  chevr: 'M9 5l7 7-7 7',
  clip: 'M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8',
  clock: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0zM12 7v5l3 2',
  cloudok: 'M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9zM9.5 13.5l2 2 3.5-3.5',
  clouddl: 'M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9zM12 10.5v6M9.5 14l2.5 2.5 2.5-2.5',
  cloudoff: 'M7 18a4 4 0 0 1-.6-8 6 6 0 0 1 1.5-2.7M10.7 4.3A6 6 0 0 1 18 9a4.5 4.5 0 0 1 2.6 8.2M3 3l18 18',
  coffee: 'M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3',
  compass: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0zM15.5 8.5l-2 5-5 2 2-5z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  crown: 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z',
  device: 'M7 3h10v18H7zM11 18h2',
  doc: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  shrink: 'M4 14h6v6M3 21l7-7M20 10h-6V4M21 3l-7 7',
  ext: 'M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0z',
  flag: 'M5 21V4M5 4h12l-2.5 4L17 12H5',
  fork: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1-3 4-3 7h3',
  fuel: 'M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M3 20h13M5 10h9M14 8l3 2v7a1.5 1.5 0 0 0 3 0V9l-2-3',
  globe: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  hand: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4a1.5 1.5 0 0 1 3 0v6.5M14 10.5V5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7 6 6 0 0 1-5.4-3.4L3 14a1.5 1.5 0 0 1 2.6-1.5L8 15',
  hash: 'M5 9h14M5 15h14M10 4L8 20M16 4l-2 16',
  heart: 'M12 20s-8-4.5-8-10a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.5-8 10-8 10z',
  home: 'M4 11l8-6 8 6v9H4z',
  hourglass: 'M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9',
  house: 'M4 11l8-6 8 6v9H4zM10 20v-5h4v5',
  idcard: 'M3 6h18v12H3zM14 10h4M14 14h4M5.5 16c.5-1.5 1.6-2.2 3-2.2s2.5.7 3 2.2M6.5 10.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z',
  image: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 16l5-5 4 4 3-3 6 6M14.0 9a1.5 1.5 0 1 0 3.0 0a1.5 1.5 0 1 0 -3.0 0z',
  info: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0zM12 11v5M12 8h.01',
  key: 'M4 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM10.8 12.2L20 3M16 7l3 3M13.5 9.5l2 2',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  logout: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
  map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  minus: 'M5 12h14',
  monthgrid: 'M4 5h16v15H4zM4 10h16M4 15h16M9.3 10v10M14.7 10v10',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  mountain: 'M3 20l6-10 4 6 3-4 5 8z',
  backspace: 'M20 5H9l-7 7 7 7h11a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1zM12 9l6 6M18 9l-6 6',
  nav: 'M3 11l18-8-8 18-2-8z',
  palette: 'M12 3a9 9 0 0 0 0 18c1.1 0 1.8-.8 1.8-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H16a5 5 0 0 0 5-5c0-4.4-4-7-9-7zM7.5 11.5h.01M9.5 7.5h.01M14.5 7.5h.01M17 11h.01',
  pen: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  pie: 'M12 3v9h9a9 9 0 1 1-9-9zM15 3.5A9 9 0 0 1 20.5 9H15z',
  pill: 'M8.5 15.5l7-7M4.9 12.1l7.2-7.2a5 5 0 0 1 7 7l-7.2 7.2a5 5 0 0 1-7-7z',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM9.5 9.5a2.5 2.5 0 1 0 5.0 0a2.5 2.5 0 1 0 -5.0 0z',
  pinned: 'M9 4h6l-1 5 3 3v2H7v-2l3-3zM12 14v6',
  plane: 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  plus: 'M12 5v14M5 12h14',
  print: 'M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z',
  q: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',
  route: 'M4 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0zM16 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0zM8 18h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16',
  scale: 'M12 4v16M5 7h14M8 20h8M5 7l-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z',
  search: 'M4 11a7 7 0 1 0 14 0a7 7 0 1 0 -14 0zM20 20l-4-4',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6',
  shirt: 'M8 4L3 7l2 4 3-1v10h8V10l3 1 2-4-5-3a4 4 0 0 1-8 0z',
  sliders: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M13 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0zM7 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0zM15 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z',
  sofa: 'M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 11h18v6H3zM5 17v2M19 17v2',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  suitcase: 'M6 7h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M9 11v5M15 11v5',
  sun: 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  swap: 'M4 8h14l-3-3M20 16H6l3 3',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 8h.01',
  target: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0zM7 12a5 5 0 1 0 10 0a5 5 0 1 0 -10 0zM12 12h.01',
  ticket: 'M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 7v2M14 11v2M14 15v2',
  timeline: 'M5 4v16M9 7h11M9 12h8M9 17h10',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  upload: 'M12 15V4M7.5 8.5L12 4l4.5 4.5M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4',
  user: 'M8 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1',
  userplus: 'M6 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM2 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1M19 6v6M16 9h6',
  users: 'M5.5 7.5a3.5 3.5 0 1 0 7.0 0a3.5 3.5 0 1 0 -7.0 0zM2.5 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1M16 4.2a3.5 3.5 0 0 1 0 6.6M21.5 20v-1a5 5 0 0 0-3.5-4.8',
  wallet: 'M4 7.5A2.5 2.5 0 0 1 6.5 5H17v3M4 7.5V17a2 2 0 0 0 2 2h14V8H6.5A2.5 2.5 0 0 1 4 7.5zM16 13.5h.01',
  watch: 'M4 13a8 8 0 1 0 16 0a8 8 0 1 0 -16 0zM12 9v4l2.5 2M9.5 2.5h5',
  x: 'M6 6l12 12M18 6L6 18',
};
const IC_THICK = { more: 1, grip: 1 };
/* ic(name, size): a named icon */
function ic(name, size = 18, sw) {
  const s = icon(IC[name] || IC.q, size); if (sw || IC_THICK[name]) s.setAttribute('stroke-width', sw || 3); return s;
}
/* one colour per section (CSS classes .c-<key> set --c graphic, --t tint, --x text on tint) */
const SECI = { mycolor: 'palette', overview: 'home', itinerary: 'list', calendar: 'cal', map: 'map', checklist: 'checksq', booking: 'ticket', packing: 'suitcase', budget: 'wallet', info: 'info', members: 'users', more: 'grid' };
const SECC = { more: 'members', mycolor: 'members' };
const secOf = k => SECC[k] || k;
/* one colour per day (day chips, calendar, map routes); no red / orange: those mean 須預約 / 住宿 */
const DAYC = ['#1D6FB0', '#0F7C78', '#6B4FA0', '#B3306B', '#2F7D4F', '#4250A8', '#8A6200', '#0E6F8E', '#8A5A2B'];
const dayC = i => DAYC[((i % 9) + 9) % 9];
/* round day number in the day colour (decoration: give the surrounding control its own name) */
const dayBadge = (j, size) => h('span', { class: 'dbadge d' + ((j % 9) + 1), style: size ? 'width:' + size + 'px;height:' + size + 'px' : null, 'aria-hidden': 'true' }, j + 1);
/* coloured icon tile; label makes it an image with a name, otherwise it is decoration */
function tile(name, sec, size = 36, label, solid) {
  const t = h('span', { class: 'tile c-' + secOf(sec) + (solid ? ' solid' : ''), style: 'width:' + size + 'px;height:' + size + 'px;border-radius:' + Math.round(size * 0.32) + 'px' }, ic(name, Math.round(size * 0.55)));
  if (label) { t.setAttribute('role', 'img'); t.setAttribute('aria-label', label); t.title = label; }
  return t;
}
/* the app mark: a blue rounded square with a navigation arrow */
const logo = (size = 32) => h('span', { class: 'logo', style: 'width:' + size + 'px;height:' + size + 'px;border-radius:' + Math.round(size * 0.28) + 'px', 'aria-hidden': 'true' }, ic('nav', Math.round(size * 0.56)));
/* card title row: tile + h2 + anything at the right */
const cardHead = (name, sec, title, ...right) => h('div', { class: 'row cardhead' }, tile(name, sec, 30), h('h2', null, title), h('span', { class: 'grow' }), right);
/* an icon in its section colour, with a name for screen readers and a tooltip */
function tagIc(name, sec, label, size = 16) {
  const s = h('span', { class: 'tagic c-' + secOf(sec), role: 'img', 'aria-label': label, title: label }, ic(name, size));
  return s;
}
/* progress ring: frac 0–1, colour = CSS colour, inner = text in the middle */
function ring(frac, color, size = 44, inner, sw = 5) {
  const r = (size - sw) / 2, c = 2 * Math.PI * r, d = c * clamp(frac || 0, 0, 1), NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size); svg.setAttribute('aria-hidden', 'true');
  const mk = (stroke, dash) => { const e = document.createElementNS(NS, 'circle'); e.setAttribute('cx', size / 2); e.setAttribute('cy', size / 2); e.setAttribute('r', r);
    e.setAttribute('fill', 'none'); e.setAttribute('stroke', stroke); e.setAttribute('stroke-width', sw);
    if (dash != null) { e.setAttribute('stroke-dasharray', dash.toFixed(1) + ' ' + c.toFixed(1)); e.setAttribute('stroke-linecap', 'round'); e.setAttribute('transform', 'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'); }
    return e; };
  svg.append(mk('var(--soft)'), mk(color, d));
  return h('span', { class: 'ring', style: 'width:' + size + 'px;height:' + size + 'px;font-size:' + Math.max(11, Math.round(size * 0.24)) + 'px' }, svg, inner != null ? h('b', null, inner) : null);
}
/* ⓘ: the page / card explanation, shown on tap instead of a subtitle */
function infoBtn(text, label) {
  if (!text) return null;
  const tip = h('p', { class: 'infotip', hidden: true });
  tip.textContent = text;
  const b = h('button', { type: 'button', class: 'infob noprint', 'aria-label': label || '說明', title: label || '說明', 'aria-expanded': 'false',
    onclick: () => { const o = tip.hidden; tip.hidden = !o; b.setAttribute('aria-expanded', o ? 'true' : 'false'); } }, ic('info', 18));
  b._tip = tip;
  return b;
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
/* 每人自選顏色: the 12 avatar colours [name, colour, tint, text] (red is left out: it means 須預約 / warnings) */
const SWATCH = [['藍', '#1D6FB0', '#E3F0FB', '#14507F'], ['湖藍', '#0E6F8E', '#DDF0F7', '#0A5A74'], ['青綠', '#0F7C78', '#DDF3F1', '#0B5F5C'],
  ['綠', '#2F7D4F', '#E2F3E8', '#24613D'], ['橄欖綠', '#5E6E14', '#EDF2D9', '#4A5710'], ['金黃', '#9A6A00', '#FFF2CC', '#7A5600'],
  ['橙', '#B4530A', '#FDEBD8', '#8A4B08'], ['啡', '#8A5A2B', '#F5EADF', '#6E4720'], ['玫紅', '#B3306B', '#FBE4EE', '#8F2456'],
  ['紫', '#6B4FA0', '#EEE8F8', '#57408A'], ['靛藍', '#4250A8', '#E6E9F8', '#36438F'], ['灰', '#59646D', '#EEF0EC', '#3F4A52']];
const MEMC = {};                                   // name -> the colour that member picked (open trip / 「你是誰？」)
function setMemColors(list) { for (const k in MEMC) delete MEMC[k]; (list || []).forEach(m => { if (m.color) MEMC[m.name] = m.color; }); }
function colorOf(name) { if (MEMC[name]) return MEMC[name]; let x = 0; for (const c of String(name || '')) x = (x * 31 + c.codePointAt(0)) >>> 0; return PAL[x % PAL.length]; }
/* icon theme (only this member's screens): null = 繽紛; {mode:'mono', mono} = every section and category icon in one colour;
   {mode:'custom', custom:{section: colour}}. Day colours, red, the synced green and the blue buttons never change. */
const SECS9 = [['overview', '總覽'], ['itinerary', '行程'], ['calendar', '日曆'], ['map', '地圖'], ['checklist', '待辦'], ['packing', '行李'], ['budget', '預算'], ['info', '資訊'], ['members', '成員']];
const SEC_DEF = { overview: '#1D6FB0', itinerary: '#0F7C78', calendar: '#6B4FA0', map: '#2F7D4F', checklist: '#B4530A', packing: '#B3306B', budget: '#9A6A00', info: '#0E6F8E', members: '#4250A8' };
const CAT_CLS = ['blue', 'teal', 'violet', 'green', 'orange', 'rasp', 'amber', 'cyan', 'indigo'];
function applyTheme(th) {
  let el = document.getElementById('tfr-theme');
  if (!el) { el = h('style', { id: 'tfr-theme' }); document.head.append(el); }
  const rule = (ks, c) => { const s = SWATCH.find(x => x[1] === c); return s ? ks.map(k => '.c-' + k).join(',') + '{--c:' + s[1] + ';--t:' + s[2] + ';--x:' + s[3] + '}\n' : ''; };
  let css = '';
  if (th && th.mode === 'mono') css = rule(SECS9.map(x => x[0]).concat(['booking'], CAT_CLS), th.mono || '#1D6FB0');
  else if (th && th.mode === 'custom' && th.custom) css = SECS9.map(([k]) => th.custom[k] ? rule([k], th.custom[k]) : '').join('');
  if (el.textContent !== css) el.textContent = css;
}
const ini = n => Array.from(String(n || '?'))[0].toUpperCase();
const avatar = (n, size = 24) => h('span', { class: 'av', title: n, style: `width:${size}px;height:${size}px;font-size:${Math.round(size * .45)}px;background:${colorOf(n)}` }, ini(n));
/* overlapping avatars (names for screen readers) */
const avStack = (names, size) => h('span', { class: 'avstack' }, h('span', { class: 'sr' }, names.join('、')), names.slice(0, 6).map(n => avatar(n, size)));

/* ---------- toast / modal ---------- */
function toast(msg, kind) {
  const t = h('div', { class: 'toast' + (kind ? ' ' + kind : ''), role: 'status' }, msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 3800);
}
const narrow = () => window.matchMedia('(max-width: 860px)').matches;
function modal(title, body, actions, focusFirst, cls) {
  const prev = document.activeElement;
  const close = () => { bg.remove(); document.removeEventListener('keydown', esc); if (prev && prev.focus) prev.focus(); };
  const esc = e => { if (e.key === 'Escape' && bg === [...document.querySelectorAll('.modal-bg')].pop()) close(); };
  const tt = Array.isArray(title) ? title : null, text = tt ? tt[2] : title;     // title: text, or [icon, colour, text]
  const box = h('div', { class: 'modal' + (cls ? ' ' + cls : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': text, tabindex: '-1' },
    h('h2', { class: tt ? 'mh' : null }, tt ? [tile(tt[0], tt[1], 34), h('span', null, text)] : text), body,
    h('div', { class: 'row end', style: 'margin-top:14px' }, (actions || []).map(a => h('button', {
      type: 'button', class: 'btn ' + (a.cls || ''), 'aria-label': a.aria || null, title: a.aria || null, onclick: async () => { if (a.fn && (await a.fn()) === false) return; close(); }
    }, a.label))),
    tt ? h('button', { type: 'button', class: 'btn ghost icon mclose', 'aria-label': '關閉', title: '關閉', onclick: () => close() }, ic('x', 20)) : null);
  const bg = h('div', { class: 'modal-bg', onclick: e => { if (e.target === bg) close(); } }, box);
  document.body.append(bg);
  document.addEventListener('keydown', esc);
  const f = focusFirst || !narrow() ? box.querySelector('input,select,textarea,button') : null;
  (f || box).focus();
  close.box = box;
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
  not_found: '找不到項目。', files_full: '此旅程的收據相及確認信已達上限，請先移除一些。', bad_image: '未能讀取這張相片，請改用 JPG 或 PNG 相片。'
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

/* ---------- merging: two people changed the same item (e.g. one of them was offline) ----------
   Three-way: base (the copy the change was made on) / mine / theirs (what the server has now).
   Stops are merged one by one (added, deleted, moved, field by field); other items field by field.
   Only when both changed the same field does the later change win (listed in 同步完成, with 「改用我的」). */
const stable = v => v === undefined ? 'u' : v === null || typeof v !== 'object' ? JSON.stringify(v)
  : Array.isArray(v) ? '[' + v.map(stable).join(',') + ']' : '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
const same = (a, b) => stable(a) === stable(b);
const clone = v => v == null ? null : JSON.parse(JSON.stringify(v));
const FLABEL = { name: '名稱', dur: '停留時間', tag: '預約', note: '備註', must: '必做', may: '可做', at: '到達時間', done: '已去', nav: '導航地址', lon: '地點', lat: '地點',
  kind: '類別', title: '標題', start: '出發時間', stay: '住宿', from: '出發地點', text: '內容', due: '日期', who: '負責人', qty: '數量', cat: '類別', item: '項目',
  amt: '金額', ccy: '貨幣', payer: '付款人', split: '分攤', rcpt: '收據相', date: '日期', members: '成員', bkwho: '預約人', end: '結束日期', cur: '貨幣', budget: '預算' };
const SILENT = new Set(['route']);            // recalculated anyway: never reported
function fmtVal(k, v) {
  if (v === undefined || v === null || v === '') return '（空白）';
  if (k === 'dur') return dur(v);
  if (k === 'done') return v ? '已去' : '未去';
  if (k === 'tag') return { need: '須預約', bk: '已預約', opt: '可選' }[v] || '不用';
  if (typeof v === 'boolean') return v ? '是' : '否';
  if (typeof v === 'object') return v.name || (Array.isArray(v) ? v.length + ' 項' : '已修改');
  const s = String(v).replace(/\s+/g, ' ');
  return s.length > 40 ? s.slice(0, 39) + '…' : s;
}
function docTitle(c, i, d) {
  d = d || {};
  if (c === 'day') { const k = T.days().findIndex(x => x.id === i); return (k >= 0 ? '第 ' + (k + 1) + ' 天' : '一天') + (d.title ? '・' + d.title : ''); }
  if (c === 'meta') return '旅程資料';
  const t = String(d.text || d.item || d.name || d.title || '').trim();
  return t ? (t.length > 30 ? t.slice(0, 29) + '…' : t) : { todo: '待辦', pack: '行李', exp: '支出', info: '資訊', plist: '共享清單' }[c] || '項目';
}
/* what changed between two copies of an item, in words: 「第 1 天：Blue Lagoon（停留時間、備註）、新增 Bónus」 */
function changeText(c, i, a, b) {
  const t = docTitle(c, i, b || a);
  if (!a && b) return '新增「' + t + '」';
  if (a && !b) return '刪除「' + t + '」';
  if (!a || !b) return t;
  const fl = (x, y) => Array.from(new Set(Object.keys(Object.assign({}, x, y)).filter(k => !SILENT.has(k) && !same(x[k], y[k])).map(k => FLABEL[k] || '內容')));
  if (c !== 'day') { const f = fl(a, b); return t + (f.length ? '（' + f.join('、') + '）' : ''); }
  const out = [], A = new Map((a.stops || []).map(s => [s.id, s])), B = new Map((b.stops || []).map(s => [s.id, s]));
  for (const [id, s] of B) { const o = A.get(id); if (!o) out.push('新增 ' + s.name); else { const f = fl(o, s); if (f.length) out.push(s.name + '（' + f.join('、') + '）'); } }
  for (const [id, s] of A) if (!B.has(id)) out.push('刪除 ' + s.name);
  const f = fl(Object.assign({}, a, { stops: 0 }), Object.assign({}, b, { stops: 0 }));
  if (f.length) out.unshift(f.join('、'));
  if (!out.length && !same(a.stops, b.stops)) out.push('景點次序');
  return t + (out.length ? '：' + out.join('、') : '');
}
/* ctx: { c, i, later: 'm' | 't', who, at, mu (my time), conf: [] } */
function mergeField(ctx, k, o, m, t, where) {
  if (same(m, t)) return m;
  if (same(o, m)) return t;
  if (same(o, t)) return m;
  const v = ctx.later === 'm' ? m : t;
  if (!SILENT.has(k)) ctx.conf.push({ c: ctx.c, i: ctx.i, sid: where && where.sid, k, title: (where ? where.name + '・' : docTitle(ctx.c, ctx.i, v === undefined ? m : v) + '・') + (FLABEL[k] || '內容'),
    mine: m, theirs: t, mineV: fmtVal(k, m), theirsV: fmtVal(k, t), who: ctx.who, at: ctx.at, mu: ctx.mu, won: ctx.later });
  return v;
}
function mergeObj(ctx, o, m, t, where) {
  o = o || {};
  const out = {};
  for (const k of new Set([...Object.keys(m), ...Object.keys(t), ...Object.keys(o)])) {
    const v = k === 'stops' && !where && Array.isArray(m[k]) && Array.isArray(t[k]) ? mergeStops(ctx, Array.isArray(o[k]) ? o[k] : [], m[k], t[k])
      : mergeField(ctx, k, o[k], m[k], t[k], where);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
function mergeStops(ctx, o, m, t) {
  const O = new Map(o.map(s => [s.id, s])), M = new Map(m.map(s => [s.id, s])), Tm = new Map(t.map(s => [s.id, s]));
  const res = new Map();
  for (const id of new Set([...O.keys(), ...M.keys(), ...Tm.keys()])) {
    const ov = O.get(id), mv = M.get(id), tv = Tm.get(id);
    if (mv && tv) res.set(id, mergeObj(ctx, ov, mv, tv, { sid: id, name: tv.name || mv.name }));
    else if (mv) { if (!ov || !same(ov, mv)) { res.set(id, mv); if (ov) ctx.conf.push({ c: ctx.c, i: ctx.i, k: 'del', title: mv.name + '・' + ctx.who + '刪除了，但你改了：已保留', won: 'm', who: ctx.who, at: ctx.at }); } }
    else if (tv) { if (!ov || !same(ov, tv)) { res.set(id, tv); if (ov) ctx.conf.push({ c: ctx.c, i: ctx.i, sid: id, k: 'del', title: tv.name + '・你刪除了，但' + ctx.who + '改了：已保留', won: 't', who: ctx.who, at: ctx.at, delMine: true }); } }
  }
  /* order: whoever moved things keeps their order; both moved -> the later one */
  const common = l => l.map(s => s.id).filter(id => O.has(id) && M.has(id) && Tm.has(id));
  const oo = common(o), om = common(m), ot = common(t);
  const first = same(om, oo) ? t : same(ot, oo) ? m : ctx.later === 'm' ? m : t, other = first === m ? t : m;
  const seq = first.map(s => s.id).filter(id => res.has(id));
  other.forEach((s, j) => {
    if (!res.has(s.id) || seq.includes(s.id)) return;
    let at = 0;
    for (let q = j - 1; q >= 0; q--) { const p = seq.indexOf(other[q].id); if (p >= 0) { at = p + 1; break; } }
    seq.splice(at, 0, s.id);
  });
  for (const id of res.keys()) if (!seq.includes(id)) seq.push(id);
  return seq.map(id => res.get(id));
}
/* base o, mine m, theirs t (null = deleted); mu / tu = when each was changed; who = who changed theirs */
function mergeDoc(c, i, o, m, t, mu, tu, who) {
  const ctx = { c, i, who: who || '其他成員', at: tu, mu, conf: [], later: (Date.parse(mu) || 0) > (Date.parse(tu) || 0) ? 'm' : 't' };
  let d;
  if (same(m, t)) d = m;
  else if (same(o, m)) d = t;
  else if (same(o, t)) d = m;
  else if (!m || !t) {              // one side deleted, the other changed it: keep the change
    d = m || t;
    ctx.conf.push({ c, i, k: 'del', title: docTitle(c, i, d) + '・' + (m ? ctx.who + '刪除了，但你改了：已保留' : '你刪除了，但' + ctx.who + '改了：已保留'), won: m ? 'm' : 't', who: ctx.who, at: tu, delMine: !m });
  } else d = mergeObj(ctx, o, m, t, null);
  return { d, conf: ctx.conf };
}

/* ---------- the open trip (store + sync) ---------- */
const T = {
  id: null, token: null, me: '', role: 'view', rev: 0, docs: {}, members: [], pub: null, owner: '', join: true, q: [], theme: null,
  status: 'ok', syncedAt: 0, busy: false,
  get canEdit() { return this.role === 'edit'; },
  get isOwner() { return !!this.me && this.owner === this.me; },
  open(id) {
    const s = MY.session(id);
    if (!s) return false;
    if (this.id === id && this.token === s.token) return true;
    const c = LS.get('tfr.c.' + id, {});
    const q = [], seen = new Set();                    // the queue holds which items wait to be sent (older versions kept each write)
    for (const w of LS.get('tfr.q.' + id, [])) { const k = w.c + '/' + w.i; if (!seen.has(k)) { seen.add(k); q.push({ c: w.c, i: w.i }); } }
    Object.assign(this, { id, token: s.token, me: s.name, role: s.role, rev: c.rev || 0, docs: c.docs || {}, members: c.members || [], pub: c.pub || null, owner: c.owner || s.owner || '', join: c.join !== false, q, status: 'ok', syncedAt: c.at || 0, theme: c.theme || null,
      rep: null, wasOff: q.length > 0, offAt: 0 });
    setMemColors(this.members);
    return true;
  },
  close() { this.id = null; this.token = null; },
  persist() { LS.set('tfr.c.' + this.id, { rev: this.rev, docs: this.docs, members: this.members, pub: this.pub, owner: this.owner, join: this.join, at: this.syncedAt, theme: this.theme }); LS.set('tfr.q.' + this.id, this.q); },
  doc(c, i) { const x = this.docs[c + '/' + i]; return x && x.d ? x.d : null; },
  info(c, i) { return this.docs[c + '/' + i] || null; },          // {d, r, b (by), u (updated), p (pending), o (the copy it was changed from)}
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
    const x = { d: nd, r: old ? old.r : 0, b: this.me, u: new Date().toISOString(), p: 1 };
    if (!old || !old.p) x.o = old && old.d ? clone(old.d) : null;   // the server copy this change starts from (for merging)
    else if ('o' in old) x.o = old.o;
    this.docs[k] = x;
    if (!this.q.some(w => w.c === c && w.i === i)) this.q.push({ c, i });
    this.persist();
    App.changed();
    this.flush();
  },
  set(c, i, d) { this.write(c, i, d, 'set'); },
  update(c, i, d) { this.write(c, i, d, 'update'); },
  del(c, i) { this.write(c, i, null, 'delete'); },
  /* send the waiting items one by one, each with the rev it was changed from; if someone changed it meanwhile,
     merge (mergeDoc) and send again. this.rep collects what happened for the 同步完成 sheet. */
  /* offline for a minute or more = a real offline spell: the 同步完成 sheet is shown when back.
     A short network blip only shows in the status pill (the sheet still opens if two people changed the same field). */
  wentOff() { this.status = 'offline'; if (!this.offAt) this.offAt = Date.now(); },
  back() {
    if (this.offAt) { if (Date.now() - this.offAt >= 60000) this.wasOff = true; this.offAt = 0; }
    this.status = 'ok';
  },
  async flush() {
    if (this.flushing || !this.q.length) return;
    this.flushing = true; const id = this.id;
    const rep = this.rep || (this.rep = { up: [], conf: [], recv: [], merged: 0, due: false, at: 0 });
    let tries = 0;
    try {
      while (this.q.length && this.id === id) {
        const w = this.q[0], k = w.c + '/' + w.i;
        if (!this.docs[k] || !this.docs[k].p) { this.q.shift(); continue; }
        try {
          if (w.c === 'exp') await RCPT.upLocal(k);            // a receipt photo taken offline goes up first
          const cur = this.docs[k], sent = cur.d;
          const res = await rpc('tfr_write2', { p_token: this.token, p_coll: w.c, p_id: w.i, p_data: sent, p_mode: sent ? 'set' : 'delete', p_base: 'o' in cur ? cur.r || 0 : null });
          if (this.id !== id) break;
          const now = this.docs[k];
          if (res && res.conflict) {
            if (++tries > 6) throw new Error('try_again');
            const mg = mergeDoc(w.c, w.i, now.o, now.d, res.d, now.u, res.u, res.b);
            rep.conf.push(...mg.conf); rep.merged++;
            if (res.b && res.b !== this.me) rep.recv.push({ who: res.b, t: changeText(w.c, w.i, now.o, res.d) });
            if (same(mg.d, res.d)) { this.docs[k] = { d: res.d, r: res.r, b: res.b, u: res.u }; this.q.shift(); tries = 0; }
            else this.docs[k] = { d: mg.d, r: res.r, b: this.me, u: now.u, p: 1, o: clone(res.d) };
            App.changed(true);
          } else {
            tries = 0;
            const txt = changeText(w.c, w.i, cur.o, sent);
            if (!rep.up.includes(txt)) rep.up.push(txt);
            if (now.d === sent) { this.docs[k] = { d: sent, r: res.r, b: this.me, u: now.u }; this.q.shift(); }
            else { now.r = res.r; now.o = clone(sent); }   // changed again while it was being sent: the newer copy goes next
          }
          this.back();
        } catch (e) {
          if (e.offline) { this.wentOff(); break; }
          this.q.shift();
          toast(errText(e), 'err');
          if (e.message === 'bad_session') { this.expired(); break; }
          this.rev = 0;                       // server refused: reload everything to undo the local change
        }
        this.persist();
      }
    } finally { this.flushing = false; }
    if (rep.conf.length || (this.wasOff && rep.up.length && !this.q.length)) { rep.due = true; rep.at = Date.now(); }
    else if (!this.q.length) this.rep = null;
    App.sidebarStatus();
    if (this.rev === 0 || rep.due) this.sync();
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
      const rep = this.rep && this.rep.due ? this.rep : null;
      if (since === 0) {                            // full reload: keep only edits still waiting in the queue
        const keep = {};
        for (const w of this.q) { const k = w.c + '/' + w.i; if (this.docs[k] && this.docs[k].p) keep[k] = this.docs[k]; }
        this.docs = keep; changed = true;
      }
      for (const x of r.docs) {
        const k = x.c + '/' + x.i, cur = this.docs[k];
        if (cur && cur.p) continue;                 // our newer local write is still queued (merged when it is sent)
        if (cur && since && (cur.r || 0) > x.r) continue;   // a reply older than our own write that came back first
        if (rep && since && x.b && x.b !== r.name && (!cur || cur.r !== x.r)) rep.recv.push({ who: x.b, t: changeText(x.c, x.i, cur && cur.d, x.d) });
        this.docs[k] = { d: x.d, r: x.r, b: x.b, u: x.u };
        changed = true;
      }
      if (JSON.stringify(r.members) !== JSON.stringify(this.members) || JSON.stringify(r.pub) !== JSON.stringify(this.pub) || r.role !== this.role || r.owner !== this.owner || r.join !== this.join
        || JSON.stringify(r.theme || null) !== JSON.stringify(this.theme || null)) changed = true;
      this.back();
      Object.assign(this, { rev: r.rev, members: r.members, pub: r.pub, owner: r.owner || '', join: r.join !== false, role: r.role, me: r.name, status: 'ok', syncedAt: Date.now(), theme: r.theme || null });
      setMemColors(this.members); applyTheme(this.theme);
      MY.setSession(id, { token: this.token, name: r.name, role: r.role, owner: r.owner });
      const m = this.meta();
      MY.put({ id, name: m.name, dest: m.dest, start: m.start, end: m.end, n: this.people().length, role: r.role });
      this.persist();
      if (changed) App.changed(true);
      if (rep) { this.rep = null; this.wasOff = false; App.syncReport(rep); }
      OFF.after();
    } catch (e) {
      if (e.message === 'bad_session') this.expired();
      else this.wentOff();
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
const NAV = [['overview', 'itinerary', 'calendar', 'map'], ['checklist', 'booking', 'packing', 'budget'], ['info', 'members']];
const TITLES = { overview: '總覽', itinerary: '行程', calendar: '日曆', map: '地圖', checklist: '待辦', booking: '預訂', packing: '行李', budget: '預算', info: '資訊', members: '成員與設定', mycolor: '我的顏色', more: '更多' };
/* phones: bottom tabs; 準備 and 更多 group the other pages */
const TABS = [['overview', '總覽', ['overview']], ['itinerary', '行程', ['itinerary']], ['map', '地圖', ['map']],
  ['checklist', '準備', ['checklist', 'booking', 'packing', 'budget']], ['more', '更多', ['more', 'calendar', 'info', 'members', 'mycolor']]];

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
      applyTheme(T.theme);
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
      main.append(h('div', { id: 'offban', class: 'offban', role: 'status', hidden: true }), page);
      /* phones: 準備 pages share one segment; 更多 pages get a way back */
      if (['checklist', 'booking', 'packing', 'budget'].includes(r.name)) page.append(h('nav', { class: 'seg prepseg', 'aria-label': '準備' },
        [['checklist', '待辦'], ['booking', '預訂'], ['packing', '行李'], ['budget', '預算']].map(([k, l]) => h('a', { href: '#/t/' + T.id + '/' + k, class: 'c-' + k, role: 'tab', 'aria-selected': k === r.name ? 'true' : 'false' }, ic(SECI[k], 18), l))));
      if (['calendar', 'info', 'members'].includes(r.name)) page.append(h('a', { class: 'mobonly backlnk', href: '#/t/' + T.id + '/more' }, ic('chevl', 18), '更多'));
      if (r.name === 'mycolor') page.append(h('a', { class: 'mobonly backlnk', href: '#/t/' + T.id + '/members' }, ic('chevl', 18), '成員與設定'));
      try { PAGES[r.name](page, r.args); } catch (e) { console.error(e); page.append(h('p', { class: 'err' }, '此頁未能顯示：' + e.message)); }
      App.sidebarStatus();
      window.scrollTo(0, keep);
      App.lastPage = r.name + r.trip;
    } else {
      T.close(); applyTheme(null); setMemColors([]);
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
    const bkNeed = typeof bookItems === 'function' ? bookItems().filter(x => x.status !== 'bk').length : 0;
    const badges = { itinerary: T.days().length + ' 天', checklist: todos || '', booking: bkNeed || '', packing: pack || '' };
    $('#topname').textContent = m.name;
    const me = $('#topme'); if (me) { me.textContent = ''; me.append(h('button', { type: 'button', id: 'topsync', class: 'topsync', onclick: () => OFF.sheet() }), h('a', { class: 'mylink', href: '#/t/' + T.id + '/mycolor', 'aria-label': '我的顏色', title: '我的顏色' }, avatar(T.me, 32))); }
    const tabs = $('#tabs');
    if (tabs) {
      tabs.textContent = '';
      const prepN = todos + pack;
      TABS.forEach(([k, label, group]) => tabs.append(h('a', { href: '#/t/' + T.id + '/' + k, class: 'c-' + secOf(k), 'aria-current': group.includes(r.name) ? 'page' : null },
        h('span', { class: 'pl' }, ic(SECI[k], 22)), h('span', null, label), k === 'checklist' && prepN ? h('i', { class: 'tb' }, prepN > 99 ? '99+' : prepN) : null)));
    }
    nav.textContent = '';
    add(nav, [
      h('a', { href: '#/', class: 'brand' }, logo(30), h('span', null, 'TripFreeRider')),
      h('a', { href: '#/', class: 'tripcard', title: '切換旅程' },
        h('b', null, m.name),
        h('span', null, (D.valid(m.start) ? D.md(m.start) + ' – ' + D.md(m.end) : '') + '・' + T.people().length + ' 人')),
      NAV.map((items, gi) => [gi ? h('div', { class: 'navsep', role: 'separator' }) : null, h('div', { class: 'navsec' },
        items.map(id => h('a', { href: '#/t/' + T.id + '/' + id, class: 'c-' + id, 'aria-current': r.name === id || (id === 'members' && r.name === 'mycolor') ? 'page' : null },
          tile(SECI[id], id, 30), h('span', { class: 'grow' }, TITLES[id]), h('span', { class: 'badge' }, badges[id] || ''))))]),
      h('div', { class: 'grow' }),
      h('div', { class: 'navfoot' },
        h('button', { type: 'button', id: 'syncst', class: 'syncst', onclick: () => OFF.sheet() }),
        h('div', { class: 'row', style: 'gap:8px' }, h('a', { class: 'mylink', href: '#/t/' + T.id + '/mycolor', 'aria-label': '我的顏色', title: '我的顏色' }, avatar(T.me, 30)), h('b', { class: 'grow ell' }, T.me),
          T.isOwner ? tagIc('crown', 'budget', '擁有人', 18) : !T.canEdit ? tagIc('eye', 'gray', '只可檢視', 18) : null,
          h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': '登出', title: '登出', onclick: App.askLogout }, ic('logout', 18))))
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
    const st = OFF.state();
    const el = $('#syncst');
    if (el) {
      el.className = 'syncst ' + st.cls; el.setAttribute('aria-label', st.title + (st.sub ? '・' + st.sub : ''));
      el.textContent = '';
      add(el, [ic(st.icn, 20), h('span', { class: 'grow' }, h('b', null, st.title), st.sub ? h('span', null, st.sub) : null), ic('chevr', 16)]);
    }
    const ts = $('#topsync');
    if (ts) {
      ts.className = 'topsync ' + st.cls; ts.setAttribute('aria-label', st.title + (st.sub ? '・' + st.sub : '')); ts.title = ts.getAttribute('aria-label'); ts.textContent = '';
      ts.append(...[ic(st.icn, 21), st.short ? h('span', null, st.short) : null, st.cls === 'ok ready' ? h('i', { class: 'tbadge', 'aria-hidden': 'true' }, ic('check', 9, 3.5)) : null].filter(Boolean));
    }
    /* 離線中 banner on every page */
    const ban = $('#offban');
    if (ban) {
      const off = T.status === 'offline', n = T.q.length;
      ban.hidden = !off; ban.textContent = '';
      if (off) add(ban, [ic('cloudoff', 18), h('span', null, h('b', null, '離線中'), '・可以照常查看及修改' + (n ? '；你的 ' + n + ' 項改動會在上線後自動同步。' : '。'))]);
    }
    /* going offline / back online: redraw once, so 「未上載」 marks show or go */
    const k = T.status === 'offline' ? 'off' : 'on';
    if (App._net && App._net !== k) setTimeout(() => App.changed(true), 0);
    App._net = k;
  }
};
/* ---------- 離線使用: this trip on this device without internet ----------
   Every item is already kept on the device (tfr.c.<id>) and changes wait in a queue; 下載此旅程 also saves the receipt
   photos (Cache Storage 'tfr-rcpt-<trip>') and asks the browser to keep the data. Maps stay online only (Mapbox). */
const OFF = {
  st() { return T.id ? LS.get('tfr.off.' + T.id, null) : null; },             // {at, auto}
  cname() { return 'tfr-rcpt-' + T.id; },
  ok: () => typeof caches !== 'undefined',
  /* receipt photos and booking confirmations (photos / PDFs) kept on the device */
  rcpts() { return T.all('exp').filter(e => e.rcpt && e.rcpt.id && !/^L/.test(e.rcpt.id)).map(e => e.rcpt.id)
    .concat(T.all('book').flatMap(b => Array.isArray(b.files) ? b.files.map(f => f && f.id).filter(id => id && !/^L/.test(id)) : [])); },
  async have() {
    if (!OFF.ok()) return new Set();
    const c = await caches.open(OFF.cname());
    return new Set((await c.keys()).map(r => decodeURIComponent(new URL(r.url).pathname.split('/').pop())));
  },
  async fetchOne(c, id) {
    const r = await rpc('tfr_file_get', { p_token: T.token, p_id: id });
    const bin = atob(r.b64), a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    await c.put('/__rcpt/' + id, new Response(new Blob([a], { type: r.mime }), { headers: { 'Content-Type': r.mime } }));
  },
  async download(prog) {
    await T.sync();
    if (T.status === 'offline' || T.q.length) { const x = new Error('offline'); x.offline = true; throw x; }
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { }
    const ids = OFF.rcpts();
    if (OFF.ok() && ids.length) {
      const c = await caches.open(OFF.cname()), have = await OFF.have();
      let n = 0;
      for (const id of ids) { if (!have.has(id)) await OFF.fetchOne(c, id); prog(++n, ids.length); }
    }
    const s = OFF.st();
    LS.set('tfr.off.' + T.id, { at: Date.now(), auto: !s || s.auto !== false });
    OFF.sig = ids.join();
  },
  async remove() { if (OFF.ok()) await caches.delete(OFF.cname()).catch(() => { }); LS.del('tfr.off.' + T.id); },
  /* after each sync: new receipt photos come down by themselves (有網絡時自動更新) */
  after() {
    const s = OFF.st();
    if (!s || s.auto === false || OFF.busy || !OFF.ok()) return;
    const ids = OFF.rcpts(), sig = ids.join();
    if (sig === OFF.sig) return;
    OFF.busy = true;
    (async () => {
      const have = await OFF.have(), miss = ids.filter(id => !have.has(id));
      if (miss.length) { const c = await caches.open(OFF.cname()); for (const id of miss) await OFF.fetchOne(c, id); }
      OFF.sig = sig;
    })().catch(() => { }).finally(() => { OFF.busy = false; });
  },
  /* the status shown at the top (phones) and in the sidebar (desktop) */
  state() {
    const n = T.q.length;
    if (T.status === 'offline') return { cls: 'off', icn: 'cloudoff', short: '離線' + (n ? '・' + n : ''), title: '離線中', sub: n ? n + ' 項改動未上載' : '顯示已儲存的資料' };
    if (n) return { cls: 'busy', icn: 'refresh', short: '', title: '同步中…', sub: '' };
    if (OFF.st()) return { cls: 'ok ready', icn: 'cloudok', short: '', title: '已可離線使用', sub: '已同步・' + ago(T.syncedAt) };
    return { cls: 'dl', icn: 'clouddl', short: '離線', title: '已同步・' + ago(T.syncedAt), sub: '離線使用：按此下載' };
  },
  sheet() {
    if (!T.id) return;
    const body = h('div', { class: 'col offsheet' });
    let busy = false, prog = '';
    const exps = T.all('exp'), nR = OFF.rcpts().length;
    const mb = b => b < 1e6 ? '不足 1 MB' : '約 ' + (Math.round(b / 1e5) / 10) + ' MB';
    const size = () => JSON.stringify(T.docs).length + nR * 220000;
    const row = (icn, cls, t, sub, right) => h('div', { class: 'offrow' }, h('span', { class: 'oic ' + cls, 'aria-hidden': 'true' }, ic(icn, 17)),
      h('span', { class: 'grow' }, h('b', null, t), h('span', null, sub)), right || null);
    const tick = h('span', { class: 'otick', role: 'img', 'aria-label': '已下載', title: '已下載' }, ic('checkc', 22));
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(navigator.standalone || matchMedia('(display-mode: standalone)').matches);
    const draw = () => {
      const s = OFF.st(), off = T.status === 'offline', n = T.q.length;
      body.textContent = '';
      if (off) body.append(h('div', { class: 'offban in' }, ic('cloudoff', 18), h('span', null, h('b', null, '離線中'), '・可以照常查看及修改' + (n ? '；你的 ' + n + ' 項改動會在上線後自動同步。' : '。'))));
      if (!s) {
        add(body, [h('p', { class: 'small' }, '下載後，即使沒有網絡，也可以打開這個旅程的所有頁，照常查看及修改；重新上線後自動同步，不會蓋掉其他人的改動。'),
          row('list', 'blue', '全部頁面及資料', '總覽、行程、日曆、待辦、預訂、行李、預算、資訊、成員'),
          nR ? row('receipt', 'blue', '收據及確認信', nR + ' 個檔案') : null,
          row('map', 'gray', '地圖底圖及路線圖', '要上網（Mapbox 地圖不可預先下載）；離線時地圖頁仍有地點清單及導航按鈕'),
          row('nav', 'gray', '導航', '開 Google 地圖；可在 Google 地圖 app 另外下載離線地圖'),
          ios ? h('div', { class: 'offtip' }, ic('info', 16), h('span', null, 'iPhone：請先在 Safari 按「分享」→「加至主畫面」，之後由主畫面圖示打開，離線資料才會一直保留。')) : null,
          h('button', { type: 'button', class: 'btn pri big offgo', disabled: busy || off, onclick: go }, ic('download', 18), busy ? (prog || '下載中…') : off ? '要上網才可下載' : '下載此旅程（' + mb(size()) + '）')]);
      } else {
        const days = T.days().length, todo = T.all('todo').filter(t => !t.hidden).length, pack = T.all('pack').filter(t => !t.hidden).length;
        add(body, [h('div', { class: 'offok' }, ic('cloudok', 26), h('span', { class: 'grow' }, h('b', null, '已可離線使用'),
            h('span', null, '更新於 ' + whenTxt(T.syncedAt) + '・此裝置'))),
          row('list', 'blue', '全部頁面及資料', days + ' 天行程・' + todo + ' 項待辦・' + pack + ' 件行李・' + exps.length + ' 筆支出', tick),
          nR ? row('receipt', 'blue', '收據及確認信', nR + ' 個檔案', tick) : null,
          row('refresh', 'blue', '有網絡時自動更新', '其他人的改動、新收據相及確認信，上線時自動下載到此裝置',
            h('button', { type: 'button', class: 'tgl', role: 'switch', 'aria-checked': s.auto !== false ? 'true' : 'false', 'aria-label': '有網絡時自動更新',
              onclick: () => { LS.set('tfr.off.' + T.id, Object.assign({}, s, { auto: s.auto === false })); OFF.sig = ''; draw(); } }, h('i'))),
          row('map', 'gray', '地圖', '要上網'),
          h('div', { class: 'row offbtns' },
            h('button', { type: 'button', class: 'btn danger', onclick: () => confirmBox('移除離線資料', '移除後，收據相片及確認信不會再存在此裝置。行程等資料照常保留及同步。', '移除', async () => { await OFF.remove(); App.sidebarStatus(); draw(); }, true) }, '移除離線資料'),
            h('button', { type: 'button', class: 'btn', disabled: busy || off, onclick: go }, ic('refresh', 16), busy ? (prog || '更新中…') : '立即更新'))]);
      }
    };
    const go = async () => {
      busy = true; prog = ''; draw();
      try { await OFF.download((i, n) => { prog = '下載收據及確認信 ' + i + ' / ' + n; draw(); }); toast('已可離線使用'); }
      catch (e) { toast(e.offline ? '未能連線，請上網後再試。' : errText(e), 'err'); }
      busy = false; App.sidebarStatus(); draw();
    };
    draw();
    modal([OFF.st() ? 'cloudok' : 'clouddl', OFF.st() ? 'map' : 'overview', '離線使用'], body, [], false);
  }
};

/* 同步完成: what went up, what came down, what was merged, and same-field clashes (the later change won) */
App.syncReport = rep => {
  if (!T.id) return;
  const who = {};
  for (const r of rep.recv) (who[r.who] = who[r.who] || []).includes(r.t) || who[r.who].push(r.t);
  const tm = iso => { const d = new Date(iso); return isNaN(d) ? '' : hm(d.getHours() * 60 + d.getMinutes()); };
  const row = (icn, cls, t, sub) => h('div', { class: 'offrow' }, h('span', { class: 'oic ' + cls, 'aria-hidden': 'true' }, ic(icn, 17)), h('span', { class: 'grow' }, h('b', null, t), h('span', null, sub)));
  const fix = c => {
    if (c.k === 'del') {
      if (c.sid) { const d = T.doc(c.c, c.i); if (d) T.update(c.c, c.i, { stops: (d.stops || []).filter(s => s.id !== c.sid) }); }
      else T.del(c.c, c.i);
      return;
    }
    const d = T.doc(c.c, c.i); if (!d) return;
    if (c.sid) T.update(c.c, c.i, { stops: (d.stops || []).map(s => { if (s.id !== c.sid) return s; const n = Object.assign({}, s); if (c.mine === undefined) delete n[c.k]; else n[c.k] = c.mine; return n; }) });
    else { const n = Object.assign({}, d); if (c.mine === undefined) delete n[c.k]; else n[c.k] = c.mine; T.set(c.c, c.i, n); }
  };
  const confs = rep.conf.slice(0, 8).map(c => {
    const box = h('div', { class: 'confrow' }, h('b', { class: 'ct' }, c.title));
    if (c.k !== 'del') box.append(h('div', { class: 'cgrid' },
      h('div', { class: 'cv' + (c.won === 'm' ? ' won' : '') }, h('span', { class: 'cw' }, avatar(T.me, 20), '你' + (c.mu ? '（' + tm(c.mu) + '）' : '')), h('b', null, c.mineV), c.won === 'm' ? h('span', { class: 'cwin' }, '較遲・已採用') : null),
      h('div', { class: 'cv' + (c.won === 't' ? ' won' : '') }, h('span', { class: 'cw' }, avatar(c.who, 20), c.who + (c.at ? '（' + tm(c.at) + '）' : '')), h('b', null, c.theirsV), c.won === 't' ? h('span', { class: 'cwin' }, '較遲・已採用') : null)));
    if (c.won === 't' && (c.k !== 'del' || c.delMine)) {
      const b = h('button', { type: 'button', class: 'btn sm', onclick: () => { fix(c); b.disabled = true; b.textContent = '已改用你的'; } }, c.k === 'del' ? '照樣刪除' : '改用我的（' + c.mineV + '）');
      box.append(b);
    }
    return box;
  });
  const recv = Object.keys(who).map(n => n + '：' + who[n].slice(0, 4).join('、') + (who[n].length > 4 ? ' 等 ' + who[n].length + ' 項' : '')).join('；');
  modal(['cloudok', 'map', '同步完成'], h('div', { class: 'col offsheet' },
    h('div', { class: 'offok' }, ic('cloudok', 26), h('span', { class: 'grow' }, h('b', null, rep.up.length ? '已重新上線並同步' : '已同步'), h('span', null, whenTxt(rep.at || Date.now())))),
    rep.up.length ? row('upload', 'blue', '已上載你的改動（' + rep.up.length + ' 個項目）', rep.up.slice(0, 6).join('；') + (rep.up.length > 6 ? ' 等' : '')) : null,
    recv ? row('download', 'blue', '收到其他人的改動', recv) : null,
    rep.merged ? row('checkc', 'green', '已自動合併', '不同景點、不同欄位的改動全部保留，不會互相覆蓋') : null,
    confs.length ? h('div', { class: 'confbox' }, h('b', { class: 'row ch' }, ic('alert', 17), '同一欄同時被改（' + rep.conf.length + ' 項）'), confs) : null),
  [{ label: '知道了', cls: 'pri' }]);
};

/* 「今日 15:40」, else 「3 日前」 */
function whenTxt(t) {
  if (!t) return '—';
  const d = new Date(t);
  return d.toDateString() === new Date().toDateString() ? '今日 ' + hm(d.getHours() * 60 + d.getMinutes()) : ago(+d);
}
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
  const k = App.route && App.route.name, ib = infoBtn(sub, '關於「' + title + '」');
  return h('div', { class: 'ph' },
    h('div', { class: 'phl' }, SECI[k] ? tile(SECI[k], k, 40) : null, h('h1', null, title), ib),
    actions.length ? h('div', { class: 'row wrap' }, actions) : null,
    ib ? ib._tip : null);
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
  const id = T.id, n = T.people().length, trips = MY.list().length;
  const cell = (href, ic_, sec, label, badge) => h('a', { class: 'card morecell', href }, h('div', { class: 'row', style: 'align-items:flex-start' }, tile(ic_, sec, 52),
    h('span', { class: 'grow' }), badge ? h('span', { class: 'tag c-' + sec }, badge) : null), h('b', null, label));
  add(page, [pageHead('更多', ''),
    h('div', { class: 'moregrid' },
      cell('#/t/' + id + '/calendar', 'cal', 'calendar', '日曆'),
      cell('#/t/' + id + '/info', 'info', 'info', '資訊'),
      cell('#/t/' + id + '/members', 'users', 'members', '成員與設定', n ? h('span', { 'aria-label': n + ' 位成員' }, n) : null),
      cell('#/', 'home', 'overview', '所有旅程', trips > 1 ? h('span', { 'aria-label': trips + ' 個旅程' }, trips) : null)),
    h('button', { type: 'button', class: 'btn morelogout', onclick: App.askLogout }, ic('logout', 18), '登出',
      h('span', { class: 'grow' }), h('span', { class: 'small muted' }, T.me)),
    (st => h('button', { type: 'button', id: 'syncst2', class: 'btn syncline ' + st.cls, onclick: () => OFF.sheet() }, ic(st.icn, 18),
      h('span', { class: 'grow' }, st.title + (st.sub ? '・' + st.sub : '')), ic('chevr', 16)))(OFF.state())]);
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
    return (r.features || []).map(f => {
      const pr = f.properties, full = pr.full_address || pr.place_formatted || '';
      return { name: pr.name, addr: pr.place_formatted || full, lon: +f.geometry.coordinates[0].toFixed(5), lat: +f.geometry.coordinates[1].toFixed(5), kind: pr.feature_type,
               nav: full ? pr.name + ', ' + full : '' };          // what Google Maps should search for (see navUrl)
    });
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
  /* Google Maps directions. With coordinates only, Google names the destination after whatever is nearest to that point
     (another shop, a road, a plus code), so a place added from search keeps its name + address (p.nav) and Google
     opens that same place. Places without it (typed by name, older data) fall back to the coordinates. */
  /* 「在 Google 地圖查看」: the same text 導航 sends, as a search, so the user can check Google finds the right place */
  checkUrl(p) {
    const q = String(p.nav || '').trim() || ((+p.lat).toFixed(5) + ',' + (+p.lon).toFixed(5));
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
  },
  navUrl(p) {
    const dest = p.nav || ((+p.lat).toFixed(5) + ',' + (+p.lon).toFixed(5));
    return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest);
  }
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
          /* ECB has no TWD, VND, AED…: fill only the missing ones from ExchangeRate-API (also EUR based) */
          if (!u.includes('er-api') && Object.keys(CCY).some(k => !v.rates[k])) {
            try {
              const e = await fetch(srcs[2][0]).then(r => { if (!r.ok) throw 0; return r.json(); });
              let n = 0; for (const k in e.rates || {}) if (!v.rates[k]) { v.rates[k] = e.rates[k]; n++; }
              if (n) v.src += '；其他貨幣：ExchangeRate-API';
            } catch (x) { }
          }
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

/* ---------- receipt photos: one optional photo per expense (tfr.files; members only, never public) ----------
   The browser shrinks the photo (long edge 1600 px, JPEG) before upload; the expense doc keeps rcpt = {id, thumb, w, h},
   thumb being a ~96 px data URL for lists. The full photo is fetched on demand and kept as an object URL. */
const RCPT = {
  MAX: 1600, LIMIT: 560 * 1024, urls: {},
  img(file) {
    return new Promise((ok, no) => {
      const u = URL.createObjectURL(file), im = new Image();
      im.onload = () => { URL.revokeObjectURL(u); ok(im); };
      im.onerror = () => { URL.revokeObjectURL(u); no(new Error('bad_image')); };
      im.src = u;
    });
  },
  blob(cv, q) { return new Promise(ok => cv.toBlob(ok, 'image/jpeg', q)); },
  b64(blob) {
    return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
  },
  /* file -> {blob, b64, url, thumb, w, h}; throws bad_image (not a picture this browser can read) or too_large */
  async shrink(file) {
    if (!file || !/^image\//.test(file.type || 'image/')) throw new Error('bad_image');
    const im = await RCPT.img(file);
    const w0 = im.naturalWidth, h0 = im.naturalHeight;
    if (!w0 || !h0) throw new Error('bad_image');
    const draw = (max) => {
      const s = Math.min(1, max / Math.max(w0, h0)), cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(w0 * s)); cv.height = Math.max(1, Math.round(h0 * s));
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
      return cv;
    };
    let cv = draw(RCPT.MAX), blob = null;
    for (const q of [0.82, 0.7, 0.58, 0.46]) { blob = await RCPT.blob(cv, q); if (blob && blob.size <= RCPT.LIMIT) break; }
    if (!blob || blob.size > RCPT.LIMIT) { cv = draw(1100); blob = await RCPT.blob(cv, 0.6); }
    if (!blob || blob.size > RCPT.LIMIT) throw new Error('too_large');
    const thumb = draw(96).toDataURL('image/jpeg', 0.6);
    return { blob, b64: await RCPT.b64(blob), url: URL.createObjectURL(blob), thumb, w: cv.width, h: cv.height };
  },
  async put(p) {
    const id = await rpc('tfr_file_put', { p_token: T.token, p_b64: p.b64, p_mime: 'image/jpeg' });
    RCPT.urls[id] = p.url;
    return { id, thumb: p.thumb, w: p.w, h: p.h };
  },
  /* the copy kept on this device (離線使用, or a photo taken offline), else null */
  async cached(id) {
    if (typeof caches === 'undefined' || !T.id) return null;
    try { const r = await (await caches.open('tfr-rcpt-' + T.id)).match('/__rcpt/' + id); return r ? await r.blob() : null; } catch (e) { return null; }
  },
  /* object URL of the full photo (fetched once per page load; kept on the device when the trip is saved for offline use) */
  async url(id) {
    if (RCPT.urls[id]) return RCPT.urls[id];
    const kept = await RCPT.cached(id);
    if (kept) return (RCPT.urls[id] = URL.createObjectURL(kept));
    const r = await rpc('tfr_file_get', { p_token: T.token, p_id: id });
    const bin = atob(r.b64), a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    const blob = new Blob([a], { type: r.mime });
    if (OFF.st() && OFF.ok()) caches.open(OFF.cname()).then(c => c.put('/__rcpt/' + id, new Response(blob, { headers: { 'Content-Type': r.mime } }))).catch(() => { });
    return (RCPT.urls[id] = URL.createObjectURL(blob));
  },
  /* offline: the photo stays on this device under a local id (L…); T.flush uploads it just before its expense */
  async putLocal(p) {
    if (typeof caches === 'undefined') { const x = new Error('offline'); x.offline = true; throw x; }
    const id = 'L' + uid();
    await (await caches.open('tfr-rcpt-' + T.id)).put('/__rcpt/' + id, new Response(p.blob, { headers: { 'Content-Type': 'image/jpeg' } }));
    RCPT.urls[id] = p.url;
    return { id, thumb: p.thumb, w: p.w, h: p.h };
  },
  async upLocal(k) {
    const x = T.docs[k], rc = x && x.d && x.d.rcpt;
    if (!rc || !/^L/.test(rc.id || '')) return;
    const c = await caches.open('tfr-rcpt-' + T.id), r = await c.match('/__rcpt/' + rc.id);
    let nid = null;
    if (r) {
      const blob = await r.blob();
      nid = await rpc('tfr_file_put', { p_token: T.token, p_b64: await RCPT.b64(blob), p_mime: 'image/jpeg' });
      await c.put('/__rcpt/' + nid, new Response(blob, { headers: { 'Content-Type': 'image/jpeg' } }));
      c.delete('/__rcpt/' + rc.id).catch(() => { });
      if (RCPT.urls[rc.id]) RCPT.urls[nid] = RCPT.urls[rc.id];
    }
    const y = T.docs[k];                      // the photo was lost (storage cleared): the expense goes up without it
    if (y && y.d && y.d.rcpt && y.d.rcpt.id === rc.id) { y.d = Object.assign({}, y.d, { rcpt: nid ? Object.assign({}, y.d.rcpt, { id: nid }) : null }); T.persist(); }
  },
  /* best effort: if this fails (offline), the server drops photos no expense points to after a day */
  del(id) {
    if (!id) return;
    if (typeof caches !== 'undefined' && T.id) caches.open('tfr-rcpt-' + T.id).then(c => c.delete('/__rcpt/' + id)).catch(() => { });
    if (!/^L/.test(id)) rpc('tfr_file_del', { p_token: T.token, p_id: id }).catch(() => { });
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

'use strict';
{ // block scope: helpers below stay private to this file (all p_*.js share one IIFE)
/* Trip planning pages: overview (#/t/<id>/overview), itinerary (.../itinerary/<n>), calendar, map.
   Pages are re-run from scratch after every data change; UI state lives in UI.<page>. */

/* ---------- shared helpers ---------- */
const TAGS = { need: ['須預約', 'need'], bk: ['已預約', 'bk'], opt: ['可選', 'opt'] };
const TAGI = { need: 'ticket', bk: 'check', opt: 'q' };
const tagEl = t => TAGS[t] ? h('span', { class: 'tag ' + TAGS[t][1] }, TAGI[t] ? ic(TAGI[t], 13) : null, TAGS[t][0]) : null;
const dayId = n => 'd' + String(n).padStart(2, '0');
const dayData = d => { const o = Object.assign({}, d); delete o.id; delete o._by; delete o._at; return o; };
const hasXY = p => !!(p && p.lon != null && p.lat != null && p.lon !== '' && isFinite(+p.lon) && isFinite(+p.lat));
const kmTxt = km => (Math.round(km || 0)).toLocaleString('en-US') + ' 公里';
/* todos the current member can see in full (group + own personal) */
const myTodos = () => T.all('todo').filter(t => !t.hidden && (t.scope !== 'p' || t.owner === T.me));
/* a coordinate inside day i (for search proximity) */
function dayNear(days, i) {
  const d = days[i] || {};
  const c = [...(d.stops || [])].reverse().find(hasXY) || (hasXY(d.stay) && d.stay) || (hasXY(dayStart(days, i)) && dayStart(days, i));
  if (c) return [c.lon, c.lat];
  for (let k = 1; k < days.length; k++) for (const j of [i - k, i + k]) {
    const x = days[j]; if (!x) continue;
    const p = (x.stops || []).find(hasXY) || (hasXY(x.stay) && x.stay);
    if (p) return [p.lon, p.lat];
  }
  return null;
}

/* a stop's 固定時間 'HH:MM' in minutes, on the day of t (a time more than 12 hours before t is read as after midnight) */
function fixedMin(at, t) {
  if (!/^\d{1,2}:\d{2}$/.test(String(at || ''))) return null;
  let f = toMin(at);
  while (f + 720 < t) f += 1440;
  return f;
}
const durS = m => dur(m).replace('分鐘', '分');
/* 必做／可做: plain text, one item per line */
const doList = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
const doClean = t => doList(t).join('\n').slice(0, 1000);
/* 全日時間表 of a day: places in the day colour, items without a place in their kind colour, drives hatched,
   空白時間 green dashed, the part of a drive past a fixed time red, a house at the stay */
function dayBar(pl, i) {
  if (!pl.seq.some(x => x.type === 'stop')) return null;
  const a = Math.min(480, Math.floor(pl.t0 / 60) * 60), b = Math.max(1320, Math.ceil(pl.end / 60) * 60), W = b - a;
  const pc = m => ((clamp(m, a, b) - a) / W * 100).toFixed(2) + '%';
  const seg = (cls, m0, m1, title) => m1 > m0 ? h('span', { class: 'sg ' + cls, style: 'left:' + pc(m0) + ';width:' + ((Math.min(m1, b) - clamp(m0, a, b)) / W * 100).toFixed(2) + '%', title }) : null;
  const segs = [];
  for (const x of pl.seq) {
    if (x.type === 'start') continue;
    if (x.leg) segs.push(seg('drive', x.legFrom, x.legFrom + (+x.leg[1] || 0), '車程 ' + legTxt(x.leg)));
    if (x.gap) segs.push(seg('gap', x.gapFrom, x.fixed, '空白時間 ' + hm(x.gapFrom) + '–' + hm(x.fixed)));
    if (x.late) segs.push(seg('late', x.fixed, x.arr, '「' + x.p.name + '」遲 ' + durS(x.late)));
    if (x.type === 'stop' && +x.p.dur) segs.push(seg('st' + (hasXY(x.p) ? '' : ' c-' + (KINDC[x.p.kind] || KINDC.other)[1]), x.arr, x.arr + +x.p.dur,
      x.p.name + ' ' + hm(x.arr) + '–' + hm(x.arr + +x.p.dur)));
    if (x.type === 'stay') segs.push(h('span', { class: 'staymk', style: 'left:' + pc(x.arr), title: '抵達' + (x.p.name ? '「' + x.p.name + '」' : '') + ' ' + hm(x.arr) }, ic('house', 12)));
  }
  const step = W > 960 ? 180 : 120, ticks = [];
  for (let m = a; m <= b; m += step) ticks.push(h('span', { style: 'left:' + pc(m) }, String((m / 60) % 24)));
  const nLate = pl.seq.filter(x => x.late).length;
  return h('div', { class: 'daybar d' + ((i % 9) + 1) },
    h('div', { class: 'dbtop' }, pl.gap ? h('span', { class: 'tag gaptag' }, ic('sun', 13), '空白時間 ' + durS(pl.gap)) : null, h('span', { class: 'grow' }),
      h('span', { class: 'lg', 'aria-hidden': 'true' }, h('i', { class: 'st' }), '景點', h('i', { class: 'drive' }), '車程')),
    h('div', { class: 'dbtrack', role: 'img', 'aria-label': '全日時間表 ' + hm(pl.t0) + ' 至 ' + hm(pl.end) + (pl.gap ? '，空白時間 ' + durS(pl.gap) : '') +
      (nLate ? '，' + nLate + ' 項趕不及固定時間' : '') }, segs),
    h('div', { class: 'dbticks', 'aria-hidden': 'true' }, ticks));
}

/* Timeline of day i: start -> stops -> stay, with drive legs and clock times.
   Legs: points = dayPoints(days, i) = [start?] + [stops with coords] + [stay?]; route.legs[k] joins points k and k+1,
   so a leg is attached to every point with coords except the first one, counting only points with coords. */
/* 住宿 / 機場 times against the plan: early check-in, late check-out, early / late for the airport */
const okT = t => /^\d{1,2}:\d{2}$/.test(String(t || ''));
function placeHints(days, i, pl) {
  const d = days[i] || {}, out = { start: null, end: null };
  const sx = pl.seq.find(x => x.type === 'start'), ex = pl.seq.find(x => x.type === 'stay');
  if (sx) {
    const f = d.from && d.from.name ? d.from : null, p = f || (i > 0 && days[i - 1].stay) || {}, o = { air: '', co: '', late: 0 };
    if (f && f.kind === 'air') o.air = [f.flight, okT(f.arr) ? f.arr + ' 抵達' : '', okT(f.out) ? f.out + ' 離開機場' : ''].filter(Boolean).join('・');
    if ((p.kind || 'stay') === 'stay' && okT(p.co)) { o.co = p.co; o.late = Math.max(0, sx.arr - toMin(p.co)); }
    out.start = o;
  }
  if (ex) {
    const p = ex.p, o = { air: '', arr: ex.arr };
    if (p.kind === 'air') {
      o.air = [p.flight, okT(p.dep) ? p.dep + ' 起飛' : '', okT(p.ckFirst) ? p.ckFirst + ' 起可辦理登機' : ''].filter(Boolean).join('・');
      if (okT(p.ckLast) && ex.arr > toMin(p.ckLast)) o.late = p.ckLast;
      else if (okT(p.ckFirst) && ex.arr < toMin(p.ckFirst)) o.early = p.ckFirst;
      else if (okT(p.ckLast)) o.inTime = true;
      if (okT(p.ckFirst) || okT(p.ckLast)) o.ck = '辦理登機 ' + (okT(p.ckFirst) ? p.ckFirst : '') + '–' + (okT(p.ckLast) ? p.ckLast : '');
    } else if ((p.kind || 'stay') === 'stay') {
      if (okT(p.ci) && ex.arr < toMin(p.ci)) o.early = p.ci;
      if (okT(p.ci) || okT(p.co)) o.inout = [okT(p.ci) ? p.ci + ' 起入住' : '', okT(p.co) ? '翌日 ' + p.co + ' 前退房' : ''].filter(Boolean).join('・');
    }
    out.end = o;
  }
  return out;
}

function dayPlan(days, i) {
  const d = days[i] || {}, start = dayStart(days, i), pts = dayPoints(days, i), sig = routeSig(pts);
  const r = d.route || null, fresh = !!(r && r.sig === sig && !r.err), legs = fresh ? (r.legs || []) : [];
  const seq = [];
  if (start) seq.push({ type: 'start', p: start });
  (d.stops || []).forEach((s, k) => seq.push({ type: 'stop', p: s, k }));
  if (d.stay && d.stay.name) seq.push({ type: 'stay', p: d.stay });
  let n = -1, t = toMin(d.start || '09:00'), gap = 0;
  const t0 = t;
  for (const x of seq) {
    if (hasXY(x.p)) { if (n >= 0 && legs[n]) x.leg = legs[n]; n++; }
    if (x.type === 'start') { x.arr = t; continue; }
    if (x.leg) { x.legFrom = t; t += +x.leg[1] || 0; }
    x.eta = t;                                          // arrival by the drive alone
    /* 固定時間: arriving earlier leaves 空白時間 until then; arriving later is late (the day goes on from the real arrival) */
    const f = x.type === 'stop' ? fixedMin(x.p.at, t) : null;
    if (f != null) {
      x.fixed = f;
      if (f > t) { x.gap = f - t; x.gapFrom = t; gap += x.gap; t = f; } else if (f < t) x.late = t - f;
    }
    x.arr = t;
    if (x.type === 'stop') t += +x.p.dur || 0;
  }
  return {
    seq, start, end: t, t0, gap, pts, sig, fresh, err: r && r.sig === sig && r.err,
    stale: pts.length >= 2 && !fresh && !(r && r.sig === sig),
    km: fresh ? +r.km || 0 : 0, min: fresh ? +r.min || 0 : 0,
    nStops: (d.stops || []).length
  };
}
const tripKm = days => days.reduce((a, d) => a + ((d.route && +d.route.km) || 0), 0);

/* ---------- overview ---------- */
PAGES.overview = page => {
  const m = T.meta(), days = T.days(), today = D.today(), id = T.id;
  const ppl = T.people(), nP = Math.max(1, ppl.length);
  const toGo = D.valid(m.start) ? D.diff(today, m.start) : null;
  /* countdown card */
  const big = toGo == null ? ['—', '日期未定'] : toGo > 0 ? [toGo.toLocaleString('en-US'), '天後出發'] : D.diff(today, m.end || m.start) >= 0 ? ['', '旅程進行中'] : ['', '旅程已完成'];
  const nDays = days.length || (D.valid(m.start) && D.valid(m.end) ? D.diff(m.start, m.end) + 1 : 0);
  const share = [h('button', { type: 'button', class: 'btn ghost icon noprint', 'aria-label': '匯出 PDF', title: '匯出 PDF', onclick: () => window.print() }, ic('print', 20)),
    h('button', { type: 'button', class: 'btn pri noprint', onclick: () => shareModal(T.id) }, ic('userplus', 18), narrow() ? '邀請' : '邀請同行者')];
  const hero = h('section', { class: 'card c-overview ov-hero' },
    h('div', { class: 'row', style: 'gap:14px' }, h('span', { class: 'herotile' }, ic('plane', 32)),
      h('div', { class: 'grow' }, h('div', { class: 'row', style: 'gap:6px;align-items:baseline' }, big[0] ? h('span', { class: 'bignum' }, big[0]) : null, h('b', { class: 'bigl' }, big[1])),
        h('div', { class: 'row herometa' }, D.valid(m.start) ? h('span', { class: 'row' }, ic('cal', 15), D.md(m.start) + ' – ' + D.md(m.end || m.start)) : null,
          nDays ? h('span', { class: 'row' }, ic('clock', 15), nDays + ' 天') : null))),
    h('div', { class: 'row', style: 'margin-top:14px' }, avStack(ppl, 30), h('span', { class: 'grow' }), narrow() ? share : null));

  /* three stat tiles */
  const mine = myTodos().concat(T.bookings()), done = mine.filter(t => t.done).length;
  const cur = m.cur || 'HKD', spent = T.all('exp').filter(e => !e.hidden && (e.split || 'all') === 'all').reduce((a, e) => a + (+e.base || 0), 0);
  const km = tripKm(days), driveMin = days.reduce((a, d, i) => a + (dayPlan(days, i).min || 0), 0);
  const nStops = days.reduce((a, d) => a + (d.stops || []).length, 0);
  const stat = (href, lead, val, lab, aria) => h('a', { class: 'card ov-stat', href, 'aria-label': aria }, lead, h('div', null, val != null ? h('div', { class: 'v' }, val) : null, h('div', { class: 'lbl' }, lab)));
  const stats = h('div', { class: 'ov-stats' },
    narrow() ? null : hero,
    stat('#/t/' + id + '/map', tile('car', 'itinerary', 38), Math.round(km).toLocaleString('en-US'), '公里', '總車程約 ' + Math.round(km).toLocaleString('en-US') + ' 公里'),
    stat('#/t/' + id + '/checklist', ring(mine.length ? done / mine.length : 0, 'var(--org)', 46, h('span', null, done, h('small', null, '/' + mine.length))), null, '待辦', '待辦完成 ' + done + ' 項，共 ' + mine.length + ' 項'),
    stat('#/t/' + id + '/budget', tile('wallet', 'budget', 38), money(spent, cur), '已用', '預算已用 ' + money(spent, cur) + (+(m.budget && m.budget.total) ? '，總預算 ' + money(+m.budget.total, cur) : '')));

  /* needs attention: open todos + stops that still need booking */
  const need = mine.filter(t => !t.done).map(t => t.book ? { kind: 'b', text: t.text, day: t.day, href: '#/t/' + id + '/itinerary/' + (t.day + 1), book: 1 }
    : { kind: t.scope === 'p' ? 'p' : 'g', text: t.text, due: t.due || '', href: '#/t/' + id + '/checklist' });
  need.sort((a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : (a.due || '9999') > (b.due || '9999') ? 1 : 0);
  const KIND = { p: ['user', 'checklist', '個人'], g: ['users', 'overview', '全團'], b: ['ticket', 'red', '預約'] };
  const todoCard = h('section', { class: 'card ov-need' },
    cardHead('bell', 'checklist', '要處理', need.length ? h('span', { class: 'tag c-checklist' }, need.length) : null,
      h('a', { class: 'btn ghost icon', href: '#/t/' + id + '/checklist', 'aria-label': '全部待辦', title: '全部待辦' }, ic('chevr', 20))),
    need.length ? h('ul', { class: 'list lst' }, need.slice(0, 6).map(x => h('li', null,
      tile(KIND[x.kind][0], KIND[x.kind][1], 30, KIND[x.kind][2]),
      h('a', { class: 'grow plain ell', href: x.href }, x.text),
      x.book ? [x.day != null ? dayBadge(x.day, 22) : null, h('span', { class: 'tag need' }, '須預約')]
        : h('span', { class: 'row small b nowrap ' + (x.due && x.due < today ? 'err' : 'muted'), style: 'gap:4px' }, ic('cal', 15), x.due ? D.md(x.due) : '未定'))))
      : h('p', { class: 'empty' }, mine.length ? '所有待辦已完成。' : '未有待辦事項。'));

  /* whole-trip static map (one image) */
  const mapBox = h('section', { class: 'card pad0 ov-map' });
  const pic = h('a', { class: 'mapwrap', href: '#/t/' + id + '/map', 'aria-label': '開啟地圖' });
  if (days.some(d => (d.route && d.route.poly) || (d.stops || []).some(hasXY))) {
    MB.token().then(tok => {
      const u = tok && MB.overviewUrl(tok, days, 960, 360);
      if (u) pic.prepend(h('img', { class: 'mapimg', src: u, alt: '全程路線圖', loading: 'lazy', width: 960, height: 360 }));
      else pic.prepend(h('p', { class: 'empty' }, '未能載入地圖。'));
    });
    pic.append(h('span', { class: 'mapfab', 'aria-hidden': 'true' }, ic('expand', 18)));
  } else pic.append(h('p', { class: 'empty' }, '加入景點後會在這裏顯示全程路線圖。'));
  mapBox.append(pic, h('div', { class: 'row ov-mapstats c-map' },
    h('span', { class: 'row' }, ic('route', 16), kmTxt(km)),
    driveMin ? h('span', { class: 'row' }, ic('car', 16), Math.round(driveMin / 60) + ' 小時') : null,
    h('span', { class: 'row' }, ic('pin', 16), nStops + ' 個地點')));

  /* member progress (personal todos; others' items arrive redacted with done flag only) */
  const all = T.all('todo');
  const prog = h('section', { class: 'card' }, cardHead('users', 'members', '成員進度'),
    h('div', { class: 'col', style: 'gap:2px' }, ppl.map(n => {
      const its = all.filter(t => t.scope === 'p' && t.owner === n), dn = its.filter(t => t.done).length;
      return h('div', { class: 'row mp' }, avatar(n, 28), h('span', { class: 'ell', style: 'width:64px' }, n),
        h('span', { class: 'prog thick grow' }, h('i', { style: 'width:' + (its.length ? Math.round(dn / its.length * 100) : 0) + '%;background:var(--org)' })),
        h('span', { class: 'small b nowrap', style: 'min-width:34px;text-align:right', 'aria-label': its.length ? '個人待辦完成 ' + dn + ' 項，共 ' + its.length + ' 項' : '未有個人待辦' }, its.length ? dn + '/' + its.length : '—'));
    })));
  const wx = infoBtn((m.dest ? m.dest + '的' : '') + '天氣預報一般只涵蓋未來約 10 天，請於出發前一星期左右查看當地氣象部門的預報，再決定衣物及行程安排。', '關於天氣');
  const weather = h('section', { class: 'card' }, cardHead('sun', 'amber', '天氣', wx), h('p', { class: 'small muted' }, '出發前 10 天先有預報'), wx._tip);

  /* every day */
  const dayGrid = h('div', { class: 'ov-days' }, days.length ? days.map((d, i) => {
    const pl = dayPlan(days, i), last = i === days.length - 1 && !(d.stay && d.stay.name);
    return h('a', { class: 'card ov-day', href: '#/t/' + id + '/itinerary/' + (i + 1), 'aria-label': '第 ' + (i + 1) + ' 天 ' + D.short(T.dayDate(i)) + ' ' + (d.title || '') },
      h('div', { class: 'row', style: 'gap:8px' }, dayBadge(i, 28), h('span', { class: 'small b muted' }, D.short(T.dayDate(i)))),
      h('b', { class: 'ell' }, d.title || '未命名'),
      h('div', { class: 'row small muted', style: 'gap:10px;min-width:0' },
        h('span', { class: 'row', style: 'gap:4px;flex:none' }, h('span', { style: 'color:' + dayC(i), class: 'row' }, ic('pin', 14)), pl.nStops),
        d.stay && d.stay.name ? h('span', { class: 'row ell', style: 'gap:4px;min-width:0' }, h('span', { class: 'ci c-orange row' }, ic('house', 14)), h('span', { class: 'ell' }, d.stay.name))
          : last ? h('span', { class: 'row', style: 'gap:4px' }, h('span', { class: 'ci c-blue row' }, ic('plane', 14)), '回程') : null));
  }) : h('p', { class: 'empty' }, '未有行程日子。', T.canEdit ? h('a', { href: '#/t/' + id + '/itinerary' }, '前往行程新增') : null));

  add(page, [
    narrow() ? pageHead('總覽', '') : pageHead('總覽', '', ...share),
    narrow() ? hero : null,
    narrow() ? rateCard(false) : null,
    stats,
    h('div', { class: 'split' },
      h('div', { class: 'main' }, todoCard, mapBox),
      h('div', { class: 'aside' }, narrow() ? null : rateCard(false), narrow() ? null : prog, narrow() ? null : weather, narrow() ? null : feedCard(days, 5))),
    h('section', { class: 'col' },
      h('div', { class: 'row', style: 'gap:8px' }, tile('cal', 'itinerary', 28), h('h2', null, '每日'), h('span', { class: 'grow' }),
        h('a', { class: 'btn ghost icon', href: '#/t/' + id + '/itinerary', 'aria-label': '查看完整行程', title: '查看完整行程' }, ic('chevr', 20))),
      dayGrid),
    narrow() ? feedCard(days, 3) : null
  ]);
};
/* card title row: coloured tile + h2 + right-hand bits */
/* overlapping avatars with the names for screen readers */

/* latest activity across all collections */
function feedCard(days, max) {
  const rows = [], SECOF = { day: ['list', 'itinerary'], meta: ['home', 'overview'], todo: ['checksq', 'checklist'], pack: ['suitcase', 'packing'], exp: ['wallet', 'budget'], info: ['info', 'info'] };
  for (const k in T.docs) {
    const x = T.docs[k]; if (!x || !x.d || !x.u) continue;
    const c = k.slice(0, k.indexOf('/')), i = k.slice(c.length + 1), d = x.d;
    let what = '';
    if (c === 'day') { const n = days.findIndex(y => y.id === i); what = '第 ' + (n + 1) + ' 天' + (d.title ? '「' + d.title + '」' : ''); }
    else if (c === 'meta') what = '旅程資料';
    else if (c === 'todo') what = d.hidden ? '個人待辦' : (d.text || '');
    else if (c === 'pack') what = d.hidden ? '個人行李' : (d.name || '') + (d.qty > 1 ? ' ×' + d.qty : '');
    else if (c === 'exp') what = d.hidden ? '個人支出' : (d.item || '') + (d.amt ? ' ' + money(d.amt, d.ccy || T.meta().cur) : '');
    else if (c === 'info') what = d.title || '';
    else continue;
    rows.push({ who: x.b || '成員', what, u: x.u, s: SECOF[c] });
  }
  rows.sort((a, b) => a.u < b.u ? 1 : a.u > b.u ? -1 : 0);
  return h('section', { class: 'card' }, cardHead('refresh', 'gray', '最近動態'),
    rows.length ? h('ul', { class: 'list feed' }, rows.slice(0, max || 8).map(r => h('li', null,
      avatar(r.who, 26), tile(r.s[0], r.s[1], 26, TITLES[r.s[1]] || ''), h('span', { class: 'grow ell' }, h('span', { class: 'sr' }, r.who + '：'), r.what),
      h('span', { class: 'muted small nowrap' }, agoIso(r.u)))))
      : h('p', { class: 'empty' }, '暫時未有動態。'));
}

/* ---------- itinerary ---------- */
const CAR = 'M5 16l1.5-5h11L19 16M5 16h14v3H5zM7.5 19v1.5M16.5 19v1.5';
const BED = 'M3 20V9l9-5 9 5v11M3 20h18M9 20v-6h6v6';
const legTxt = l => l ? kmTxt(l[0]) + '・' + dur(l[1]) : '';
const MAPW = 640, MAPH = 400;            // fixed static map size => stable, cacheable URL

/* the itinerary: one card per item (handle | time | dot | name + key line | 導航 | chevron), tap to see the details */
const NAVI_IC = 'M3 11l18-8-8 18-2-8z';
const CHK = 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM8 12.5l2.5 2.5L16 9.5';
const PLUS = 'M12 5v14M5 12h14';
const KINDS = {
  meal: ['用餐', 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1-3 4-3 7h3'],
  rest: ['休息', 'M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3'],
  shop: ['購物', 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2'],
  other: ['其他', 'M12 7v5l3 2M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z']
};
/* 純加行程: items without a place (meals, rest...): label, kind, default stay */
const FREE = [['早餐', 'meal', 45], ['午餐', 'meal', 60], ['晚餐', 'meal', 90], ['休息', 'rest', 30], ['購物', 'shop', 45], ['其他', 'other', 60]];
const BOOK = [['', '不用'], ['need', '須預約'], ['bk', '已預約'], ['opt', '可選行程']];
/* places are numbered 1, 2, 3... (same numbers on the map); items without a place get an icon */
const stopNums = stops => { const m = {}; let n = 0; (stops || []).forEach(s => { if (hasXY(s)) m[s.id] = ++n; }); return m; };
const KINDC = { meal: ['fork', 'rasp'], rest: ['coffee', 'amber'], shop: ['bag', 'indigo'], other: ['clock', 'gray'] };
const stopDot = (s, n) => n ? h('span', { class: 'dot ' + (s.tag || ''), 'aria-hidden': 'true' }, n)
  : h('span', { class: 'dot free tile c-' + (KINDC[s.kind] || KINDC.other)[1], role: 'img', 'aria-label': (KINDS[s.kind] || KINDS.other)[0], title: (KINDS[s.kind] || KINDS.other)[0] }, ic((KINDC[s.kind] || KINDC.other)[0], 16));
const canNav = p => !!(p && (hasXY(p) || String(p.nav || '').trim()));
const navBtn = (p, name) => canNav(p) ? h('a', { class: 'btn navbtn noprint', href: MB.navUrl(p), target: '_blank', rel: 'noopener', title: '用 Google 地圖導航',
  'aria-label': '用 Google 地圖導航到「' + (name || p.name || '') + '」' }, ic('nav', 19)) : null;
const GRIP = () => h('svg', { width: 12, height: 18, viewBox: '0 0 12 18', fill: 'none', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round', 'aria-hidden': 'true' },
  h('path', { d: 'M3 3h.01M9 3h.01M3 9h.01M9 9h.01M3 15h.01M9 15h.01' }));

PAGES.itinerary = (page, args) => {
  const st = UI.itin = UI.itin || { day: 0 };
  const days = T.days(), id = T.id, ed = T.canEdit;
  if (args && args[0] && /^\d+$/.test(args[0])) st.day = +args[0] - 1;
  st.day = clamp(st.day || 0, 0, Math.max(0, days.length - 1));
  const i = st.day, d = days[i];
  page.append(pageHead('行程', '點選日子查看當日安排；車程按實際道路計算' + (ed ? '。拖曳左邊把手調整次序，按筆形圖示修改個別項目。' : '。'),
    h('a', { class: 'btn ghost icon noprint', href: '#/t/' + id + '/calendar', 'aria-label': '日曆檢視', title: '日曆檢視' }, ic('cal', 20)),
    h('button', { type: 'button', class: 'btn ghost icon noprint', 'aria-label': '列印', title: '列印', onclick: () => window.print() }, ic('print', 20)),
    ed && days.length ? h('button', { type: 'button', class: 'btn pri noprint deskonly', onclick: () => addSheet(i) }, ic('plus', 18), '加入行程') : null));
  if (!ed) page.append(readOnlyNote());
  if (!days.length) {
    page.append(h('div', { class: 'card empty' }, h('p', null, '未有行程日子。'),
      ed ? h('button', { type: 'button', class: 'btn pri', style: 'margin-top:10px', onclick: () => addDay() }, '＋ 新增第一天') : null));
    return;
  }
  /* day tabs */
  page.append(hscroll(h('div', { class: 'daytabs noprint', role: 'tablist', 'aria-label': '選擇日子' },
    days.map((x, k) => h('a', { class: 'daytab d' + ((k % 9) + 1), role: 'tab', href: '#/t/' + id + '/itinerary/' + (k + 1), 'aria-selected': k === i ? 'true' : 'false',
      'aria-label': '第 ' + (k + 1) + ' 天 ' + D.short(T.dayDate(k)) + (x.title ? ' ' + x.title : ''), title: x.title || '' },
      dayBadge(k, 26), h('span', { class: 'dtx' }, h('b', null, x.title || '第 ' + (k + 1) + ' 天'), h('span', null, D.short(T.dayDate(k)))))),
    ed ? h('button', { type: 'button', class: 'daytab add', onclick: () => addDay(), 'aria-label': '在最後加入一天', title: '在最後加入一天' }, ic('plus', 20)) : null), '日子'));

  const pl = dayPlan(days, i), date = T.dayDate(i);
  const routed = Promise.resolve(MB.ensureRoute(i)).catch(() => { });
  const upd = o => T.update('day', d.id, o);
  const stops = d.stops || [];
  const setStops = arr => upd({ stops: arr });
  const pen = (label, fn) => ed ? penBtn(label, fn) : null;

  /* header: title, then the four numbers of the day in equal boxes */
  const head = h('div', { class: 'dayhead' },
    h('div', { class: 'dn', style: 'color:' + dayC(i) }, '第 ' + (i + 1) + ' 天・' + D.md(date) + D.wd(date)),
    h('div', { class: 'row', style: 'gap:2px' }, h('h2', { class: 'daytitle' + (d.title ? '' : ' muted') }, d.title || '未命名'),
      pen('修改當日標題', () => editText('當日標題', d.title, '例如「黃金圈」', 80, v => upd({ title: v })))));
  const sep = () => h('span', { class: 'psep', 'aria-hidden': 'true' });
  const stats = h('div', { class: 'dpill c-itinerary' },
    h('span', { class: 'row' }, ic('clock', 16), h('span', { class: 'sr' }, '出發至完結：'), hm(pl.t0) + '–' + hm(pl.end)),
    pen('修改出發時間', () => timeSheet('第 ' + (i + 1) + ' 天出發時間', d.start || '09:00', v => upd({ start: v }))), sep(),
    h('span', { class: 'row', title: '車程' }, ic('car', 16), h('span', { class: 'sr' }, '車程：'), pl.fresh ? dur(pl.min).replace('分鐘', '分') : '—'), sep(),
    h('span', { class: 'row', title: '距離' }, ic('route', 16), h('span', { class: 'sr' }, '距離：'), pl.fresh ? kmTxt(pl.km) : '—'));
  const warn = pl.stale ? h('p', { class: 'note' }, ed ? '路線計算中…（景點有變，正在按實際道路重新計算車程）' : '路線尚未更新，車程會在可編輯的成員開啟此頁後重新計算。')
    : pl.err ? h('p', { class: 'note' }, '未能按道路計算這一天的路線，請檢查景點位置。') : null;
  const editNote = () => editText('當日備註', d.note, '例如集合時間、注意事項', 1000, v => upd({ note: v }), true);
  const note = d.note ? h('div', { class: 'row top', style: 'gap:2px' }, h('p', { class: 'daynote grow' }, d.note), pen('修改當日備註', editNote))
    : ed ? h('button', { type: 'button', class: 'btn link sm noprint addnote', style: 'align-self:flex-start', onclick: editNote }, ic('doc', 15), '加入當日備註') : null;

  /* 空白時間 / 趕不及: a stop with its own arrival time (固定時間) */
  const PH = placeHints(days, i, pl), SH = PH.start || {}, EH = (d.stay && d.stay.name && PH.end) || {};
  const lateMsg = pl.seq.filter(x => x.late).map(x => '「' + x.p.name + '」趕不及 ' + hm(x.fixed) + '（遲 ' + durS(x.late) + '）')
    .concat(SH.late ? ['出發時間遲過最晚退房 ' + SH.co + '（遲 ' + durS(SH.late) + '）'] : [],
      EH.late ? [hm(EH.arr) + ' 到機場，遲過最遲辦理登機 ' + EH.late + '，可縮短行程或提早出發'] : []);
  const lateNote = lateMsg.length ? h('div', { class: 'latenote' }, ic('alert', 18), h('span', { class: 'grow' }, lateMsg.join('；'))) : null;

  /* the day's cards: one per item, all the same height; tap to see the details */
  const nums = stopNums(stops), BKM = bookMap();
  const inf = T.status === 'offline' ? T.info('day', d.id) : null;
  const baseS = inf && inf.p ? new Map(((inf.o || {}).stops || []).map(y => [y.id, stable(y)])) : null;
  const pend = s => !!baseS && baseS.get(s.id) !== stable(s);
  const OPEN = UI.itOpen = UI.itOpen || {};
  const keys = [];
  /* the drive between two cards: a dotted line under the dots (same columns as a card, so it lines up at any text size) */
  const legEl = leg => leg ? h('div', { class: 'it-leg' }, h('span', { class: 'grip-ph', 'aria-hidden': 'true' }), h('span', { class: 'tm', 'aria-hidden': 'true' }),
    h('span', { class: 'rail', 'aria-hidden': 'true' }), ic('car', 15), h('span', null, h('span', { class: 'sr' }, '駕駛 '), kmTxt(leg[0]) + '・' + durS(leg[1]))) : null;
  const fullNav = p => canNav(p) ? h('a', { class: 'btn navfull', href: MB.navUrl(p), target: '_blank', rel: 'noopener', 'aria-label': '用 Google 地圖導航到「' + (p.name || '') + '」' },
    ic('nav', 16), '導航') : null;
  /* the card's second line: 必做 (joined with ・), else 可做, else 備註, else a faint 未寫要做甚麼; start / stay: the address */
  const dlEl = (icn, cls, txt) => [icn ? h('span', { class: 'di' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' }, ic(icn, 13)) : null, h('span', { class: 'dtx ell' + (cls ? ' ' + cls : '') }, txt)];
  const doLine = s => {
    const must = doList(s.must), may = doList(s.may);
    return must.length ? dlEl('target', 'must', [h('span', { class: 'sr' }, '必做：'), must.join('・')])
      : may.length ? dlEl('sparkle', 'may', '可做：' + may.join('・'))
        : s.note ? dlEl('doc', 'memo', [h('span', { class: 'sr' }, '備註：'), s.note]) : dlEl(null, 'none', '未寫要做甚麼');
  };
  const placeLine = (p, none) => p && p.nav ? dlEl('pin', 'addr', p.nav) : dlEl(null, 'none', none);
  const doBox = (cls, icn, label, list) => h('div', { class: 'dobox ' + cls }, h('div', { class: 'dbh' }, ic(icn, 15), h('b', null, label), h('span', null, list.length + ' 項')),
    h('ul', null, list.map(x => h('li', null, x))));
  const drow = (icn, cls, ...kids) => h('div', { class: 'drow' + (cls ? ' ' + cls : '') }, h('span', { class: 'di', 'aria-hidden': 'true' }, ic(icn, 16)), h('div', { class: 'dt' }, kids));
  const itCard = o => {
    const key = o.key, bid = 'itd-' + key.replace(/[^\w-]/g, '_');
    keys.push(key);
    const btn = h('button', { type: 'button', class: 'ibt', 'aria-expanded': OPEN[key] ? 'true' : 'false', 'aria-controls': bid },
      h('b', { class: 'sname ell' }, o.name), h('span', { class: 'dl' }, o.dl), h('span', { class: 'kl' }, o.kl));
    const head = h('div', { class: 'ich' }, o.grip || h('span', { class: 'grip-ph', 'aria-hidden': 'true' }), o.tm, o.dot, btn,
      o.nav || h('span', { class: 'nav-ph', 'aria-hidden': 'true' }), h('span', { class: 'chev', 'aria-hidden': 'true' }, ic('chevd', 18)));
    const body = h('div', { class: 'ibd', id: bid, hidden: !OPEN[key] }, o.boxes && o.boxes.length ? h('div', { class: 'doboxes' }, o.boxes) : null,
      h('div', { class: 'drows' }, o.rows.filter(Boolean)),
      o.acts.filter(Boolean).length ? h('div', { class: 'iacts noprint' }, o.acts.filter(Boolean)) : null);
    const el = h('div', { class: 'it-card' + (o.cls ? ' ' + o.cls : '') + (OPEN[key] ? ' open' : '') }, head, body);
    el._set = on => { if (on) OPEN[key] = 1; else delete OPEN[key]; el.classList.toggle('open', on); btn.setAttribute('aria-expanded', on ? 'true' : 'false'); body.hidden = !on; };
    /* the whole head opens / closes the card, except its own buttons and links */
    head.addEventListener('click', e => {
      const t = e.target.closest('a, button, .grip');
      if (t && t !== btn) return;
      el._set(!OPEN[key]);
      allBtn._draw();
    });
    return el;
  };
  const tmEl = (a, b, x) => {
    const fx = x && x.fixed != null;
    return h('span', { class: 'tm' }, fx ? h('b', { class: 'fx' + (x.late ? ' late' : ''), title: x.late ? '趕不及固定時間' : '固定時間' },
      ic('pinned', 12), h('span', { class: 'sr' }, '固定時間 '), hm(x.fixed)) : h('b', null, a), b ? h('span', null, b) : null);
  };

  const tl = h('ol', { class: 'tl2 d' + ((i % 9) + 1), 'aria-label': '當日行程' });
  const startX = pl.seq.find(x => x.type === 'start');
  if (startX) {
    const p = startX.p, lbl = i === 0 || d.from ? '出發地點' : '由前一晚住宿出發';
    tl.append(h('li', { class: 'it-item it-start' }, itCard({
      key: 'start:' + d.id, cls: 'startc' + (SH.late ? ' islate' : ''), tm: tmEl(hm(startX.arr)), name: p.name || '出發地點',
      dl: SH.air ? dlEl('plane', 'air', SH.air) : placeLine(p, canNav(p) ? '' : '未定位'),
      kl: [bkClip(BKM['from:' + d.id]), SH.co ? SH.late ? h('span', { class: 'tag late', title: '出發時間遲過最晚退房 ' + SH.co }, ic('alert', 12), '遲過退房 ' + SH.co)
        : h('span', { class: 'tag okt', title: '最晚退房 ' + SH.co }, ic('checkc', 12), SH.co + ' 前退房') : null, h('span', null, lbl)],
      dot: h('span', { class: 'dot s', role: 'img', 'aria-label': '出發', title: '出發' }, ic('flag', 15)), nav: navBtn(p),
      rows: [drow('clock', '', hm(startX.arr) + ' 出發'), SH.air ? drow('plane', '', SH.air) : null,
        SH.co ? drow('bed', SH.late ? 'bad' : '', '最晚退房 ' + SH.co + (SH.late ? '・出發時間遲 ' + durS(SH.late) : '')) : null,
        BKM['from:' + d.id] ? bkBox(BKM['from:' + d.id], ed) : null,
        d.from && d.from.note ? drow('doc', 'memo', d.from.note) : null, p.nav ? drow('pin', 'addr', p.nav) : null, !canNav(p) ? drow('pin', 'muted', '未定位') : null],
      acts: [fullNav(p), ed ? h('span', { class: 'grow' }) : null, ed ? h('button', { type: 'button', class: 'btn editb', 'aria-label': '修改出發地點', onclick: () => placeSheet(i, 'from') }, ic('pen', 15), '修改') : null]
    })));
  }
  let prevSid = '';
  for (const x of pl.seq) {
    if (x.type !== 'stop') continue;
    const s = x.p, n = nums[s.id], end = s.dur ? hm(x.arr + (+s.dur || 0)) : '';
    const grip = ed ? h('button', { type: 'button', class: 'grip noprint', 'data-sid': s.id, title: '拖曳以調整次序',
      'aria-label': '調整「' + s.name + '」的次序：拖曳，或按上下方向鍵' }, GRIP()) : null;
    /* the key line: what needs doing first (late, 須預約), then the length; whatever does not fit drops out whole */
    const kl = [pend(s) ? h('span', { class: 'tag pend', title: '離線時的改動，上線後自動同步' }, ic('refresh', 12), '未上載') : null,
      x.late ? h('span', { class: 'tag late' }, ic('alert', 12), '遲 ' + durS(x.late)) : null, tagEl(s.tag), bkClip(BKM[s.id]),
      s.dur ? h('span', { class: 'row mi' }, ic('watch', 14), h('span', { class: 'sr' }, '停留 '), durS(s.dur)) : null,
      !n && KINDS[s.kind] && !s.dur ? h('span', { class: 'row mi' }, KINDS[s.kind][0]) : null,
      doList(s.must).length && doList(s.may).length ? h('span', { class: 'row mi may' }, ic('sparkle', 13), '可做 ' + doList(s.may).length + ' 項') : null];
    const dot = s.done ? h('span', { class: 'dot isdone', role: 'img', 'aria-label': '已去', title: '已去' }, ic('check', 16, 3)) : stopDot(s, n);
    const fx = x.fixed != null;
    const rows = [
      drow('clock', '', hm(x.arr) + (s.dur ? '–' + end + '・停留 ' + durS(s.dur) : ' 到達')),
      fx ? drow('pinned', x.late ? 'bad' : 'fxrow', '固定 ' + hm(x.fixed) + ' 到達' + (x.late ? '・按車程預計 ' + hm(x.eta) + ' 到，遲 ' + durS(x.late) : x.gap ? '・之前有空白時間 ' + durS(x.gap) : '')) : null,
      BKM[s.id] ? bkBox(BKM[s.id], ed) : s.tag === 'opt' ? drow('q', '', '可選行程') : null,
      s.note ? drow('doc', 'memo', s.note) : null,
      s.nav ? drow('pin', 'addr', s.nav) : null,
      !n ? drow('pin', 'muted', canNav(s) ? '未定位，不計車程' : '未設地點，不計車程') : null];
    const done = ed || s.done ? h('button', { type: 'button', class: 'btn donebtn' + (s.done ? ' on' : ''), 'aria-pressed': s.done ? 'true' : 'false', disabled: !ed,
      'aria-label': '已去「' + s.name + '」', onclick: () => T.setStop(d.id, s.id, { done: !s.done }) }, ic('check', 16, 2.5), '已去') : null;
    const gap = x.gap ? h('div', { class: 'it-gap' }, h('span', { class: 'grip-ph', 'aria-hidden': 'true' }),
      h('span', { class: 'tm', 'aria-hidden': 'true' }, h('b', null, hm(x.gapFrom)), h('span', null, hm(x.fixed))),
      h('span', { class: 'dot gapdot', 'aria-hidden': 'true' }, ic('sun', 15)),
      h('span', { class: 'gbody' }, h('b', null, '空白時間'), h('span', { class: 'sr' }, '：' + hm(x.gapFrom) + ' 至 ' + hm(x.fixed) + '，'),
        h('span', { class: 'row gl' }, ic('hourglass', 14), durS(x.gap))),
      ed ? h('button', { type: 'button', class: 'btn gapadd noprint', 'aria-label': '在 ' + hm(x.gapFrom) + '–' + hm(x.fixed) + ' 加入行程', title: '在這段時間加入行程',
        onclick: (a => () => addSheet(i, { after: a, from: x.gapFrom, to: x.fixed }))(prevSid) }, ic('plus', 20)) : h('span', { class: 'nav-ph', 'aria-hidden': 'true' }),
      h('span', { class: 'chev', 'aria-hidden': 'true' })) : null;
    tl.append(h('li', { class: 'it-item', 'data-sid': s.id }, legEl(x.leg), gap, itCard({
      key: s.id, cls: (s.done ? 'isdone' : '') + (x.late ? ' islate' : ''), grip, tm: tmEl(hm(x.arr), end, x), dot, name: s.name, dl: doLine(s), kl, nav: navBtn(s), rows,
      boxes: [doList(s.must).length ? doBox('must', 'target', '必做', doList(s.must)) : null, doList(s.may).length ? doBox('may', 'sparkle', '可做', doList(s.may)) : null].filter(Boolean),
      acts: [fullNav(s), done, ed ? h('span', { class: 'grow' }) : null,
        ed ? h('button', { type: 'button', class: 'btn editb', 'aria-label': '修改「' + s.name + '」', onclick: () => editStop(i, s.id) }, ic('pen', 15), '修改') : null]
    })));
    prevSid = s.id;
  }
  if (!stops.length) tl.append(h('li', { class: 'it-empty small muted' }, ed ? '這一天未有行程，按「加入行程」開始安排。' : '這一天未有行程。'));
  const stayX = pl.seq.find(x => x.type === 'stay'), isEnd = i === days.length - 1, hasStay = !!(d.stay && d.stay.name);
  const sl = isEnd ? '終點' : '住宿';
  tl.append(h('li', { class: 'it-item it-stay' }, stayX ? legEl(stayX.leg) : null, itCard({
    key: 'stay:' + d.id, cls: 'stayc' + (hasStay ? '' : ' unset') + (EH.late ? ' islate' : ''), tm: tmEl(stayX ? hm(stayX.arr) : '—', stayX ? '抵達' : ''), name: hasStay ? d.stay.name : '未設定' + sl,
    dl: EH.air ? dlEl('plane', 'air', EH.air) : placeLine(hasStay ? d.stay : null, hasStay ? '' : '按 ✎ 設定' + sl),
    kl: [EH.late ? h('span', { class: 'tag late', title: '遲過最遲辦理登機 ' + EH.late }, ic('alert', 12), '遲過辦理登機')
        : EH.early ? h('span', { class: 'tag amb', title: '早到：' + EH.early + (d.stay.kind === 'air' ? ' 起可辦理登機' : ' 起可入住') }, ic('alert', 12),
          '早到・' + EH.early + (d.stay.kind === 'air' ? ' 登機' : ' 入住'))
          : EH.inTime ? h('span', { class: 'tag okt' }, ic('checkc', 12), '登機時間內') : null,
      bkClip(BKM['stay:' + d.id]), h('span', null, sl + (hasStay && !canNav(d.stay) ? '（未定位）' : ''))],
    dot: h('span', { class: 'dot stay', role: 'img', 'aria-label': sl, title: sl }, ic(hasStay && d.stay.kind === 'air' ? 'plane' : 'house', 15)), nav: hasStay ? navBtn(d.stay) : null,
    rows: [drow('clock', '', stayX ? hm(stayX.arr) + ' 抵達' : '未設定' + sl), EH.air ? drow('plane', '', EH.air) : null,
      EH.ck ? drow('clock', EH.late ? 'bad' : '', EH.ck + (EH.late ? '・遲 ' + durS(EH.arr - toMin(EH.late)) : '')) : null,
      EH.inout ? drow('bed', '', EH.inout) : null,
      EH.early && d.stay.kind !== 'air' ? drow('alert', 'amb', '早到：' + EH.early + ' 起可入住，可先寄存行李') : null,
      BKM['stay:' + d.id] ? bkBox(BKM['stay:' + d.id], ed) : null,
      hasStay && d.stay.note ? drow('doc', 'memo', d.stay.note) : null, hasStay && d.stay.nav ? drow('pin', 'addr', d.stay.nav) : null],
    acts: [hasStay ? fullNav(d.stay) : null, ed ? h('span', { class: 'grow' }) : null,
      ed ? h('button', { type: 'button', class: 'btn editb', 'aria-label': isEnd ? '修改終點' : '修改住宿', onclick: () => placeSheet(i, 'stay') }, ic('pen', 15), '修改') : null]
  })));
  if (ed) dragSort(tl, d.id);

  /* 全部展開／全部收合 */
  const allBtn = h('button', { type: 'button', class: 'btn sm allbtn noprint', onclick: () => {
    const on = !keys.every(k => OPEN[k]);
    tl.querySelectorAll('.it-card').forEach(c => c._set(on));
    allBtn._draw();
  } });
  allBtn._draw = () => { const all = keys.every(k => OPEN[k]); allBtn.textContent = ''; allBtn.append(ic(all ? 'shrink' : 'expand', 15), all ? '全部收合' : '全部展開'); allBtn.setAttribute('aria-pressed', all ? 'true' : 'false'); };
  allBtn._draw();
  const nItems = keys.length;
  const bar = h('div', { class: 'itbar' }, h('span', { class: 'b' }, nItems + ' 個項目'), h('span', { class: 'grow' }), allBtn);

  const main = h('div', { class: 'col itcol' }, h('section', { class: 'card col daycard' }, head, stats, dayBar(pl, i), lateNote, warn, note),
    bar, tl, ed ? h('button', { type: 'button', class: 'btn addstop deskonly noprint', onclick: () => addSheet(i) }, ic('plus', 18), '加入行程') : null,
    ed ? h('section', { class: 'card dayopsc noprint' }, dayOps(days, i)) : null);

  /* aside: static map + todos of the day */
  const mapA = h('a', { class: 'card pad0 daymap', href: '#/t/' + id + '/map', 'aria-label': '在地圖中查看第 ' + (i + 1) + ' 天路線', onclick: () => { UI.map = UI.map || {}; UI.map.day = i; } });
  /* wait for a pending route recalculation: if it updates the day the page re-renders and this element is dropped,
     so only one image (with the final route) is requested */
  routed.then(() => mapA.isConnected ? MB.token() : null).then(tok => {
    if (!mapA.isConnected) return;
    const u = tok && MB.staticUrl(tok, d, dayStart(days, i), MAPW, MAPH);
    const ph = t => h('div', { class: 'mapph' }, t);
    if (u) { const im = h('img', { class: 'mapimg', src: u, alt: '第 ' + (i + 1) + ' 天路線圖', loading: 'lazy', width: MAPW, height: MAPH });
      im.addEventListener('error', () => im.replaceWith(ph('未能載入路線圖（可能處於離線狀態）'))); mapA.prepend(im); }
    else mapA.prepend(ph('加入有位置的景點後會顯示路線圖'));
  });
  mapA.append(h('span', { class: 'mapfab', 'aria-hidden': 'true' }, ic('expand', 18)));
  const dts = myTodos().filter(t => t.due === date);
  const todoBox = h('section', { class: 'card col daytodo', style: 'gap:4px' }, cardHead('checksq', 'checklist', '當日待辦',
      h('a', { class: 'btn ghost icon noprint', href: '#/t/' + id + '/checklist', 'aria-label': '於待辦新增', title: '於待辦新增' }, ic('plus', 18))),
    dts.length ? dts.map(t => h('label', { class: 'row', style: 'gap:10px;padding:4px 0' }, h('input', { type: 'checkbox', class: 'cbx', checked: !!t.done, disabled: !ed, onchange: e => T.update('todo', t.id, { done: e.target.checked }) }),
      h('span', { class: 'grow' + (t.done ? ' done-text' : '') }, t.text),
      t.scope === 'p' ? tagIc('user', 'checklist', '個人') : t.who ? avatar(t.who, 24) : tagIc('users', 'overview', '全團')))
      : h('p', { class: 'small muted' }, '沒有以這一天為期限的待辦。'));
  const need = stops.filter(s => s.tag === 'need');
  const area = h('div', { class: 'split swipe' + (st.enter ? ' enter-' + st.enter : '') }, h('div', { class: 'main' }, main), h('aside', { class: 'aside' }, mapA, todoBox,
    need.length ? (() => { const nb = infoBtn('須預約的景點已自動列入待辦；按「已預約」即改為已預約。', '關於須預約');
      return h('section', { class: 'card warn col', style: 'gap:2px' }, cardHead('ticket', 'red', '須預約', nb), nb._tip,
        need.map(s => h('div', { class: 'row needrow' }, dayBadge(i, 22), h('span', { class: 'grow ell' }, s.name),
          ed ? h('button', { type: 'button', class: 'btn sm okbtn', 'aria-label': '「' + s.name + '」已預約', onclick: () => setStops(stops.map(y => y.id === s.id ? Object.assign({}, y, { tag: 'bk' }) : y)) },
            ic('check', 16, 2.5), '已預約') : null))); })() : null));
  page.append(area);
  st.enter = '';
  /* phones: swipe the day left / right for the next / previous day; buttons at the end of the day do the same */
  const goDay = (j, dir) => {
    if (j < 0 || j >= days.length || j === i) return;
    LS.set('tfr.swipeHint', 1);
    st.day = j; st.enter = dir > 0 ? 'r' : 'l';
    history.replaceState(null, '', '#/t/' + id + '/itinerary/' + (j + 1));
    window.scrollTo(0, 0);
    App.render();
  };
  const pn = (j, dir) => j < 0 || j >= days.length ? h('span', { class: 'grow' }) :
    h('button', { type: 'button', class: 'card daynavbtn' + (dir > 0 ? ' nx' : ''), 'aria-label': (dir > 0 ? '下一日' : '上一日') + '：第 ' + (j + 1) + ' 天 ' + (days[j].title || ''),
      onclick: () => goDay(j, dir) },
      dir < 0 ? icon(CHEVL, 18) : null, dayBadge(j),
      h('span', { class: 'grow' }, h('span', { class: 'tiny muted b', style: 'display:block' }, dir > 0 ? '下一日' : '上一日'), h('b', { class: 'ell', style: 'display:block' }, days[j].title || '第 ' + (j + 1) + ' 天')),
      dir > 0 ? icon(CHEVR, 18) : null);
  if (days.length > 1) page.append(h('nav', { class: 'daynav noprint', 'aria-label': '切換日子' }, pn(i - 1, -1), pn(i + 1, 1)));
  if (days.length > 1 && narrow()) daySwipe(area, page, i, days.length, goDay);
  if (days.length > 1 && narrow() && !LS.get('tfr.swipeHint')) {
    const hint = h('div', { class: 'swipehint noprint', role: 'status' },
      h('span', { class: 'row', style: 'gap:0', 'aria-hidden': 'true' }, icon(CHEVL, 14), icon(HAND, 22), icon(CHEVR, 14)),
      h('span', { class: 'grow b' }, '左右滑動可以切換日子'),
      h('button', { type: 'button', class: 'btn', onclick: () => { LS.set('tfr.swipeHint', 1); hint.remove(); } }, '知道了'));
    page.append(hint);
  }
  /* phones: floating add button above the bottom tabs */
  if (ed) page.append(h('button', { type: 'button', class: 'fab noprint', onclick: () => addSheet(i) }, ic('plus', 20), '加入行程'));
  /* keep the keyboard on the handle that was just moved with ↑/↓ */
  if (st.focus) { const f = st.focus; st.focus = null; requestAnimationFrame(() => { const g = page.querySelector('.grip[data-sid="' + f + '"]'); if (g) g.focus(); }); }
};

const HAND = 'M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4a1.5 1.5 0 0 1 3 0v6.5M14 10.5V5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7 6 6 0 0 1-5.4-3.4L3 14a1.5 1.5 0 0 1 2.6-1.5L8 15';

/* phones: the day follows the finger sideways; past a quarter of the width (or a quick flick) it moves to the next /
   previous day, otherwise it springs back. Vertical scrolling stays with the browser (touch-action: pan-y), and a swipe
   never starts on drag handles, the map, form fields or anything marked data-noswipe. Day 1 / last day rubber-band. */
function daySwipe(area, page, i, n, goDay) {
  let st = null;
  const tabs = [...page.querySelectorAll('.daytabs .daytab:not(.add)')];
  const mark = j => tabs.forEach((t, k) => t.classList.toggle('target', k === j));
  area.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    if (e.target.closest('.grip, input, textarea, select, .daymap, [data-noswipe]')) return;
    st = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, dx: 0, on: false };
  });
  area.addEventListener('pointermove', e => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (!st.on) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.5) { st = null; return; }
      st.on = true; area.classList.add('swiping');
      try { area.setPointerCapture(e.pointerId); } catch (x) { }
    }
    st.dx = dx; st.t1 = e.timeStamp;
    const j = i + (dx < 0 ? 1 : -1), edge = j < 0 || j >= n;
    area.style.transform = 'translateX(' + (edge ? dx / 3 : dx) + 'px)';
    mark(edge || Math.abs(dx) < 24 ? -1 : j);
  });
  const end = e => {
    if (!st || e.pointerId !== st.id) return;
    const s = st; st = null;
    if (!s.on) return;
    area.classList.remove('swiping');
    const dir = s.dx < 0 ? 1 : -1, j = i + dir, w = area.clientWidth || 1;
    const fast = Math.abs(s.dx) / Math.max(16, (s.t1 || e.timeStamp) - s.t) > 0.6 && Math.abs(s.dx) > 40;
    /* swallow the click that may follow the finger lifting */
    const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
    window.addEventListener('click', stop, true); setTimeout(() => window.removeEventListener('click', stop, true), 350);
    if (e.type === 'pointerup' && j >= 0 && j < n && (Math.abs(s.dx) > w * 0.25 || fast)) {
      if (reduceMotion()) return goDay(j, dir);
      area.style.transition = 'transform .16s ease-out';
      area.style.transform = 'translateX(' + (-dir * w) + 'px)';
      setTimeout(() => goDay(j, dir), 150);
    } else {
      mark(-1);
      area.style.transition = reduceMotion() ? '' : 'transform .2s ease-out';
      area.style.transform = '';
      setTimeout(() => { area.style.transition = ''; }, 220);
    }
  };
  area.addEventListener('pointerup', end);
  area.addEventListener('pointercancel', end);
}

/* drag & drop by the handle (mouse, finger or pen; the handle has touch-action:none so the page does not scroll);
   ↑ / ↓ on a focused handle moves the item one place. The new order is written once, on drop. */
function dragSort(ol, dayDocId) {
  const move = (sid, afterSid) => {
    const cur = T.doc('day', dayDocId); if (!cur) return;
    const old = cur.stops || [], list = old.slice(), from = list.findIndex(y => y.id === sid); if (from < 0) return;
    const [x] = list.splice(from, 1);
    let at = 0;
    if (afterSid) { const k = list.findIndex(y => y.id === afterSid); at = k < 0 ? list.length : k + 1; }
    list.splice(at, 0, x);
    if (list.every((y, k) => y.id === old[k].id)) return;
    T.update('day', dayDocId, { stops: list });
  };
  ol.addEventListener('keydown', e => {
    const g = e.target.closest && e.target.closest('.grip');
    if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const ids = [...ol.querySelectorAll('li.it-item[data-sid]')].map(li => li.dataset.sid), sid = g.dataset.sid, k = ids.indexOf(sid);
    const to = k + (e.key === 'ArrowUp' ? -1 : 1);
    if (k < 0 || to < 0 || to >= ids.length) return;
    const rest = ids.filter(x => x !== sid);
    UI.itin.focus = sid;
    move(sid, to === 0 ? null : rest[to - 1]);
  });
  ol.addEventListener('pointerdown', e => {
    const g = e.target.closest && e.target.closest('.grip');
    if (!g || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const li = g.closest('li.it-item'); if (!li) return;
    e.preventDefault();
    const sid = g.dataset.sid, others = [...ol.querySelectorAll('li.it-item[data-sid]')].filter(x => x !== li);
    const y0 = e.clientY, sy0 = window.scrollY;
    let y = y0, after;
    const line = h('li', { class: 'drop-line', 'aria-hidden': 'true' });
    try { g.setPointerCapture(e.pointerId); } catch (x) { /* pointer already gone */ }
    li.classList.add('dragging'); document.body.classList.add('dragging-now'); ol.append(line);
    const place = () => {
      li.style.transform = 'translateY(' + (y - y0 + window.scrollY - sy0) + 'px)';
      let k = 0;
      for (const o of others) { const r = o.getBoundingClientRect(); if (y > r.top + r.height / 2) k++; else break; }
      after = k ? others[k - 1].dataset.sid : null;
      const top = ol.getBoundingClientRect().top;
      const ref = k ? others[k - 1].getBoundingClientRect().bottom : (others[0] || li).getBoundingClientRect().top;
      line.style.top = (ref - top - 2) + 'px';
    };
    /* near the top / bottom edge the page scrolls by itself (phones: above the tab bar and the add button) */
    const timer = setInterval(() => {
      const H = window.innerHeight, v = y < 90 ? -14 : y > H - (narrow() ? 150 : 70) ? 14 : 0;
      if (v) { window.scrollBy(0, v); place(); }
    }, 30);
    const mv = ev => { y = ev.clientY; place(); };
    const esc = ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end({ type: 'cancel' }); } };
    document.addEventListener('keydown', esc, true);
    const end = ev => {
      clearInterval(timer); document.removeEventListener('keydown', esc, true);
      g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end);
      li.classList.remove('dragging'); li.style.transform = ''; document.body.classList.remove('dragging-now'); line.remove();
      if (ev.type === 'pointerup' && after !== undefined && Math.abs(y - y0) > 4) move(sid, after);
    };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    place();
  });
}

/* ---------- 加入／修改行程: grouped rows (heading + white card); 行程名 separate from its 地點 ---------- */
const irow = (icn, label, ...kids) => h('div', { class: 'irow', role: 'group', 'aria-label': label }, h('span', { class: 'iic', title: label, 'aria-hidden': 'true' }, ic(icn, 20)), h('div', { class: 'ibody' }, kids));
const fgrp = (title, right, ...rows) => h('section', { class: 'fgrp' }, h('div', { class: 'fgh' }, h('h3', null, title), right || null), h('div', { class: 'fcard' }, rows));
const frow = (icn, col, label, sub, ...ctl) => h('div', { class: 'frow' }, h('span', { class: 'fic c-' + col, 'aria-hidden': 'true' }, ic(icn, 19)),
  h('span', { class: 'flab' }, label, sub ? h('small', null, sub) : null), h('span', { class: 'fctl' }, ctl));
const swi = (on, label, fn) => { const c = h('input', { type: 'checkbox', class: 'swi', role: 'switch', 'aria-label': label }); c.checked = !!on; c.addEventListener('change', () => fn(c.checked)); return c; };
/* small segmented control: items [[value, text]]; set(v) marks the chosen one */
function mseg(items, label, fn) {
  const bs = items.map(([v, t]) => h('button', { type: 'button', class: 'segbtn', onclick: () => fn(v) }, t));
  return { el: h('div', { class: 'seg2 mseg', role: 'group', 'aria-label': label }, bs), set: v => bs.forEach((b, j) => b.setAttribute('aria-pressed', items[j][0] === v ? 'true' : 'false')) };
}

/* place search (Mapbox Search Box, only when 搜尋 is pressed); each result can be checked on Google Maps first; tapping it calls onPick */
function placePicker(i, onPick, ph) {
  const q = h('input', { class: 'in grow', type: 'search', placeholder: ph || '例如 Gullfoss、餐廳名稱', 'aria-label': '搜尋地點', enterkeyhint: 'search' });
  const btn = h('button', { type: 'submit', class: 'btn pri' }, '搜尋');
  const out = h('div', { class: 'col', style: 'gap:6px' });
  let busy = false;
  const go = async e => {
    e.preventDefault();
    const v = q.value.trim();
    if (!v) { q.focus(); return; }
    if (busy) return;
    busy = true; btn.disabled = true; btn.textContent = '搜尋中…';
    let res = [], err = '';
    try { res = await MB.search(v, dayNear(T.days(), i)); } catch (x) { err = '搜尋失敗，請檢查網絡連線。'; }
    busy = false; btn.disabled = false; btn.textContent = '搜尋';
    out.textContent = '';
    if (err) { out.append(h('p', { class: 'err small' }, err)); return; }
    if (!res.length) { out.append(h('p', { class: 'small muted' }, '找不到地點，可改用其他關鍵字。')); return; }
    const box = h('div', { class: 'results', role: 'radiogroup', 'aria-label': '搜尋結果' });
    for (const r of res) {
      const b = h('button', { type: 'button', class: 'resbtn', role: 'radio', 'aria-checked': 'false', onclick: () => {
        box.querySelectorAll('.resbtn').forEach(x => x.setAttribute('aria-checked', x === b ? 'true' : 'false'));
        onPick(r);
      } }, h('i', { class: 'ring', 'aria-hidden': 'true' }),
        h('span', { class: 'grow' }, h('b', null, r.name), h('span', { class: 'tiny muted ell' }, r.addr || r.kind || '')));
      box.append(h('div', { class: 'resrow' }, b, h('a', { class: 'btn ghost icon gchk', href: MB.checkUrl(r), target: '_blank', rel: 'noopener',
        'aria-label': '在 Google 地圖查看「' + r.name + '」', title: '在 Google 地圖查看' }, ic('ext', 17))));
    }
    out.append(box, h('p', { class: 'row tiny muted gchkhint' }, ic('ext', 14), '未確定是否這個地點？按右邊圖示在 Google 地圖查看'));
  };
  return { el: h('div', { class: 'col addbox' }, h('form', { class: 'row', onsubmit: go }, q, btn), out), q };
}

/* 地點 = the search result's official name + address (what 導航 sends to Google); old places without one show their coordinates */
const placeParts = p => {
  if (!p || !hasXY(p)) return null;
  const nv = String(p.nav || '').trim(), k = nv.indexOf(', ');
  if (nv) return k > 0 ? [nv.slice(0, k), nv.slice(k + 2)] : [nv, ''];
  return ['已定位（只有座標）', (+p.lat).toFixed(5) + ', ' + (+p.lon).toFixed(5)];
};
/* 名稱及地點: the name is typed (only what the itinerary shows); the place comes from a search result and is never typed.
   o: { name, loc, label, hint, right, icon, keepName (editing: a new place keeps the name), repick (adding: back to the search) } */
function namePlace(i, o) {
  let loc = o.loc && hasXY(o.loc) ? { lon: +o.loc.lon, lat: +o.loc.lat, nav: o.loc.nav || '' } : null, touched = !!o.keepName;
  const nm = h('input', { class: 'npname', value: o.name || '', maxlength: 80, 'aria-label': o.label, placeholder: o.label });
  nm.addEventListener('input', () => { touched = true; });
  const place = h('div', { class: 'npplace' });
  const pick = h('div', { class: 'nppick', hidden: true });
  let pp = null;
  const rm = h('button', { type: 'button', class: 'btn link sm', onclick: () => setLoc(null) }, '移除地點（改為不計車程）');
  const setLoc = r => { loc = r ? { lon: r.lon, lat: r.lat, nav: r.nav || '' } : null; if (r && !touched) nm.value = r.name; pick.hidden = true; draw(); };
  const toggle = () => {
    if (o.repick) { o.repick(); return; }
    if (!pp) { pp = placePicker(i, setLoc, o.searchPh); pick.append(pp.el, rm); }
    pick.hidden = !pick.hidden; rm.hidden = !loc;
    if (!pick.hidden) pp.q.focus();
  };
  const draw = () => {
    const pr = placeParts(loc);
    const hasNav = !!(loc && String(loc.nav || '').trim());
    place.replaceChildren(...(pr ? [
      h('div', { class: 'row nph' }, h('span', null, '地點'), hasNav ? h('span', { class: 'tag c-blue' }, ic('search', 11), '由搜尋自動填入') : null),
      h('div', { class: 'row npp' }, ic('pin', 20), h('span', { class: 'grow' }, h('b', null, pr[0]), pr[1] ? h('span', null, pr[1]) : null)),
      h('div', { class: 'row npb' }, h('a', { class: 'btn', href: MB.checkUrl(loc), target: '_blank', rel: 'noopener' }, ic('ext', 16), '在 Google 地圖查看'),
        h('button', { type: 'button', class: 'btn', onclick: toggle }, ic('search', 16), o.repick ? '重新選擇' : '更改地點')),
      h('p', { class: 'row nphint' }, ic('nav', 14), hasNav ? '「導航」會用這個名稱及地址開啟 Google 地圖' : '「導航」會用座標開啟 Google 地圖；按「更改地點」可重新搜尋取得地址')
    ] : [h('div', { class: 'row npnone' }, ic('pin', 20), h('span', { class: 'grow' }, '未選擇地點（不計車程、不能導航）'),
      h('button', { type: 'button', class: 'btn', onclick: toggle }, ic('search', 16), '選擇地點'))]));
  };
  draw();
  if (o.open) setTimeout(() => { if (!pp) toggle(); }, 0);
  const el = fgrp('名稱及地點', o.right,
    h('div', { class: 'npn' }, h('label', { class: 'npl' }, h('span', { class: 'nplab' }, o.label),
      h('span', { class: 'npin' }, tile(o.icon || 'pin', o.sec || 'itinerary', 30), nm, h('span', { class: 'npen', 'aria-hidden': 'true' }, ic('pen', 16)))),
      o.hint ? h('small', null, o.hint) : null),
    h('div', { class: 'npbox' }, place, pick));
  return { el, nm, val: () => ({ name: nm.value.trim(), loc }) };
}

/* 必做／可做 as lists: × on each item, 「加一項」 at the bottom (Enter adds); saved as one item per line */
function doEditor(kind, text) {
  const must = kind === 'must', word = must ? '必做' : '可做';
  const items = doList(text);
  const ul = h('ul', { class: 'dol' });
  const inp = h('input', { maxlength: 200, placeholder: '加一項' + word, 'aria-label': '加一項' + word, enterkeyhint: 'done' });
  const addIt = () => { const v = inp.value.trim(); if (!v) return; items.push(v); inp.value = ''; draw(); inp.focus(); };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addIt(); } });
  const draw = () => ul.replaceChildren(...items.map((x, k) => h('li', null, h('i', { 'aria-hidden': 'true' }), h('span', { class: 'grow' }, x),
    h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': '刪除「' + x + '」', title: '刪除', onclick: () => { items.splice(k, 1); draw(); } }, ic('x', 16)))),
    h('li', { class: 'doadd' }, ic('plus', 16), inp, h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': '加入' + word, title: '加入', onclick: addIt }, ic('check', 16))));
  draw();
  return { el: h('div', { class: 'dofl ' + kind }, h('div', { class: 'row dofh' }, ic(must ? 'target' : 'sparkle', 16), h('b', null, word), h('span', null, must ? '一定要做' : '有時間才做')), ul),
    val: () => doClean(items.concat(inp.value.trim() ? [inp.value.trim()] : []).join('\n')) };
}

/* 到達 (自動 = by the drive / 固定 = your own time) and 停留 (− ＋, quick lengths), with a live 「11:16 – 14:16」 line.
   o: { eta (minutes; null when adding), at, dur } */
function timeRows(o) {
  const eta = o.eta;
  let fixed = !!(o.at && (eta == null || fixedMin(o.at, eta) != null));
  let atM = o.at ? toMin(o.at) : eta != null ? Math.round(eta / 5) * 5 % 1440 : toMin(o.def || '09:00');
  let du = clamp(Math.round(+o.dur || 0), 0, 1440);
  const QUICK = [[30, '30分'], [45, '45分'], [60, '1小時'], [90, '1.5小時'], [120, '2小時']];
  const seg = mseg([[false, eta != null ? '自動・' + hm(eta) : '自動'], [true, '固定']], '到達時間', v => { fixed = v; draw(); });
  const tbtn = h('button', { type: 'button', class: 'btn timeb', 'aria-label': '到達時間', onclick: () => timeSheet('到達時間', hm(atM), v => { atM = toMin(v); fixed = true; draw(); }) });
  const tstep = n => h('button', { type: 'button', class: 'btn icon', 'aria-label': (n < 0 ? '提早' : '延遲') + ' 15 分鐘', onclick: () => { atM = (atM + n + 1440) % 1440; draw(); } }, ic(n < 0 ? 'minus' : 'plus', 20));
  const tRow = h('div', { class: 'row stepper tstep' }, tstep(-15), tbtn, tstep(15));
  const hint = h('div', { class: 'athint', 'aria-live': 'polite' });
  const duV = h('b', { class: 'stepv', 'aria-live': 'polite' });
  const dstep = n => h('button', { type: 'button', class: 'btn icon', 'aria-label': (n < 0 ? '減少' : '增加') + ' 15 分鐘', onclick: () => { du = clamp(du + n, 0, 1440); draw(); } }, ic(n < 0 ? 'minus' : 'plus', 20));
  const qb = QUICK.map(([v, l]) => h('button', { type: 'button', class: 'chip', onclick: () => { du = v; draw(); } }, l));
  const sum = h('div', { class: 'tsum' });
  const sub = h('div', { class: 'fsub' }, tRow, hint);
  const draw = () => {
    seg.set(fixed);
    sub.hidden = !fixed;
    tbtn.textContent = hm(atM);
    duV.textContent = dur(du);
    qb.forEach((b, j) => b.setAttribute('aria-pressed', QUICK[j][0] === du ? 'true' : 'false'));
    hint.hidden = eta == null;
    if (eta != null) {
      const f = fixedMin(hm(atM), eta);
      hint.className = 'athint' + (f === eta ? '' : f > eta ? ' ok' : ' bad');
      hint.replaceChildren(ic('car', 15), h('span', null, '按車程 ' + hm(eta) + ' 到'),
        ...(f !== eta ? [h('span', { class: 'sep', 'aria-hidden': 'true' }, '｜'), ic(f > eta ? 'sun' : 'alert', 15), h('span', null, f > eta ? '空白時間 ' + durS(f - eta) : '遲 ' + durS(eta - f))] : []));
    }
    const a = fixed ? atM : eta;
    sum.hidden = a == null;
    if (a != null) sum.replaceChildren(ic('clock', 15), h('b', null, hm(a) + ' – ' + hm(a + du)), h('span', { class: 'grow' }), h('span', null, fixed ? '固定到達時間' : '按上一站車程自動計算'));
  };
  draw();
  return {
    rows: [h('div', { class: 'atrow' }, frow('clock', 'itinerary', '到達', null, seg.el), sub),
      frow('watch', 'itinerary', '停留', null, h('div', { class: 'row stepper' }, dstep(-15), duV, dstep(15))), h('div', { class: 'fsub qgrid dur' }, qb), sum],
    val: () => ({ dur: du, at: fixed ? hm(atM) : null })
  };
}

/* 預約: 需要預約 → 未預約／已預約. 可選行程 is the same field (tag), so the two switches exclude each other */
function bookRows(tag) {
  let t = tag || '';
  const st = mseg([['need', '未預約'], ['bk', '已預約']], '預約狀態', v => { t = v; draw(); });
  st.el.classList.add('bkseg');
  const sw = swi(false, '需要預約', on => { t = on ? (t === 'bk' ? 'bk' : 'need') : ''; draw(); });
  const stRow = frow('checkc', 'green', '狀態', null, st.el);
  const opt = swi(false, '可選行程', on => { t = on ? 'opt' : ''; draw(); });
  const draw = () => { sw.checked = t === 'need' || t === 'bk'; opt.checked = t === 'opt'; stRow.hidden = !sw.checked; st.set(t); };
  draw();
  return { rows: [frow('ticket', 'red', '需要預約', null, sw), stRow], optRow: frow('q', 'gray', '可選行程', '時間不夠可略過', opt), val: () => t };
}
const noteBox = v => h('textarea', { class: 'in fnote', rows: 2, maxlength: 500, placeholder: '例如集合地點、要帶的物品', 'aria-label': '備註' }, v || '');
const KINDSEL = [['', '景點／地點'], ['meal', '用餐'], ['rest', '休息'], ['shop', '購物'], ['other', '其他']];
const FREEC = { 早餐: ['coffee', 'amber'], 午餐: ['fork', 'rasp'], 晚餐: ['bowl', 'violet'], 休息: ['sofa', 'blue'], 購物: ['bag', 'orange'], 其他: ['box', 'gray'] };
/* footer: 刪除 (icon only on phones), 取消 (desktop), 儲存 */
const sheetActs = (del, save, saveLabel) => [del ? { label: [ic('trash', 19), h('span', { class: 'dlab' }, '刪除')], aria: '刪除', cls: 'danger fdel', fn: del } : null,
  { label: '取消', cls: 'fcancel' }, { label: saveLabel || [ic('check', 18), '儲存'], cls: 'pri fsave', fn: save }].filter(Boolean);

/* 加入行程 in two steps: ① search a place (or a quick item without one) ② name, time, and the rest only when wanted.
   From a 空白時間 card: o = { after: the stop before it ('' = first), from, to } puts the item there and fits its length */
function addSheet(i, o) {
  const d = T.days()[i]; if (!d) return;
  o = o || null;
  const gapM = o ? o.to - o.from : 0;
  let pick = null, kind = '', qlab = '', kdur = 60, step = 1, X = null;
  const gaphint = () => o ? h('div', { class: 'gaphint' }, ic('sun', 16), h('span', null, '空白時間 ' + hm(o.from) + '–' + hm(o.to) + '（' + durS(gapM) + '）')) : null;
  const pp = placePicker(i, r => { pick = r; kind = ''; kdur = 60; goStep2(r.name); });
  const byName = h('button', { type: 'button', class: 'btn link sm byname', hidden: true, onclick: () => { const v = pp.q.value.trim(); if (!v) { pp.q.focus(); return; } pick = null; kind = ''; kdur = 60; goStep2(v); } });
  pp.q.addEventListener('input', () => { const v = pp.q.value.trim(); byName.hidden = !v; byName.replaceChildren(ic('plus', 15), '只用名稱加入「' + v + '」（不計車程）'); });
  const quick = FREE.map(([l, k, m]) => h('button', { type: 'button', class: 'chip catc c-' + secOf((FREEC[l] || FREEC.其他)[1]), onclick: () => { pick = null; kind = k; qlab = l; kdur = m; goStep2(k === 'other' ? '' : l); } },
    tile((FREEC[l] || FREEC.其他)[0], (FREEC[l] || FREEC.其他)[1], 28), h('span', null, l)));
  const s1 = h('div', { class: 'col fstep' }, gaphint(), pp.el,
    h('section', { class: 'fgrp' }, h('div', { class: 'fgh' }, h('h3', null, '沒有特定地點？直接加入')), h('div', { class: 'chips qgrid cat' }, quick)), byName);
  const s2 = h('div', { class: 'col fstep', hidden: true });
  const stops = d.stops || [];
  const back = () => { step = 1; s1.hidden = false; s2.hidden = true; box().classList.add('step1'); pp.q.focus(); };
  const goStep2 = name => {
    const fcc = pick || !kind ? null : FREEC[qlab] || FREEC.其他;
    const NP = namePlace(i, { name, loc: pick, label: '行程名', repick: back, icon: fcc ? fcc[0] : 'pin', sec: fcc ? fcc[1] : 'itinerary',
      hint: pick ? '已按地點自動填入，可改成你想要的名稱' : '沒有特定地點的項目，可改名（例如「市中心散步」）' });
    const TR = timeRows({ eta: null, at: null, dur: o ? clamp(Math.floor(gapM / 15) * 15, 15, kdur) : kdur });
    const MU = doEditor('must', ''), MA = doEditor('may', ''), BK = bookRows(''), no = noteBox('');
    const pos = h('select', { class: 'in', 'aria-label': '放在' }, h('option', { value: '' }, '最前（出發後）'),
      stops.map((y, k) => h('option', { value: y.id, selected: o ? y.id === o.after : k === stops.length - 1 }, (k === stops.length - 1 ? '最後：' : '') + '「' + y.name + '」之後')));
    if (o && !o.after) pos.value = '';
    const gDo = fgrp('要做甚麼', null, h('div', { class: 'fdo' }, MU.el, MA.el)), gBk = fgrp('預約', null, ...BK.rows, BK.optRow), gNo = fgrp('備註', null, h('div', { class: 'fpad' }, no));
    [gDo, gBk, gNo].forEach(g => { g.hidden = true; });
    const more = h('div', { class: 'row fmore' });
    const addc = (icn, col, l, g, f) => { const b = h('button', { type: 'button', class: 'chip fmc', onclick: () => { g.hidden = false; b.remove(); if (!more.children.length) moreBox.hidden = true; const x = f(); if (x) x.focus(); } },
      ic('plus', 15), h('span', { class: 'c-' + col, style: 'display:inline-flex;color:var(--c)' }, ic(icn, 15)), l); return b; };
    more.append(addc('target', 'orange', '必做／可做', gDo, () => gDo.querySelector('input')), addc('ticket', 'red', '預約', gBk, () => null), addc('doc', 'gray', '備註', gNo, () => no));
    const moreBox = h('section', { class: 'fgrp' }, h('div', { class: 'fgh' }, h('h3', null, '需要時才加')), more);
    s2.replaceChildren(...[gaphint(), NP.el, fgrp('時間', null, stops.length ? frow('list', 'itinerary', '放在', null, pos) : null, ...TR.rows), gDo, gBk, gNo, moreBox].filter(Boolean));
    X = { NP, TR, MU, MA, BK, no, pos };
    step = 2; s1.hidden = true; s2.hidden = false; box().classList.remove('step1');
    s2.scrollIntoView && box().scrollTo(0, 0);
  };
  const close = modal(['plus', 'itinerary', '加入行程・第 ' + (i + 1) + ' 天'], h('div', { class: 'itemsheet fsheet one' }, s1, s2),
    [{ label: [ic('plus', 18), '加入第 ' + (i + 1) + ' 天'], cls: 'pri fsave', fn: () => {
      if (step !== 2 || !X) return false;
      const v = X.NP.val();
      if (!v.name) { toast('請輸入行程名', 'err'); X.NP.nm.focus(); return false; }
      const t = X.TR.val(), mu = X.MU.val(), ma = X.MA.val();
      const s = Object.assign({ id: uid(), name: v.name }, v.loc ? { lon: v.loc.lon, lat: v.loc.lat } : {}, v.loc && v.loc.nav ? { nav: v.loc.nav } : {},
        !v.loc && kind ? { kind } : {}, { dur: t.dur, tag: X.BK.val(), note: X.no.value.trim() }, mu ? { must: mu } : {}, ma ? { may: ma } : {}, t.at ? { at: t.at } : {}, { done: false });
      const cur = T.doc('day', d.id); if (!cur) return;
      const list = (cur.stops || []).slice();
      let at = list.length;
      if (stops.length) { if (!X.pos.value) at = 0; else { const k = list.findIndex(y => y.id === X.pos.value); if (k >= 0) at = k + 1; } }
      list.splice(at, 0, s);
      T.update('day', d.id, { stops: list });
      toast('已加入「' + s.name + '」');
    } }], false, 'fwide step1');
  const box = () => close.box;
  if (!narrow()) pp.q.focus();
}

/* ✎ one item: 名稱及地點, 時間, 要做甚麼, 預約, 其他 (備註, 可選行程, 類型, 日子) */
function editStop(i, sid) {
  const days = T.days(), d = days[i]; if (!d) return;
  const s = (d.stops || []).find(y => y.id === sid); if (!s) return;
  const k0 = (d.stops || []).indexOf(s);
  const NP = namePlace(i, { name: s.name, loc: hasXY(s) ? s : null, label: '行程名', keepName: true, icon: hasXY(s) ? 'pin' : (KINDC[s.kind] || KINDC.other)[0], sec: hasXY(s) ? 'itinerary' : (KINDC[s.kind] || KINDC.other)[1],
    hint: '只影響行程上顯示的名稱，可隨時修改', right: h('span', { class: 'fghr' }, '第 ' + (i + 1) + ' 天・第 ' + (k0 + 1) + ' 項') });
  const sx = dayPlan(days, i).seq.find(x => x.type === 'stop' && x.p.id === sid) || {};
  const TR = timeRows({ eta: sx.eta != null ? sx.eta : toMin(d.start || '09:00'), at: s.at, dur: s.dur });
  const MU = doEditor('must', s.must), MA = doEditor('may', s.may), BK = bookRows(s.tag), no = noteBox(s.note);
  const ksel = h('select', { class: 'in', 'aria-label': '類型' }, KINDSEL.map(([v, l]) => h('option', { value: v, selected: (s.kind || '') === v }, l)));
  const dsel = h('select', { class: 'in', 'aria-label': '日子' },
    days.map((x, j) => h('option', { value: j, selected: j === i }, '第 ' + (j + 1) + ' 天・' + D.short(T.dayDate(j)) + (x.title ? '・' + x.title : ''))));
  const body = h('div', { class: 'itemsheet fsheet' },
    h('div', { class: 'fcol' }, NP.el, fgrp('時間', null, ...TR.rows)),
    h('div', { class: 'fcol' }, fgrp('要做甚麼', null, h('div', { class: 'fdo' }, MU.el, MA.el)),
      (() => { const bit = s.tag === 'need' || s.tag === 'bk' ? bookMap()[s.id] : null;
        const r = bit ? frow('ticket', 'booking', '預訂資料', bit.files.length ? '確認信 ' + bit.files.length + ' 個' : '編號、連結、確認信、金額',
          h('button', { type: 'button', class: 'btn sm', onclick: () => bookSheet(bit) }, '開啟', ic('chevr', 14))) : null;
        return fgrp('預約', null, ...BK.rows, r); })(),
      fgrp('其他', null, h('div', { class: 'frow top' }, h('span', { class: 'fic c-gray', 'aria-hidden': 'true' }, ic('doc', 19)), h('span', { class: 'flab' }, '備註'), h('span', { class: 'fctl' }, no)),
        BK.optRow, hasXY(s) ? null : frow('tag', 'gray', '類型', null, ksel), frow('cal', 'calendar', '日子', null, dsel))));
  modal(['pen', 'itinerary', '修改行程'], body, sheetActs(() => confirmBox('刪除行程', '確定刪除「' + s.name + '」？', '刪除', () => {
    const cur = T.doc('day', d.id); if (cur) T.update('day', d.id, { stops: (cur.stops || []).filter(y => y.id !== sid) });
  }, true), () => {
    const v = NP.val();
    if (!v.name) { toast('請輸入行程名', 'err'); NP.nm.focus(); return false; }
    const cur = T.doc('day', d.id); if (!cur) return;
    const list = (cur.stops || []).slice(), at = list.findIndex(y => y.id === sid); if (at < 0) return;
    const t = TR.val();
    const ns = Object.assign({}, list[at], { name: v.name, dur: t.dur, tag: BK.val(), note: no.value.trim(), must: MU.val(), may: MA.val() });
    delete ns.lon; delete ns.lat; delete ns.nav;
    if (v.loc) { ns.lon = v.loc.lon; ns.lat = v.loc.lat; if (v.loc.nav) ns.nav = v.loc.nav; }
    else if (!hasXY(s)) { if (ksel.value) ns.kind = ksel.value; else delete ns.kind; }
    if (t.at) ns.at = t.at; else delete ns.at;
    if (!ns.must) delete ns.must;
    if (!ns.may) delete ns.may;
    const to = +dsel.value, td = T.days()[to];
    if (to === i || !td) { list[at] = ns; T.update('day', d.id, { stops: list }); return; }
    list.splice(at, 1);
    T.update('day', d.id, { stops: list });
    T.update('day', td.id, { stops: (td.stops || []).concat([ns]) });
    toast('已移至第 ' + (to + 1) + ' 天');
  }), false, 'fwide');
}

/* a time row: 「未設定」 or HH:MM (opens the time sheet), × clears it */
function timeField(icn, col, label, sub, val, title) {
  let v = /^\d{1,2}:\d{2}$/.test(String(val || '')) ? val : '';
  const b = h('button', { type: 'button', class: 'btn timeb tf', 'aria-label': label, onclick: () => timeSheet(title || label, v || '12:00', x => { v = x; draw(); }) });
  const clr = h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': '清除' + label, title: '清除', onclick: () => { v = ''; draw(); } }, ic('x', 16));
  const draw = () => { b.textContent = v || '未設定'; b.classList.toggle('unset', !v); clr.hidden = !v; };
  draw();
  return { el: frow(icn, col, label, sub, clr, b), val: () => v };
}
const infoRow = t => h('div', { class: 'row finfo' }, ic('info', 15), h('span', null, t));
const PKIND = { stay: ['bed', 'orange', '住宿'], air: ['plane', 'blue', '機場'], other: ['pin', 'gray', '其他'] };
/* which fields a 住宿 / 出發地點 keeps for each type */
const PFIELDS = { stay: ['ci', 'co'], air: ['flight', 'arr', 'out', 'dep', 'ckFirst', 'ckLast', 'startOut'], other: [] };

/* 住宿 / 終點 / 出發地點: type (住宿・機場・其他), 名稱及地點, then the times that type needs */
function placeSheet(i, mode) {
  const days = T.days(), d = days[i]; if (!d) return;
  if (mode === 'stop') { addSheet(i); return; }
  const isEnd = mode === 'stay' && i === days.length - 1;
  const cur0 = d[mode] && d[mode].name ? d[mode] : null;
  let kind = cur0 ? placeKind(cur0, mode === 'from')
    : mode === 'from' ? (i === 0 ? 'air' : 'other') : isEnd && i > 0 ? 'air' : 'stay';
  const word = mode === 'from' ? '出發地點' : isEnd ? '終點' : '住宿';
  const NP = namePlace(i, { name: cur0 ? cur0.name : '', loc: cur0 && hasXY(cur0) ? cur0 : null, label: '名稱', keepName: !!cur0, open: !cur0,
    icon: 'house', sec: 'checklist', searchPh: '搜尋酒店、機場或地點名稱', hint: '只影響行程上顯示的名稱，可隨時修改',
    right: h('span', { class: 'fghr' }, '第 ' + (i + 1) + ' 天' + word) });
  const c = cur0 || {};
  const nextDate = D.short(T.dayDate(i + 1)), thisDate = D.short(T.dayDate(i));
  /* 住宿 */
  const CI = timeField('clock', 'orange', '最早入住', '第 ' + (i + 1) + ' 天・' + thisDate, c.ci, '最早入住時間');
  const CO = timeField('clock', 'orange', '最晚退房', mode === 'from' ? '這天出發前' : '翌日・第 ' + (i + 2) + ' 天 ' + nextDate, c.co, '最晚退房時間');
  const gStay = mode === 'from'
    ? fgrp('退房', null, CO.el, infoRow('行程會提示：出發時間遲過最晚退房時間。'))
    : fgrp('入住及退房', null, CI.el, CO.el, infoRow('行程會提示：早過入住時間到達，或翌日出發遲過退房時間。'));
  /* 機場 */
  const fl = h('input', { class: 'in fflight', value: c.flight || '', maxlength: 20, placeholder: '例如 FI 602', 'aria-label': '航班編號', autocapitalize: 'characters' });
  const flRow = frow('hash', 'blue', '航班編號', null, fl);
  let gAir;
  const AR = timeField('clock', 'blue', '抵達時間', thisDate, c.arr, '航班抵達時間');
  const OU = timeField('clock', 'itinerary', '離開機場', '出閘、取行李及取車後', c.out, '預計離開機場時間');
  const so = swi(c.startOut !== false, '第 ' + (i + 1) + ' 天行程由離開機場時間開始', () => { });
  const DP = timeField('plane', 'blue', '起飛時間', thisDate, c.dep, '起飛時間');
  const K1 = timeField('clock', 'orange', '最早辦理登機', '櫃位開放', c.ckFirst, '最早辦理登機時間');
  const K2 = timeField('clock', 'red', '最遲辦理登機', '到達機場的限期', c.ckLast, '最遲辦理登機時間');
  if (mode === 'from') gAir = fgrp('航班（抵達）', null, flRow, AR.el, OU.el, frow('timeline', 'itinerary', '行程由此開始', '這天由離開機場時間開始計算', so));
  else gAir = fgrp('航班（離開）', null, flRow, DP.el, K1.el, K2.el, infoRow('行程會提示：到達機場遲過最遲辦理登機時間。'));
  const no = noteBox(c.note);
  no.placeholder = '例如含早餐、泊車資料';
  const gNote = fgrp('備註', null, h('div', { class: 'fpad' }, no));
  const seg = mseg(['stay', 'air', 'other'].map(k => [k, [h('span', { class: 'c-' + PKIND[k][1], style: 'display:inline-flex;color:var(--c)' }, ic(PKIND[k][0], 16)), PKIND[k][2]]]), '地點類型', k => { kind = k; draw(); });
  seg.el.classList.add('fkind');
  const draw = () => {
    seg.set(kind); gStay.hidden = kind !== 'stay'; gAir.hidden = kind !== 'air';
    const t = NP.el.querySelector('.npin .tile'); if (t) t.replaceWith(tile(PKIND[kind][0], PKIND[kind][1], 30));
  };
  draw();
  const body = h('div', { class: 'itemsheet fsheet' }, h('div', { class: 'fcol' }, seg.el, NP.el), h('div', { class: 'fcol' }, gStay, gAir, gNote));
  const del = cur0 || d[mode] ? () => { T.update('day', d.id, { [mode]: null }); toast(mode === 'from' ? '已移除，改為由前一晚住宿出發' : '已移除' + word); } : null;
  modal([mode === 'from' ? 'flag' : 'house', mode === 'from' ? 'itinerary' : 'checklist', (cur0 ? '修改' : '設定') + word + '・第 ' + (i + 1) + ' 天'], body, sheetActs(del, () => {
    const v = NP.val();
    if (!v.name) { toast('請輸入名稱或搜尋地點', 'err'); NP.nm.focus(); return false; }
    const cur = T.doc('day', d.id); if (!cur) return;
    const o = Object.assign({}, cur[mode] || {}, { name: v.name, kind });
    delete o.lon; delete o.lat; delete o.nav;
    if (v.loc) { o.lon = v.loc.lon; o.lat = v.loc.lat; if (v.loc.nav) o.nav = v.loc.nav; }
    for (const k of [].concat(PFIELDS.stay, PFIELDS.air)) delete o[k];
    const put = (k, x) => { if (x) o[k] = x; };
    if (kind === 'stay') { if (mode !== 'from') put('ci', CI.val()); put('co', CO.val()); }
    if (kind === 'air') {
      put('flight', fl.value.trim().toUpperCase().replace(/\s+/g, ' '));
      if (mode === 'from') { put('arr', AR.val()); put('out', OU.val()); o.startOut = so.checked; }
      else { put('dep', DP.val()); put('ckFirst', K1.val()); put('ckLast', K2.val()); }
    }
    const nt = no.value.trim(); if (nt) o.note = nt; else delete o.note;
    const patch = { [mode]: o };
    if (mode === 'from' && kind === 'air' && o.startOut && o.out && o.out !== cur.start) patch.start = o.out;
    T.update('day', d.id, patch);
    toast(patch.start ? '已更新，第 ' + (i + 1) + ' 天由 ' + o.out + ' 開始' : '已更新');
  }, null), false, 'fwide');
}

/* day operations: move, delete (keep ids d01..dNN contiguous), add at the end */
function dayOps(days, i) {
  const n = days.length;
  return h('div', { class: 'row wrap dayops noprint' },
    h('span', { class: 'small muted grow' }, '整天操作'),
    h('button', { type: 'button', class: 'btn sm', disabled: i === 0, onclick: () => moveDay(i, -1) }, '← 與前一天對調'),
    h('button', { type: 'button', class: 'btn sm', disabled: i === n - 1, onclick: () => moveDay(i, 1) }, '與後一天對調 →'),
    h('button', { type: 'button', class: 'btn sm danger', onclick: () => confirmBox('刪除第 ' + (i + 1) + ' 天', '這一天的景點、住宿及備註會一併刪除，之後的日子會順延提前一天。', '刪除', () => delDay(i), true) }, '刪除這一天'));
}
function setEnd(n) {
  const m = T.meta();
  if (D.valid(m.start)) { const end = D.add(m.start, Math.max(1, n) - 1); if (m.end !== end) T.update('meta', 'trip', { end }); }
}
function addDay() {
  const days = T.days(), n = days.length;
  const last = days[n - 1];
  T.set('day', dayId(n + 1), { title: '', start: (last && last.start) || '09:00', note: '', stay: null, stops: [] });
  setEnd(n + 1);
  UI.itin = Object.assign(UI.itin || {}, { day: n });
  App.go('#/t/' + T.id + '/itinerary/' + (n + 1));
}
function moveDay(i, dir) {
  const days = T.days(), a = days[i], b = days[i + dir];
  if (!a || !b) return;
  T.set('day', a.id, dayData(b));
  T.set('day', b.id, dayData(a));
  App.go('#/t/' + T.id + '/itinerary/' + (i + dir + 1));
}
function delDay(i) {
  const days = T.days(), n = days.length;
  for (let j = i; j < n - 1; j++) T.set('day', days[j].id, dayData(days[j + 1]));
  T.del('day', days[n - 1].id);
  setEnd(n - 1);
  App.go('#/t/' + T.id + '/itinerary/' + Math.max(1, Math.min(i + 1, n - 1)));
}

/* ---------- calendar ---------- */
const WK = ['一', '二', '三', '四', '五', '六', '日'];          // Monday first
/* everything the calendar shows, keyed by date */
function calData(f) {
  const days = T.days(), byDate = {};
  const at = k => byDate[k] || (byDate[k] = { day: -1, todos: [] });
  if (f.t) days.forEach((d, i) => { const k = T.dayDate(i); at(k).day = i; });
  for (const t of myTodos()) {
    if (!D.valid(t.due)) continue;
    if (t.scope === 'p' ? !f.p : !f.g) continue;
    at(t.due).todos.push(t);
  }
  return { days, byDate };
}
PAGES.calendar = page => {
  const m = T.meta(), id = T.id;
  const st = UI.calendar = UI.calendar || { view: 'line', ym: (D.valid(m.start) ? m.start : D.today()).slice(0, 7), f: { t: true, g: true, p: true } };
  if (!st.moved && D.valid(m.start)) st.ym = m.start.slice(0, 7);   // open on the trip's month until the member pages away
  const { days, byDate } = calData(st.f);
  const today = D.today();
  /* filter chips double as the legend: tinted in their colour when on, plain when off */
  const tog = (k, name, sec, txt, label) => h('button', { type: 'button', class: 'chip tog c-' + sec, 'aria-pressed': st.f[k] ? 'true' : 'false', 'aria-label': label, title: label,
    onclick: () => { st.f[k] = !st.f[k]; App.render(); } }, ic(name, 16), txt);
  const vbtn = (v, name, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': st.view === v ? 'true' : 'false', 'aria-label': label, title: label,
    onclick: () => { st.view = v; App.render(); } }, ic(name, 19));
  add(page, [
    pageHead('日曆', '每日行程與待辦期限集中顯示，可切換為月曆或時間軸，亦可匯出到手機日曆。',
      h('div', { class: 'seg iseg', role: 'tablist', 'aria-label': '檢視方式' }, vbtn('month', 'monthgrid', '月曆'), vbtn('line', 'timeline', '時間軸')),
      h('button', { type: 'button', class: 'btn icon big noprint', 'aria-label': '匯出日曆（.ics）', title: '匯出日曆（.ics）', onclick: () => exportIcs(st.f) }, ic('download', 20))),
    h('div', { class: 'row wrap calbar' }, tog('t', 'list', 'itinerary', '行程', '顯示行程'), tog('g', 'users', 'overview', '全團', '顯示全團待辦'), tog('p', 'user', 'checklist', '個人', '顯示我的個人待辦'))
  ]);
  const scopeOf = t => t.scope === 'p' ? ['p', 'user', 'checklist', '個人待辦'] : ['g', 'users', 'overview', '全團待辦'];
  if (st.view === 'month') {
    const [y, mo] = st.ym.split('-').map(Number);
    const first = st.ym + '-01', startW = (D.p(first).getUTCDay() + 6) % 7;
    const dim = D.diff(first, D.add(D.s(new Date(Date.UTC(y, mo, 1))), 0));
    const weeks = Math.ceil((startW + dim) / 7);
    const shift = n => { const x = new Date(Date.UTC(y, mo - 1 + n, 1)); st.ym = D.s(x).slice(0, 7); st.moved = true; App.render(); };
    const grid = h('div', { class: 'calgrid' }, WK.map(w => h('div', { class: 'wk' }, w)));
    for (let c = 0; c < weeks * 7; c++) {
      const k = D.add(first, c - startW), inM = k.slice(0, 7) === st.ym, x = byDate[k];
      const cell = h('div', { class: 'cell' + (inM ? '' : ' out') + (k === today ? ' today' : '') + (x && x.day >= 0 ? ' trip' : '') },
        h('div', { class: 'num' }, +k.slice(8)));
      if (x) {
        if (x.day >= 0) cell.append(h('a', { class: 'cchip t', style: '--dc:' + dayC(x.day), href: '#/t/' + id + '/itinerary/' + (x.day + 1), title: '第 ' + (x.day + 1) + ' 天・' + (days[x.day].title || '') },
          h('b', null, x.day + 1), h('span', null, days[x.day].title || '')));
        x.todos.forEach(t => { const s = scopeOf(t);
          cell.append(h('a', { class: 'cchip c-' + s[2] + (t.done ? ' isdone' : ''), href: '#/t/' + id + '/checklist', title: s[3] + '・' + t.text + (t.done ? '（已完成）' : '') },
            ic(t.done ? 'check' : s[1], 12), h('span', null, t.text))); });
      }
      grid.append(cell);
    }
    const jump = D.valid(m.start) && st.ym !== m.start.slice(0, 7) ? h('button', { type: 'button', class: 'btn sm', onclick: () => { st.ym = m.start.slice(0, 7); st.moved = false; App.render(); } }, ic('plane', 15), '出發月份') : null;
    page.append(h('section', { class: 'card pad0 calm' },
      h('div', { class: 'row between calhead' },
        h('button', { type: 'button', class: 'btn icon', 'aria-label': '上一個月', title: '上一個月', onclick: () => shift(-1) }, ic('chevl', 20)),
        h('div', { class: 'row' }, h('h2', null, y + '年' + mo + '月'), jump),
        h('button', { type: 'button', class: 'btn icon', 'aria-label': '下一個月', title: '下一個月', onclick: () => shift(1) }, ic('chevr', 20))),
      h('div', { class: 'calscroll' }, grid)));
  } else {
    const keys = Object.keys(byDate).sort();
    const sec = h('section', { class: 'card calline' });
    if (!keys.length) sec.append(h('p', { class: 'empty' }, '沒有可顯示的項目。'));
    const mark = (name, cls, label) => h('span', { class: 'mk ' + cls, role: 'img', 'aria-label': label, title: label }, ic(name, 16));
    for (const k of keys) {
      const x = byDate[k], kids = [];
      let dc = null;
      if (x.day >= 0) {
        const d = days[x.day], pl = dayPlan(days, x.day);
        dc = dayC(x.day);
        kids.push(h('a', { class: 'dhead', href: '#/t/' + id + '/itinerary/' + (x.day + 1) }, dayBadge(x.day, 24), h('b', null, d.title || '第 ' + (x.day + 1) + ' 天'),
          h('span', { class: 'sr' }, '（第 ' + (x.day + 1) + ' 天）')));
        for (const s of pl.seq) {
          if (s.type === 'start' && !s.p.name) continue;
          const kind = s.type === 'start' ? ['flag', 'from', '出發'] : s.type === 'stay' ? ['house', 'stay', '住宿'] : ['pin', 'stop', '景點'];
          const fx = s.fixed != null;
          kids.push(h('div', { class: 'it ' + kind[1] }, h('span', { class: 'tm' + (fx ? ' fx' + (s.late ? ' late' : '') : ''), title: fx ? (s.late ? '趕不及固定時間 ' + hm(s.fixed) : '固定時間') : null },
            fx ? [ic('pinned', 12), h('span', { class: 'sr' }, s.late ? '趕不及固定時間 ' + hm(s.fixed) + '，預計 ' : '固定時間 ')] : null, hm(s.arr)),
            h('span', { class: 'ki', role: 'img', 'aria-label': kind[2], title: kind[2] }, ic(kind[0], 16)),
            h('span', { class: 'nm' }, s.p.name),
            s.type === 'stop' && s.p.tag === 'need' ? tagEl('need')
              : s.type === 'stop' && s.p.tag === 'bk' ? mark('checkc', 'bk', '已預約')
              : s.type === 'stop' && s.p.tag === 'opt' ? mark('q', 'opt', '可選') : null));
        }
      }
      if (x.todos.length) kids.push(h('div', { class: 'it dl' }, h('span', { class: 'ki', role: 'img', 'aria-label': '期限', title: '期限' }, ic('hourglass', 16)),
        x.todos.map(t => { const s = scopeOf(t);
          return h('a', { class: 'tpill c-' + s[2] + (t.done ? ' isdone' : ''), href: '#/t/' + id + '/checklist', title: s[3] + (t.done ? '・已完成' : '') },
            h('span', { class: 'sr' }, s[3] + '：'), ic(t.done ? 'check' : s[1], 14), t.text, t.done ? h('span', { class: 'sr' }, '（已完成）') : null); })));
      const sub = '週' + WD[D.p(k).getUTCDay()];
      sec.append(h('div', { class: 'grp' + (k < today ? ' past' : '') + (dc ? ' trip' : '') },
        h('div', { class: 'gd' }, h('b', null, D.short(k)), h('div', { class: 'tiny muted' }, sub)),
        h('div', { class: 'gi', style: dc ? '--dc:' + dc : null }, kids)));
    }
    page.append(sec);
  }
};

/* iCalendar export, built in the browser (no server) */
function icsText(f) {
  const m = T.meta(), days = T.days();
  const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const dt = s => s.replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const enc = new TextEncoder();
  const fold = line => {                       // RFC 5545: lines of at most 75 octets, continuation starts with a space
    const out = []; let cur = '', n = 0;
    for (const ch of line) {
      const b = enc.encode(ch).length;
      if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; }
      cur += ch; n += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  };
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TripFreeRider//Trip Planner//ZH', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + esc(m.name || '旅程')];
  const ev = (uidv, date, summary, desc, loc) => {
    L.push('BEGIN:VEVENT', 'UID:' + uidv + '@tripfreerider', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + dt(date), 'DTEND;VALUE=DATE:' + dt(D.add(date, 1)), 'SUMMARY:' + esc(summary));
    if (desc) L.push('DESCRIPTION:' + esc(desc));
    if (loc) L.push('LOCATION:' + esc(loc));
    L.push('TRANSP:TRANSPARENT', 'END:VEVENT');
  };
  if (f.t) days.forEach((d, i) => {
    const pl = dayPlan(days, i), lines = [];
    for (const s of pl.seq) {
      if (s.type === 'start') { if (s.p.name) lines.push(hm(s.arr) + ' 由 ' + s.p.name + ' 出發'); continue; }
      lines.push(hm(s.arr) + ' ' + (s.type === 'stay' ? '入住 ' : '') + s.p.name + (s.type === 'stop' && TAGS[s.p.tag] ? '（' + TAGS[s.p.tag][0] + '）' : '') + (s.type === 'stop' && s.p.note ? '：' + s.p.note : ''));
      if (s.type === 'stop' && doList(s.p.must).length) lines.push('  必做：' + doList(s.p.must).join('、'));
      if (s.type === 'stop' && doList(s.p.may).length) lines.push('  可做：' + doList(s.p.may).join('、'));
    }
    if (d.note) lines.unshift(d.note, '');
    ev(T.id + '-' + d.id, T.dayDate(i), '第 ' + (i + 1) + ' 天：' + (d.title || m.name || ''), lines.join('\n'), d.stay && d.stay.name);
  });
  for (const t of myTodos()) {
    if (!D.valid(t.due) || (t.scope === 'p' ? !f.p : !f.g)) continue;
    ev(T.id + '-todo-' + t.id, t.due, (t.done ? '✓ ' : '') + '待辦：' + t.text, (t.scope === 'p' ? '個人待辦' : '全團待辦') + (t.who ? '・負責：' + t.who : ''));
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
function exportIcs(f) {
  const txt = icsText(f);
  const url = URL.createObjectURL(new Blob([txt], { type: 'text/calendar;charset=utf-8' }));
  const a = h('a', { href: url, download: (T.meta().name || T.id).replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.ics', style: 'display:none' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('已匯出日曆檔案');
}

/* ---------- map (Mapbox GL JS: ONE map instance per page load, kept in UI.map and re-attached) ---------- */
const MCOL = { need: '#B42318', opt: '#6E7A83', stay: '#B4530A', from: '#1A1F23', srch: '#6B4FA0' };
function mapFeatures(S) {
  const days = T.days(), lines = [], pts = [];
  const on = i => S.day < 0 || S.day === i ? 1 : 0;
  days.forEach((d, i) => {
    const poly = d.route && d.route.poly;
    if (poly) lines.push({ type: 'Feature', properties: { d: i, sel: on(i), col: dayC(i) }, geometry: { type: 'LineString', coordinates: MB.decode(poly) } });
    if (d.from && hasXY(d.from)) pts.push({ type: 'Feature', properties: { d: i, sel: on(i), kind: 'from', lab: '起', name: d.from.name || '出發地點', nav: d.from.nav || '', col: MCOL.from }, geometry: { type: 'Point', coordinates: [+d.from.lon, +d.from.lat] } });
    const nums = stopNums(d.stops);
    (d.stops || []).forEach((s, k) => {
      if (hasXY(s)) pts.push({ type: 'Feature', properties: { d: i, k, n: nums[s.id], sel: on(i), kind: 'stop', lab: String(nums[s.id]), name: s.name, nav: s.nav || '', tag: s.tag || '', col: MCOL[s.tag] || dayC(i) }, geometry: { type: 'Point', coordinates: [+s.lon, +s.lat] } });
    });
    if (d.stay && hasXY(d.stay)) pts.push({ type: 'Feature', properties: { d: i, sel: on(i), kind: 'stay', lab: '宿', name: d.stay.name || '住宿', nav: d.stay.nav || '', col: MCOL.stay }, geometry: { type: 'Point', coordinates: [+d.stay.lon, +d.stay.lat] } });
  });
  return { lines: { type: 'FeatureCollection', features: lines }, pts: { type: 'FeatureCollection', features: pts } };
}
function mapBounds(S, fc) {
  let b = null;
  const ext = c => { if (!b) b = [c[0], c[1], c[0], c[1]]; else { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); } };
  for (const f of fc.lines.features) if (f.properties.sel) f.geometry.coordinates.forEach(ext);
  for (const f of fc.pts.features) if (f.properties.sel) ext(f.geometry.coordinates);
  return b && [[b[0], b[1]], [b[2], b[3]]];
}
function mapKinds(S) { const k = []; if (S.show.stop) k.push('stop', 'from'); if (S.show.stay) k.push('stay'); return k; }
function mapUpdate(refit) {
  const S = UI.map; if (!S || !S.ready) return;
  const map = S.map, fc = mapFeatures(S);
  map.getSource('tfr-lines').setData(fc.lines);
  map.getSource('tfr-pts').setData(fc.pts);
  map.getSource('tfr-srch').setData({ type: 'FeatureCollection', features: (S.res || []).map((r, i) => ({ type: 'Feature', properties: { i, name: r.name, nav: r.nav || '' }, geometry: { type: 'Point', coordinates: [r.lon, r.lat] } })) });
  const kf = ['in', ['get', 'kind'], ['literal', mapKinds(S)]];
  map.setFilter('tfr-pt', kf); map.setFilter('tfr-lab', kf);
  const key = S.day + '|' + T.id;
  if (refit || S.fitted !== key) {
    S.fitted = key;
    const b = mapBounds(S, fc);
    if (b) map.fitBounds(b, { padding: 50, maxZoom: 12, duration: refit === 'now' ? 0 : 600 });
  }
}
function mapPopup(f) {
  const S = UI.map, p = f.properties, c = f.geometry.coordinates;
  const box = h('div', { class: 'mpop' }, h('b', null, p.name),
    h('div', { class: 'tiny muted' }, p.kind === 'srch' ? '搜尋結果' : '第 ' + (p.d + 1) + ' 天・' + (p.kind === 'stay' ? '住宿' : p.kind === 'from' ? '出發地點' : '第 ' + (p.n || +p.k + 1) + ' 站' + (TAGS[p.tag] ? '・' + TAGS[p.tag][0] : ''))),
    h('a', { href: MB.navUrl({ lon: c[0], lat: c[1], nav: p.nav }), target: '_blank', rel: 'noopener' }, '導航'));
  S.popup.setLngLat(c).setDOMContent(box).addTo(S.map);
}
function mapFly(p, props) {
  const S = UI.map; if (!S.ready || !hasXY(p)) return;
  S.map.flyTo({ center: [+p.lon, +p.lat], zoom: Math.max(S.map.getZoom(), 10), duration: 700 });
  mapPopup({ properties: props, geometry: { coordinates: [+p.lon, +p.lat] } });
}
async function mapInit() {
  const S = UI.map;
  if (S.map || S.loading) return;
  S.loading = true; S.err = '';
  try {
    const tok = await MB.token();
    if (!tok) throw new Error('沒有地圖金鑰');
    const gl = await MB.gl();
    if (!gl) throw new Error('Mapbox 載入失敗');
    gl.accessToken = tok;
    const fc = mapFeatures(S), b = mapBounds(S, fc);
    const map = S.map = new gl.Map(Object.assign({ container: S.el, style: 'mapbox://styles/mapbox/outdoors-v12', attributionControl: true, cooperativeGestures: false },
      b ? { bounds: b, fitBoundsOptions: { padding: 50, maxZoom: 12 } } : { center: [0, 30], zoom: 1 }));
    S.fitted = S.day + '|' + T.id;
    map.addControl(new gl.NavigationControl({ showCompass: false }), 'top-right');
    S.popup = new gl.Popup({ offset: 12, maxWidth: '260px' });
    map.on('error', e => { if (!S.ready) console.warn('map', e && e.error && e.error.message); });
    map.on('load', () => {
      map.addSource('tfr-lines', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addSource('tfr-pts', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addSource('tfr-srch', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'tfr-line-dim', type: 'line', source: 'tfr-lines', filter: ['==', ['get', 'sel'], 0], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'col'], 'line-width': 2.5, 'line-opacity': .3 } });
      map.addLayer({ id: 'tfr-line', type: 'line', source: 'tfr-lines', filter: ['==', ['get', 'sel'], 1], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'col'], 'line-width': 4.5, 'line-opacity': .9 } });
      map.addLayer({ id: 'tfr-pt', type: 'circle', source: 'tfr-pts', layout: { 'circle-sort-key': ['get', 'sel'] }, paint: { 'circle-radius': ['case', ['==', ['get', 'kind'], 'stay'], 10, 9], 'circle-color': ['get', 'col'], 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 1.5, 'circle-opacity': ['case', ['==', ['get', 'sel'], 1], 1, .3], 'circle-stroke-opacity': ['case', ['==', ['get', 'sel'], 1], 1, .3] } });
      map.addLayer({ id: 'tfr-lab', type: 'symbol', source: 'tfr-pts', layout: { 'text-field': ['get', 'lab'], 'text-size': 11, 'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'], 'text-allow-overlap': true, 'text-ignore-placement': true, 'symbol-sort-key': ['get', 'sel'] }, paint: { 'text-color': '#FFFFFF', 'text-opacity': ['case', ['==', ['get', 'sel'], 1], 1, .45] } });
      map.addLayer({ id: 'tfr-srch', type: 'circle', source: 'tfr-srch', paint: { 'circle-radius': 7, 'circle-color': MCOL.srch, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 } });
      for (const l of ['tfr-pt', 'tfr-srch']) {
        map.on('click', l, e => { const f = e.features && e.features[0]; if (f) mapPopup(l === 'tfr-srch' ? { properties: Object.assign({ kind: 'srch' }, f.properties), geometry: f.geometry } : f); });
        map.on('mouseenter', l, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', l, () => { map.getCanvas().style.cursor = ''; });
      }
      S.ready = true;
      mapUpdate();
    });
  } catch (e) {
    S.err = (e && e.message) || '地圖載入失敗';
    if (App.route.name === 'map') App.render();
  } finally { S.loading = false; }
}

PAGES.map = page => {
  const S = UI.map = UI.map || {};            // same object for the whole page load (mapInit keeps a reference)
  for (const [k, v] of [['day', -1], ['show', { stop: true, stay: true }], ['res', null], ['q', ''], ['addDay', 0]]) if (S[k] === undefined) S[k] = v;
  const days = T.days(), id = T.id, ed = T.canEdit;
  if (S.day >= days.length) S.day = -1;
  if (!S.el) S.el = h('div', { class: 'glmap', role: 'region', 'aria-label': '互動地圖' });
  /* icon toggles: tinted when shown; flipped in place so the map is not rebuilt */
  const tog = (k, name, sec, label) => h('button', { type: 'button', class: 'chip tog ico c-' + sec, 'aria-pressed': S.show[k] ? 'true' : 'false', 'aria-label': label, title: label,
    onclick: e => { S.show[k] = !S.show[k]; e.currentTarget.setAttribute('aria-pressed', S.show[k] ? 'true' : 'false'); mapUpdate(); } }, ic(name, 19));
  const pick = i => { S.day = i; App.render(); };
  add(page, [
    pageHead('地圖', '選擇日子以突出當日路線；每一天用自己的顏色。路線及車程由 Mapbox 按實際道路計算。', tog('stop', 'pin', 'overview', '顯示景點'), tog('stay', 'house', 'orange', '顯示住宿')),
    hscroll(h('div', { class: 'daytabs mapdays', role: 'tablist', 'aria-label': '選擇日子' },
      h('button', { type: 'button', class: 'chip', role: 'tab', 'aria-selected': S.day < 0 ? 'true' : 'false', onclick: () => pick(-1) }, '全部'),
      days.map((d, i) => { const l = '第 ' + (i + 1) + ' 天' + (d.title ? '・' + d.title : '');
        return h('button', { type: 'button', class: 'mday', role: 'tab', 'aria-selected': S.day === i ? 'true' : 'false', 'aria-label': l, title: l, onclick: () => pick(i) }, dayBadge(i, 38)); })), '日子')
  ]);
  const box = h('section', { class: 'card pad0 mapsec' }, S.el);
  if (S.err) box.append(h('div', { class: 'maperr' }, h('b', null, T.status === 'offline' || !navigator.onLine ? '離線中：地圖要上網才可顯示' : '未能載入互動地圖'),
    h('p', { class: 'small' }, T.status === 'offline' || !navigator.onLine ? '下面的地點清單及導航按鈕照常可用；導航可配合 Google 地圖 app 的離線地圖。'
      : '可能處於離線狀態或網絡受限制（' + S.err + '）。行程頁的每日路線圖仍可使用。'),
    h('button', { type: 'button', class: 'btn sm', onclick: () => { S.err = ''; App.render(); } }, ic('refresh', 15), '重試')));
  /* side panel */
  const panel = h('div', { class: 'card mpanel' });
  if (S.day < 0) {
    const min = days.reduce((a, d) => a + ((d.route && +d.route.min) || 0), 0);
    add(panel, [h('h2', { class: 'sr' }, '全程'),
      h('div', { class: 'mstats' },
        h('span', null, ic('route', 16), kmTxt(tripKm(days))),
        min ? h('span', null, ic('car', 16), h('span', { class: 'sr' }, '駕駛約'), min >= 90 ? Math.round(min / 60) + ' 小時' : dur(min)) : null,
        h('span', null, ic('cal', 16), days.length + ' 天')),
      h('ol', { class: 'list mdays' }, days.map((d, i) => { const n = (d.stops || []).length;
        return h('li', null, h('button', { type: 'button', class: 'plainbtn mrow', onclick: () => pick(i) }, dayBadge(i, 28),
          h('span', { class: 'grow', style: 'min-width:0' }, h('b', { class: 'ell', style: 'display:block' }, d.title || '未命名'),
            h('span', { class: 'msub' }, h('span', null, D.short(T.dayDate(i))), h('span', { class: 'mcnt', style: '--dc:' + dayC(i) }, ic('pin', 13), n, h('span', { class: 'sr' }, ' 個景點')))),
          ic('chevr', 18))); }))]);
  } else {
    const d = days[S.day], pl = dayPlan(days, S.day);
    const nums = stopNums(d.stops);
    const row = (p, tm, kind, extra, props) => h('li', { class: 'it ' + kind[1] }, h('span', { class: 'tm' }, tm),
      h('span', { class: 'ki', role: 'img', 'aria-label': kind[2], title: kind[2] }, kind[0]),
      h('button', { type: 'button', class: 'plainbtn grow nm', disabled: !hasXY(p), title: hasXY(p) ? '在地圖上顯示' : '未定位', onclick: () => mapFly(p, props) }, h('span', { class: 'ell', style: 'display:block' }, p.name)),
      extra,
      canNav(p) ? h('a', { class: 'btn icon navbtn', href: MB.navUrl(p), target: '_blank', rel: 'noopener', 'aria-label': '導航到「' + p.name + '」', title: '導航' }, ic('nav', 17))
        : h('span', { class: 'tagic c-gray', role: 'img', 'aria-label': '未定位', title: '未定位' }, ic('alert', 16)));
    const items = [];
    for (const x of pl.seq) {
      if (x.type === 'start') items.push(row(x.p, hm(x.arr), [ic('flag', 16), 'from', d.from ? '出發地點' : '前一晚住宿'], null, { d: S.day, kind: 'from', name: x.p.name, nav: x.p.nav }));
      else if (x.type === 'stay') items.push(row(x.p, hm(x.arr), [ic('house', 16), 'stay', '住宿'], null, { d: S.day, kind: 'stay', name: x.p.name, nav: x.p.nav }));
      else items.push(row(x.p, hm(x.arr), [stopDot(x.p, nums[x.p.id]), 'stop', '第 ' + nums[x.p.id] + ' 站'], x.p.tag === 'need' ? tagEl('need') : null,
        { d: S.day, k: x.k, n: nums[x.p.id], kind: 'stop', tag: x.p.tag || '', name: x.p.name, nav: x.p.nav }));
    }
    add(panel, [h('div', { class: 'row mhead' }, dayBadge(S.day, 28), h('h2', { class: 'grow ell' }, h('span', { class: 'sr' }, '第 ' + (S.day + 1) + ' 天・'), d.title || '未命名'),
        h('a', { class: 'btn ghost icon', href: '#/t/' + id + '/itinerary/' + (S.day + 1), 'aria-label': '開啟第 ' + (S.day + 1) + ' 天行程', title: '開啟行程' }, ic('list', 19))),
      h('div', { class: 'mstats' }, h('span', null, ic('cal', 16), D.short(T.dayDate(S.day)) + D.wd(T.dayDate(S.day))),
        pl.fresh ? h('span', null, ic('route', 16), kmTxt(pl.km)) : null, pl.fresh ? h('span', null, ic('car', 16), dur(pl.min).replace('分鐘', '分')) : null),
      items.length ? h('ol', { class: 'list mlist2 d' + ((S.day % 9) + 1) }, items) : h('p', { class: 'empty' }, '這一天未有地點。')]);
  }
  /* search & add */
  const q = h('input', { class: 'in grow', type: 'search', value: S.q, placeholder: '例如 Hvítserkur、油站', 'aria-label': '搜尋地點', oninput: e => { S.q = e.target.value; } });
  const go = async e => {
    e.preventDefault();
    if (!S.q.trim() || S.busy) return;
    S.busy = true; S.serr = ''; App.render();
    const near = S.ready ? S.map.getCenter().toArray() : dayNear(T.days(), Math.max(0, S.day));
    try { S.res = await MB.search(S.q, near); } catch (x) { S.res = []; S.serr = '搜尋失敗，請檢查網絡連線。'; }
    S.busy = false;
    if (S.day >= 0) S.addDay = S.day;
    App.render();
    if (S.ready && S.res.length) { const b = mapBounds({}, { lines: { features: [] }, pts: { features: S.res.map(r => ({ properties: { sel: 1 }, geometry: { coordinates: [r.lon, r.lat] } })) } }); if (b) S.map.fitBounds(b, { padding: 60, maxZoom: 12 }); }
  };
  const addTo = r => {
    const di = clamp(+S.addDay || 0, 0, days.length - 1), d = T.days()[di]; if (!d) return;
    T.update('day', d.id, { stops: (d.stops || []).concat([Object.assign({ id: uid(), name: r.name, lon: r.lon, lat: r.lat, dur: 60, tag: '', note: '', done: false }, r.nav ? { nav: r.nav } : {})]) });
    toast('已把「' + r.name + '」加入第 ' + (di + 1) + ' 天');
  };
  const sbox = h('div', { class: 'card col msearch' }, h('h2', { class: 'sr' }, '搜尋並加入地點'),
    h('form', { class: 'row', onsubmit: go }, h('label', { class: 'sinp grow' }, ic('search', 18), q), h('button', { type: 'submit', class: 'btn', disabled: S.busy }, S.busy ? '搜尋中…' : '搜尋地點')),
    S.serr ? h('p', { class: 'err small' }, S.serr) : null,
    S.res ? (S.res.length ? [
      ed && days.length ? h('label', { class: 'row small' }, '加入到', h('select', { class: 'in sm', onchange: e => { S.addDay = +e.target.value; } }, days.map((d, i) => h('option', { value: i, selected: i === +S.addDay }, '第 ' + (i + 1) + ' 天' + (d.title ? '・' + d.title : ''))))) : null,
      h('ul', { class: 'list results' }, S.res.map(r => h('li', null,
        h('button', { type: 'button', class: 'plainbtn grow', onclick: () => mapFly(r, { kind: 'srch', name: r.name, nav: r.nav }) }, h('b', { class: 'ell', style: 'display:block' }, r.name), h('span', { class: 'tiny muted ell', style: 'display:block' }, r.addr || r.kind || '')),
        ed && days.length ? h('button', { type: 'button', class: 'btn sm pri', onclick: () => addTo(r) }, ic('plus', 15), '加入') : null))),
      h('button', { type: 'button', class: 'btn link sm', style: 'align-self:flex-start', onclick: () => { S.res = null; App.render(); } }, ic('x', 15), '清除結果')
    ] : h('p', { class: 'small muted' }, '找不到地點，可改用其他關鍵字。')) : null);
  const legend = h('div', { class: 'row wrap small legend' },
    [['pin', 'stop', '景點'], ['ticket', 'need', '須預約'], ['q', 'opt', '可選'], ['house', 'stay', '住宿'], ['flag', 'from', '出發']].map(([n, k, l]) => h('span', { class: 'row lg ' + k }, ic(n, 15), l)));
  page.append(h('div', { class: 'split mapsplit' }, h('div', { class: 'main' }, box), h('aside', { class: 'aside' }, sbox, panel, legend)));
  if (S.map) { requestAnimationFrame(() => { S.map.resize(); mapUpdate(); }); }
  else if (!S.err) mapInit();
};
Object.assign(PLAN, { mseg, frow, fgrp, PKIND, okT, dayPlan, durS, infoRow, sheetActs });
}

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

/* ---------- 預訂: what the trip has to book. Listed by itself from the itinerary (須預約／已預約 stops, stays with
   consecutive nights merged, airports as flights) plus bookings added here (e.g. 租車). Details live in book/<id>:
   stops 'bs-<stop id>', stays and end airports 'by-<first night's day id>', start airports 'bf-<day id>', others uid().
   A stop's 未預約／已預約 is its own tag (so 行程 and 待辦 agree); everything else keeps `status` in its doc. ---------- */
const { mseg, frow, fgrp, PKIND, okT, dayPlan, durS, infoRow, sheetActs } = PLAN;
const BTYPES = { stay: ['住宿', 'bed', 'orange'], trans: ['交通', 'car', 'blue'], act: ['活動', 'ticket', 'teal'], food: ['餐廳', 'fork', 'rasp'], other: ['其他', 'more', 'gray'] };
const BSUB = { car: ['租車', 'car'], flight: ['航班', 'plane'], bus: ['巴士／船', 'route'], other: ['其他', 'car'] };
const bkIcon = b => b.type === 'trans' ? (BSUB[b.sub] || BSUB.other)[1] : (BTYPES[b.type] || BTYPES.other)[1];
const bkCol = b => (BTYPES[b.type] || BTYPES.other)[2];
const bkExpCat = b => b.type === 'trans' ? (b.sub === 'car' ? '租車及油費' : '交通') : ({ stay: '住宿', act: '活動及門票', food: '餐飲' })[b.type] || '其他';
const looksAirP = p => /機場|airport|flugv[öo]llur/i.test(((p && p.name) || '') + ' ' + ((p && p.nav) || ''));
/* the type a 住宿 / 出發地點 has (older places: by name) */
const placeKind = (p, isFrom) => p && PKIND[p.kind] ? p.kind : looksAirP(p) ? 'air' : isFrom ? 'other' : 'stay';
const BK_MAXF = 10, BK_PDF = 5 * 1024 * 1024;
const bkDay = i => '第 ' + (i + 1) + ' 天';
const bkDate = i => D.short(T.dayDate(i)) + D.wd(T.dayDate(i));

/* every booking, in no particular order: {id, doc, name, type, sub, status, di (day index or null), t (minutes, for sorting), when,
   files, url, no, ex (its expense), stop / auto / gone} */
function bookItems() {
  const days = T.days(), docs = {}, out = [], used = new Set();
  T.all('book').forEach(b => { docs[b.id] = b; });
  const mk = (id, o) => {
    const doc = docs[id] || null;
    used.add(id);
    const it = Object.assign({ id, doc, files: (doc && Array.isArray(doc.files) ? doc.files : []), url: doc && doc.url || '', no: doc && doc.no || '' }, o);
    if (doc && doc.name) it.name = doc.name;
    if (doc && BTYPES[doc.type]) { it.type = doc.type; it.sub = doc.type === 'trans' ? (BSUB[doc.sub] ? doc.sub : it.sub || 'other') : ''; }
    if (!it.status) it.status = doc && doc.status === 'bk' ? 'bk' : 'need';
    const ex = doc && doc.exp ? T.doc('exp', doc.exp) : null;
    it.ex = ex ? Object.assign({ id: doc.exp }, ex) : null;
    out.push(it);
    return it;
  };
  days.forEach((d, i) => {
    let pl = null;
    const plan = () => pl || (pl = dayPlan(days, i));
    if (d.from && d.from.name && placeKind(d.from, true) === 'air') {
      const f = d.from;
      mk('bf-' + d.id, { auto: 'from', di: i, dayId: d.id, place: f.name, name: (f.flight ? f.flight + '・' : '航班・') + f.name, type: 'trans', sub: 'flight',
        t: okT(f.arr) ? toMin(f.arr) : 0, when: [okT(f.arr) ? f.arr + ' 抵達' : '抵達航班', f.flight ? '' : '未填航班編號'].filter(Boolean).join('・'), ref: { d: d.id, s: 'from' } });
    }
    (d.stops || []).forEach((s, k) => {
      const id = 'bs-' + s.id;
      if (s.tag !== 'bk' && s.tag !== 'need' && !docs[id]) return;
      const x = plan().seq.find(y => y.type === 'stop' && y.p.id === s.id) || {};
      const st = s.tag === 'bk' ? 'bk' : s.tag === 'need' ? 'need' : (docs[id].status === 'bk' ? 'bk' : 'need');
      mk(id, { stop: s, sid: s.id, stopTag: s.tag || '', di: i, dayId: d.id, k, place: s.name, name: s.name, type: s.kind === 'meal' ? 'food' : 'act', status: st,
        t: x.arr != null ? x.arr : 0, when: x.arr != null ? hm(x.arr) + (s.dur ? '–' + hm(x.arr + (+s.dur || 0)) + '・' + durS(s.dur) : '') : '', ref: { d: d.id, s: s.id } });
    });
  });
  /* stays: one booking per run of nights at the same place; airports at the end of a day are flights */
  for (let i = 0; i < days.length; i++) {
    const d = days[i], p = d.stay;
    if (!p || !p.name) continue;
    const k = placeKind(p, false);
    if (k === 'other') continue;
    if (k === 'air') {
      mk('by-' + d.id, { auto: 'stay', di: i, dayId: d.id, dayIds: [d.id], place: p.name, name: (p.flight ? p.flight + '・' : '航班・') + p.name, type: 'trans', sub: 'flight',
        t: okT(p.dep) ? toMin(p.dep) : 1439, when: [okT(p.dep) ? p.dep + ' 起飛' : '離開航班', okT(p.ckLast) ? p.ckLast + ' 前辦理登機' : '', p.flight ? '' : '未填航班編號'].filter(Boolean).join('・'),
        ref: { d: d.id, s: 'stay' } });
      continue;
    }
    let j = i;
    while (j + 1 < days.length && days[j + 1].stay && days[j + 1].stay.name === p.name && placeKind(days[j + 1].stay, false) === 'stay') j++;
    const n = j - i + 1, arr = (dayPlan(days, i).seq.find(y => y.type === 'stay') || {}).arr;
    mk('by-' + d.id, { auto: 'stay', di: i, dayId: d.id, dayIds: days.slice(i, j + 1).map(x => x.id), nights: n, place: p.name, name: p.name, type: 'stay',
      t: arr != null ? arr : 1439, when: [n + ' 晚', n > 1 ? '第 ' + (i + 1) + '–' + (j + 1) + ' 天' : '', okT(p.ci) ? p.ci + ' 起入住' : ''].filter(Boolean).join('・'),
      ref: { d: d.id, s: 'stay' } });
    i = j;
  }
  /* added here, or no longer in the itinerary (kept while it still holds something) */
  for (const id in docs) {
    if (used.has(id)) continue;
    const b = docs[id];
    const gone = !!b.ref;
    if (gone && !((b.files || []).length || b.no || b.url || b.exp || b.note)) continue;
    const dd = gone ? b.ref.d : b.d, di = days.findIndex(x => x.id === dd);
    const car = b.type === 'trans' && b.sub === 'car';
    const d2 = days.findIndex(x => x.id === b.d2);
    const when = car ? [(di >= 0 ? bkDay(di) + ' ' : '') + (okT(b.t) ? b.t + ' ' : '') + '取車', (d2 >= 0 ? bkDay(d2) + ' ' : '') + (okT(b.t2) ? b.t2 + ' ' : '') + '還車'].join(' → ')
      : [okT(b.t) ? b.t : '', gone ? '已不在行程' : ''].filter(Boolean).join('・');
    mk(id, { manual: !gone, gone, di: di >= 0 ? di : null, dayId: di >= 0 ? dd : '', name: b.name || '未命名預訂', type: BTYPES[b.type] ? b.type : 'other', sub: b.sub || '',
      t: okT(b.t) ? toMin(b.t) : 0, when });
  }
  return out;
}
/* where each itinerary card's booking is: stop id → item, 'stay:<day id>' → item (every night of a run), 'from:<day id>' → item */
function bookMap(items) {
  const m = {};
  (items || bookItems()).forEach(it => {
    if (it.sid) m[it.sid] = it;
    else if (it.auto === 'stay') it.dayIds.forEach(x => { m['stay:' + x] = it; });
    else if (it.auto === 'from') m['from:' + it.dayId] = it;
  });
  return m;
}
const bkMoney = it => it.ex ? { amt: it.ex.amt, ccy: it.ex.ccy, pay: it.ex.later ? 'later' : 'paid', base: baseOf(it.ex) } : null;
const bkStTag = (st, cls) => st === 'bk' ? h('span', { class: 'tag c-green' + (cls ? ' ' + cls : '') }, ic('checkc', 12), '已預約')
  : h('span', { class: 'tag c-red' + (cls ? ' ' + cls : '') }, ic('ticket', 12), '未預約');
/* the doc a booking starts from when it is first written (the itinerary item it belongs to) */
const bkBase = it => Object.assign({ name: it.name, type: it.type }, it.type === 'trans' && it.sub ? { sub: it.sub } : {}, it.ref ? { ref: it.ref } : {});

/* ---------- 確認信: photos (made small like receipt photos) and PDFs (≤ 5 MB), uploaded straight away ---------- */
function pickFiles(cb) {
  const inp = h('input', { type: 'file', accept: 'image/*,application/pdf,.pdf', multiple: true, style: 'display:none' });
  inp.addEventListener('change', () => { const fs = Array.from(inp.files || []); inp.remove(); if (fs.length) cb(fs); });
  inp.addEventListener('cancel', () => inp.remove());
  document.body.append(inp); inp.click();
}
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
const kbTxt = b => b >= 1024 * 1024 ? (Math.round(b / 104857.6) / 10) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
async function upBookFile(f) {
  if (isPdf(f)) {
    if (f.size > BK_PDF) throw new Error('pdf_large');
    const head = await f.slice(0, 5).text();
    if (head !== '%PDF-') throw new Error('not_pdf');
    const b64 = await RCPT.b64(f);
    const id = await rpc('tfr_file_put', { p_token: T.token, p_b64: b64, p_mime: 'application/pdf' });
    RCPT.urls[id] = URL.createObjectURL(f);
    return { id, name: String(f.name || 'PDF').slice(0, 80), mime: 'application/pdf', size: f.size };
  }
  const p = await RCPT.shrink(f), r = await RCPT.put(p);
  return { id: r.id, name: String(f.name || '相片').slice(0, 80), mime: 'image/jpeg', size: p.blob.size, thumb: p.thumb };
}
const BK_ERR = { pdf_large: 'PDF 不可大於 5 MB。', not_pdf: '這不是 PDF 檔案。', bad_image: '未能讀取這張相片，請改用 JPG、PNG 相片或 PDF。', too_large: '相片太大，未能處理。', files_full: '此旅程的檔案已達上限，請先移除一些。' };
/* add files to booking `it` (its doc is created if needed); a 未預約 booking that gets its confirmation becomes 已預約 */
async function addBookFiles(it, fs, msg) {
  if (!T.canEdit) return;
  if (!navigator.onLine || T.status === 'offline') { toast('離線時不能加確認信，請上網後再試。', 'err'); return; }
  const have = ((T.doc('book', it.id) || {}).files || []).length;
  fs = fs.slice(0, Math.max(0, BK_MAXF - have));
  if (!fs.length) { toast('每項預訂最多 ' + BK_MAXF + ' 個檔案。', 'err'); return; }
  const say = (t, cls) => { if (msg) { msg.className = 'bkfmsg ' + (cls || 'muted'); msg.textContent = t; } };
  const done = [];
  for (let n = 0; n < fs.length; n++) {
    say('正在上載 ' + (n + 1) + ' / ' + fs.length + '…');
    try { done.push(await upBookFile(fs[n])); }
    catch (x) { const t = BK_ERR[x.message] || (x.offline ? '未能上載（可能已離線），請稍後再試。' : errText(x)); say(t, 'err'); if (!msg) toast(t, 'err'); }
  }
  if (!done.length) return;
  if (!msg || !msg.classList.contains('err')) say('');
  const cur = T.doc('book', it.id), wasNeed = it.status !== 'bk';
  const nd = Object.assign(bkBase(it), cur || {}, { files: ((cur && cur.files) || []).concat(done) });
  if (wasNeed && !it.stop) nd.status = 'bk';
  T.set('book', it.id, nd);
  if (wasNeed && it.stop) T.setStop(it.dayId, it.sid, { tag: 'bk' });
  if (wasNeed) { it.status = 'bk'; if (it.stop) it.stopTag = 'bk'; }
  toast(done.length > 1 ? '已加入 ' + done.length + ' 個確認信' : '已加入確認信' + (wasNeed ? '，並改為已預約' : ''));
}
function removeBookFile(it, f) {
  confirmBox('移除確認信', '移除「' + (f.name || '檔案') + '」？', '移除', () => {
    const cur = T.doc('book', it.id); if (!cur) return;
    T.update('book', it.id, { files: (cur.files || []).filter(x => x.id !== f.id) });
    RCPT.del(f.id);
    toast('已移除確認信');
  }, true);
}
/* photos open in the viewer; a PDF opens in a new tab (the tab is opened at once so browsers allow it) */
function viewBookFile(it, f) {
  if (f.mime !== 'application/pdf') {
    rcptView({ title: f.name || it.name, what: '確認信', id: f.id, thumb: f.thumb, sub: [it.name],
      onRemove: T.canEdit ? () => { const cur = T.doc('book', it.id); if (cur) T.update('book', it.id, { files: (cur.files || []).filter(x => x.id !== f.id) }); RCPT.del(f.id); toast('已移除確認信'); } : null });
    return;
  }
  const w = window.open('', '_blank');
  if (w) try { w.document.title = f.name || 'PDF'; w.document.body.textContent = '正在載入…'; } catch (e) { }
  RCPT.url(f.id).then(u => {
    if (w && !w.closed) w.location.href = u;
    else { const a = h('a', { href: u, download: f.name || 'confirmation.pdf' }); document.body.append(a); a.click(); a.remove(); }
  }).catch(x => { if (w) w.close(); toast(x.offline ? '未能載入 PDF（可能已離線）。' : errText(x), 'err'); });
}
/* hooks.before(): bring `it` up to date with the form before a new doc is written; hooks.after(): after an upload */
function bookFilesBox(it, ed, hooks) {
  hooks = hooks || {};
  const box = h('div', { class: 'bkfiles' }), msg = h('p', { class: 'bkfmsg', role: 'status' });
  const draw = () => {
    const fs = ((T.doc('book', it.id) || {}).files) || [];
    const off = !navigator.onLine || T.status === 'offline';
    box.replaceChildren(...[...fs.map(f => {
      const pdf = f.mime === 'application/pdf';
      return h('div', { class: 'bkf' },
        h('button', { type: 'button', class: 'bkfv', 'aria-label': '查看「' + (f.name || '') + '」', title: f.name || '', onclick: () => viewBookFile(it, f) },
          !pdf && f.thumb ? h('img', { src: f.thumb, alt: '' }) : h('span', { class: 'bkpdf' }, ic(pdf ? 'doc' : 'image', 28), pdf ? h('span', { class: 'tag c-red' }, 'PDF') : null)),
        h('span', { class: 'bkfn ell' }, (f.name || '') + (pdf && f.size ? '・' + kbTxt(f.size) : '')),
        ed ? h('button', { type: 'button', class: 'bkfx', 'aria-label': '移除「' + (f.name || '') + '」', title: '移除', onclick: () => removeBookFile(it, f) }, ic('x', 14)) : null);
    }), ed && fs.length < BK_MAXF ? h('button', { type: 'button', class: 'bkfadd', disabled: off, onclick: () => pickFiles(x => { if (hooks.before) hooks.before(); addBookFiles(it, x, msg).then(() => { draw(); if (hooks.after) hooks.after(); }); }) },
      ic('upload', 22), h('span', null, off ? '離線時不能加' : '加入相片或 PDF')) : null,
    !ed && !fs.length ? h('p', { class: 'small muted' }, '未有確認信。') : null].filter(Boolean));
  };
  draw();
  return { el: h('div', null, box, msg), draw };
}

/* ---------- one booking: phone sheet / desktop panel ---------- */
function bookForm(it) {
  const days = T.days(), m = T.meta(), cur = m.cur || 'HKD', ed = T.canEdit, doc = it.doc || {}, ex = it.ex;
  if (!it.id) it.id = uid();
  let type = BTYPES[it.type] ? it.type : 'other', sub = BSUB[it.sub] ? it.sub : 'car', status = it.status === 'bk' ? 'bk' : 'need';
  const name = h('input', { class: 'in bkname', value: it.name || '', maxlength: 100, placeholder: '例如 Blue Car Rental・4x4 SUV', 'aria-label': '名稱', disabled: !ed });
  /* status + type */
  const stSeg = mseg([['need', [ic('ticket', 15), '未預約']], ['bk', [ic('checkc', 15), '已預約']]], '預約狀態', v => { status = v; stSeg.set(v); });
  stSeg.el.classList.add('bkseg', 'bkst'); stSeg.set(status);
  const TK = Object.keys(BTYPES);
  const tBtns = TK.map(k => h('button', { type: 'button', class: 'chip bktc c-' + BTYPES[k][2], onclick: () => { type = k; drawType(); } }, ic(BTYPES[k][1], 15), BTYPES[k][0]));
  const subSeg = mseg(Object.keys(BSUB).map(k => [k, BSUB[k][0]]), '交通類型', v => { sub = v; drawType(); });
  subSeg.el.classList.add('bksub');
  const gHead = fgrp('預約狀態及類型', null, h('div', { class: 'fpad col bkhd' }, stSeg.el, h('div', { class: 'row bktypes', role: 'group', 'aria-label': '類型' }, tBtns), subSeg.el));
  /* 在行程中 (bookings from the itinerary) or 日子及時間 (added here) */
  let gWhen, WH = null;
  if (!it.manual && it.di != null && !it.gone) {
    const i = it.di, key = it.sid || (it.auto === 'from' ? 'start:' + it.dayId : 'stay:' + it.dayId);
    const what = it.stop ? '第 ' + (it.k + 1) + ' 項・' + it.place : it.auto === 'stay' ? (it.nights ? it.nights + ' 晚・' : '') + it.place : it.place;
    const go = h('button', { type: 'button', class: 'btn sm bkgo', onclick: () => {
      UI.itin = UI.itin || {}; UI.itin.day = i; UI.itOpen = UI.itOpen || {}; UI.itOpen[key] = 1;
      document.querySelectorAll('.modal-bg').forEach(x => x.remove());
      App.go('#/t/' + T.id + '/itinerary/' + (i + 1));
    } }, ic('list', 15), '在行程查看');
    gWhen = fgrp('在行程中', null, frow('cal', 'calendar', bkDay(i), what, h('span', { class: 'bkwhen' }, bkDate(i) + (it.when && it.stop ? ' ' + it.when.split('・')[0] : ''))),
      h('div', { class: 'row finfo bkgorow' }, go, h('span', null, '日子、時間及地點在行程修改')));
  } else {
    const dsel = (v, label) => h('select', { class: 'in', 'aria-label': label, disabled: !ed }, h('option', { value: '' }, '未定日子'),
      days.map((x, j) => h('option', { value: x.id, selected: x.id === v }, bkDay(j) + '・' + D.short(T.dayDate(j)))));
    const tpick = (label, v0) => {
      let v = okT(v0) ? v0 : '';
      const b = h('button', { type: 'button', class: 'btn timeb tf', 'aria-label': label, disabled: !ed, onclick: () => timeSheet(label, v || '12:00', x => { v = x; draw(); }) });
      const clr = h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': '清除' + label, title: '清除', onclick: () => { v = ''; draw(); } }, ic('x', 16));
      const draw = () => { b.textContent = v || '未設定'; b.classList.toggle('unset', !v); clr.hidden = !v || !ed; };
      draw();
      return { els: [clr, b], val: () => v };
    };
    const d1 = dsel(doc.d || (it.gone && doc.ref ? doc.ref.d : ''), '日子'), t1 = tpick('時間', doc.t), d2 = dsel(doc.d2, '還車日子'), t2 = tpick('還車時間', doc.t2);
    const r1 = frow('cal', 'calendar', '日子', null, d1), r2 = frow('clock', 'calendar', '時間', null, ...t1.els);
    const c1 = frow('flag', 'teal', '取車', null, d1), c2 = frow('clock', 'teal', '取車時間', null, ...t1.els), c3 = frow('flag', 'teal', '還車', null, d2), c4 = frow('clock', 'teal', '還車時間', null, ...t2.els);
    const gone = it.gone ? infoRow('此預訂原本屬於行程中的一項，該項已刪除或不再需要預約。') : null;
    gWhen = fgrp('日子及時間', null, gone, r1, r2, c1, c2, c3, c4);
    WH = { set: car => { [r1, r2].forEach(x => { x.hidden = car; }); [c1, c2, c3, c4].forEach(x => { x.hidden = !car; }); if (car) { c1.lastChild.append(d1); c2.lastChild.append(...t1.els); } else { r1.lastChild.append(d1); r2.lastChild.append(...t1.els); } },
      val: car => Object.assign({ d: d1.value || null, t: t1.val() || null }, car ? { d2: d2.value || null, t2: t2.val() || null } : { d2: null, t2: null }) };
  }
  /* 預訂資料 */
  const no = h('input', { class: 'in bkno', value: doc.no || '', maxlength: 60, placeholder: '例如 SKF-48213', 'aria-label': '預訂編號', disabled: !ed });
  const url = h('input', { class: 'in bkurl', type: 'url', inputmode: 'url', value: doc.url || '', maxlength: 500, placeholder: 'https://…', 'aria-label': '連結', disabled: !ed });
  const openA = h('a', { class: 'btn sm', target: '_blank', rel: 'noopener noreferrer' }, ic('ext', 15), '開啟');
  const drawUrl = () => { const u = safeUrl(url.value); openA.hidden = !u; if (u) openA.href = u; };
  url.addEventListener('input', drawUrl); drawUrl();
  const ppl = T.people();
  const whoV = doc.who || (it.stop && it.stop.bkwho) || '';
  const who = h('select', { class: 'in', 'aria-label': '預約人', disabled: !ed }, h('option', { value: '' }, '未指定'),
    ppl.concat(whoV && !ppl.includes(whoV) ? [whoV] : []).map(p => h('option', { value: p, selected: p === whoV }, p)));
  const gInfo = fgrp('預訂資料', null, frow('hash', 'booking', '預訂編號', null, no), h('div', { class: 'frow bkurlrow' }, h('span', { class: 'fic c-booking', 'aria-hidden': 'true' }, ic('link', 19)),
    h('span', { class: 'flab' }, '連結'), h('span', { class: 'fctl' }, url, openA)), frow('user', 'gray', '預約人', null, who));
  /* 確認信 */
  const FB = bookFilesBox(it, ed, {
    before: () => { it.name = name.value.trim() || it.name || it.place || '未命名預訂'; it.type = type; it.sub = type === 'trans' ? sub : ''; },
    after: () => { if (it.status === 'bk' && status !== 'bk') { status = 'bk'; stSeg.set('bk'); } } });
  const gFiles = fgrp('確認信（相片或 PDF）', h('span', { class: 'fghr' }, 'PDF 最大 5 MB'), FB.el);
  /* 金額・記入預算: 已付 / 到場付 → one expense, linked both ways */
  const mm = bkMoney(it);
  const amt = h('input', { class: 'in bkamt', type: 'number', inputmode: 'decimal', min: '0', step: '0.01', value: mm ? mm.amt : doc.amt != null ? doc.amt : '', placeholder: '0', 'aria-label': '金額', disabled: !ed });
  const ccy = h('select', { class: 'in bkccy', 'aria-label': '貨幣', disabled: !ed }, ccyOptions(mm ? mm.ccy : doc.ccy || LS.get('tfr.lccy.' + T.id, tripLccy(m))));
  let pay = mm ? mm.pay : 'none';
  const paySeg = mseg([['paid', '已付'], ['later', '到場付'], ['none', '不記錄']], '付款', v => { pay = v; drawPay(); });
  paySeg.el.classList.add('bkpay');
  const payerV = mm ? it.ex.payer : doc.payer || T.me;
  const payer = h('select', { class: 'in', 'aria-label': '付款人', disabled: !ed }, ppl.concat(payerV && !ppl.includes(payerV) ? [payerV] : []).map(p => h('option', { value: p, selected: p === payerV }, p)));
  const payerRow = frow('user', 'gray', '付款人', null, payer);
  const strip = h('div', { class: 'row bkbud' });
  const drawPay = () => {
    paySeg.set(pay); payerRow.hidden = pay === 'none';
    const a = parseFloat(amt.value) || 0, c = ccy.value, r = c === cur ? 1 : FX.rate(fxGet(), c, cur);
    const approx = a > 0 && r && c !== cur ? '・約 ' + money(a * r, cur) : '';
    strip.hidden = false;
    if (pay === 'none') strip.replaceChildren(ic('wallet', 16), h('span', { class: 'grow' }, '不會記入預算'));
    else strip.replaceChildren(...[ic('wallet', 16), h('span', { class: 'grow' }, h('b', null, (it.ex ? '已記入預算・' : '儲存後記入預算・') + bkExpCat({ type, sub })), approx + '・全團平分' + (pay === 'later' ? '・到場才付款' : '')),
      it.ex ? h('a', { href: '#/t/' + T.id + '/budget', onclick: () => document.querySelectorAll('.modal-bg').forEach(x => x.remove()) }, '查看') : null].filter(Boolean));
  };
  amt.addEventListener('input', drawPay); ccy.addEventListener('change', drawPay);
  const gMoney = fgrp('金額・記入預算', null, frow('wallet', 'budget', '金額', null, ccy, amt), frow('checkc', 'green', '付款', null, paySeg.el), payerRow, strip);
  /* 備註 */
  const note = h('textarea', { class: 'in fnote', rows: 3, maxlength: 2000, placeholder: '例如集合地點、取消條款', 'aria-label': '備註', disabled: !ed }, doc.note || '');
  const gNote = fgrp('備註', null, h('div', { class: 'fpad' }, note));
  const drawType = () => {
    tBtns.forEach((b, j) => b.setAttribute('aria-pressed', TK[j] === type ? 'true' : 'false'));
    subSeg.el.hidden = type !== 'trans'; subSeg.set(sub);
    if (WH) WH.set(type === 'trans' && sub === 'car');
    drawPay();
  };
  drawType();
  const el = h('div', { class: 'itemsheet fsheet bksheet' },
    h('div', { class: 'fcol' }, h('div', { class: 'npn bknm' }, h('span', { class: 'nplab' }, '名稱'), name), gHead, gWhen, gInfo),
    h('div', { class: 'fcol' }, gFiles, gMoney, gNote));
  const err = h('p', { class: 'err small', role: 'alert' });
  el.lastChild.append(err);
  const save = () => {
    err.textContent = '';
    const nm = name.value.trim() || it.place || '';
    if (!nm) { err.textContent = '請輸入名稱。'; name.focus(); return false; }
    const u = url.value.trim();
    if (u && !safeUrl(u)) { err.textContent = '連結格式不正確（要以 https:// 開頭）。'; url.focus(); return false; }
    const a = parseFloat(amt.value), c = ccy.value;
    let rate = null;
    if (pay !== 'none') {
      if (!(a > 0)) { err.textContent = '請輸入金額，或把付款改為「不記錄」。'; amt.focus(); return false; }
      rate = c === cur ? 1 : it.ex && it.ex.ccy === c && Number(it.ex.rate) > 0 ? Number(it.ex.rate) : FX.rate(fxGet(), c, cur);
      if (!rate) { err.textContent = '未能取得 ' + c + ' 匯率（可能已離線），請上網後再試，或改用 ' + cur + ' 輸入。'; return false; }
      rate = Number(Number(rate).toPrecision(8));
    }
    const old = T.doc('book', it.id) || {};
    const nd = Object.assign(bkBase(it), old, { name: nm, type, sub: type === 'trans' ? sub : null, no: no.value.trim() || null, url: u ? safeUrl(u) : null,
      who: who.value || null, note: note.value.trim() || null, amt: a > 0 ? round2(a) : null, ccy: c, pay, payer: pay !== 'none' ? payer.value : null });
    if (!it.stop) nd.status = status;
    if (WH) Object.assign(nd, WH.val(type === 'trans' && sub === 'car'));
    if (it.ref && !it.gone) nd.ref = it.ref;
    /* the expense */
    const exNow = old.exp ? T.doc('exp', old.exp) : null;
    if (pay !== 'none') {
      const di = it.di != null ? it.di : nd.d ? days.findIndex(x => x.id === nd.d) : -1;
      const date = di >= 0 ? T.dayDate(di) : (exNow && exNow.date) || D.today();
      const e = { date, item: nm, payer: payer.value, amt: round2(a), ccy: c, rate, base: round2(round2(a) * rate), book: it.id, later: pay === 'later' };
      if (exNow) T.update('exp', old.exp, e);
      else { const eid = uid(); T.set('exp', eid, Object.assign({ cat: bkExpCat(nd), split: 'all', rcpt: null }, e)); nd.exp = eid; }
      LS.set('tfr.lccy.' + T.id, c);
    } else {
      if (exNow) { T.del('exp', old.exp); if (exNow.rcpt && exNow.rcpt.id) RCPT.del(exNow.rcpt.id); }
      nd.exp = null;
    }
    for (const k in nd) if (nd[k] == null || nd[k] === '') delete nd[k];
    if (UI.book) UI.book.panel = null;
    T.set('book', it.id, nd);
    if (it.stop && it.stopTag !== status) T.setStop(it.dayId, it.sid, { tag: status });
    toast('已儲存預訂');
  };
  const del = ed && (it.manual || it.gone) && T.doc('book', it.id) ? () => confirmBox('刪除預訂', '刪除「' + (it.name || '') + '」？確認信' + (it.ex ? '及記入預算的支出' : '') + '亦會一併刪除。', '刪除', () => {
    const cur = T.doc('book', it.id) || {};
    (cur.files || []).forEach(f => RCPT.del(f.id));
    if (cur.exp && T.doc('exp', cur.exp)) T.del('exp', cur.exp);
    if (UI.book) { UI.book.panel = null; UI.book.sel = ''; }
    T.del('book', it.id);
    toast('已刪除預訂');
    document.querySelectorAll('.modal-bg').forEach(x => { if (x.querySelector('.bksheet')) x.remove(); });
  }, true) : null;
  return { el, save, del, files: FB, name };
}
function bookSheet(it) {
  const F = bookForm(it);
  modal(['ticket', 'booking', it.doc || !it.manual ? '預訂' : '加入預訂'], F.el, T.canEdit ? sheetActs(F.del, F.save) : [{ label: '關閉' }], false, 'fwide bkmodal');
}
/* 加入預訂: pick what it is, then the form */
const BK_NEW = [['car', '租車', 'car', 'blue', 'trans'], ['flight', '航班', 'plane', 'blue', 'trans'], ['bus', '巴士／船', 'route', 'blue', 'trans'], ['stay', '住宿', 'bed', 'orange'],
  ['act', '活動', 'ticket', 'teal'], ['food', '餐廳', 'fork', 'rasp'], ['other', '其他', 'more', 'gray']];
function addBooking() {
  let close = () => { };
  const pick = x => { close(); bookSheet({ id: null, manual: true, name: '', type: x[4] || x[0], sub: x[4] ? x[0] : '', status: 'need', files: [] }); };
  close = modal(['plus', 'booking', '加入預訂'], h('div', { class: 'col', style: 'gap:10px' },
    h('p', { class: 'small muted' }, '行程中須預約的景點、住宿及航班已自動列出。這裏加入行程以外的預訂，例如租車。'),
    h('div', { class: 'bknew' }, BK_NEW.map(x => h('button', { type: 'button', class: 'chip catc bknewc', onclick: () => pick(x) }, tile(x[2], x[3], 30), h('span', null, x[1]))))), [{ label: '取消' }]);
}

/* ---------- 行程 cards: a 預訂 box (open card) and a paperclip count (collapsed card) ---------- */
const bkClip = it => it && it.files.length ? h('span', { class: 'tag c-booking bkclip', title: '確認信 ' + it.files.length + ' 個' }, ic('clip', 12), it.files.length, h('span', { class: 'sr' }, ' 個確認信')) : null;
function bkBox(it, ed) {
  const mm = bkMoney(it), u = safeUrl(it.url);
  const f1 = it.files[0];
  return h('div', { class: 'bkbox' },
    h('div', { class: 'row bkbh' }, ic('ticket', 16), h('b', null, '預訂'), bkStTag(it.status, 'w'), h('span', { class: 'grow' }), it.no ? h('span', { class: 'bkno2' }, it.no) : null,
      ed && it.stop && it.status !== 'bk' ? h('button', { type: 'button', class: 'btn sm okbtn', 'aria-label': '「' + it.place + '」已預約', onclick: () => T.setStop(it.dayId, it.sid, { tag: 'bk' }) }, ic('check', 15, 2.5), '已預約') : null),
    it.files.length || u || mm ? h('div', { class: 'row bkbb' },
      it.files.length ? h('button', { type: 'button', class: 'btn sm', onclick: () => it.files.length === 1 ? viewBookFile(it, f1) : bookSheet(it) }, ic('doc', 15), '確認信（' + it.files.length + '）') : null,
      u ? h('a', { class: 'btn sm', href: u, target: '_blank', rel: 'noopener noreferrer' }, ic('link', 15), '開啟連結') : null,
      mm ? h('span', { class: 'row bkamt2' }, ic('wallet', 15), money(mm.amt, mm.ccy, true) + '・' + (mm.pay === 'later' ? '到場付' : '已付')) : null) : null,
    h('button', { type: 'button', class: 'btn link sm bkmore', onclick: () => bookSheet(it) }, ed ? (it.doc ? '查看及修改預訂' : '加入預訂資料（編號、確認信、金額）') : '查看預訂', ic('chevr', 14)));
}

/* ---------- 預訂 page ---------- */
const BK_ORDER = ['stay', 'trans', 'act', 'food', 'other'];
PAGES.booking = page => {
  const st = UI.book = UI.book || { type: 'all', st: 'all', sort: 'day', sel: '', panel: null };
  const all = bookItems(), m = T.meta(), cur = m.cur || 'HKD', ed = T.canEdit, wide = !narrow();
  const nBk = all.filter(x => x.status === 'bk').length, nNeed = all.length - nBk;
  const inBud = all.reduce((a, x) => a + (x.ex ? baseOf(x.ex) : 0), 0), nFiles = all.reduce((a, x) => a + x.files.length, 0);
  /* summary */
  const stat = (v, k, cls) => h('div', { class: 'bkst1' + (cls ? ' ' + cls : '') }, h('b', { class: 'ell' }, v), h('span', { class: 'ell' }, k));
  const sep = () => h('span', { class: 'bksep', 'aria-hidden': 'true' });
  const sum = h('section', { class: 'card bksum', 'aria-label': '摘要' },
    h('span', { role: 'img', 'aria-label': '已預約 ' + nBk + ' / ' + all.length + ' 項' }, ring(all.length ? nBk / all.length : 0, '#2F7D4F', 54, h('span', null, nBk, h('small', null, '/' + all.length)), 6)),
    stat('已預約', '共 ' + all.length + ' 項', 'ok'), sep(), stat(nNeed, '未預約', 'bad'), sep(), stat(money(inBud, cur), '已記入預算', 'bud grow'),
    wide ? sep() : null, wide ? stat(nFiles, '確認信', 'bkc') : null);
  /* filters: type chips (with counts), status, sort */
  const cnt = { all: all.length }; BK_ORDER.forEach(k => { cnt[k] = all.filter(x => x.type === k).length; });
  if (st.type !== 'all' && !cnt[st.type]) st.type = 'all';
  const byType = all.filter(x => st.type === 'all' || x.type === st.type);
  const tN = { need: byType.filter(x => x.status !== 'bk').length, bk: byType.filter(x => x.status === 'bk').length };
  const chips = hscroll(h('div', { class: 'chips bkchips', role: 'group', 'aria-label': '類型' }, ['all'].concat(BK_ORDER.filter(k => cnt[k])).map(k => {
    const t = BTYPES[k];
    return h('button', { type: 'button', class: 'chip ftab', 'aria-pressed': st.type === k ? 'true' : 'false', 'aria-label': (t ? t[0] : '全部') + '（' + cnt[k] + ' 項）',
      onclick: () => { st.type = k; App.render(); } }, t ? h('span', { class: 'tagic c-' + t[2] }, ic(t[1], 16)) : null, t ? t[0] : '全部', h('span', { class: 'ccount', 'aria-hidden': 'true' }, cnt[k]));
  })), '類型');
  const sSeg = mseg([['all', '全部'], ['need', '未預約 ' + tN.need], ['bk', '已預約 ' + tN.bk]], '預約狀態', v => { st.st = v; App.render(); });
  sSeg.el.classList.add('bkseg', 'bkfilt'); sSeg.set(st.st);
  const sortB = h('button', { type: 'button', class: 'chip tog bksort', 'aria-label': '排列：' + (st.sort === 'day' ? '按日子' : '按類型') + '（按此切換）',
    onclick: () => { st.sort = st.sort === 'day' ? 'type' : 'day'; App.render(); } }, ic('sliders', 15), st.sort === 'day' ? '按日子' : '按類型');
  const rows = byType.filter(x => st.st === 'all' || (st.st === 'bk' ? x.status === 'bk' : x.status !== 'bk'));
  const filtered = st.type !== 'all' || st.st !== 'all';
  const fnote = filtered ? h('div', { class: 'row bkfnote' }, ic('sliders', 15), h('span', { class: 'grow' }, [st.type !== 'all' ? BTYPES[st.type][0] : '', st.st !== 'all' ? (st.st === 'bk' ? '已預約' : '未預約') : ''].filter(Boolean).join('・') + '：' + rows.length + ' 項'),
    h('button', { type: 'button', class: 'btn sm', onclick: () => { st.type = 'all'; st.st = 'all'; App.render(); } }, '清除篩選')) : null;
  /* list */
  if (wide && (!st.sel || !all.some(x => x.id === st.sel))) st.sel = rows[0] ? rows[0].id : '';
  const open = it => { if (wide) { st.sel = it.id; App.render(); } else bookSheet(it); };
  const row = it => {
    const mm = bkMoney(it), u = safeUrl(it.url), sel = wide && st.sel === it.id;
    const meta = [it.files.length ? h('span', { class: 'row bkmi' }, ic('clip', 13), it.files.length, h('span', { class: 'sr' }, ' 個確認信')) : null,
      u ? h('a', { class: 'row bkmi lnk', href: u, target: '_blank', rel: 'noopener noreferrer', 'aria-label': '開啟「' + it.name + '」連結' }, ic('link', 13), '連結') : null,
      mm ? h('span', { class: 'row bkmi amt' }, ic('wallet', 13), money(mm.amt, mm.ccy, true), h('span', { class: mm.pay === 'later' ? 'later' : 'paid' }, '・' + (mm.pay === 'later' ? '到場付' : '已付'))) : null,
      ed && !it.files.length ? h('button', { type: 'button', class: 'btn link bkaddf' + (it.status !== 'bk' ? ' need' : ''), onclick: () => pickFiles(fs => addBookFiles(it, fs)) }, it.status !== 'bk' ? '按此加入確認信' : '加入確認信') : null].filter(Boolean);
    return h('li', { class: 'bkrow' + (sel ? ' sel' : '') },
      h('button', { type: 'button', class: 'bkmain', 'aria-current': sel ? 'true' : null, onclick: () => open(it) },
        tile(bkIcon(it), bkCol(it), 38, (BTYPES[it.type] || BTYPES.other)[0]),
        h('span', { class: 'bkx' }, h('span', { class: 'row bkt' }, h('b', { class: 'ell' }, it.name), it.gone ? h('span', { class: 'tag c-gray' }, '不在行程') : null, bkStTag(it.status)),
          it.when ? h('span', { class: 'ell bkw' }, it.when) : null)),
      meta.length ? h('div', { class: 'row bkm' }, meta) : null);
  };
  const list = h('div', { class: 'col bklist' });
  if (!all.length) list.append(h('div', { class: 'card empty' }, h('p', null, '未有預訂。'), h('p', { class: 'small muted' }, '在行程把景點設為「需要預約」、設定住宿或機場後，會自動列在這裏；亦可按「加入」加入租車等預訂。')));
  else if (!rows.length) list.append(h('p', { class: 'empty' }, '沒有符合的預訂。'));
  else {
    const groups = [];
    if (st.sort === 'day') {
      const byDay = new Map();
      rows.slice().sort((a, b) => (a.di == null ? 999 : a.di) - (b.di == null ? 999 : b.di) || a.t - b.t || String(a.name).localeCompare(String(b.name)))
        .forEach(x => { const k = x.di == null ? 'x' : x.di; if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(x); });
      byDay.forEach((xs, k) => groups.push([k === 'x' ? h('div', { class: 'row bkdh' }, tile('cal', 'gray', 22), h('b', null, '未定日子'))
        : h('div', { class: 'row bkdh' }, dayBadge(k, 22), h('b', null, bkDay(k)), h('span', null, bkDate(k))), xs]));
    } else BK_ORDER.forEach(k => { const xs = rows.filter(x => x.type === k).sort((a, b) => (a.di == null ? 999 : a.di) - (b.di == null ? 999 : b.di) || a.t - b.t);
      if (xs.length) groups.push([h('div', { class: 'row bkdh' }, tile(BTYPES[k][1], BTYPES[k][2], 22), h('b', null, BTYPES[k][0]), h('span', null, xs.length + ' 項')), xs]); });
    groups.forEach(([hd, xs]) => list.append(h('section', { class: 'bkgrp' }, hd, h('ul', { class: 'bkul' }, xs.map(row)))));
  }
  const addBtn = ed ? h('button', { type: 'button', class: 'btn pri big addbk', onclick: addBooking }, ic('plus', 19), h('span', null, '加入', h('span', { class: 'dsk' }, '預訂'))) : null;
  add(page, [
    pageHead('預訂', '行程中須預約的景點、住宿及航班會自動列出；亦可加入行程以外的預訂（例如租車）。每項可存預訂編號、連結、確認信（相片或 PDF），金額可記入預算。', addBtn),
    readOnlyNote(), sum]);
  const left = h('div', { class: 'col bkleft' }, all.length ? chips : null, all.length ? h('div', { class: 'row bkfrow' }, h('div', { class: 'grow' }, sSeg.el), sortB) : null, fnote, list);
  if (!wide) { page.append(left); return; }
  /* desktop: the chosen booking on the right (kept while it is being edited; files and money redraw) */
  const it = all.find(x => x.id === st.sel);
  let panel = null;
  if (it) {
    if (st.panel && st.panel.id === it.id && st.panel.el) { panel = st.panel.el; st.panel.F.files.draw(); }
    else {
      const F = bookForm(it);
      panel = h('section', { class: 'bkpanel', 'aria-label': '預訂：' + it.name },
        h('div', { class: 'row bkph' }, tile(bkIcon(it), bkCol(it), 34), h('b', { class: 'grow ell' }, it.name),
          F.del ? h('button', { type: 'button', class: 'btn danger icon', 'aria-label': '刪除', title: '刪除', onclick: F.del }, ic('trash', 18)) : null,
          ed ? h('button', { type: 'button', class: 'btn pri fsave', onclick: () => { F.save(); } }, ic('check', 18), '儲存') : null), F.el);
      st.panel = { id: it.id, el: panel, F };
    }
  } else st.panel = null;
  page.append(h('div', { class: 'bkgrid' }, left, panel || h('div', { class: 'card empty bkpanel' }, '選擇左邊一項預訂查看詳情。')));
};

window.TFR = { T, App, MB, FX, D, LS, MY, rpc, routeSig, dayPoints, OFF, RCPT, mergeDoc };
})();
