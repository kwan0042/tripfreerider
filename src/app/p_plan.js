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
