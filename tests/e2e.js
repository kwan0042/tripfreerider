// End-to-end test against the LIVE Supabase project, using throwaway trips only (never iceland-2027).
// Builds the site into a temp folder, serves it with the vercel.json headers (CSP!), and drives Chromium.
// Run: node tests/e2e.js        (needs: python3, playwright with chromium)
// Mapbox usage per run: 1 GL map load, a few static images, 0 directions/search calls (search and directions are mocked).
// Login = trip code + trip password (gate) -> 「你是誰？」 -> name + 4-digit PIN. Throttles per IP: pin 20, recover 5 fails / 15 min.
const { chromium } = require('playwright');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const ROOT = path.join(__dirname, '..');
const SB = 'https://gxpprixomvlkwqqlbuiu.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable_mCKiEiIk7m_cEN1QMNGPcA_DGthWRj2';
const PORT = 8790, BASE = 'http://localhost:' + PORT + '/';
const PASS = 'e2e-' + Math.random().toString(36).slice(2, 10);
const PIN_A = '4821', PIN_B = '7350';
const NAME = 'E2E 自動測試 ' + Date.now().toString(36);
const FX = { amount: 1, base: 'EUR', date: '2026-12-07', rates: { HKD: 8.4, CAD: 1.5, ISK: 145, USD: 1.08, JPY: 160 } };

