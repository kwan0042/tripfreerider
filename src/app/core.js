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
