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