let fails = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
async function rpcErr(fn, args) { try { await rpc(fn, args); return ''; } catch (e) { return e.message; } }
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
const sess = (p, id) => p.evaluate(id => JSON.parse(localStorage.getItem('tfr.s.' + id)), id);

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
    await A.click('header.top a[href="#/new"]');
    await A.fill('input[placeholder^="例如：冰島環島"]', NAME);
    await A.click('#c-country'); await A.fill('.modal input[type=search]', 'iceland'); await A.click('.modal .crow');
    ok((await A.locator('#main, #app').first().innerText()).includes('當地貨幣：冰島克朗 ISK'), 'create: picking 冰島 from the country list sets the local currency ISK');
    const dates = A.locator('input[type=date]');
    await dates.nth(0).fill('2027-06-26'); await dates.nth(1).fill('2027-06-28');
    await A.click('text=下一步');
    await A.fill('input[placeholder="同行者會看到這個名稱"]', '測試甲');
    await A.click('text=下一步');
    const pw = A.locator('input[type=password]');
    await pw.nth(0).fill(PASS); await pw.nth(1).fill(PIN_A); await pw.nth(2).fill(PIN_A);
    await A.click('text=建立旅程');
    await A.waitForSelector('#rcode', { timeout: 15000 });
    const CODE = (await A.locator('#rcode').innerText()).trim();
    ok(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/.test(CODE), 'create: last step shows the owner recovery code once');
    ok(await A.locator('button', { hasText: '我已抄低，進入旅程' }).isDisabled(), 'create: cannot continue before confirming the code is written down');
    await A.check('#rc-ok');
    await A.click('text=我已抄低，進入旅程');
    await A.waitForURL(/#\/t\/[a-z0-9-]+\/overview/, { timeout: 15000 });
    const trip = A.url().match(/#\/t\/([a-z0-9-]+)\//)[1];
    await A.keyboard.press('Escape');
    const sA = await sess(A, trip);
    const del = [sA.token, NAME]; made.push(del);
    ok(sA.role === 'edit' && sA.owner === '測試甲', 'creator is the owner with edit role (trip ' + trip + ')');
    const meta0 = (await rpc('tfr_sync', { p_token: sA.token, p_since: 0 })).docs.find(d => d.c === 'meta').d;
    ok(meta0.country === 'IS' && meta0.lccy === 'ISK' && meta0.dest === '冰島' && meta0.cur === 'CAD', 'create: meta stores country IS, local currency ISK, settle currency CAD (default)');
    const days0 = (await rpc('tfr_sync', { p_token: sA.token, p_since: 0 })).docs.filter(d => d.c === 'day').length;
    ok(days0 === 3, 'create: the 3 day documents were uploaded before the recovery step');

    /* seed real days + a personal todo + an HKD expense (trip settles in CAD) through the API as 甲 */
    const days = seedDays();
    for (const id of Object.keys(days)) await rpc('tfr_write', { p_token: sA.token, p_coll: 'day', p_id: id, p_data: days[id], p_mode: 'set' });
    await rpc('tfr_write', { p_token: sA.token, p_coll: 'todo', p_id: 'secret1', p_data: { text: '甲的私人待辦XYZ', scope: 'p', due: '', done: false }, p_mode: 'set' });
    await rpc('tfr_write', { p_token: sA.token, p_coll: 'exp', p_id: 'e1', p_data: { date: '2027-06-26', item: '租車', cat: '交通', payer: '測試甲', amt: 5600, ccy: 'HKD', rate: 0.17857143, base: 1000, split: 'all' }, p_mode: 'set' });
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
    { const bt = await A.locator('#main').innerText(); ok(bt.includes('CA$1,000') && bt.includes('HK$5,600'), 'HKD expense shown in CAD (CA$1,000, original HK$5,600)'); }

    /* navigation link: a searched place keeps name + address so Google opens the same place (search + directions mocked: no Mapbox cost) */
    await A.route(/api\.mapbox\.com\/directions/, r => r.fulfill({ json: { code: 'NoRoute', routes: [] } }));
    await A.goto(BASE + '#/t/' + trip + '/itinerary/1'); await settle(A);
    await A.evaluate(() => { TFR.MB.search = async () => [{ name: 'Bónus', addr: '800 Selfoss, Iceland', lon: -20.97381, lat: 63.93807, kind: 'poi', nav: 'Bónus, Larsenstræti 5, 800 Selfoss, Iceland' }]; });
    ok(await A.locator('.ph button:has-text("編輯")').count() === 0 && await A.locator('.daycard .pen[aria-label="修改當日標題"]').count() === 1 && await A.locator('.daycard .pen[aria-label="修改出發時間"]').count() === 1
      && await A.locator('.tl2 .it-card').count() >= 3 && await A.locator('.tl2 .it-card .editb').count() === await A.locator('.tl2 .it-card').count(),
      'itinerary: no page-wide 編輯 button; title and start time have their own pen; every card has 修改 in its details');
    /* cards: closed by default, the head opens / closes one, 全部展開 / 全部收合 all */
    ok(await A.locator('.tl2 .ibd:visible').count() === 0 && await A.locator('.tl2 .ibt[aria-expanded=true]').count() === 0, 'cards start closed (details hidden)');
    await A.locator('.tl2 .it-card .ich').first().click({ position: { x: 200, y: 20 } });
    ok(await A.locator('.tl2 .ibd:visible').count() === 1 && await A.locator('.tl2 .ibt[aria-expanded=true]').count() === 1, 'tapping a card opens its details');
    await A.locator('.tl2 .ibt').first().click();
    ok(await A.locator('.tl2 .ibd:visible').count() === 0, 'tapping it again closes it');
    await A.click('.allbtn');
    ok(await A.locator('.tl2 .ibd:visible').count() === await A.locator('.tl2 .it-card').count() && (await A.locator('.allbtn').innerText()).includes('全部收合'), '全部展開 opens every card');
    await A.click('.allbtn');
    ok(await A.locator('.tl2 .ibd:visible').count() === 0 && (await A.locator('.allbtn').innerText()).includes('全部展開'), '全部收合 closes them again');
    await A.click('.addstop');
    ok(await A.locator('.modal.step1').count() === 1 && await A.locator('.modal .addbox button[type=submit]').innerText() === '搜尋' && !(await A.locator('.modal .fsave').isVisible())
      && await A.locator('.modal .qgrid.cat .chip').count() === 6, '加入行程 opens on step 1: search a place or a quick item without one (no 加入 button yet)');
    await A.fill('.modal .addbox input[type=search]', 'Bónus Selfoss'); await A.click('.modal .addbox button[type=submit]');
    await A.waitForSelector('.modal .results .resbtn');
    const gq = new URL(await A.locator('.modal .results .gchk').first().getAttribute('href'));
    ok(gq.pathname === '/maps/search/' && gq.searchParams.get('api') === '1' && (gq.searchParams.get('query') || '').startsWith('Bónus'), 'each search result has a 「在 Google 地圖查看」 link to check it first');
    await A.click('.modal .results .resbtn >> nth=0');
    const npHref = new URL(await A.locator('.modal .npplace a').getAttribute('href'));
    ok(await A.locator('.modal.step1').count() === 0 && await A.locator('.modal input.npname').inputValue() === 'Bónus'
      && (await A.locator('.modal .npplace').innerText()).includes('Larsenstræti 5, 800 Selfoss, Iceland') && await A.locator('.modal .npplace input').count() === 0
      && npHref.searchParams.get('query') === 'Bónus, Larsenstræti 5, 800 Selfoss, Iceland',
      'picking a result opens step 2: 行程名 filled from it, 地點 = its official name + address (not typed) with a Google 地圖 check link');
    ok(await A.locator('.modal .fgrp:has-text("要做甚麼")').isHidden() && await A.locator('.modal .fmc').count() === 3, 'step 2 hides 要做甚麼／預約／備註 until 「需要時才加」');
    await A.click('.modal .chip:has-text("45分")');
    await A.click('.modal .fmc:has-text("預約")'); await A.check('.modal input[aria-label="需要預約"]'); await A.click('.modal .bkseg .segbtn:has-text("已預約")');
    await A.click('.modal .fmc:has-text("必做")');
    for (const v of ['浸溫泉', '   ', '  拍照  ']) { await A.fill('.modal input[aria-label="加一項必做"]', v); await A.press('.modal input[aria-label="加一項必做"]', 'Enter'); }
    await A.fill('.modal input[aria-label="加一項可做"]', '買手信');              // typed but not added with Enter: still saved
    await A.click('.modal .fsave'); await settle(A);
    const bon = await A.evaluate(() => TFR.T.days()[0].stops.find(s => s.name === 'Bónus'));
    ok(bon && bon.nav === 'Bónus, Larsenstræti 5, 800 Selfoss, Iceland' && bon.dur === 45 && bon.tag === 'bk', 'a place added from search keeps its name + address for navigation, stay 45 min, 已預約');
    ok(bon && bon.must === '浸溫泉\n拍照' && bon.may === '買手信', '必做／可做 saved one item per line (blank lines and spaces dropped)');
    const bli = A.locator('li.it-item[data-sid="' + bon.id + '"]');
    ok((await bli.locator('.dl').innerText()).includes('浸溫泉・拍照') && (await bli.locator('.kl').innerText()).includes('可做 1 項'),
      'card line 2 shows 必做 joined with ・, the key line ends with 「可做 1 項」');
    const bonNav = await A.locator('li.it-item[data-sid="' + bon.id + '"] a.navbtn').getAttribute('href').catch(() => '');
    ok(new URL(bonNav || 'http://x').searchParams.get('destination') === 'Bónus, Larsenstræti 5, 800 Selfoss, Iceland', 'its row has a direct 導航 button to Google Maps');
    const navRows = await A.evaluate(() => [...document.querySelectorAll('.tl2 .it-card')].map(r => ({ nav: !!r.querySelector('.ich a.navbtn[href^="https://www.google.com/maps/dir/"]'),
      full: !!r.querySelector('.ibd a.navfull[href^="https://www.google.com/maps/dir/"]') })));
    ok(navRows.length >= 4 && navRows.every(r => r.nav && r.full), 'every card with a place (start, stops, stay) has a small 導航 button, and 導航 in its details');
    /* 沒有特定地點: meals / rest without a place */
    await A.click('.addstop');
    await A.click('.modal .qgrid.cat .chip:has-text("午餐")');
    ok(await A.locator('.modal input.npname').inputValue() === '午餐' && await A.locator('.modal .stepv').innerText() === '1 小時'
      && (await A.locator('.modal .npnone').innerText()).includes('未選擇地點'), 'quick item 午餐: step 2 with the name, 1 hour and no place');
    await A.selectOption('.modal select[aria-label="放在"]', '');
    await A.click('.modal .fsave'); await settle(A);
    const lunch = await A.evaluate(() => TFR.T.days()[0].stops[0]);
    ok(lunch && lunch.name === '午餐' && lunch.kind === 'meal' && lunch.dur === 60 && lunch.lon == null, '純加行程 adds 午餐 first, kind meal, no place');
    const lunchRow = A.locator('li.it-item[data-sid="' + lunch.id + '"]');
    await lunchRow.locator('.ibt').click();
    ok(await lunchRow.locator('.dot.free').count() === 1 && await lunchRow.locator('a.navbtn, a.navfull').count() === 0 && (await lunchRow.innerText()).includes('未設地點，不計車程'),
      'the meal card shows an icon instead of a number, no 導航, 「未設地點，不計車程」 in its details');
    ok((await A.evaluate(() => TFR.T.days()[0].stops.filter(s => s.lon != null && !s.done).length)) === await A.evaluate(() => [...document.querySelectorAll('.tl2 .dot')].filter(d => /^\d+$/.test(d.textContent)).length), 'only places are numbered');
    /* 已去 */
    await lunchRow.locator('.donebtn').click(); await settle(A);
    ok(await A.evaluate(id => TFR.T.days()[0].stops.find(s => s.id === id).done, lunch.id) === true && await A.locator('li.it-item[data-sid="' + lunch.id + '"] .donebtn[aria-pressed=true]').count() === 1, '已去 button marks the item done');
    /* reorder: keyboard on the handle */
    const order = () => A.evaluate(() => TFR.T.days()[0].stops.map(s => s.id));
    await A.focus('.grip[data-sid="' + lunch.id + '"]'); await A.keyboard.press('ArrowDown'); await settle(A);
    let ids = await order();
    ok(ids[1] === lunch.id && await A.evaluate(() => document.activeElement && document.activeElement.dataset.sid) === lunch.id, 'handle + ArrowDown moves the item one place (focus stays on it)');
    /* reorder: drag with the mouse to the end */
    const drag = async (page, sid, toY, touch) => {
      const g = await page.locator('.grip[data-sid="' + sid + '"]').boundingBox();
      const x = g.x + g.width / 2, y = g.y + g.height / 2;
      if (!touch) { await page.mouse.move(x, y); await page.mouse.down(); for (let k = 1; k <= 12; k++) await page.mouse.move(x, y + (toY - y) * k / 12); await page.mouse.up(); return; }
      const c = await page.context().newCDPSession(page);
      await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let k = 1; k <= 12; k++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (toY - y) * k / 12 }] });
      await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await c.detach();
    };
    await A.setViewportSize({ width: 1280, height: 1500 });           // whole day on screen (no edge auto-scroll during this drag)
    let lb = await A.locator('.tl2 li.it-item[data-sid]').last().boundingBox();
    await drag(A, lunch.id, lb.y + lb.height - 4); await settle(A);
    await A.setViewportSize({ width: 1280, height: 900 });
    ids = await order();
    ok(ids[ids.length - 1] === lunch.id, 'dragging the handle with the mouse moves the item to the end');
    /* rows line up: same x for handle, time, dot and name in every row */
    /* cards line up: same x for time, dot and name in every card; the drive lines run under the dots */
    const cols = page => page.evaluate(() => [...document.querySelectorAll('.tl2 .ich, .tl2 .it-gap, .tl2 .it-leg')].map(r => r.classList.contains('it-leg')
      ? [null, (b => Math.round(b.left + b.width / 2))(r.querySelector('.rail').getBoundingClientRect()), null]
      : ['.tm', '.dot', r.classList.contains('it-gap') ? '.gbody' : '.ibt'].map(q => { const b = r.querySelector(q).getBoundingClientRect(); return Math.round(q === '.tm' ? b.right : q === '.dot' ? b.left + b.width / 2 : b.left); })));
    const aligned = c => c.length > 2 && c.every(r => r.every((v, k) => v === null || Math.abs(v - c[0][k]) <= 1));
    ok(aligned(await cols(A)), 'desktop: time, dot and name columns line up on every card (and the drive lines under the dots)');
    const navs = await A.evaluate(st => [TFR.MB.navUrl(st), TFR.MB.navUrl({ lat: 64.1, lon: -21.9 })], bon);
    ok(new URL(navs[0]).searchParams.get('destination') === 'Bónus, Larsenstræti 5, 800 Selfoss, Iceland' && new URL(navs[1]).searchParams.get('destination') === '64.10000,-21.90000',
      '導航 sends Google the name + address (coordinates only when there is no address)');
    /* 須預約 stops join 待辦清單 by themselves; ticking there (or in the itinerary's 須預約 card) marks the stop 已預約 */
    const bonTag = () => A.evaluate(() => TFR.T.days()[0].stops.find(s => s.name === 'Bónus').tag);
    await A.evaluate(id => TFR.T.setStop(TFR.T.days()[0].id, id, { tag: 'need' }), bon.id);
    await A.goto(BASE + '#/t/' + trip + '/checklist'); await settle(A);
    const bkRow = () => A.locator('li.bkrow', { hasText: '預約 Bónus' });
    ok(await bkRow().count() === 1 && /預約/.test(await bkRow().locator('.scope [role=img]').getAttribute('aria-label')) && /（第 1 天）/.test(await bkRow().innerText()), '須預約 stop is listed in 待辦清單 automatically');
    await bkRow().locator('input[type=checkbox]').check(); await settle(A);
    ok(await bonTag() === 'bk' && await bkRow().locator('input:checked').count() === 1, 'ticking it in 待辦清單 marks the stop 已預約 (stays listed as done)');
    await bkRow().locator('input[type=checkbox]').uncheck(); await settle(A);
    ok(await bonTag() === 'need', 'unticking turns it back to 須預約');
    await A.goto(BASE + '#/t/' + trip + '/itinerary/1'); await settle(A);
    await A.locator('.card.warn .needrow', { hasText: 'Bónus' }).locator('button.okbtn').click(); await settle(A);   // the stop then leaves the card
    ok(await bonTag() === 'bk', 'ticking the itinerary 須預約 card marks the stop 已預約');
    await A.click('.pen[aria-label="修改出發時間"]'); await A.click('.modal .tgrid.h .tcell:has-text("07")'); await A.click('.modal .tgrid.m .tcell:has-text(":45")');
    await A.click('.modal button:has-text("儲存")'); await settle(A);
    ok(await A.evaluate(() => TFR.T.days()[0].start) === '07:45', 'time picker sheet sets the day start (07:45)');
    await A.locator('li.it-item[data-sid="' + bon.id + '"] .ibt').click();
    ok(await bli.locator('.dobox.must li').count() === 2 && await bli.locator('.dobox.may li').count() === 1, 'the open card lists 必做 (2 items) and 可做 (1 item)');
    await A.click('.editb[aria-label="修改「Bónus」"]');
    ok(JSON.stringify(await A.locator('.modal .dofl.must .dol li:not(.doadd) .grow').allInnerTexts()) === '["浸溫泉","拍照"]', 'the edit sheet lists the saved 必做');
    ok(await A.locator('.modal .npplace input').count() === 0 && (await A.locator('.modal .npplace').innerText()).includes('Larsenstræti 5'), '修改行程: the 地點 is shown, not typed');
    await A.click('.modal .stepper button[aria-label^="增加"]');
    await A.check('.modal input[aria-label="可選行程"]');
    await A.fill('.modal input.npname', 'Bónus 超市');
    await A.click('.modal button[aria-label="刪除「浸溫泉」"]'); await A.click('.modal button[aria-label="刪除「拍照」"]');
    await A.selectOption('.modal select[aria-label="日子"]', '1'); await A.click('.modal .fsave'); await settle(A);
    const moved = await A.evaluate(() => { const ds = TFR.T.days(); return { gone: !ds[0].stops.some(s => /^Bónus/.test(s.name)), s: ds[1].stops.find(s => s.name === 'Bónus 超市') }; });
    ok(moved.gone && moved.s && moved.s.dur === 60 && moved.s.tag === 'opt' && moved.s.nav === 'Bónus, Larsenstræti 5, 800 Selfoss, Iceland' && moved.s.lon != null,
      'edit sheet: new 行程名 (place and its address kept), +15 min, 可選 and move to day 2 in one save');
    ok(moved.s && !('must' in moved.s) && moved.s.may === '買手信', 'clearing 必做 removes it; 可做 stays');
    /* 固定時間: arriving earlier leaves 空白時間, later is late (day 1, drives mocked away: arrival = end of the item before) */
    const hmS = m => String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0');
    const toM = v => +v.slice(0, 2) * 60 + +v.slice(3, 5);
    const durT = m => (m >= 60 ? Math.floor(m / 60) + ' 小時' + (m % 60 ? ' ' + m % 60 + ' 分' : '') : m + ' 分');
    const fxId = (await order()).slice(-1)[0], fxLi = () => A.locator('li.it-item[data-sid="' + fxId + '"]');
    const fxName = await A.evaluate(id => TFR.T.days()[0].stops.find(s => s.id === id).name, fxId);
    const openEdit = async () => { if (await fxLi().locator('.ibt[aria-expanded=false]').count()) await fxLi().locator('.ibt').click(); await fxLi().locator('.editb').click(); };
    await openEdit();
    const autoT = await A.locator('.modal .atrow .segbtn[aria-pressed=true]').innerText();
    ok(/^自動・\d\d:\d\d$/.test(autoT) && !(await A.locator('.modal .atrow .timeb').isVisible()), '修改行程: 到達時間 starts on 自動 (with the time from the drive)');
    const eta = toM(autoT.slice(-5));
    await A.click('.modal .atrow .segbtn:has-text("固定")');
    ok((await A.locator('.modal .athint').innerText()).includes('按車程 ' + hmS(eta) + ' 到'), '固定 shows the drive arrival as a hint');
    const t0v = toM(await A.locator('.modal .timeb').innerText());
    for (let k = 0; k < 4; k++) await A.click('.modal .atrow button[aria-label="延遲 15 分鐘"]');
    const fixAt = hmS(t0v + 60), gapM = t0v + 60 - eta;
    ok(await A.locator('.modal .timeb').innerText() === fixAt && (await A.locator('.modal .athint').innerText()).includes('空白時間 ' + durT(gapM)), '固定 + 4 × 15 分: the hint shows the 空白時間 before it');
    /* the time sheet opens over 修改行程; Esc closes only the time sheet */
    await A.click('.modal .timeb');
    ok(await A.locator('.modal').count() === 2, 'the time button opens the time sheet over 修改行程');
    await A.keyboard.press('Escape');
    ok(await A.locator('.modal').count() === 1 && await A.locator('.modal .atrow').count() === 1, 'Esc closes only the time sheet');
    await A.click('.modal > .row.end button:has-text("儲存")'); await settle(A);
    ok(await A.evaluate(id => TFR.T.days()[0].stops.find(s => s.id === id).at, fxId) === fixAt, 'saving stores the fixed time (at)');
    const gap = fxLi().locator('.it-gap');
    ok(await gap.count() === 1 && (await gap.innerText()).includes('空白時間') && (await gap.innerText()).includes(hmS(eta)) && (await gap.innerText()).includes(fixAt)
      && (await fxLi().locator('.ich .tm .fx').innerText()).includes(fixAt), 'a 空白時間 card shows from the arrival to the fixed time; the card time is pinned');
    ok((await A.locator('.daybar .gaptag').innerText()).includes('空白時間 ' + durT(gapM)) && await A.locator('.daybar .sg.gap').count() === 1
      && /空白時間/.test(await A.locator('.daybar .dbtrack').getAttribute('aria-label')), 'the day bar shows the 空白時間 (tag, green part, label)');
    await gap.locator('.gapadd').click();
    const prevId = (await order()).slice(-2)[0];
    const gapTxt = await A.locator('.modal .gaphint').first().innerText();
    await A.click('.modal .qgrid.cat .chip:has-text("其他")');
    ok(gapTxt.includes(hmS(eta) + '–' + fixAt) && await A.locator('.modal select[aria-label="放在"]').inputValue() === (prevId === fxId ? '' : prevId),
      '＋ on 空白時間 opens 加入行程 with that time and puts the item before the fixed one');
    await A.keyboard.press('Escape');
    /* late: fixed 30 minutes before the arrival */
    await openEdit();
    await A.click('.modal .timeb');
    const lateAt = hmS(Math.floor((eta - 30) / 5) * 5), top = A.locator('.modal').last();
    await top.locator('.tgrid.h .tcell', { hasText: lateAt.slice(0, 2) }).click(); await top.locator('.tgrid.m .tcell', { hasText: ':' + lateAt.slice(3) }).click();
    await top.locator('button:has-text("儲存")').click();
    ok((await A.locator('.modal .athint').innerText()).includes('遲 '), 'a time before the arrival shows 「遲」 in the hint');
    await A.click('.modal > .row.end button:has-text("儲存")'); await settle(A);
    ok((await A.locator('.latenote').innerText()).includes('「' + fxName + '」趕不及 ' + lateAt) && await fxLi().locator('.ich .tm .fx.late').count() === 1
      && await fxLi().locator('.kl .tag.late').count() === 1 && await fxLi().locator('.it-gap').count() === 0, 'late: red note at the top, red pinned time, 「遲」 in the key line, no 空白時間');
    await A.goto(BASE + '#/t/' + trip + '/calendar'); await settle(A);
    ok(await A.locator('.calline .tm.fx.late').count() === 1, 'calendar 時間軸 marks the fixed time (red when late)');
    await A.goto(BASE + '#/t/' + trip + '/itinerary/1'); await settle(A);
    await openEdit(); await A.click('.modal .atrow .segbtn:has-text("自動")');
    await A.click('.modal > .row.end button:has-text("儲存")'); await settle(A);
    ok(await A.evaluate(id => TFR.T.days()[0].stops.find(s => s.id === id).at, fxId) === undefined && await A.locator('.latenote, .tl2 .it-gap, .tm .fx').count() === 0, '自動 removes the fixed time');
    /* 住宿 / 機場 times: arriving before 最早入住 shows 早到; the last day's airport with a 最遲辦理登機 deadline */
    const openCard = async c => { if (await c.locator('.ibt[aria-expanded=false]').count()) await c.locator('.ibt').click(); };
    const pickT = async (hh, mm) => { const ts = A.locator('.modal').last();
      await ts.locator('.tgrid.h .tcell', { hasText: hh }).click(); await ts.locator('.tgrid.m .tcell', { hasText: ':' + mm }).click(); await ts.locator('button:has-text("儲存")').click(); };
    await openCard(A.locator('.it-stay')); await A.locator('.it-stay .editb').click();
    ok(await A.locator('.modal .fkind .segbtn[aria-pressed=true]').innerText() === '住宿' && await A.locator('.modal input.npname').inputValue() === await A.evaluate(() => TFR.T.days()[0].stay.name)
      && await A.locator('.modal .npplace input').count() === 0, '修改住宿: type 住宿, its name editable, its place not typed');
    await A.click('.modal button[aria-label="最早入住"]'); await pickT('23', '55');
    await A.click('.modal .fsave'); await settle(A);
    const st1 = await A.evaluate(() => TFR.T.days()[0].stay);
    ok(st1.kind === 'stay' && st1.ci === '23:55' && !('co' in st1) && (await A.locator('.it-stay .kl').innerText()).includes('早到・23:55 入住'),
      '最早入住 23:55 saved; arriving before it shows 「早到」 on the 住宿 card');
    await A.goto(BASE + '#/t/' + trip + '/itinerary/3'); await settle(A);
    await openCard(A.locator('.it-stay')); await A.click('.it-stay .editb[aria-label="修改終點"]');
    await A.click('.modal .fkind .segbtn:has-text("機場")');
    ok(await A.locator('.modal .fgrp:has-text("航班（離開）")').isVisible() && await A.locator('.modal .fgrp:has-text("入住及退房")').isHidden(), '機場 shows the flight times instead of 入住及退房');
    await A.fill('.modal input[aria-label="航班編號"]', 'fi  603');
    await A.click('.modal button[aria-label="最遲辦理登機"]'); await pickT('00', '05');
    await A.click('.modal .fsave'); await settle(A);
    const st3 = await A.evaluate(() => TFR.T.days()[2].stay);
    ok(st3.kind === 'air' && st3.flight === 'FI 603' && st3.ckLast === '00:05' && !('ci' in st3), '終點 saved as 機場 with the flight (upper case) and 最遲辦理登機');
    ok((await A.locator('.latenote').innerText()).includes('遲過最遲辦理登機 00:05') && (await A.locator('.it-stay .kl').innerText()).includes('遲過辦理登機')
      && (await A.locator('.it-stay .dl').innerText()).includes('FI 603'), 'arriving after the latest check-in: red note at the top, 「遲過辦理登機」 and the flight on the 終點 card');
    /* 預訂: 須預約 stops, 住宿 and 機場 are listed by themselves; each keeps confirmations (PDF / photo), number, link and an amount that goes into 預算 */
    const pdfBuf = Buffer.from('%PDF-1.4\n' + '1 0 obj << /Type /Catalog >> endobj\n'.repeat(6) + '%%EOF\n');
    const bkS = await A.evaluate(() => { const d = TFR.T.days()[0], s = d.stops.find(x => x.name && x.kind !== 'meal') || d.stops[0];
      TFR.T.setStop(d.id, s.id, { tag: 'need' }); return { id: s.id, name: s.name, day: d.id, ids: TFR.T.days().map(x => x.id), stay: d.stay.name }; });
    const bookRow = n => A.locator('li.bkrow').filter({ has: A.locator('.bkmain b', { hasText: n }) }).first();
    { const before = errsA.length;
      await A.goto(BASE + '#/t/' + trip + '/booking'); await settle(A);
      ok(await A.locator('#main h1').first().innerText() === '預訂' && errsA.length === before, 'page booking renders without errors' + (errsA.length > before ? ' :: ' + errsA.slice(before).join(' | ') : '')); }
    ok((await bookRow(bkS.name).innerText()).includes('未預約') && (await bookRow(bkS.stay).innerText()).includes('23:55 起入住') && await bookRow('FI 603').count() === 1,
      '預訂 lists the 須預約 stop (未預約), the 住宿 with its 最早入住 and the 機場 with its flight by themselves');
    await bookRow(bkS.name).locator('.bkmain').click();
    const bkP = A.locator('.bkpanel[aria-label="預訂：' + bkS.name + '"]');
    ok(await bkP.count() === 1, 'desktop: choosing a booking opens it on the right');
    { const [fc] = await Promise.all([A.waitForEvent('filechooser'), bkP.locator('.bkfadd').click()]); await fc.setFiles({ name: 'confirm.pdf', mimeType: 'application/pdf', buffer: pdfBuf }); }
    await bkP.locator('.bkf').first().waitFor({ timeout: 15000 });
    ok(await A.evaluate(s => TFR.T.days()[0].stops.find(x => x.id === s).tag, bkS.id) === 'bk' && await bkP.locator('.bkst .segbtn[aria-pressed=true]').innerText() === '已預約',
      'adding a confirmation (PDF) to a 未預約 booking marks it 已預約 (the stop too)');
    await bkP.locator('input[aria-label="預訂編號"]').fill('AB-123');
    await bkP.locator('input[aria-label="連結"]').fill('https://example.com/booking/AB-123');
    await bkP.locator('select[aria-label="貨幣"]').selectOption('USD'); await bkP.locator('input[aria-label="金額"]').fill('120');
    await bkP.locator('.bkpay .segbtn:has-text("已付")').click();
    await bkP.locator('.fsave').click(); await settle(A);
    const bk1 = await A.evaluate(id => { const b = TFR.T.doc('book', id); return { b, e: b && b.exp ? TFR.T.doc('exp', b.exp) : null }; }, 'bs-' + bkS.id);
    ok(bk1.b && bk1.b.no === 'AB-123' && bk1.b.url === 'https://example.com/booking/AB-123' && bk1.b.files.length === 1 && bk1.b.files[0].mime === 'application/pdf' && bk1.b.ref.s === bkS.id,
      'booking saved with its number, link and the PDF (linked to the stop)');
    ok(bk1.e && bk1.e.book === 'bs-' + bkS.id && bk1.e.amt === 120 && bk1.e.ccy === 'USD' && Math.abs(bk1.e.base - 166.67) < 0.02 && !bk1.e.later && /活動及門票|餐飲/.test(bk1.e.cat),
      '已付 amount goes into 預算 as an expense in CAD (US$120 = CA$166.67)');
    ok((await rpc('tfr_file_get', { p_token: sA.token, p_id: bk1.b.files[0].id })).mime === 'application/pdf', 'the PDF is stored on the server');
    ok(/bad_data/.test(await rpcErr('tfr_file_put', { p_token: sA.token, p_b64: Buffer.alloc(800, 7).toString('base64'), p_mime: 'application/pdf' })), 'bytes that are not a PDF refused');
    await A.goto(BASE + '#/t/' + trip + '/budget'); await settle(A);
    ok(await A.locator('li.exprow', { hasText: bkS.name }).locator('.etag:has-text("預訂")').count() === 1, '預算 marks the expense as from 預訂');
    await A.goto(BASE + '#/t/' + trip + '/itinerary/1'); await settle(A);
    { const li = A.locator('li.it-item[data-sid="' + bkS.id + '"]');
      ok((await li.locator('.kl .bkclip').innerText()).includes('1'), 'itinerary: the closed card shows a paperclip with 1 confirmation');
      await openCard(li);
      const bx = await li.locator('.bkbox').innerText();
      ok(bx.includes('已預約') && bx.includes('AB-123') && bx.includes('確認信（1）') && bx.includes('開啟連結') && bx.includes('US$120') && bx.includes('已付'), 'itinerary: the open card has a 預訂 box (status, number, confirmation, link, amount)'); }
    await A.goto(BASE + '#/t/' + trip + '/booking'); await settle(A);
    await bookRow(bkS.name).locator('.bkmain').click();
    await bkP.locator('.bkfx').click(); await A.locator('.modal button:has-text("移除")').click(); await settle(A);
    ok(await A.evaluate(id => (TFR.T.doc('book', id).files || []).length, 'bs-' + bkS.id) === 0 && /not_found/.test(await rpcErr('tfr_file_get', { p_token: sA.token, p_id: bk1.b.files[0].id })),
      'removing a confirmation deletes the file');
    /* a booking outside the itinerary: 租車, paid on arrival (到場付) */
    await A.click('.addbk'); await A.click('.modal .bknewc:has-text("租車")');
    await A.fill('.modal input[aria-label="名稱"]', 'E2E 租車公司');
    await A.selectOption('.modal select[aria-label="日子"]', bkS.ids[0]); await A.selectOption('.modal select[aria-label="還車日子"]', bkS.ids[2]);
    await A.selectOption('.modal select[aria-label="貨幣"]', 'CAD'); await A.fill('.modal input[aria-label="金額"]', '900');
    await A.click('.modal .bkpay .segbtn:has-text("到場付")'); await A.click('.modal .fsave'); await settle(A);
    const car = await A.evaluate(() => { const b = TFR.T.all('book').find(x => x.name === 'E2E 租車公司'); return { b, e: b && TFR.T.doc('exp', b.exp) }; });
    ok(car.b && car.b.type === 'trans' && car.b.sub === 'car' && car.b.status === 'need' && car.b.d === bkS.ids[0] && car.b.d2 === bkS.ids[2] && car.e && car.e.later === true && car.e.base === 900 && car.e.cat === '租車及油費',
      '加入 → 租車: pick-up / return days and a 到場付 amount (expense marked 到場付)');
    ok((await bookRow('E2E 租車公司').innerText()).includes('第 1 天 取車') && (await bookRow('E2E 租車公司').innerText()).includes('到場付'), 'the rental is listed with its days and 到場付');
    await A.click('.bkchips .ftab[aria-label^="交通"]');
    { const names = await A.locator('li.bkrow .bkmain b').allInnerTexts();
      ok(names.length >= 2 && names.includes('E2E 租車公司') && !names.includes(bkS.name) && names.some(n => n.includes('FI 603')), 'type chip 交通 shows only flights and the rental'); }
    await A.click('.bkfnote button:has-text("清除篩選")'); await A.click('.bkfilt .segbtn:has-text("已預約")');
    { const rs = await A.locator('li.bkrow').allInnerTexts();
      ok(rs.length >= 1 && rs.every(t => t.includes('已預約') && !t.includes('未預約')) && rs.some(t => t.includes(bkS.name)) && !rs.some(t => t.includes('E2E 租車公司')), 'status filter 已預約 shows only booked items'); }
    await A.click('.bkfnote button:has-text("清除篩選")');
    await A.goto(BASE + '#/t/' + trip + '/budget'); await settle(A);
    ok(await A.locator('li.exprow', { hasText: 'E2E 租車公司' }).locator('.etag:has-text("到場付")').count() === 1 && (await A.locator('#main').innerText()).includes('含到場付 CA$900'),
      '預算: the rental shows 到場付 and the total notes it');
    await A.goto(BASE + '#/t/' + trip + '/booking'); await settle(A);
    await bookRow('E2E 租車公司').locator('.bkmain').click();
    await A.click('.bkpanel button[aria-label="刪除"]'); await A.click('.modal button:has-text("刪除")'); await settle(A);
    ok(await A.evaluate(id => !TFR.T.all('book').some(x => x.name === 'E2E 租車公司') && !TFR.T.doc('exp', id), car.e.id), 'deleting the rental removes it and its expense');
    await A.goto(BASE + '#/t/' + trip + '/itinerary/1'); await settle(A);
    /* phones: same cards, touch drag on the handle, floating 加入行程 */
    await A.setViewportSize({ width: 390, height: 844 }); await A.goto(BASE + '#/t/' + trip + '/itinerary/1'); await settle(A);
    ok(aligned(await cols(A)), 'phone: time, dot and name columns line up on every card');
    const heads = await A.evaluate(() => [...document.querySelectorAll('.tl2 .ich')].map(r => Math.round(r.getBoundingClientRect().height)));
    ok(heads.length > 2 && heads.every(v => Math.abs(v - heads[0]) <= 1), 'phone: closed cards are all the same height');
    /* a larger system text size: the time column grows with the text, nothing runs under the dot or off the card */
    const fits = await A.evaluate(() => {
      const els = [...document.querySelectorAll('body *')], fs = els.map(e => parseFloat(getComputedStyle(e).fontSize));
      els.forEach((e, k) => { e.style.fontSize = fs[k] * 1.3 + 'px'; });
      const r = [...document.querySelectorAll('.tl2 .ich')].every(c => { const t = c.querySelector('.tm').getBoundingClientRect(), d = c.querySelector('.dot').getBoundingClientRect(), b = c.querySelector('.ibt').getBoundingClientRect();
        return t.right <= d.left + 0.5 && d.right <= b.left + 0.5 && c.scrollWidth <= c.clientWidth + 1; });
      els.forEach(e => { e.style.fontSize = ''; });
      return r;
    });
    ok(fits, 'phone, text at 130%: times stay clear of the dots and nothing runs off a card');
    const fab = A.locator('.fab');
    ok(await fab.isVisible() && (await fab.innerText()).includes('加入行程') && !(await A.locator('.addstop').isVisible()), 'phone: floating 「＋ 加入行程」 button');
    let before = await order();                                         // 午餐 is last: drag it up one place
    await A.evaluate(id => document.querySelector('.grip[data-sid="' + id + '"]').scrollIntoView({ block: 'center' }), lunch.id);
    lb = await A.locator('li.it-item[data-sid="' + before[before.length - 2] + '"]').boundingBox();
    await drag(A, lunch.id, lb.y + 6, true); await settle(A);
    ids = await order();
    ok(ids.length === before.length && ids[ids.length - 2] === lunch.id && ids[ids.length - 1] === before[before.length - 2], 'phone: touch drag on the handle moves the item up one place');
    await A.goto(BASE + '#/t/' + trip + '/booking'); await settle(A);
    ok(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone: 預訂 fits the screen (no sideways scroll)');
    await bookRow(bkS.name).locator('.bkmain').click();
    ok(await A.locator('.modal.bkmodal').count() === 1 && await A.locator('.modal.bkmodal input[aria-label="預訂編號"]').inputValue() === 'AB-123', 'phone: tapping a booking opens it in a sheet');
    await A.keyboard.press('Escape');
    await A.setViewportSize({ width: 1280, height: 900 });
    await A.unroute(/api\.mapbox\.com\/directions/);

    /* 3. 乙 enters with code + trip password, then 「你是誰？」 -> 我是新成員 */
    const B = await newPage(browser, errsB);
    await B.goto(BASE); await settle(B);
    await B.fill('#j-code', BASE + '#/j/' + trip); await B.fill('#j-pass', PASS);
    await B.click('#join button[type=submit]');
    await B.waitForSelector('.whobtn', { timeout: 15000 });
    ok((await B.locator('.whobtn').count()) === 1 && (await B.locator('.whobtn').innerText()).includes('測試甲'), 'gate: 「你是誰？」 lists the members (only 甲)');
    await B.click('.whonew');
    await B.fill('#w-name', '測試乙'); await B.fill('#w-npin', PIN_B); await B.fill('#w-npin2', PIN_B);
    await B.click('text=加入旅程');
    await B.waitForURL(/overview/, { timeout: 15000 }).catch(async e => { throw new Error(e.message.split('\n')[0] + ' :: on screen: ' + (await B.locator('.err, .note').allInnerTexts()).join(' / ')); });
    let sB = await sess(B, trip);
    ok(sB && sB.role === 'edit' && sB.name === '測試乙', 'new member 乙 joined (self-join, edit role)');
    await B.goto(BASE + '#/t/' + trip + '/checklist'); await settle(B);
    const bText = await B.locator('#main').innerText();
    ok(!bText.includes('甲的私人待辦XYZ'), '乙 cannot see 甲\'s personal todo text');
    const raw = await rpc('tfr_sync', { p_token: sB.token, p_since: 0 });
    ok(!JSON.stringify(raw).includes('甲的私人待辦XYZ'), 'server never sends 甲\'s personal text to 乙');

    /* 4. live sync: 乙 adds a group todo in the UI, 甲 sees it */
    await B.fill('input[placeholder^="新增待辦"]', '乙新增的全團待辦');
    await B.locator('#main button[aria-label=新增]').first().click(); await settle(B);
    await A.goto(BASE + '#/t/' + trip + '/checklist'); await A.evaluate(() => TFR.T.sync()); await settle(A);
    ok((await A.locator('#main').innerText()).includes('乙新增的全團待辦'), '甲 receives 乙\'s new todo');

    /* 5. publish needs everybody: 甲 asks, not public until 乙 agrees */
    await rpc('tfr_pub_request', { p_token: sA.token, p_opts: { notes: true, stays: true, author: 'name', budget: 'range' } });
    ok(await rpc('tfr_public_get', { p_trip: trip }) === null, 'not public while 乙 has not agreed');
    await rpc('tfr_pub_vote', { p_token: sB.token, p_agree: true });
    const pub = await rpc('tfr_public_get', { p_trip: trip });
    const pubS = JSON.stringify(pub);
    ok(!!pub && pub.days.length === 3, 'public after all edit members agree');
    ok(!/甲的私人待辦|乙新增的全團待辦|租車|secret1|AB-123/.test(pubS), 'public data has no todos, expenses or bookings');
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
    await dlg.locator('input[type=password]').nth(0).fill(PASS);
    await C.fill('#c-pin', '1111'); await C.fill('#c-pin2', '1111');
    await dlg.locator('text=確認複製').click();
    await C.waitForURL(/#\/t\/[a-z0-9-]+\/itinerary/, { timeout: 15000 });
    await C.waitForSelector('#rcode', { timeout: 5000 });
    await C.check('#rc-ok'); await C.click('.modal >> text=完成');
    const copy = C.url().match(/#\/t\/([a-z0-9-]+)\//)[1];
    const sC = await sess(C, copy);
    made.push([sC.token, NAME + ' 副本']);
    await C.waitForTimeout(2500);
    const cs = await rpc('tfr_sync', { p_token: sC.token, p_since: 0 });
    const cDays = cs.docs.filter(d => d.c === 'day');
    ok(copy !== trip && cDays.length === 3 && JSON.stringify(cDays).includes('Brúarfoss'), 'copy created a new private trip with the stops');
    ok(!cs.docs.some(d => d.c === 'todo' || d.c === 'exp' || d.c === 'book'), 'copy has no todos, expenses or bookings');

    /* 7. log out -> 「你是誰？」 (no trip password needed) -> pick name + PIN */
    await B.goto(BASE + '#/t/' + trip + '/overview'); await settle(B);
    await B.click('.navfoot button[aria-label=登出]'); await B.click('.modal >> button:has-text("登出")');
    await B.waitForSelector('.whobtn', { timeout: 15000 });
    ok(/#\/j\//.test(B.url()) && !(await B.locator('#j-pass').count()), 'logout returns to 「你是誰？」 without asking the trip password again');
    ok(await B.evaluate(id => !localStorage.getItem('tfr.s.' + id) && !localStorage.getItem('tfr.c.' + id), trip), 'logout clears the session and cached data on this device');
    let dead = await rpcErr('tfr_sync', { p_token: sB.token, p_since: 0 });
    ok(/bad_session/.test(dead), 'logged-out token no longer works');
    await B.click('.whobtn:has-text("測試乙")'); await B.fill('#w-pin', '0000'); await B.click('form >> button:has-text("登入")');
    await B.waitForSelector('.err:has-text("尚餘 4 次")', { timeout: 8000 });
    ok(true, 'wrong PIN in the UI shows the remaining tries');
    await B.fill('#w-pin', PIN_B); await B.click('form >> button:has-text("登入")');
    await B.waitForURL(/overview/, { timeout: 15000 });
    sB = await sess(B, trip);
    ok(sB && sB.name === '測試乙', 'pick name + PIN logs in as 乙');

    /* 8. owner opens an account (no PIN) in the UI; the member sets the PIN at first login */
    await A.goto(BASE + '#/t/' + trip + '/members'); await settle(A);
    await A.fill('#mem-add', '測試丁'); await A.press('#mem-add', 'Enter'); await settle(A);
    await A.locator('.mlist li', { hasText: '測試丁' }).locator('button:has-text("開戶")').click();
    await A.locator('.modal input').first().fill('測試丁');
    await A.click('.modal >> button:has-text("開戶")'); await settle(A);
    ok((await A.locator('#main .mlist').innerText()).includes('測試丁'), 'owner opened an account for 丁');
    let g = await rpc('tfr_gate', { p_trip: trip, p_pass: PASS });
    ok(g.ok && g.members.some(m => m.name === '測試丁' && m.pin === false) && !JSON.stringify(g).includes('hash'), 'gate lists 丁 without a PIN (names only, no hashes)');
    const d1 = await rpc('tfr_pin_login', { p_gate: g.gate, p_name: '測試丁', p_pin: '2468' });
    ok(d1.ok && d1.role === 'edit', '丁 sets the PIN at first login');
    const d2 = await rpc('tfr_pin_login', { p_gate: g.gate, p_name: '測試丁', p_pin: '1111' });
    ok(d2.ok === false && d2.err === 'bad_pin' && d2.left === 4, 'the first PIN is now required (wrong PIN refused)');

    /* 9. 5 wrong PINs lock the member for 15 minutes; owner reset unlocks */
    let last;
    for (let k = 0; k < 4; k++) last = await rpc('tfr_pin_login', { p_gate: g.gate, p_name: '測試丁', p_pin: '1111' });
    ok(last.err === 'member_locked' && last.until, '5th wrong PIN locks the member');
    last = await rpc('tfr_pin_login', { p_gate: g.gate, p_name: '測試丁', p_pin: '2468' });
    ok(last.ok === false && last.err === 'member_locked', 'locked member cannot log in even with the right PIN');
    await A.evaluate(() => TFR.T.sync()); await A.goto(BASE + '#/t/' + trip + '/members'); await settle(A);
    ok((await A.locator('#main .mlist').innerText()).includes('暫時鎖定'), 'owner sees the lock');
    await A.locator('.mlist li', { hasText: '測試丁' }).locator('button[aria-label^="重設"]').click();
    await A.locator('.modal input').first().fill('1357');
    await A.click('.modal >> button:has-text("重設 PIN")'); await settle(A);
    dead = await rpcErr('tfr_sync', { p_token: d1.token, p_since: 0 });
    ok(/bad_session/.test(dead), 'PIN reset logs 丁 out everywhere');
    last = await rpc('tfr_pin_login', { p_gate: g.gate, p_name: '測試丁', p_pin: '1357' });
    ok(last.ok, 'owner reset PIN (and lock): 丁 logs in with the new PIN');

    /* 9b. shared packing list 「家庭」 = 甲 + 乙: 乙 sees it, 丁 (edit, not a member) only gets members + progress */
    await A.goto(BASE + '#/t/' + trip + '/packing'); await settle(A);
    await A.click('.listtabs .chip.add'); await A.fill('#sl-name', '家庭');
    await A.locator('.modal label.mrow', { hasText: '測試乙' }).locator('input').check();
    await A.click('.modal button:has-text("建立")'); await settle(A);
    ok(await A.locator('.listtabs .chip[aria-selected=true]').innerText().then(t => t.includes('家庭')), 'shared list 「家庭」 created and opened');
    await A.fill('#pk-name', '嬰兒尿片'); await A.click('.packbar .addbar button[type=submit]'); await settle(A); await settle(A);
    const bSync = JSON.stringify(await rpc('tfr_sync', { p_token: sB.token, p_since: 0 }));
    ok(bSync.includes('嬰兒尿片') && bSync.includes('家庭'), 'member 乙 receives the shared list and its item');
    const dSync = await rpc('tfr_sync', { p_token: last.token, p_since: 0 });
    const dJson = JSON.stringify(dSync), dItem = dSync.docs.find(d => d.c === 'pack' && d.d && d.d.scope === 's');
    ok(!dJson.includes('嬰兒尿片') && !dJson.includes('家庭') && dItem && dItem.d.hidden === true && dItem.d.done === false, 'non-member 丁 gets no list name or item text (progress only)');
    ok(/not_yours/.test(await rpcErr('tfr_write', { p_token: last.token, p_coll: 'pack', p_id: dItem.i, p_data: { done: true }, p_mode: 'update' })), 'non-member cannot change a shared item');
    ok(/not_member/.test(await rpcErr('tfr_write', { p_token: last.token, p_coll: 'pack', p_id: 'x1', p_data: { name: 'x', scope: 's', list: 'zz', members: ['測試甲'] }, p_mode: 'set' })), 'a shared item must include its writer as a member');

    /* 10. only the owner manages members */
    ok(/not_owner/.test(await rpcErr('tfr_member_add', { p_token: sB.token, p_name: 'x', p_pin: '', p_role: 'edit' })), 'non-owner cannot open accounts');
    ok(/not_owner/.test(await rpcErr('tfr_pin_reset', { p_token: sB.token, p_name: '測試甲', p_pin: '0000' })), 'non-owner cannot reset PINs');
    ok(/not_owner/.test(await rpcErr('tfr_member_set', { p_token: sB.token, p_name: '測試丁', p_role: null })), 'non-owner cannot remove members');
    ok(/not_owner/.test(await rpcErr('tfr_delete', { p_token: sB.token, p_confirm: NAME })), 'non-owner cannot delete the trip');
    ok(/owner_fixed/.test(await rpcErr('tfr_member_set', { p_token: sA.token, p_name: '測試甲', p_role: null })), 'owner cannot remove themself');
    await rpc('tfr_member_set', { p_token: sA.token, p_name: '測試丁', p_role: 'view' });
    ok(/read_only/.test(await rpcErr('tfr_write', { p_token: last.token, p_coll: 'todo', p_id: 'x', p_data: { text: 'x', scope: 'g' }, p_mode: 'set' })), 'owner sets 丁 to view-only: 丁 cannot write');

    /* 11. self-join switch */
    await A.goto(BASE + '#/t/' + trip + '/members'); await settle(A);
    await A.uncheck('#allow-join'); await settle(A);
    g = await rpc('tfr_gate', { p_trip: trip, p_pass: PASS });
    ok(g.join === false, 'owner turned 「允許新成員自行加入」 off');
    ok(/join_closed/.test(await rpcErr('tfr_pin_join', { p_gate: g.gate, p_name: '陌生人', p_pin: '1234' })), 'self-join refused while the switch is off');
    const E = await newPage(browser, errsC);
    await E.goto(BASE + '#/j/' + trip); await settle(E);
    await E.fill('#j-pass', PASS); await E.click('#join button[type=submit]');
    await E.waitForSelector('.whobtn', { timeout: 15000 });
    ok(!(await E.locator('text=我是新成員').count()) && (await E.locator('#main, body').first().innerText()).includes('擁有人已關閉自行加入'), '「你是誰？」 hides 我是新成員 when the switch is off');
    ok(!/join_closed/.test(await rpcErr('tfr_trip_settings', { p_token: sA.token, p_allow_join: true })) && (await rpc('tfr_gate', { p_trip: trip, p_pass: PASS })).join === true, 'switch back on');

    /* 12. owner recovery code -> new PIN (UI), old owner sessions end */
    ok((await rpc('tfr_owner_recover', { p_trip: trip, p_code: 'AAAA-BBBB-CCCC-DDDD', p_pin: '9999' })).ok === false, 'wrong recovery code refused');
    await E.click('text=擁有人忘記 PIN？');
    await E.fill('#r-code', CODE.toLowerCase().replace(/-/g, ' ')); await E.fill('#r-pin', '8642'); await E.fill('#r-pin2', '8642');
    await E.click('text=重設 PIN 並登入');
    await E.waitForURL(/overview/, { timeout: 15000 });
    const sE = await sess(E, trip);
    ok(sE && sE.name === '測試甲' && sE.owner === '測試甲', 'recovery code resets the owner PIN and logs in as owner');
    del[0] = sE.token;
    ok(/bad_session/.test(await rpcErr('tfr_sync', { p_token: sA.token, p_since: 0 })), 'owner\'s other sessions ended by the recovery');
    g = await rpc('tfr_gate', { p_trip: trip, p_pass: PASS });
    ok((await rpc('tfr_pin_login', { p_gate: g.gate, p_name: '測試甲', p_pin: '8642' })).ok, 'owner logs in with the new PIN');

    /* 13. the old name-only login is gone */
    ok(/Could not find the function|tfr_login/.test(await rpcErr('tfr_login', { p_trip: trip, p_pass: PASS, p_name: '測試甲' })), 'old tfr_login(trip, pass, name) no longer exists');

    /* 14. receipt photos (收據相片): one per expense, members only, editors add / remove (owner E is on the trip) */
    await E.goto(BASE + '#/t/' + trip + '/budget'); await settle(E);
    const pic = path.join(out, 'rcpt-test.png');
    fs.writeFileSync(pic, Buffer.from(await E.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 2400; c.height = 3200; const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, 2400, 3200); g.fillStyle = '#222'; g.font = '120px monospace';
      ['KAFFIHUS MYVATN', 'Kaffi 2x 1.380', 'Samtals 4.280 kr'].forEach((t, i) => g.fillText(t, 300, 600 + i * 200));
      return c.toDataURL('image/png').split(',')[1];
    }), 'base64'));
    await E.click('button:has-text("新增支出")');
    { const [fc] = await Promise.all([E.waitForEvent('filechooser'), E.click('.modal .rcdrop .btn, .modal .rcadd')]); await fc.setFiles(pic); }
    await E.waitForSelector('.modal .rcbig img, .modal .rcthumb img', { timeout: 10000 });
    await E.fill('.modal input.in >> nth=0', '收據測試');
    await E.fill('.modal input.big', '4280');
    await E.click('.modal .row.end .btn.pri');
    await E.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 15000 }); await settle(E);
    const rx = await E.evaluate(() => (TFR.T.all('exp').find(e => e.item === '收據測試') || {}).rcpt);
    ok(rx && /^[0-9a-f-]{36}$/.test(rx.id) && /^data:image\/jpeg/.test(rx.thumb) && Math.max(rx.w, rx.h) === 1600, 'expense saved with a resized receipt photo (long edge 1600) and a thumbnail');
    ok(await E.locator('.rcmini img').count() === 1, 'expense list shows the receipt thumbnail');
    await E.click('.rcmini');
    ok(await E.waitForFunction(() => { const i = document.querySelector('.rview .rvstage img'); return i && i.src.startsWith('blob:'); }, null, { timeout: 10000 }).then(() => true, () => false), 'viewer opens the full photo');
    await E.keyboard.press('Escape');
    ok((await rpc('tfr_file_get', { p_token: sB.token, p_id: rx.id })).mime === 'image/jpeg', 'another member can read the photo');
    ok((await rpc('tfr_file_get', { p_token: last.token, p_id: rx.id })).mime === 'image/jpeg', 'a view-only member can read the photo');
    ok(/read_only/.test(await rpcErr('tfr_file_put', { p_token: last.token, p_b64: 'AAAA', p_mime: 'image/jpeg' })), 'view-only member cannot upload a photo');
    ok(/read_only/.test(await rpcErr('tfr_file_del', { p_token: last.token, p_id: rx.id })), 'view-only member cannot remove a photo');
    ok(/not_found/.test(await rpcErr('tfr_file_get', { p_token: sC.token, p_id: rx.id })), 'another trip cannot read the photo');
    ok(/not_found/.test(await rpcErr('tfr_file_del', { p_token: sC.token, p_id: rx.id }).then(() => rpcErr('tfr_file_get', { p_token: sC.token, p_id: rx.id }))) &&
      (await rpc('tfr_file_get', { p_token: sB.token, p_id: rx.id })).mime === 'image/jpeg', 'another trip cannot remove the photo');
    ok(/too_large/.test(await rpcErr('tfr_file_put', { p_token: sB.token, p_b64: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(600 * 1024, 1)]).toString('base64'), p_mime: 'image/jpeg' })), 'photo over 600 KB refused');
    ok(/bad_data/.test(await rpcErr('tfr_file_put', { p_token: sB.token, p_b64: Buffer.alloc(500, 1).toString('base64'), p_mime: 'image/jpeg' })), 'bytes that are not an image refused');
    ok(!JSON.stringify(await rpc('tfr_public_get', { p_trip: trip }).catch(() => null)).includes(rx.id), 'public view never includes receipt photos');
    await E.click('li.exprow:has-text("收據測試") button[aria-label^="編輯"]');
    await E.click('.modal .btn.danger'); await settle(E); await E.waitForTimeout(1500);
    ok(/not_found/.test(await rpcErr('tfr_file_get', { p_token: sB.token, p_id: rx.id })), 'deleting the expense deletes its photo');

    /* 15. 每人自選顏色: the avatar colour is seen by everyone, the icon theme only by the member who chose it */
    ok((await rpc('tfr_member_style', { p_token: sB.token, p_color: '#0F7C78', p_theme: { mode: 'mono', mono: '#6B4FA0' } })).ok, 'member saves an avatar colour and a 單色 icon theme');
    {
      const yB = await rpc('tfr_sync', { p_token: sB.token, p_since: 0 }), yE = await rpc('tfr_sync', { p_token: sE.token, p_since: 0 });
      ok((yE.members.find(m => m.name === sB.name) || {}).color === '#0F7C78', 'other members see the chosen avatar colour');
      ok(yB.theme && yB.theme.mode === 'mono' && yB.theme.mono === '#6B4FA0' && !yE.theme, 'icon theme is returned only to the member who chose it');
      const gw = await rpc('tfr_gate', { p_trip: trip, p_pass: PASS });
      ok((gw.members.find(m => m.name === sB.name) || {}).color === '#0F7C78', '「你是誰？」 list shows the chosen avatar colour');
    }
    ok(/bad_data/.test(await rpcErr('tfr_member_style', { p_token: sB.token, p_color: '#FF0000', p_theme: null })), 'colour outside the palette refused');
    ok(/bad_data/.test(await rpcErr('tfr_member_style', { p_token: sB.token, p_color: '', p_theme: { mode: 'neon' } })), 'unknown theme mode refused');
    ok(/bad_data/.test(await rpcErr('tfr_member_style', { p_token: sB.token, p_color: '', p_theme: { mode: 'custom', custom: { hacker: '#1D6FB0' } } })), 'unknown section in a custom theme refused');
    ok((await rpc('tfr_member_style', { p_token: last.token, p_color: '#B4530A', p_theme: null })).ok, 'a view-only member can pick their own colour');
    ok((await rpc('tfr_member_style', { p_token: sB.token, p_color: '', p_theme: null })).ok &&
      !((await rpc('tfr_sync', { p_token: sB.token, p_since: 0 })).members.find(m => m.name === sB.name) || {}).color, 'empty colour returns to the automatic colour');
    await E.goto(BASE + '#/t/' + trip + '/mycolor'); await settle(E);
    await E.click('.swgrid[aria-label="頭像顏色"] .swb[aria-label="玫紅"]');
    await E.click('.segbtn:has-text("單色")');
    {
      let yE = null;
      for (let k = 0; k < 16; k++) {   // two saves in a row: wait until the server has both (up to 8 s)
        await E.waitForTimeout(500);
        yE = await rpc('tfr_sync', { p_token: sE.token, p_since: 0 });
        if ((yE.members.find(m => m.name === sE.name) || {}).color === '#B3306B' && yE.theme && yE.theme.mode === 'mono') break;
      }
      ok((yE.members.find(m => m.name === sE.name) || {}).color === '#B3306B' && yE.theme && yE.theme.mode === 'mono', '我的顏色 page saves the avatar colour and icon mode');
      ok(await E.evaluate(() => /--c:/.test((document.getElementById('tfr-theme') || {}).textContent || '')), '單色 theme recolours the icons on this screen');
    }
    await E.click('.mcreset'); await E.waitForTimeout(1500);
    ok(!(await rpc('tfr_sync', { p_token: sE.token, p_since: 0 })).theme && !await E.evaluate(() => ((document.getElementById('tfr-theme') || {}).textContent || '').trim()), '還原預設 clears the icon theme');

    ok(errsB.length === 0 && errsC.length === 0, 'no browser errors for 乙 / visitor' + (errsB.concat(errsC).length ? ' :: ' + errsB.concat(errsC).join(' | ') : ''));
  } catch (e) {
    const ers = errsA.concat(errsB, errsC);
    ok(false, 'unexpected: ' + e.message + (ers.length ? ' :: browser errors: ' + ers.join(' | ') : ''));
  } finally {
    for (const [tok, name] of made) {
      try { await rpc('tfr_delete', { p_token: tok, p_confirm: name }); console.log('cleanup: deleted', name); } catch (e) { console.log('cleanup FAILED for', name, e.message); fails++; }
    }
    await browser.close(); srv.kill(); fs.rmSync(out, { recursive: true, force: true });
    console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
    process.exit(fails ? 1 : 0);
  }
})();
