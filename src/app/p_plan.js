'use strict';
{ // block scope: helpers below stay private to this file (all p_*.js share one IIFE)
/* Trip planning pages: overview (#/t/<id>/overview), itinerary (.../itinerary/<n>), calendar, map.
   Pages are re-run from scratch after every data change; UI state lives in UI.<page>. */

/* ---------- shared helpers ---------- */
const TAGS = { need: ['須預約', 'need'], bk: ['已預約', 'bk'], opt: ['可選', 'opt'] };
const tagEl = t => TAGS[t] ? h('span', { class: 'tag ' + TAGS[t][1] }, TAGS[t][0]) : null;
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

/* Timeline of day i: start -> stops -> stay, with drive legs and clock times.
   Legs: points = dayPoints(days, i) = [start?] + [stops with coords] + [stay?]; route.legs[k] joins points k and k+1,
   so a leg is attached to every point with coords except the first one, counting only points with coords. */
function dayPlan(days, i) {
  const d = days[i] || {}, start = dayStart(days, i), pts = dayPoints(days, i), sig = routeSig(pts);
  const r = d.route || null, fresh = !!(r && r.sig === sig && !r.err), legs = fresh ? (r.legs || []) : [];
  const seq = [];
  if (start) seq.push({ type: 'start', p: start });
  (d.stops || []).forEach((s, k) => seq.push({ type: 'stop', p: s, k }));
  if (d.stay && d.stay.name) seq.push({ type: 'stay', p: d.stay });
  let n = -1, t = toMin(d.start || '09:00');
  const t0 = t;
  for (const x of seq) {
    if (hasXY(x.p)) { if (n >= 0 && legs[n]) x.leg = legs[n]; n++; }
    if (x.type === 'start') { x.arr = t; continue; }
    if (x.leg) t += +x.leg[1] || 0;
    x.arr = t;
    if (x.type === 'stop') t += +x.p.dur || 0;
  }
  return {
    seq, start, end: t, t0, pts, sig, fresh, err: r && r.sig === sig && r.err,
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
  /* countdown */
  let cd;
  const toGo = D.valid(m.start) ? D.diff(today, m.start) : null;
  if (toGo == null) cd = h('div', { class: 'v' }, '未定');
  else if (toGo > 0) cd = h('div', { class: 'v' }, toGo.toLocaleString('en-US') + ' ', h('small', null, '天'));
  else if (D.diff(today, m.end || m.start) >= 0) cd = h('div', { class: 'v' }, '旅程進行中');
  else cd = h('div', { class: 'v' }, '已完成');
  /* todos */
  const mine = myTodos().concat(T.bookings()), done = mine.filter(t => t.done).length;
  /* budget */
  const cur = m.cur || 'HKD', spent = T.all('exp').filter(e => !e.hidden && (e.split || 'all') === 'all').reduce((a, e) => a + (+e.base || 0), 0);
  const total = +(m.budget && m.budget.total) || 0;
  const km = tripKm(days);
  const stats = h('div', { class: 'ov-stats' },
    h('div', { class: 'card stat' }, h('div', { class: 'k' }, toGo > 0 ? '距離出發' : '旅程狀態'), cd,
      D.valid(m.start) ? h('div', { class: 's' }, D.range(m.start, m.end)) : null),
    h('div', { class: 'card stat' }, h('div', { class: 'k' }, '總車程'), h('div', { class: 'v' }, '約 ' + Math.round(km).toLocaleString('en-US') + ' ', h('small', null, '公里')),
      h('div', { class: 's' }, days.length + ' 天・' + days.reduce((a, d) => a + (d.stops || []).length, 0) + ' 個景點')),
    h('a', { class: 'card stat', href: '#/t/' + id + '/checklist' }, h('div', { class: 'k' }, '待辦完成'), h('div', { class: 'v' }, done + ' / ' + mine.length),
      h('div', { class: 'prog', style: 'margin-top:4px' }, h('i', { style: 'width:' + (mine.length ? Math.round(done / mine.length * 100) : 0) + '%' }))),
    h('a', { class: 'card stat', href: '#/t/' + id + '/budget' }, h('div', { class: 'k' }, '預算已用'), h('div', { class: 'v' }, money(spent, cur)),
      h('div', { class: 's' }, total ? '預算 ' + money(total, cur) + '・每人 ' + money(total / nP, cur) : '未設定預算・每人約 ' + money(spent / nP, cur))));

  /* whole-trip static map (one image) */
  const mapBox = h('a', { class: 'card pad0 ov-map', href: '#/t/' + id + '/map', 'aria-label': '在地圖中查看全程路線' });
  if (days.some(d => (d.route && d.route.poly) || (d.stops || []).some(hasXY))) {
    MB.token().then(tok => {
      const u = tok && MB.overviewUrl(tok, days, 960, 360);
      if (u) mapBox.prepend(h('img', { class: 'mapimg', src: u, alt: '全程路線圖', loading: 'lazy', width: 960, height: 360 }));
      else mapBox.prepend(h('p', { class: 'empty' }, '未能載入地圖。'));
    });
  } else mapBox.append(h('p', { class: 'empty' }, '加入景點後會在這裏顯示全程路線圖。'));
  mapBox.append(h('div', { class: 'row between small cap' }, h('span', null, '全程路線・約 ' + kmTxt(km)), h('span', { class: 'lnk' }, '開啟地圖')));

  /* needs attention: open todos + stops that still need booking */
  const need = mine.filter(t => !t.done).map(t => t.book ? { kind: 'b', text: t.text, due: t.due, href: '#/t/' + id + '/itinerary/' + (t.day + 1), book: 1 }
    : { kind: t.scope === 'p' ? 'p' : 'g', text: t.text, due: t.due || '', href: '#/t/' + id + '/checklist' });
  need.sort((a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : (a.due || '9999') > (b.due || '9999') ? 1 : 0);
  const dueTxt = x => x.book ? '尚未預約' : x.due ? (x.due < today ? '已過期・' : '') + D.md(x.due) + '前' : '未設期限';
  const todoCard = h('section', { class: 'card col ov-need' },
    h('div', { class: 'row between' }, h('h2', null, '需要處理'), h('a', { class: 'small', href: '#/t/' + id + '/checklist' }, '全部待辦')),
    need.length ? h('ul', { class: 'list' }, need.slice(0, 6).map(x => h('li', null,
      h('span', { class: 'pill ' + (x.kind === 'p' ? 'p' : 'g') }, x.kind === 'p' ? '個人' : x.kind === 'b' ? '預約' : '全團'),
      h('a', { class: 'grow plain', href: x.href }, x.text),
      h('span', { class: 'small muted nowrap' + (x.due && x.due < today && !x.book ? ' err' : '') }, dueTxt(x)))))
      : h('p', { class: 'empty' }, mine.length ? '所有待辦已完成。' : '未有待辦事項。'));

  /* member progress (personal todos; others' items arrive redacted with done flag only) */
  const all = T.all('todo');
  const prog = h('div', { class: 'card' }, h('h2', null, '成員進度'),
    h('div', { class: 'col', style: 'gap:2px;margin-top:6px' }, ppl.map(n => {
      const its = all.filter(t => t.scope === 'p' && t.owner === n), dn = its.filter(t => t.done).length;
      return h('div', { class: 'row mp' }, avatar(n, 24), h('span', { class: 'ell', style: 'width:64px' }, n),
        h('span', { class: 'prog grow' }, h('i', { style: 'width:' + (its.length ? Math.round(dn / its.length * 100) : 0) + '%;background:' + colorOf(n) })),
        h('span', { class: 'small muted nowrap', style: 'min-width:64px;text-align:right' }, its.length ? '個人 ' + dn + '/' + its.length : '未有項目'));
    })));
  const weather = h('div', { class: 'card' }, h('h2', null, '天氣'),
    h('p', { class: 'small muted', style: 'margin-top:4px' }, (m.dest ? m.dest + '的' : '') + '天氣預報一般只涵蓋未來約 10 天，請於出發前一星期左右查看當地氣象部門的預報，再決定衣物及行程安排。'));

  /* day overview */
  const dayGrid = h('div', { class: 'ov-days' }, days.length ? days.map((d, i) => {
    const pl = dayPlan(days, i);
    return h('a', { class: 'card ov-day', href: '#/t/' + id + '/itinerary/' + (i + 1) },
      h('span', { class: 'dn' }, '第 ' + (i + 1) + ' 天・' + D.short(T.dayDate(i))),
      h('b', null, d.title || '未命名'),
      h('span', { class: 'tiny muted' }, [pl.km ? kmTxt(pl.km) : '', pl.nStops + ' 個景點', d.stay && d.stay.name ? d.stay.name : ''].filter(Boolean).join('・')));
  }) : h('p', { class: 'empty' }, '未有行程日子。', T.canEdit ? h('a', { href: '#/t/' + id + '/itinerary' }, '前往行程新增') : null));

  add(page, [
    pageHead('總覽', (m.name || '旅程') + (D.valid(m.start) ? '・' + D.range(m.start, m.end) : ''),
      h('button', { type: 'button', class: 'btn noprint', onclick: () => window.print() }, '匯出 PDF'),
      h('button', { type: 'button', class: 'btn pri noprint', onclick: () => shareModal(T.id) }, '邀請同行者')),
    stats,
    h('div', { class: 'split' },
      h('div', { class: 'main' }, todoCard, mapBox),
      h('div', { class: 'aside' }, prog, weather)),
    h('section', { class: 'col' },
      h('div', { class: 'row between' }, h('h2', null, '每日概覽'), h('a', { class: 'small', href: '#/t/' + id + '/itinerary' }, '查看完整行程')),
      dayGrid),
    feedCard(days)
  ]);
};

/* latest activity across all collections */
function feedCard(days) {
  const rows = [];
  for (const k in T.docs) {
    const x = T.docs[k]; if (!x || !x.d || !x.u) continue;
    const c = k.slice(0, k.indexOf('/')), i = k.slice(c.length + 1), d = x.d;
    let what = '';
    if (c === 'day') { const n = days.findIndex(y => y.id === i); what = '更新了第 ' + (n + 1) + ' 天' + (d.title ? '「' + d.title + '」' : ''); }
    else if (c === 'meta') what = '更新了旅程資料';
    else if (c === 'todo') what = d.hidden ? '更新了個人待辦' : (d.done ? '完成了待辦：' : '更新了待辦：') + (d.text || '');
    else if (c === 'pack') what = d.hidden ? '更新了個人行李' : (d.done ? '收拾了行李：' : '更新了行李：') + (d.name || '');
    else if (c === 'exp') what = d.hidden ? '更新了個人支出' : '記錄了支出：' + (d.item || '') + (d.amt ? ' ' + money(d.amt, d.ccy || T.meta().cur) : '');
    else if (c === 'info') what = '更新了資訊：' + (d.title || '');
    else continue;
    rows.push({ who: x.b || '成員', what, u: x.u });
  }
  rows.sort((a, b) => a.u < b.u ? 1 : a.u > b.u ? -1 : 0);
  return h('section', { class: 'card' }, h('h2', null, '最近動態'),
    rows.length ? h('ul', { class: 'list feed' }, rows.slice(0, 8).map(r => h('li', null,
      avatar(r.who, 20), h('b', null, r.who), h('span', { class: 'grow' }, r.what), h('span', { class: 'muted tiny nowrap' }, agoIso(r.u)))))
      : h('p', { class: 'empty' }, '暫時未有動態。'));
}

/* ---------- itinerary ---------- */
const CAR = 'M5 16l1.5-5h11L19 16M5 16h14v3H5zM7.5 19v1.5M16.5 19v1.5';
const BED = 'M3 20V9l9-5 9 5v11M3 20h18M9 20v-6h6v6';
const legTxt = l => l ? kmTxt(l[0]) + '・' + dur(l[1]) : '';
const MAPW = 640, MAPH = 400;            // fixed static map size => stable, cacheable URL

PAGES.itinerary = (page, args) => {
  const st = UI.itin = UI.itin || { day: 0 };
  const days = T.days(), id = T.id, ed = T.canEdit;
  if (args && args[0] && /^\d+$/.test(args[0])) st.day = +args[0] - 1;
  st.day = clamp(st.day || 0, 0, Math.max(0, days.length - 1));
  const i = st.day, d = days[i];
  page.append(pageHead('行程', '點選日子查看當日安排；車程按實際道路計算' + (ed ? '。按 ✎ 可修改個別項目。' : '。'),
    h('a', { class: 'btn noprint', href: '#/t/' + id + '/calendar' }, '日曆檢視'),
    h('button', { type: 'button', class: 'btn noprint', onclick: () => window.print() }, '列印')));
  if (!ed) page.append(readOnlyNote());
  if (!days.length) {
    page.append(h('div', { class: 'card empty' }, h('p', null, '未有行程日子。'),
      ed ? h('button', { type: 'button', class: 'btn pri', style: 'margin-top:10px', onclick: () => addDay() }, '＋ 新增第一天') : null));
    return;
  }
  /* day tabs */
  page.append(h('div', { class: 'daytabs noprint', role: 'tablist', 'aria-label': '選擇日子' },
    days.map((x, k) => h('a', { class: 'daytab', role: 'tab', href: '#/t/' + id + '/itinerary/' + (k + 1), 'aria-selected': k === i ? 'true' : 'false', title: x.title || '' },
      h('span', null, '第 ' + (k + 1) + ' 天'), h('b', null, D.short(T.dayDate(k))))),
    ed ? h('button', { type: 'button', class: 'daytab add', onclick: () => addDay(), title: '在最後加入一天' }, h('span', null, '新增'), h('b', null, '＋')) : null));

  const pl = dayPlan(days, i), date = T.dayDate(i);
  const routed = Promise.resolve(MB.ensureRoute(i)).catch(() => { });
  const upd = o => T.update('day', d.id, o);
  const stops = d.stops || [];
  const setStops = arr => upd({ stops: arr });
  const pen = (label, fn) => ed ? penBtn(label, fn) : null;

  /* header of the day: every editable value has its own pen button */
  const head = h('div', { class: 'row between top wrap dayhead' },
    h('div', { class: 'grow' },
      h('div', { class: 'dn' }, '第 ' + (i + 1) + ' 天・' + D.md(date) + D.wd(date)),
      h('div', { class: 'row', style: 'gap:2px' }, h('h2', { class: 'daytitle' + (d.title ? '' : ' muted') }, d.title || '未命名'),
        pen('修改當日標題', () => editText('當日標題', d.title, '例如「黃金圈」', 80, v => upd({ title: v }))))),
    h('div', { class: 'daystats' },
      h('span', { class: 'row', style: 'gap:2px' }, '出發 ', h('b', null, hm(pl.t0)),
        pen('修改出發時間', () => timeSheet('第 ' + (i + 1) + ' 天出發時間', d.start || '09:00', v => upd({ start: v })))),
      h('span', null, '完結 ', h('b', null, hm(pl.end))),
      h('span', null, '車程 ', h('b', null, pl.fresh ? dur(pl.min) : '—')),
      h('span', null, '距離 ', h('b', null, pl.fresh ? kmTxt(pl.km) : '—'))));
  const warn = pl.stale ? h('p', { class: 'note' }, ed ? '路線計算中…（景點有變，正在按實際道路重新計算車程）' : '路線尚未更新，車程會在可編輯的成員開啟此頁後重新計算。')
    : pl.err ? h('p', { class: 'note' }, '未能按道路計算這一天的路線，請檢查景點位置。') : null;
  const editNote = () => editText('當日備註', d.note, '例如集合時間、注意事項', 1000, v => upd({ note: v }), true);
  const note = d.note ? h('div', { class: 'row top', style: 'gap:2px' }, h('p', { class: 'daynote grow' }, d.note), pen('修改當日備註', editNote))
    : ed ? h('button', { type: 'button', class: 'btn link sm noprint', style: 'align-self:flex-start', onclick: editNote }, '＋ 加入當日備註') : null;

  /* timeline */
  const legRow = x => x.leg ? h('div', { class: 'leg' }, icon(CAR, 14), '駕駛 ' + legTxt(x.leg)) : null;
  const tl = h('ol', { class: 'tl' });
  for (const x of pl.seq) {
    if (x.type === 'start') {
      tl.append(h('li', { class: 'tl-start' }, h('div', { class: 'tm' }, h('b', null, hm(x.arr))), h('span', { class: 'dot s', 'aria-hidden': 'true' }),
        h('div', { class: 'grow' }, h('div', { class: 'small muted' }, i === 0 || d.from ? '出發地點' : '由前一晚住宿出發'), h('b', null, x.p.name || '出發地點')),
        pen('修改出發地點', () => placeSheet(i, 'from'))));
      continue;
    }
    if (x.type === 'stay') continue;
    const s = x.p, k = x.k;
    tl.append(h('li', null, legRow(x),
      h('div', { class: 'stop' + (s.done ? ' isdone' : '') },
        h('div', { class: 'tm' }, h('b', null, hm(x.arr)), h('div', { class: 'tiny muted' }, s.dur ? dur(s.dur) : '')),
        h('span', { class: 'dot ' + (s.tag || ''), 'aria-hidden': 'true' }, k + 1),
        h('div', { class: 'grow' },
          h('div', { class: 'row wrap', style: 'gap:6px' }, h('b', { class: 'sname' }, s.name), tagEl(s.tag),
            hasXY(s) ? null : h('span', { class: 'tag opt', title: '沒有座標，不計算車程' }, '未定位')),
          s.note ? h('div', { class: 'small muted' }, s.note) : null),
        h('label', { class: 'done small muted' }, h('input', { type: 'checkbox', checked: !!s.done, disabled: !ed, onchange: e => setStops(stops.map(y => y.id === s.id ? Object.assign({}, y, { done: e.target.checked }) : y)) }), '已去'),
        pen('修改「' + s.name + '」', () => editStop(i, s.id)))));
  }
  if (!stops.length) tl.append(h('li', { class: 'empty small' }, ed ? '這一天未有景點。' : '這一天未有景點。'));
  const addBtn = ed ? h('button', { type: 'button', class: 'btn addstop noprint', onclick: () => placeSheet(i, 'stop') }, '＋ 加入景點') : null;
  const stayX = pl.seq.find(x => x.type === 'stay');
  const stayRow = h('div', { class: 'stayrow' }, icon(BED, 18),
    h('div', { class: 'grow' }, h('div', { class: 'tiny' }, (i === days.length - 1 ? '終點' : '住宿') + (stayX && stayX.leg ? '・駕駛 ' + legTxt(stayX.leg) : '')),
      h('b', null, d.stay && d.stay.name ? d.stay.name : '未設定住宿'),
      d.stay && d.stay.name && !hasXY(d.stay) ? h('span', { class: 'tiny' }, '（未定位）') : null),
    stayX ? h('span', { class: 'small' }, '約 ' + hm(stayX.arr) + ' 抵達') : null,
    pen(i === days.length - 1 ? '修改終點' : '修改住宿', () => placeSheet(i, 'stay')));

  const totals = h('p', { class: 'small muted totals' }, '駕駛 ' + (pl.fresh ? kmTxt(pl.km) + '・' + dur(pl.min) : '—') + '，景點 ' + stops.length + ' 個，預計結束 ' + hm(pl.end));
  const main = h('section', { class: 'card col daycard' }, head, warn, note, tl, addBtn, stayRow, totals, ed ? dayOps(days, i) : null);

  /* aside: static map + todos of the day */
  const mapA = h('a', { class: 'card pad0 daymap', href: '#/t/' + id + '/map', onclick: () => { UI.map = UI.map || {}; UI.map.day = i; } });
  /* wait for a pending route recalculation: if it updates the day the page re-renders and this element is dropped,
     so only one image (with the final route) is requested */
  routed.then(() => mapA.isConnected ? MB.token() : null).then(tok => {
    if (!mapA.isConnected) return;
    const u = tok && MB.staticUrl(tok, d, dayStart(days, i), MAPW, MAPH);
    if (u) mapA.prepend(h('img', { class: 'mapimg', src: u, alt: '第 ' + (i + 1) + ' 天路線圖', loading: 'lazy', width: MAPW, height: MAPH }));
    else mapA.prepend(h('div', { class: 'mapph' }, '加入有位置的景點後會顯示路線圖'));
  });
  mapA.append(h('div', { class: 'row between small cap' }, h('span', null, '在地圖中查看當日路線'), h('span', { class: 'lnk' }, '開啟')));
  const dts = myTodos().filter(t => t.due === date);
  const todoBox = h('div', { class: 'card col', style: 'gap:6px' }, h('h3', null, '當日待辦'),
    dts.length ? dts.map(t => h('label', { class: 'row top' }, h('input', { type: 'checkbox', checked: !!t.done, disabled: !ed, onchange: e => T.update('todo', t.id, { done: e.target.checked }) }),
      h('span', { class: 'grow' + (t.done ? ' done-text' : '') }, t.text), h('span', { class: 'pill ' + (t.scope === 'p' ? 'p' : 'g') }, t.scope === 'p' ? '個人' : '全團')))
      : h('p', { class: 'small muted' }, '沒有以這一天為期限的待辦。'),
    h('a', { class: 'small', href: '#/t/' + id + '/checklist' }, '於待辦清單新增'));
  const need = stops.filter(s => s.tag === 'need');
  page.append(h('div', { class: 'split' }, h('div', { class: 'main' }, main), h('aside', { class: 'aside' }, mapA, todoBox,
    need.length ? h('div', { class: 'card warn col', style: 'gap:6px' }, h('h3', null, '須預約'),
      need.map(s => h('label', { class: 'row top small' }, h('input', { type: 'checkbox', disabled: !ed, 'aria-label': '已預約 ' + s.name,
        onchange: () => setStops(stops.map(y => y.id === s.id ? Object.assign({}, y, { tag: 'bk' }) : y)) }), h('span', { class: 'grow' }, s.name))),
      h('p', { class: 'tiny muted' }, '已自動列入待辦清單；剔選即改為「已預約」。')) : null)));
  /* phones: floating add button above the bottom tabs */
  if (ed) page.append(h('button', { type: 'button', class: 'fab noprint', 'aria-label': '加入景點', title: '加入景點', onclick: () => placeSheet(i, 'stop') }, '＋'));
};

/* one stop: name, stay length, tag, note, position (also to another day), delete */
function editStop(i, sid) {
  const days = T.days(), d = days[i]; if (!d) return;
  const stops = d.stops || [], k = stops.findIndex(y => y.id === sid), s = stops[k]; if (!s) return;
  const nm = h('input', { class: 'in', value: s.name || '', maxlength: 80 });
  let du = clamp(Math.round(+s.dur || 0), 0, 1440), tag = s.tag || '';
  const QUICK = [30, 60, 90, 120, 180];
  const duV = h('b', { class: 'stepv', 'aria-live': 'polite' });
  const qb = QUICK.map(v => h('button', { type: 'button', class: 'chip', onclick: () => { du = v; drawDu(); } }, dur(v)));
  const drawDu = () => { duV.textContent = dur(du); qb.forEach((b, j) => { b.classList.toggle('on', QUICK[j] === du); b.setAttribute('aria-pressed', QUICK[j] === du ? 'true' : 'false'); }); };
  const TG = [['', '一般'], ['need', '須預約'], ['bk', '已預約'], ['opt', '可選']];
  const tb = TG.map(([v, l]) => h('button', { type: 'button', class: 'chip', onclick: () => { tag = v; drawTag(); } }, l));
  const drawTag = () => tb.forEach((b, j) => { b.classList.toggle('on', TG[j][0] === tag); b.setAttribute('aria-pressed', TG[j][0] === tag ? 'true' : 'false'); });
  drawDu(); drawTag();
  const no = h('textarea', { class: 'in', rows: 3, maxlength: 500 }, s.note || '');
  const pos = h('select', { class: 'in' }, stops.map((y, j) => h('option', { value: j, selected: j === k }, '第 ' + (j + 1) + ' 站')));
  const dsel = h('select', { class: 'in', onchange: () => { pos.disabled = +dsel.value !== i; } },
    days.map((x, j) => h('option', { value: j, selected: j === i }, '第 ' + (j + 1) + ' 天・' + D.short(T.dayDate(j)))));
  const step = n => h('button', { type: 'button', class: 'btn icon', 'aria-label': (n < 0 ? '減少' : '增加') + ' 15 分鐘', onclick: () => { du = clamp(du + n, 0, 1440); drawDu(); } }, n < 0 ? '−' : '＋');
  modal('編輯景點', h('div', { class: 'col' },
    field('名稱', nm),
    h('div', { class: 'f' }, h('span', null, '停留時間'), h('div', { class: 'row stepper' }, step(-15), duV, step(15)), h('div', { class: 'chips' }, qb)),
    h('div', { class: 'f' }, h('span', null, '標籤'), h('div', { class: 'chips' }, tb)),
    field('備註', no),
    h('div', { class: 'row top' }, field('日子', dsel), field('次序', pos)),
    hasXY(s) ? h('p', { class: 'tiny muted' }, '位置：' + (+s.lat).toFixed(4) + ', ' + (+s.lon).toFixed(4)) : h('p', { class: 'tiny muted' }, '此景點未有位置，不會計入車程。')),
  [{ label: '刪除', cls: 'danger', fn: () => confirmBox('刪除景點', '確定刪除「' + s.name + '」？', '刪除', () => {
    const cur = T.doc('day', d.id); if (cur) T.update('day', d.id, { stops: (cur.stops || []).filter(y => y.id !== sid) });
  }, true) },
  { label: '取消' }, { label: '儲存', cls: 'pri', fn: () => {
    if (!nm.value.trim()) { nm.focus(); return false; }
    const cur = T.doc('day', d.id); if (!cur) return;
    const list = (cur.stops || []).slice(), at = list.findIndex(y => y.id === sid); if (at < 0) return;
    const ns = Object.assign({}, list[at], { name: nm.value.trim(), dur: du, tag, note: no.value.trim() });
    list.splice(at, 1);
    const to = +dsel.value, td = T.days()[to];
    if (to === i || !td) { list.splice(clamp(+pos.value, 0, list.length), 0, ns); T.update('day', d.id, { stops: list }); return; }
    T.update('day', d.id, { stops: list });
    T.update('day', td.id, { stops: (td.stops || []).concat([ns]) });
    toast('已移至第 ' + (to + 1) + ' 天');
  } }]);
}

/* place search sheet (Mapbox Search Box, only on submit) for: stop / stay / from */
function placeSheet(i, mode) {
  const d = T.days()[i]; if (!d) return;
  const TT = { stop: '加入景點', stay: i === T.days().length - 1 ? '設定終點' : '設定住宿', from: '設定出發地點' };
  const q = h('input', { class: 'in grow', type: 'search', placeholder: mode === 'stop' ? '搜尋地點，例如 Gullfoss' : '搜尋酒店或地點名稱', 'aria-label': '搜尋地點', enterkeyhint: 'search' });
  const btn = h('button', { type: 'submit', class: 'btn pri' }, '搜尋');
  const out = h('div', { class: 'col', style: 'gap:4px' });
  let busy = false, close = () => { };
  const put = p => {
    const cur = T.doc('day', d.id); if (!cur) return;
    const loc = hasXY(p) ? Object.assign({ lon: p.lon, lat: p.lat }, p.nav ? { nav: p.nav } : {}) : {};
    if (mode === 'stop') T.update('day', d.id, { stops: (cur.stops || []).concat([Object.assign({ id: uid(), name: p.name, dur: 60, tag: '', note: '', done: false }, loc)]) });
    else T.update('day', d.id, { [mode]: Object.assign({ name: p.name }, loc) });
    toast(mode === 'stop' ? '已加入「' + p.name + '」' : '已更新');
    close();
  };
  const go = async e => {
    e.preventDefault();
    const v = q.value.trim(); if (!v || busy) return;
    busy = true; btn.disabled = true; btn.textContent = '搜尋中…';
    let res = [], err = '';
    try { res = await MB.search(v, dayNear(T.days(), i)); } catch (x) { err = '搜尋失敗，請檢查網絡連線。'; }
    busy = false; btn.disabled = false; btn.textContent = '搜尋';
    out.textContent = '';
    if (err) out.append(h('p', { class: 'err small' }, err));
    else if (!res.length) out.append(h('p', { class: 'small muted' }, '找不到地點，可改用其他關鍵字。'));
    else out.append(h('ul', { class: 'list results' }, res.map(r => h('li', null,
      h('div', { class: 'grow' }, h('b', null, r.name), h('div', { class: 'tiny muted ell' }, r.addr || r.kind || '')),
      h('button', { type: 'button', class: 'btn sm pri', onclick: () => put(r) }, mode === 'stop' ? '加入' : '選用')))));
  };
  const acts = [{ label: '關閉' }];
  if (mode !== 'stop' && d[mode]) acts.unshift({ label: mode === 'from' ? '移除（改為由前一晚住宿出發）' : '移除', cls: 'danger', fn: () => { T.update('day', d.id, { [mode]: null }); } });
  close = modal(TT[mode] + '・第 ' + (i + 1) + ' 天', h('div', { class: 'col addbox' },
    d[mode] && d[mode].name ? h('p', { class: 'small muted' }, '目前：' + d[mode].name) : null,
    h('form', { class: 'row', onsubmit: go }, q, btn), out,
    h('button', { type: 'button', class: 'btn link sm', style: 'align-self:flex-start', onclick: () => { const v = q.value.trim(); if (!v) { q.focus(); toast('請先輸入名稱'); return; } put({ name: v }); } }, mode === 'stop' ? '只以名稱加入（不定位）' : '只以名稱設定（不定位）'),
    h('p', { class: 'tiny muted' }, '搜尋只在按下「搜尋」時進行。未定位的地點不會計算車程。')), acts, true);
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
  const { days, byDate } = calData(st.f);
  const today = D.today();
  const chk = (k, label) => h('label', { class: 'calf' }, h('input', { type: 'checkbox', checked: !!st.f[k], onchange: e => { st.f[k] = e.target.checked; App.render(); } }), label);
  add(page, [
    pageHead('日曆', '每日行程與待辦期限集中顯示，可切換為時間軸。',
      seg([['month', '月曆'], ['line', '時間軸']], st.view, v => { st.view = v; App.render(); }, '檢視方式'),
      h('button', { type: 'button', class: 'btn', onclick: () => exportIcs(st.f) }, '匯出日曆 (.ics)')),
    h('div', { class: 'row wrap calbar small' }, h('span', { class: 'muted' }, '顯示：'), chk('t', '行程'), chk('g', '全團待辦'), chk('p', '我的個人待辦'),
      h('span', { class: 'grow' }),
      h('span', { class: 'lg' }, h('i', { class: 'ci t' }), '行程'), h('span', { class: 'lg' }, h('i', { class: 'ci g' }), '全團待辦'), h('span', { class: 'lg' }, h('i', { class: 'ci p' }), '個人待辦'))
  ]);
  const todoChip = t => h('a', { class: 'ci ' + (t.scope === 'p' ? 'p' : 'g') + (t.done ? ' isdone' : ''), href: '#/t/' + id + '/checklist', title: (t.scope === 'p' ? '個人・' : '全團・') + t.text }, t.text);
  if (st.view === 'month') {
    const [y, mo] = st.ym.split('-').map(Number);
    const first = st.ym + '-01', startW = (D.p(first).getUTCDay() + 6) % 7;
    const dim = D.diff(first, D.add(D.s(new Date(Date.UTC(y, mo, 1))), 0));
    const weeks = Math.ceil((startW + dim) / 7);
    const shift = n => { const x = new Date(Date.UTC(y, mo - 1 + n, 1)); st.ym = D.s(x).slice(0, 7); App.render(); };
    const grid = h('div', { class: 'calgrid' }, WK.map(w => h('div', { class: 'wk' }, w)));
    for (let c = 0; c < weeks * 7; c++) {
      const k = D.add(first, c - startW), inM = k.slice(0, 7) === st.ym, x = byDate[k];
      const cell = h('div', { class: 'cell' + (inM ? '' : ' out') + (k === today ? ' today' : '') + (x && x.day >= 0 ? ' trip' : '') },
        h('div', { class: 'num' }, +k.slice(8)));
      if (x) {
        if (x.day >= 0) cell.append(h('a', { class: 'ci t', href: '#/t/' + id + '/itinerary/' + (x.day + 1), title: days[x.day].title || '' }, '第' + (x.day + 1) + '天 ' + (days[x.day].title || '')));
        x.todos.forEach(t => cell.append(todoChip(t)));
      }
      grid.append(cell);
    }
    const jump = D.valid(m.start) && st.ym !== m.start.slice(0, 7) ? h('button', { type: 'button', class: 'btn sm', onclick: () => { st.ym = m.start.slice(0, 7); App.render(); } }, '回到出發月份') : null;
    page.append(h('section', { class: 'card pad0 calm' },
      h('div', { class: 'row between calhead' },
        h('button', { type: 'button', class: 'btn icon', 'aria-label': '上一個月', onclick: () => shift(-1) }, '‹'),
        h('div', { class: 'row' }, h('h2', null, y + '年' + mo + '月'), jump),
        h('button', { type: 'button', class: 'btn icon', 'aria-label': '下一個月', onclick: () => shift(1) }, '›')),
      h('div', { class: 'calscroll' }, grid)));
  } else {
    const keys = Object.keys(byDate).sort();
    const sec = h('section', { class: 'card calline' });
    if (!keys.length) sec.append(h('p', { class: 'empty' }, '沒有可顯示的項目。'));
    for (const k of keys) {
      const x = byDate[k], items = [];
      if (x.day >= 0) {
        const d = days[x.day], pl = dayPlan(days, x.day);
        items.push(h('div', { class: 'it' }, h('span', { class: 'tm' }, ''), h('a', { class: 'b', href: '#/t/' + id + '/itinerary/' + (x.day + 1) }, d.title || '第 ' + (x.day + 1) + ' 天')));
        for (const s of pl.seq) {
          if (s.type === 'start') { if (s.p.name) items.push(h('div', { class: 'it' }, h('span', { class: 'tm' }, hm(s.arr)), h('span', { class: 'muted' }, '由 ' + s.p.name + ' 出發'))); continue; }
          items.push(h('div', { class: 'it' }, h('span', { class: 'tm' }, hm(s.arr)), h('span', null, s.type === 'stay' ? '入住 ' + s.p.name : s.p.name, s.type === 'stop' ? tagEl(s.p.tag) : null)));
        }
      }
      x.todos.forEach(t => items.push(h('div', { class: 'it' }, h('span', { class: 'tm' }, '期限'),
        h('a', { class: 'tpill ' + (t.scope === 'p' ? 'p' : 'g') + (t.done ? ' isdone' : ''), href: '#/t/' + id + '/checklist' }, (t.scope === 'p' ? '個人・' : '全團・') + t.text))));
      const sub = x.day >= 0 ? '第 ' + (x.day + 1) + ' 天・週' + WD[D.p(k).getUTCDay()]
        : (D.valid(m.start) && k < m.start ? '出發前' : '旅程後') + '・週' + WD[D.p(k).getUTCDay()];
      sec.append(h('div', { class: 'grp' + (k < today ? ' past' : '') }, h('div', { class: 'gd' }, h('b', null, D.md(k)), h('div', { class: 'tiny muted' }, sub)), h('div', { class: 'gi' }, items)));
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
const MCOL = { stop: '#1D6FB0', need: '#B42318', opt: '#6E7A83', stay: '#B4530A', from: '#1A1F23', srch: '#6B4FA0' };
function mapFeatures(S) {
  const days = T.days(), lines = [], pts = [];
  const on = i => S.day < 0 || S.day === i ? 1 : 0;
  days.forEach((d, i) => {
    const poly = d.route && d.route.poly;
    if (poly) lines.push({ type: 'Feature', properties: { d: i, sel: on(i) }, geometry: { type: 'LineString', coordinates: MB.decode(poly) } });
    if (d.from && hasXY(d.from)) pts.push({ type: 'Feature', properties: { d: i, sel: on(i), kind: 'from', lab: '起', name: d.from.name || '出發地點', nav: d.from.nav || '', col: MCOL.from }, geometry: { type: 'Point', coordinates: [+d.from.lon, +d.from.lat] } });
    (d.stops || []).forEach((s, k) => {
      if (hasXY(s)) pts.push({ type: 'Feature', properties: { d: i, k, sel: on(i), kind: 'stop', lab: String(k + 1), name: s.name, nav: s.nav || '', tag: s.tag || '', col: MCOL[s.tag] || MCOL.stop }, geometry: { type: 'Point', coordinates: [+s.lon, +s.lat] } });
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
    h('div', { class: 'tiny muted' }, p.kind === 'srch' ? '搜尋結果' : '第 ' + (p.d + 1) + ' 天・' + (p.kind === 'stay' ? '住宿' : p.kind === 'from' ? '出發地點' : '第 ' + (+p.k + 1) + ' 站' + (TAGS[p.tag] ? '・' + TAGS[p.tag][0] : ''))),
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
      map.addLayer({ id: 'tfr-line-dim', type: 'line', source: 'tfr-lines', filter: ['==', ['get', 'sel'], 0], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1D6FB0', 'line-width': 2.5, 'line-opacity': .3 } });
      map.addLayer({ id: 'tfr-line', type: 'line', source: 'tfr-lines', filter: ['==', ['get', 'sel'], 1], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1D6FB0', 'line-width': 4.5, 'line-opacity': .9 } });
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
  const tog = (k, l) => h('label', { class: 'calf' }, h('input', { type: 'checkbox', checked: !!S.show[k], onchange: e => { S.show[k] = e.target.checked; mapUpdate(); } }), l);
  const pick = i => { S.day = i; App.render(); };
  add(page, [
    pageHead('地圖', '選擇日子以突出當日路線；路線及車程由 Mapbox 按實際道路計算。', h('div', { class: 'row small', style: 'gap:12px' }, tog('stop', '景點'), tog('stay', '住宿'))),
    h('div', { class: 'daytabs chips', role: 'tablist', 'aria-label': '選擇日子' },
      h('button', { type: 'button', class: 'chip', role: 'tab', 'aria-selected': S.day < 0 ? 'true' : 'false', onclick: () => pick(-1) }, '全部'),
      days.map((d, i) => h('button', { type: 'button', class: 'chip', role: 'tab', 'aria-selected': S.day === i ? 'true' : 'false', title: d.title || '', onclick: () => pick(i) }, '第 ' + (i + 1) + ' 天')))
  ]);
  const box = h('section', { class: 'card pad0 mapsec' }, S.el);
  if (S.err) box.append(h('div', { class: 'maperr' }, h('b', null, '未能載入互動地圖'),
    h('p', { class: 'small' }, '可能處於離線狀態或網絡受限制（' + S.err + '）。行程頁的每日路線圖仍可使用。'),
    h('button', { type: 'button', class: 'btn sm', onclick: () => { S.err = ''; App.render(); } }, '重試')));
  /* side panel */
  const panel = h('div', { class: 'card' });
  if (S.day < 0) {
    add(panel, [h('h2', null, '全程'), h('p', { class: 'small muted' }, days.length + ' 天・約 ' + kmTxt(tripKm(days))),
      h('ol', { class: 'list mlist' }, days.map((d, i) => h('li', null, h('span', { class: 'dot' }, i + 1),
        h('button', { type: 'button', class: 'plainbtn grow', onclick: () => pick(i) }, h('span', { class: 'ell', style: 'display:block' }, d.title || '未命名'),
          h('span', { class: 'tiny muted' }, D.md(T.dayDate(i)) + ((d.route && d.route.km) ? '・' + kmTxt(d.route.km) : '') + '・' + (d.stops || []).length + ' 個景點')))))]);
  } else {
    const d = days[S.day], pl = dayPlan(days, S.day);
    const row = (p, num, cls, kind, props) => h('li', null, h('span', { class: 'dot ' + cls }, num),
      h('button', { type: 'button', class: 'plainbtn grow', disabled: !hasXY(p), onclick: () => mapFly(p, props) }, h('span', { class: 'ell', style: 'display:block' }, p.name), h('span', { class: 'tiny muted' }, kind)),
      hasXY(p) ? h('a', { class: 'small', href: MB.navUrl(p), target: '_blank', rel: 'noopener' }, '導航') : h('span', { class: 'tiny muted' }, '未定位'));
    const items = [];
    for (const x of pl.seq) {
      if (x.type === 'start') items.push(row(x.p, '起', 'from', (d.from ? '出發地點' : '前一晚住宿') + '・' + hm(x.arr), { d: S.day, kind: 'from', name: x.p.name, nav: x.p.nav }));
      else if (x.type === 'stay') items.push(row(x.p, '宿', 'stay', '住宿・約 ' + hm(x.arr) + ' 抵達', { d: S.day, kind: 'stay', name: x.p.name, nav: x.p.nav }));
      else items.push(row(x.p, x.k + 1, x.p.tag || '', hm(x.arr) + (x.p.dur ? '・停留 ' + dur(x.p.dur) : '') + (TAGS[x.p.tag] ? '・' + TAGS[x.p.tag][0] : ''), { d: S.day, k: x.k, kind: 'stop', tag: x.p.tag || '', name: x.p.name, nav: x.p.nav }));
    }
    add(panel, [h('div', { class: 'row between' }, h('h2', null, '第 ' + (S.day + 1) + ' 天・' + (d.title || '未命名')), h('a', { class: 'small', href: '#/t/' + id + '/itinerary/' + (S.day + 1) }, '行程')),
      h('p', { class: 'small muted' }, D.md(T.dayDate(S.day)) + D.wd(T.dayDate(S.day)) + (pl.fresh ? '・' + kmTxt(pl.km) + '・' + dur(pl.min) : '')),
      items.length ? h('ol', { class: 'list mlist' }, items) : h('p', { class: 'empty' }, '這一天未有地點。')]);
  }
  /* search & add */
  const q = h('input', { class: 'in grow', type: 'search', value: S.q, placeholder: '例如 Hvítserkur、油站、超市', 'aria-label': '搜尋地點', oninput: e => { S.q = e.target.value; } });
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
  const sbox = h('div', { class: 'card col', style: 'gap:6px' }, h('h2', null, '搜尋並加入地點'),
    h('form', { class: 'row', onsubmit: go }, q, h('button', { type: 'submit', class: 'btn', disabled: S.busy }, S.busy ? '搜尋中…' : '搜尋')),
    S.serr ? h('p', { class: 'err small' }, S.serr) : null,
    S.res ? (S.res.length ? [
      ed && days.length ? h('label', { class: 'row small' }, '加入到', h('select', { class: 'in sm', onchange: e => { S.addDay = +e.target.value; } }, days.map((d, i) => h('option', { value: i, selected: i === +S.addDay }, '第 ' + (i + 1) + ' 天' + (d.title ? '・' + d.title : ''))))) : null,
      h('ul', { class: 'list results' }, S.res.map(r => h('li', null,
        h('button', { type: 'button', class: 'plainbtn grow', onclick: () => mapFly(r, { kind: 'srch', name: r.name, nav: r.nav }) }, h('b', { class: 'ell', style: 'display:block' }, r.name), h('span', { class: 'tiny muted ell', style: 'display:block' }, r.addr || r.kind || '')),
        ed && days.length ? h('button', { type: 'button', class: 'btn sm pri', onclick: () => addTo(r) }, '加入') : null))),
      h('button', { type: 'button', class: 'btn link sm', style: 'align-self:flex-start', onclick: () => { S.res = null; App.render(); } }, '清除結果')
    ] : h('p', { class: 'small muted' }, '找不到地點，可改用其他關鍵字。')) : h('p', { class: 'small muted' }, ed ? '搜尋結果可直接加入任何一天的行程。' : '搜尋結果會在地圖上以紫色顯示。'));
  const legend = h('div', { class: 'row wrap small legend' },
    [['stop', '景點'], ['need', '須預約'], ['opt', '可選'], ['stay', '住宿'], ['from', '出發地點']].map(([k, l]) => h('span', { class: 'row', style: 'gap:5px' }, h('i', { class: 'lgdot', style: 'background:' + MCOL[k] }), l)));
  page.append(h('div', { class: 'split mapsplit' }, h('div', { class: 'main' }, box), h('aside', { class: 'aside' }, panel, sbox, legend)));
  if (S.map) { requestAnimationFrame(() => { S.map.resize(); mapUpdate(); }); }
  else if (!S.err) mapInit();
};
}
