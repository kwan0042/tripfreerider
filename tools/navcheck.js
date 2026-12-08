/* Check that 導航 links open the right place on Google Maps.
   Input: JSON array of [label, kind, name, lat, lon, nav] (nav = the text MB.navUrl sends as the destination).
   For each row it opens exactly the link the app builds (https://www.google.com/maps/dir/?api=1&destination=<nav>)
   in headless Chromium and reads where Google put the destination (the last !1d<lon>!2d<lat> in the resolved URL).
   km = distance from the stored point; null = Google did not settle on one place (text too vague: refine it).
   Usage: node tools/navcheck.js places.json out.json   (no keys needed; keep it to a few dozen lookups) */
const { chromium } = require('playwright'); const fs = require('fs');
const [,, IN, OUT] = process.argv; const rows = JSON.parse(fs.readFileSync(IN, 'utf8'));
const dist = (a, b, c, d) => { const R = 6371, r = x => x * Math.PI / 180; const x = r(d - b) * Math.cos(r((a + c) / 2)), y = r(c - a); return R * Math.sqrt(x * x + y * y); };
(async () => {
  const br = await chromium.launch(); const ctx = await br.newContext({ locale: 'en-US', viewport: { width: 1200, height: 900 } }); const pg = await ctx.newPage();
  const out = [], seen = {};
  for (const [day, kind, name, lat, lon, nav] of rows) {
    let o = seen[nav];
    if (!o) {
      o = { nav };
      try {
        await pg.goto('https://www.google.com/maps/dir/?api=1&hl=en&destination=' + encodeURIComponent(nav), { waitUntil: 'domcontentloaded', timeout: 30000 });
        try { await pg.waitForURL(/!2d-?\d/, { timeout: 15000 }); } catch (e) { }
        await pg.waitForTimeout(1200);
        const url = pg.url(); const all = [...url.matchAll(/!1d(-?\d+\.\d+)!2d(-?\d+\.\d+)/g)];
        if (all.length) { const m = all[all.length - 1]; o.glon = +m[1]; o.glat = +m[2]; }
        o.dest = decodeURIComponent((url.match(/\/maps\/dir\/[^/]*\/([^/@]+)/) || [])[1] || '').replace(/\+/g, ' ');
      } catch (e) { o.err = e.message.slice(0, 80); }
      seen[nav] = o; await pg.waitForTimeout(700);
    }
    const r = Object.assign({ day, kind, name }, o, { km: o.glat != null ? +dist(lat, lon, o.glat, o.glon).toFixed(2) : null });
    out.push(r); console.log(String(r.km).padStart(6), '|', day, name, '→', r.dest || r.err || '(unresolved)');
  }
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  await br.close();
})();
