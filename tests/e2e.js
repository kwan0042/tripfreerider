// End-to-end test against the LIVE Supabase project, using throwaway trips only (never iceland-2027).
// Builds the site into a temp folder, serves it with the vercel.json headers (CSP!), and drives Chromium.
// Run: node tests/e2e.js        (needs: python3, playwright with chromium)
// Mapbox usage per run: 1 GL map load, a few static images, 0 directions/search calls.
const { chromium } = require('playwright');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const ROOT = path.join(__dirname, '..');
const SB = 'https://gxpprixomvlkwqqlbuiu.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable_mCKiEiIk7m_cEN1QMNGPcA_DGthWRj2';
const PORT = 8790, BASE = 'http://localhost:' + PORT + '/';
const PASS = 'e2e-' + Math.random().toString(36).slice(2, 10);
const NAME = 'E2E 自動測試 ' + Date.now().toString(36);
const FX = { amount: 1, base: 'EUR', date: '2026-12-07', rates: { HKD: 8.4, CAD: 1.5, ISK: 145, USD: 1.08, JPY: 160 } };

let fails = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
async function rpc(fn, args) {
  const r = await fetch(SB + fn, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const t = await r.text(); const j = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error(fn + ': ' + (j && j.message));
  return j;
}
function seedDays() {   // first three real Iceland days from the committed seed file (public places only)
  const sql = fs.readFileSync(path.join(ROOT, 'supabase', 'seed_iceland.sql'), 'utf8');
  const out = {};
  for (const m of sql.matchAll(/values \('iceland-2027', 'day', '(d0[123])', '(.*?)'::jsonb/g)) out[m[1]] = JSON.parse(m[2].replace(/''/g, "'"));
  return out;
}
async function newPage(browser, watch) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(/api\.frankfurter\.(dev|app)/, r => r.fulfill({ json: FX }));
  const p = await ctx.newPage();
  p.on('pageerror', e => watch.push('pageerror: ' + e.message));
  p.on('console', m => { const t = m.text(); if (m.type() === 'error' && !/events\.mapbox\.com|ERR_TUNNEL|net::ERR/.test(t)) watch.push('console: ' + t); });
  return p;
}
const settle = p => p.waitForTimeout(1200);

(async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'tfr-e2e-'));
  execFileSync('python3', [path.join(ROOT, 'tools', 'build.py'), out]);
  const srv = spawn('node', [path.join(__dirname, 'serve.js'), out, String(PORT)], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 600));
  const browser = await chromium.launch();
  const made = [];   // [token, name] to delete at the end
  const errsA = [], errsB = [], errsC = [];
  try {
    /* 1. 甲 creates a trip through the UI */
    const A = await newPage(browser, errsA);
    await A.goto(BASE); await settle(A);
    ok(await A.locator('h1').first().innerText() !== '', 'landing renders');
    await A.click('header.top >> text=＋ 建立新旅程');
    await A.fill('input[placeholder^="例如：冰島環島"]', NAME);
    await A.fill('input[placeholder="例如：冰島"]', '冰島');
    const dates = A.locator('input[type=date]');
    await dates.nth(0).fill('2027-06-26'); await dates.nth(1).fill('2027-06-28');
    await A.click('text=下一步');
    await A.fill('input[placeholder="同行者會看到這個名稱"]', '測試甲');
    await A.click('text=下一步');
    await A.locator('input[type=password]').first().fill(PASS);
    await A.click('text=建立旅程');
    await A.waitForURL(/#\/t\/[a-z0-9-]+\/overview/, { timeout: 15000 });
    const trip = A.url().match(/#\/t\/([a-z0-9-]+)\//)[1];
    await A.keyboard.press('Escape');
    const sA = await A.evaluate(id => JSON.parse(localStorage.getItem('tfr.s.' + id)), trip);
    made.push([sA.token, NAME]);
    ok(sA.role === 'edit', 'creator has edit role (trip ' + trip + ')');

    /* seed real days + a personal todo + a CAD expense through the API as 甲 */
    const days = seedDays();
    for (const id of Object.keys(days)) await rpc('tfr_write', { p_token: sA.token, p_coll: 'day', p_id: id, p_data: days[id], p_mode: 'set' });
    await rpc('tfr_write', { p_token: sA.token, p_coll: 'todo', p_id: 'secret1', p_data: { text: '甲的私人待辦XYZ', scope: 'p', due: '', done: false }, p_mode: 'set' });
    await rpc('tfr_write', { p_token: sA.token, p_coll: 'exp', p_id: 'e1', p_data: { date: '2027-06-26', item: '租車', cat: '交通', payer: '測試甲', amt: 1000, ccy: 'CAD', rate: 5.6, base: 5600, split: 'all' }, p_mode: 'set' });
    await A.evaluate(() => TFR.T.sync()); await settle(A);

    /* 2. every trip page renders under the production CSP */
    for (const pg of ['overview', 'itinerary', 'calendar', 'checklist', 'packing', 'budget', 'info', 'members', 'map']) {
      const before = errsA.length;
      await A.goto(BASE + '#/t/' + trip + '/' + pg); await settle(A);
      const h1 = await A.locator('#main h1').first().innerText().catch(() => '');
      ok(h1.length > 0 && errsA.length === before, 'page ' + pg + ' renders without errors (' + h1 + ')' + (errsA.length > before ? ' :: ' + errsA.slice(before).join(' | ') : ''));
    }
    const canvas = await A.locator('.mapboxgl-canvas').count().catch(() => 0);
    ok(canvas === 1, 'Mapbox GL map loads under CSP (one canvas)');
    await A.goto(BASE + '#/t/' + trip + '/itinerary/2'); await settle(A);
    ok((await A.locator('#main').innerText()).includes('Brúarfoss'), 'itinerary day 2 shows real place names');
    const img = await A.locator('#main img[src*="api.mapbox.com/styles"]').first().getAttribute('src').catch(() => null);
    ok(!!img && img.includes('path-'), 'itinerary uses one Mapbox static image with the route');
    await A.goto(BASE + '#/t/' + trip + '/budget'); await settle(A);
    ok((await A.locator('#main').innerText()).includes('5,600'), 'CAD expense shown in HKD (HK$5,600)');

    /* 3. 乙 joins through the landing form */
    const B = await newPage(browser, errsB);
    await B.goto(BASE); await settle(B);
    await B.fill('#j-code', BASE + '#/j/' + trip); await B.fill('#j-pass', PASS); await B.fill('#j-name', '測試乙');
    await B.click('#join button[type=submit]');
    await B.waitForURL(/overview/, { timeout: 15000 });
    const sB = await B.evaluate(id => JSON.parse(localStorage.getItem('tfr.s.' + id)), trip);
    ok(sB && sB.role === 'edit', '乙 joined with edit role');
    await B.goto(BASE + '#/t/' + trip + '/checklist'); await settle(B);
    const bText = await B.locator('#main').innerText();
    ok(!bText.includes('甲的私人待辦XYZ'), '乙 cannot see 甲\'s personal todo text');
    const raw = await rpc('tfr_sync', { p_token: sB.token, p_since: 0 });
    ok(!JSON.stringify(raw).includes('甲的私人待辦XYZ'), 'server never sends 甲\'s personal text to 乙');

    /* 4. live sync: 乙 adds a group todo in the UI, 甲 sees it */
    await B.fill('input[placeholder^="新增待辦"]', '乙新增的全團待辦');
    await B.locator('#main button', { hasText: /^新增$/ }).first().click(); await settle(B);
    await A.goto(BASE + '#/t/' + trip + '/checklist'); await A.evaluate(() => TFR.T.sync()); await settle(A);
    ok((await A.locator('#main').innerText()).includes('乙新增的全團待辦'), '甲 receives 乙\'s new todo');

    /* 5. publish needs everybody: 甲 asks, not public until 乙 agrees */
    await rpc('tfr_pub_request', { p_token: sA.token, p_opts: { notes: true, stays: true, author: 'name', budget: 'range' } });
    ok(await rpc('tfr_public_get', { p_trip: trip }) === null, 'not public while 乙 has not agreed');
    await rpc('tfr_pub_vote', { p_token: sB.token, p_agree: true });
    const pub = await rpc('tfr_public_get', { p_trip: trip });
    const pubS = JSON.stringify(pub);
    ok(!!pub && pub.days.length === 3, 'public after all edit members agree');
    ok(!/甲的私人待辦|乙新增的全團待辦|租車|secret1/.test(pubS), 'public data has no todos or expenses');
    ok(pub.budget && pub.budget.lo > 0 && pub.budget.hi > pub.budget.lo, 'public budget is only a range (' + pub.budget.lo + '–' + pub.budget.hi + ')');

    /* 6. a stranger views the public page and copies it */
    const C = await newPage(browser, errsC);
    await C.goto(BASE + '#/p/' + trip); await settle(C);
    const cText = await C.locator('body').innerText();
    ok(cText.includes(NAME) && cText.includes('Brúarfoss'), 'public page shows the itinerary');
    ok(!cText.includes('甲的私人待辦XYZ') && !cText.includes('租車'), 'public page shows no private data');
    await C.click('text=複製到我的旅程');
    const dlg = C.locator('.modal');
    await dlg.locator('input').nth(0).fill(NAME + ' 副本');
    await dlg.locator('input[type=date]').fill('2027-08-01');
    await dlg.locator('input').nth(2).fill('測試丙');
    await dlg.locator('input[type=password]').fill(PASS);
    await dlg.locator('text=確認複製').click();
    await C.waitForURL(/#\/t\/[a-z0-9-]+\/itinerary/, { timeout: 15000 });
    const copy = C.url().match(/#\/t\/([a-z0-9-]+)\//)[1];
    const sC = await C.evaluate(id => JSON.parse(localStorage.getItem('tfr.s.' + id)), copy);
    made.push([sC.token, NAME + ' 副本']);
    await C.waitForTimeout(2500);
    const cs = await rpc('tfr_sync', { p_token: sC.token, p_since: 0 });
    const cDays = cs.docs.filter(d => d.c === 'day');
    ok(copy !== trip && cDays.length === 3 && JSON.stringify(cDays).includes('Brúarfoss'), 'copy created a new private trip with the stops');
    ok(!cs.docs.some(d => d.c === 'todo' || d.c === 'exp'), 'copy has no todos or expenses');

    /* 7. view password gives a read-only member */
    await rpc('tfr_set_pass', { p_token: sA.token, p_kind: 'view', p_new: PASS + '-v' });
    const v = await rpc('tfr_login', { p_trip: trip, p_pass: PASS + '-v', p_name: '測試觀' });
    ok(v.ok && v.role === 'view', 'view password logs in read-only');
    let denied = false;
    try { await rpc('tfr_write', { p_token: v.token, p_coll: 'todo', p_id: 'x', p_data: { text: 'x', scope: 'g' }, p_mode: 'set' }); } catch (e) { denied = /read_only/.test(e.message); }
    ok(denied, 'read-only member cannot write');

    ok(errsB.length === 0 && errsC.length === 0, 'no browser errors for 乙 / visitor' + (errsB.concat(errsC).length ? ' :: ' + errsB.concat(errsC).join(' | ') : ''));
  } catch (e) {
    ok(false, 'unexpected: ' + e.message);
  } finally {
    for (const [tok, name] of made) {
      try { await rpc('tfr_delete', { p_token: tok, p_confirm: name }); console.log('cleanup: deleted', name); } catch (e) { console.log('cleanup FAILED for', name, e.message); fails++; }
    }
    await browser.close(); srv.kill(); fs.rmSync(out, { recursive: true, force: true });
    console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
    process.exit(fails ? 1 : 0);
  }
})();
