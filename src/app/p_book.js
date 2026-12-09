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
