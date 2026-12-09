// 離線使用 + merging test. Run: NODE_PATH=$(npm root -g) node tests/offline.js
// Two members on a temporary trip (deleted at the end): 甲 downloads the trip, edits offline while 乙 edits online,
// then 甲 reconnects -> three-way merge, 同步完成 report, 改用我的, and a receipt photo taken offline is uploaded.
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const SB = 'https://gxpprixomvlkwqqlbuiu.supabase.co/rest/v1/rpc/', KEY = 'sb_publishable_mCKiEiIk7m_cEN1QMNGPcA_DGthWRj2';
const rpc = async (fn, a) => { const r = await fetch(SB + fn, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(a) }); const t = await r.text(); if (!r.ok) throw new Error(fn + ' ' + t); return t ? JSON.parse(t) : null; };
const NAME = '離線自動測試 ' + Date.now().toString(36), PASS = 'x-' + Math.random().toString(36).slice(2);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tfr-')); execFileSync('python3', [path.join(ROOT, 'tools/build.py'), dir]);
  const srv = spawn('node', [path.join(ROOT, 'tests/serve.js'), dir, '8796'], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 800));
  const c = await rpc('tfr_create', { p_pass: PASS, p_name: '陳大文', p_pin: '4821', p_meta: { name: NAME, dest: '冰島', country: 'IS', lccy: 'ISK', start: '2027-07-01', end: '2027-07-02', cur: 'HKD', people: [] } });
  const trip = c.trip, tokA = c.token;
  const W = (coll, id, data) => rpc('tfr_write', { p_token: tokA, p_coll: coll, p_id: id, p_data: data, p_mode: 'set' });
  const errs = [];
  try {
    await rpc('tfr_member_add', { p_token: tokA, p_name: '陳太', p_pin: '5555', p_role: 'edit' });
    const g = await rpc('tfr_gate', { p_trip: trip, p_pass: PASS });
    const lb = await rpc('tfr_pin_login', { p_gate: g.gate, p_name: '陳太', p_pin: '5555' });
    const tokB = lb.token;
    await W('day', 'd01', { title: 'Reykjavík', start: '10:00', stops: [
      { id: 'a1', name: 'Blue Lagoon', dur: 180, tag: 'need', note: '帶拖鞋', must: '浸溫泉' },
      { id: 'a2', name: 'Hallgrímskirkja', dur: 60 },
      { id: 'a3', name: '下午茶', kind: 'meal', dur: 60, note: '' }] });
    await W('todo', 't1', { text: '網上 check-in', scope: 'g', who: '', due: '', done: false });
    await W('exp', 'e1', { date: '2027-07-01', item: '午餐', cat: '飲食', payer: '陳大文', amt: 100, ccy: 'HKD', rate: 1, base: 100, split: 'all' });
    const b = await chromium.launch();
    const mk = async (tok, name, w) => {
      const ctx = await b.newContext({ viewport: { width: w, height: 844 }, hasTouch: w < 800 });
      await ctx.route(/api\.mapbox\.com|frankfurter/, r => r.fulfill({ status: 404, body: '' }));
      const p = await ctx.newPage();
      p.on('pageerror', e => errs.push(name + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/mapbox|Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(m.text())) errs.push(name + ' ' + m.text()); });
      await p.goto('http://localhost:8796/');
      await p.evaluate(([id, s]) => { localStorage.setItem('tfr.s.' + id, JSON.stringify(s)); localStorage.setItem('tfr.swipeHint', '1'); }, [trip, { token: tok, name, role: 'edit', owner: '陳大文' }]);
      await p.goto('http://localhost:8796/#/t/' + trip + '/itinerary/1'); await p.waitForTimeout(1800);
      return { ctx, p };
    };
    const { ctx: cA, p: A } = await mk(tokA, '陳大文', 390);
    const { p: B } = await mk(tokB, '陳太', 1280);
    ok((await A.locator('#topsync.dl').innerText()).includes('離線'), 'phone header: blue 「離線」 button (not downloaded yet)');
    await A.click('#topsync');
    ok(await A.locator('.modal .offgo').count() === 1, '離線使用 sheet with 下載此旅程');
    await A.click('.modal .offgo'); await A.waitForTimeout(1500);
    ok(await A.locator('.modal .offok').count() === 1 && await A.evaluate(() => !!TFR.OFF.st()), 'download done: 已可離線使用');
    await A.click('.modal .mclose'); 
    ok(await A.locator('#topsync.ready .tbadge').count() === 1, 'header shows the green cloud with ✓');
    /* 甲 offline: edits Blue Lagoon (note + dur), 下午茶 must, adds a stop, ticks the todo */
    await cA.setOffline(true);
    await A.evaluate(() => {
      const T = TFR.T, d = T.doc('day', 'd01');
      T.update('day', 'd01', { stops: d.stops.map(s => s.id === 'a1' ? Object.assign({}, s, { note: '帶拖鞋及毛巾', dur: 210 }) : s.id === 'a3' ? Object.assign({}, s, { must: '試冰島熱狗' }) : s).concat([{ id: 'a4', name: 'Harpa', dur: 45 }]) });
      T.update('todo', 't1', { done: true });
    });
    await A.waitForTimeout(800);
    ok((await A.locator('#topsync.off').innerText()).includes('離線・2'), 'offline: amber 「離線・2」 at the top');
    ok(await A.locator('#offban:not([hidden])').count() === 1, 'offline banner shown');
    ok(await A.locator('li.it-item[data-sid="a1"] .tag.pend').count() === 1 && await A.locator('li.it-item[data-sid="a2"] .tag.pend').count() === 0, 'changed cards show 未上載, others do not');
    /* 乙 online meanwhile: same field (Blue Lagoon dur), other stop (下午茶 note), todo text, moves Hallgrímskirkja first */
    await B.waitForTimeout(300);
    await B.evaluate(() => {
      const T = TFR.T, d = T.doc('day', 'd01');
      const st = d.stops.map(s => s.id === 'a1' ? Object.assign({}, s, { dur: 150 }) : s.id === 'a3' ? Object.assign({}, s, { note: '太累可改回酒店' }) : s);
      T.update('day', 'd01', { stops: [st[1], st[0], st[2]] });
      T.update('todo', 't1', { text: '網上 check-in（兩人）' });
    });
    await B.waitForTimeout(2000);
    /* 甲 back online */
    await cA.setOffline(false);
    await A.evaluate(() => window.dispatchEvent(new Event('online')));
    await A.waitForSelector('.modal[aria-label="同步完成"]', { timeout: 15000 }).catch(() => { });
    ok(await A.locator('.modal[aria-label="同步完成"]').count() === 1, '同步完成 sheet appears');
    const rep = await A.locator('.modal[aria-label="同步完成"]').innerText();
    ok(/已上載你的改動/.test(rep) && /陳太/.test(rep) && /已自動合併/.test(rep) && /同一欄同時被改（1 項）/.test(rep), 'report: uploaded, received from 陳太, merged, 1 same-field clash');
    const srvDocs = async () => { const y = await rpc('tfr_sync', { p_token: tokB, p_since: 0 }); const m = {}; for (const x of y.docs) m[x.c + '/' + x.i] = x.d; return m; };
    let S = await srvDocs();
    const st = S['day/d01'].stops, by = id => st.find(s => s.id === id);
    ok(by('a1').note === '帶拖鞋及毛巾' && by('a1').dur === 150, 'Blue Lagoon: 甲 note kept, 停留時間 = 陳太 (the later change)');
    ok(by('a3').must === '試冰島熱狗' && by('a3').note === '太累可改回酒店', '下午茶: 甲 必做 and 陳太 備註 both kept');
    ok(st.map(s => s.id).join() === 'a2,a1,a3,a4', 'order: 陳太 move kept, 甲 new stop Harpa kept at the end (' + st.map(s => s.id).join() + ')');
    ok(S['todo/t1'].done === true && S['todo/t1'].text === '網上 check-in（兩人）', 'todo: 甲 tick + 陳太 text both kept');
    await A.click('.modal .confrow button:has-text("改用我的")'); await A.waitForTimeout(2000);
    S = await srvDocs();
    ok(S['day/d01'].stops.find(s => s.id === 'a1').dur === 210, '改用我的 puts back 甲 value (3 小時 30 分)');
    await A.click('.modal button:has-text("知道了")');
    await B.evaluate(() => TFR.T.sync()); await B.waitForTimeout(1500);
    ok(await B.evaluate(() => TFR.T.doc('day', 'd01').stops.find(s => s.id === 'a1').dur) === 210, '陳太 sees the result');
    /* a receipt photo taken offline goes up when back online */
    await cA.setOffline(true);
    await A.evaluate(async () => {
      const cv = document.createElement('canvas'); cv.width = 40; cv.height = 30; cv.getContext('2d').fillRect(0, 0, 40, 30);
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.8));
      const rc = await TFR.RCPT.putLocal({ blob, url: URL.createObjectURL(blob), thumb: cv.toDataURL('image/jpeg', 0.5), w: 40, h: 30 });
      TFR.T.update('exp', 'e1', { rcpt: rc });
    });
    await A.waitForTimeout(500);
    ok(/^L/.test(await A.evaluate(() => TFR.T.doc('exp', 'e1').rcpt.id)), 'offline photo kept on the device with a local id');
    await A.evaluate(() => { TFR.T.offAt = Date.now() - 120000; });   // pretend this offline spell lasted 2 minutes
    await cA.setOffline(false); await A.evaluate(() => window.dispatchEvent(new Event('online'))); await A.waitForTimeout(4000);
    const rep2 = await A.locator('.modal[aria-label="同步完成"]').innerText().catch(() => '');
    ok(/已重新上線並同步/.test(rep2) && /已上載你的改動/.test(rep2) && !/同一欄同時被改/.test(rep2), 'after a long offline spell: 同步完成 lists the upload, no clash');
    S = await srvDocs();
    const rid = S['exp/e1'].rcpt && S['exp/e1'].rcpt.id;
    ok(rid && !/^L/.test(rid), 'back online: photo uploaded first, expense points to it');
    const f = rid ? await rpc('tfr_file_get', { p_token: tokB, p_id: rid }).catch(() => null) : null;
    ok(f && f.b64 && f.b64.length > 100, '陳太 can open the uploaded photo');
    if (await A.locator('.modal[aria-label="同步完成"]').count()) await A.click('.modal button:has-text("知道了")');
    /* a short network blip with no clash: no sheet, the edit just goes up */
    await cA.setOffline(true);
    await A.evaluate(() => TFR.T.update('todo', 't1', { due: '2027-06-30' })); await A.waitForTimeout(600);
    ok(await A.locator('#topsync.off').count() === 1, 'short blip: header shows offline');
    await cA.setOffline(false); await A.evaluate(() => window.dispatchEvent(new Event('online'))); await A.waitForTimeout(3000);
    S = await srvDocs();
    ok(S['todo/t1'].due === '2027-06-30' && await A.locator('.modal').count() === 0 && await A.locator('#topsync.off').count() === 0,
      'short blip: the edit is uploaded, no 同步完成 sheet, header back to normal');
    /* offline sheet when downloaded; 更多 page line; desktop sidebar */
    await A.goto('http://localhost:8796/#/t/' + trip + '/more'); await A.waitForTimeout(800);
    ok(await A.locator('#syncst2.ready').count() === 1, '更多 page: 已可離線使用 line');
    await A.goto('http://localhost:8796/#/t/' + trip + '/map'); await A.waitForTimeout(600);
    await cA.setOffline(true);
    await A.goto('http://localhost:8796/#/t/' + trip + '/budget').catch(() => { }); await A.waitForTimeout(600);
    await cA.setOffline(false);
    ok(await B.locator('#syncst').count() === 1, 'desktop: sidebar status button');
    await B.click('#syncst'); await B.waitForTimeout(300);
    await b.close();
  } catch (e) { console.log('ERR', e.stack); fails++; }
  finally {
    await rpc('tfr_delete', { p_token: tokA, p_confirm: NAME }).then(() => console.log('deleted', NAME)).catch(e => console.log('DELETE FAILED', e.message));
    srv.kill(); fs.rmSync(dir, { recursive: true, force: true });
    console.log('errors:', errs.length ? errs.join(' | ') : 'none'); if (errs.length) { console.log('FAIL browser errors'); fails++; }
    console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
    process.exit(fails ? 1 : 0);
  }
})();
