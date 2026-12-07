// End-to-end check against the live Supabase project, two people at once.
// Usage: TRIP_PASS=xxxx node tests/e2e.js   (needs playwright; uses HTTPS_PROXY if set)
// Restores plan/current and deletes everything it created.
const { chromium } = require('playwright');
const path = require('path');
const PASS = process.env.TRIP_PASS;
if (!PASS) { console.error('set TRIP_PASS'); process.exit(2) }
const PAGE = 'file://' + path.resolve(__dirname, '..', 'index.html');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1 };
const until = async (fn, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true } catch (e) {} await new Promise(r => setTimeout(r, 250)) } return false };

(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch(proxy ? { proxy: { server: proxy } } : {});
  const open = async (vp) => {
    const ctx = await b.newContext({ viewport: vp || { width: 1280, height: 900 }, ignoreHTTPSErrors: true });
    const p = await ctx.newPage(); p.errs = [];
    p.on('pageerror', e => p.errs.push(e.message));
    p.on('dialog', d => d.accept());
    await p.goto(PAGE + '#day-2'); await p.waitForTimeout(600); return p;
  };
  const login = async (p, name, pass) => { await p.fill('#tfr-gate input[name=n]', name); await p.fill('#tfr-gate input[name=p]', pass); await p.click('#tfr-gate button') };
  const rpc = (p, fn, args) => p.evaluate(async ([fn, args]) => {
    const r = await fetch('https://gxpprixomvlkwqqlbuiu.supabase.co/rest/v1/rpc/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: 'sb_publishable_mCKiEiIk7m_cEN1QMNGPcA_DGthWRj2' }, body: JSON.stringify(args) });
    return r.json();
  }, [fn, args]);

  const A = await open();
  ok(await A.isVisible('#tfr-gate'), '1 password gate shown on first visit');
  await login(A, '測試A', 'wrong-' + PASS);
  ok(await until(async () => (await A.textContent('#tfr-gate .e')).includes('密碼唔啱')), '2 wrong password refused');
  await login(A, '測試A', PASS);
  ok(await until(async () => !(await A.isVisible('#tfr-gate'))), '3 right password opens the page');
  ok(await until(async () => (await A.textContent('#svst')).includes('已儲存')), '4 saved itinerary loads from Supabase: ' + await A.textContent('#svst'));
  const tok = await A.evaluate(() => JSON.parse(localStorage.getItem('tfr-sess')).token);
  const orig = (await rpc(A, 'trip_sync', { p_token: tok, p_since: 0 })).docs.find(d => d.c === 'plan' && d.i === 'current');

  const B = await open({ width: 390, height: 844 });
  await login(B, '測試B', PASS);
  ok(await until(async () => (await B.textContent('#svst')).includes('已儲存')), '5 second person (phone) logs in');
  ok((await B.textContent('#tfr-me')).includes('測試B'), '5b name pill shows who is logged in');

  // to-do tick
  const first = await A.$eval('.tdw[data-tk="p:selj"] [data-tt]', e => e.dataset.tt);
  await A.click(`.tdw[data-tk="p:selj"] label:has([data-tt="${first}"])`);
  ok(await until(() => B.$eval(`[data-tt="${first}"]`, e => e.checked)), '6 B sees A tick a to-do');
  // custom to-do with author
  await B.click('.tdw[data-tk="p:selj"] .tad'); await B.fill('.tdw[data-tk="p:selj"] .taf input', 'E2E 帶雨褸'); await B.press('.tdw[data-tk="p:selj"] .taf input', 'Enter');
  ok(await until(async () => (await A.$$eval('.tdw[data-tk="p:selj"] li.cu', L => L.map(l => l.innerText).join('|'))).includes('E2E 帶雨褸')), '7 A sees B add a to-do');
  ok(await until(async () => (await A.$$eval('.tdw[data-tk="p:selj"] li.cu .who', L => L.map(l => l.textContent).join('|'))).includes('測試B')), '7b author name shown');

  // info board
  await A.click('.tab[data-d="10"]'); await B.click('.tab[data-d="10"]');
  await B.fill('#ift', 'E2E 租車確認'); await B.fill('#ifb', 'ABC123'); await B.click('#infa button.pri');
  ok(await until(async () => (await A.textContent('#infl')).includes('E2E 租車確認')), '8 A sees B note');
  const iid = await A.$eval('#infl article', e => e.dataset.iid);
  await A.click(`[data-ipin="${iid}"]`);
  ok(await until(async () => (await B.textContent('#infl')).includes('置頂')), '9 pin (partial update) reaches B');

  // itinerary save
  await A.click('.tab[data-d="2"]'); await B.click('.tab[data-d="2"]');
  if ((await A.getAttribute('#mode', 'aria-pressed')) !== 'true') await A.click('#mode'); await A.click('[data-dur="15"][data-k="1-0"]'); await A.click('#save');
  ok(await until(async () => (await A.textContent('#svst')).includes('測試A') || (await A.textContent('#svst')).includes('你')), '10 A saved: ' + await A.textContent('#svst'));
  ok(await until(async () => (await B.textContent('#toast')).includes('行程有更新')), '11 B gets the new itinerary automatically');
  ok(await until(async () => (await B.textContent('#svst')).includes('測試A')), '11b B status names who saved: ' + await B.textContent('#svst'));

  // reload keeps the session
  await B.reload(); await B.waitForTimeout(800);
  ok(!(await B.isVisible('#tfr-gate')) && await until(async () => (await B.textContent('#svst')).includes('已儲存')), '12 reload keeps login');

  // clean up
  await rpc(A, 'trip_write', { p_token: tok, p_coll: 'plan', p_id: 'current', p_data: orig.d, p_mode: 'set' });
  const all = (await rpc(A, 'trip_sync', { p_token: tok, p_since: 0 })).docs.filter(d => d.c !== 'plan');
  for (const d of all) await rpc(A, 'trip_write', { p_token: tok, p_coll: d.c, p_id: d.i, p_data: null, p_mode: 'delete' });
  const left = (await rpc(A, 'trip_sync', { p_token: tok, p_since: 0 })).docs.map(d => d.c + '/' + d.i);
  ok(left.join() === 'plan/suggest,plan/current' || left.sort().join() === 'plan/current,plan/suggest', '13 cleaned up: ' + left.join());
  for (const p of [A, B]) if (p.errs.length) { console.log('page errors', p.errs); process.exitCode = 1 }
  await b.close();
})();
