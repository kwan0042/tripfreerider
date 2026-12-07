/* tripfreerider: stands in for Claude's window.claude.use('db' | 'user').
   Data lives in Supabase behind the trip password (see supabase/migrations).
   Same small API the page already uses: db.doc(path) / db.collection(name)
   with set / update / delete / onSnapshot, plus user.id() / profiles(). */
(() => {
  const CFG = {
    url: 'https://gxpprixomvlkwqqlbuiu.supabase.co',
    key: 'sb_publishable_mCKiEiIk7m_cEN1QMNGPcA_DGthWRj2' // public key: tables are closed, only the trip_* functions answer
  };
  const SK = 'tfr-sess', NK = 'tfr-name';
  const ls = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)) } catch (e) { return null } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} }
  };
  let sess = ls.get(SK);
  if (!sess || typeof sess.token !== 'string' || typeof sess.name !== 'string') sess = null;

  const fail = (code, message) => { const e = new Error(message || code); e.code = code; return e };
  async function rpc(fn, args) {
    let r;
    try {
      r = await fetch(CFG.url + '/rest/v1/rpc/' + fn, {
        method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', apikey: CFG.key },
        body: JSON.stringify(args)
      });
    } catch (e) { throw fail('unavailable', 'network') }
    const t = await r.text(); let j = null;
    try { j = t ? JSON.parse(t) : null } catch (e) {}
    if (!r.ok) {
      const m = String((j && j.message) || '');
      throw fail(m === 'bad_session' ? 'unauthenticated' : m === 'locked' ? 'locked' : m === 'not_found' ? 'not_found'
        : (m === 'too_large' || m === 'too_many') ? 'quota_exceeded' : (r.status >= 500 || r.status === 429) ? 'unavailable' : 'failed',
        m || ('HTTP ' + r.status));
    }
    return j;
  }

  /* ---------- login gate ---------- */
  let loginDone; const loggedIn = new Promise(r => { loginDone = r });
  const css = `#tfr-gate{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;padding:20px;background:#0b2545;color:#fff;font:16px/1.5 "Noto Sans TC",system-ui,sans-serif}
#tfr-gate[hidden]{display:none}
#tfr-gate form{width:min(380px,100%);display:grid;gap:14px}
#tfr-gate h1{margin:0;font-size:clamp(30px,8vw,42px);line-height:1.1;font-weight:900}
#tfr-gate p{margin:0;color:#c9d6e8}
#tfr-gate label{display:grid;gap:6px;font-weight:500}
#tfr-gate input{font:inherit;font-size:18px;padding:12px 14px;border-radius:10px;border:0;background:#fff;color:#111;min-height:48px}
#tfr-gate input:focus-visible,#tfr-gate button:focus-visible,#tfr-me:focus-visible{outline:3px solid #ffb703;outline-offset:2px}
#tfr-gate button{font:inherit;font-weight:700;font-size:18px;min-height:50px;border:0;border-radius:10px;background:#d62839;color:#fff;cursor:pointer}
#tfr-gate button:disabled{opacity:.6}
#tfr-gate .e{color:#ffb4b4;min-height:1.5em;font-weight:500}
#tfr-me{position:fixed;top:8px;right:8px;z-index:9000;font:13px/1 "Noto Sans TC",system-ui,sans-serif;padding:7px 10px;border-radius:99px;border:1px solid rgba(255,255,255,.35);background:rgba(11,37,69,.85);color:#fff;cursor:pointer;max-width:60vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#tfr-me.off{background:#8a1c1c;border-color:#ffb4b4}`;
  let gateEl = null, meEl = null, offline = false;
  function mount(fn) { if (document.body) fn(); else document.addEventListener('DOMContentLoaded', fn, { once: true }) }
  function addStyle() { if (document.getElementById('tfr-css')) return; const s = document.createElement('style'); s.id = 'tfr-css'; s.textContent = css; document.head.appendChild(s) }
  function showGate(msg) {
    mount(() => {
      addStyle();
      if (!gateEl) {
        gateEl = document.createElement('div'); gateEl.id = 'tfr-gate';
        gateEl.setAttribute('role', 'dialog'); gateEl.setAttribute('aria-modal', 'true'); gateEl.setAttribute('aria-labelledby', 'tfr-h');
        gateEl.innerHTML = '<form novalidate><h1 id="tfr-h">冰島環島 9 日 8 夜</h1><p>同行者專用。入一次行程密碼，呢部機之後會記住。</p>' +
          '<label>你嘅名（同行嘅人會見到）<input name="n" maxlength="40" autocomplete="nickname" required></label>' +
          '<label>行程密碼<input name="p" type="password" inputmode="numeric" autocomplete="current-password" required></label>' +
          '<p class="e" role="alert"></p><button>入去</button></form>';
        document.body.appendChild(gateEl);
        const f = gateEl.querySelector('form'), n = f.elements.n, p = f.elements.p, e = f.querySelector('.e'), b = f.querySelector('button');
        n.value = ls.get(NK) || '';
        f.addEventListener('submit', async ev => {
          ev.preventDefault();
          const name = n.value.trim().slice(0, 40), pass = p.value;
          if (!name) { e.textContent = '請入你嘅名'; n.focus(); return }
          if (!pass) { e.textContent = '請入行程密碼'; p.focus(); return }
          b.disabled = true; e.textContent = '';
          try {
            const r = await rpc('trip_login', { p_pass: pass, p_name: name });
            if (!r || !r.ok) { e.textContent = '密碼唔啱，再試吓。'; p.select(); return }
            const was = sess && sess.name;
            sess = { token: r.token, name: r.name }; ls.set(SK, sess); ls.set(NK, r.name);
            p.value = ''; gateEl.hidden = true;
            if (was && was !== r.name) { location.reload(); return }
            showMe(); loginDone(); sync();
          } catch (err) {
            e.textContent = err.code === 'locked' ? '試錯太多次，15 分鐘後再試。' : '連唔到伺服器，檢查吓網絡再試。';
          } finally { b.disabled = false }
        });
      }
      gateEl.querySelector('.e').textContent = msg || '';
      gateEl.hidden = false;
      const f = gateEl.querySelector('form');
      (f.elements.n.value ? f.elements.p : f.elements.n).focus();
    });
  }
  function showMe() {
    mount(() => {
      addStyle();
      if (!meEl) {
        meEl = document.createElement('button'); meEl.id = 'tfr-me'; meEl.type = 'button';
        meEl.addEventListener('click', () => {
          if (!sess) return;
          if (window.confirm('「' + sess.name + '」要喺呢部機登出？之後要再入行程密碼。')) { ls.set(SK, null); location.reload() }
        });
        document.body.appendChild(meEl);
      }
      meEl.classList.toggle('off', offline);
      meEl.textContent = sess ? (offline ? '離線，重試緊… · ' : '') + sess.name + ' · 登出' : '';
      meEl.setAttribute('aria-label', sess ? (offline ? '離線，重試緊。' : '') + '以「' + sess.name + '」身份登入，撳一下登出' : '');
    });
  }
  function relogin() { sess = null; ls.set(SK, null); showGate('請再入一次行程密碼。') }
  function setOff(v) { if (offline !== v) { offline = v; if (sess) showMe() } }

  /* ---------- local copy + listeners ---------- */
  const D = new Map(), DL = new Map(), CL = new Map();
  let rev = 0, synced = false, busy = false, again = false, tm = null, started = false;
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
  const meta = { fromCache: false, hasPendingWrites: false };
  const dsnap = path => { const d = D.get(path); return { id: path.split('/')[1], ref: { path }, exists: d != null, data: () => clone(d), metadata: meta } };
  const csnap = c => {
    const docs = [];
    for (const [k, v] of D) if (k.startsWith(c + '/')) docs.push({ id: k.slice(c.length + 1), ref: { path: k }, exists: true, data: () => clone(v), metadata: meta });
    return { docs, size: docs.length, empty: !docs.length, metadata: meta, forEach: f => docs.forEach(f), docChanges: () => [] };
  };
  const call = (fn, s) => { try { fn(s) } catch (e) { setTimeout(() => { throw e }) } };
  function emit(keys) {
    const colls = new Set();
    keys.forEach(k => { colls.add(k.split('/')[0]); const L = DL.get(k); if (L) L.forEach(fn => call(fn, dsnap(k))) });
    colls.forEach(c => { const L = CL.get(c); if (L) L.forEach(fn => call(fn, csnap(c))) });
  }
  function emitAll() {
    DL.forEach((L, k) => L.forEach(fn => call(fn, dsnap(k))));
    CL.forEach((L, c) => L.forEach(fn => call(fn, csnap(c))));
  }
  function listen(M, key, next, snap) {
    if (typeof next !== 'function') return () => {};
    let L = M.get(key); if (!L) M.set(key, L = new Set());
    L.add(next);
    if (synced) setTimeout(() => { if (L.has(next)) call(next, snap(key)) }, 0);
    return () => L.delete(next);
  }

  /* ---------- sync: poll for changes (4 s while open, 30 s in background) ---------- */
  function plan() { clearTimeout(tm); tm = setTimeout(sync, document.hidden ? 30000 : offline ? 8000 : 4000) }
  async function sync() {
    if (!sess) return;
    if (busy) { again = true; return }
    busy = true;
    try {
      const r = await rpc('trip_sync', { p_token: sess.token, p_since: rev });
      if (typeof r.rev === 'number' && r.rev < rev) { rev = 0; D.clear(); again = true; return }
      const ch = new Set();
      for (const x of r.docs || []) {
        const k = x.c + '/' + x.i;
        if (x.d == null) { if (D.delete(k)) ch.add(k) } else { D.set(k, x.d); ch.add(k) }
      }
      if (typeof r.rev === 'number') rev = Math.max(rev, r.rev);
      setOff(false);
      if (!synced) { synced = true; emitAll() } else if (ch.size) emit(ch);
    } catch (e) {
      if (e.code === 'unauthenticated') relogin(); else setOff(true);
    } finally {
      busy = false;
      if (again) { again = false; setTimeout(sync, 0) } else if (sess) plan();
    }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && sess) sync() });
  window.addEventListener('online', () => { if (sess) sync() });

  async function write(path, mode, data) {
    await loggedIn;
    const [c, i] = path.split('/');
    try {
      await rpc('trip_write', { p_token: sess.token, p_coll: c, p_id: i, p_data: data == null ? null : data, p_mode: mode });
    } catch (e) {
      if (e.code === 'unauthenticated') { relogin(); throw fail('unavailable', 'session') }
      throw e;
    }
    setTimeout(sync, 30);
  }
  const ID = /^[A-Za-z0-9_-]{1,64}$/;
  const rid = () => { const a = new Uint8Array(20); crypto.getRandomValues(a); return [...a].map(b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('') };
  function docRef(path) {
    const [c, i] = String(path).split('/');
    if (!ID.test(c || '') || !ID.test(i || '')) throw fail('failed', 'bad path ' + path);
    const p = c + '/' + i;
    return {
      id: i, path: p,
      get: async () => { await loggedIn; if (!synced) await new Promise(r => { const off = listen(DL, p, () => { off(); r() }, dsnap) }); return dsnap(p) },
      set: d => write(p, 'set', d),
      update: d => write(p, 'update', d),
      delete: () => write(p, 'delete', null),
      onSnapshot: (next) => listen(DL, p, next, dsnap)
    };
  }
  function collRef(c) {
    if (!ID.test(String(c))) throw fail('failed', 'bad collection ' + c);
    return { id: c, path: c, doc: id => docRef(c + '/' + (id || rid())), onSnapshot: (next) => listen(CL, c, next, csnap) };
  }
  const db = Object.freeze({ doc: docRef, collection: collRef });
  const user = Object.freeze({
    id: async () => sess ? sess.name : null,
    me: async () => ({ id: sess ? sess.name : '', name: sess ? sess.name : '', isMe: true }),
    can: async () => true, isOwner: async () => false, canEdit: async () => true,
    profiles: async ids => { const o = {}; [].concat(ids || []).forEach(x => { o[x] = { id: x, name: String(x || ''), isMe: !!sess && x === sess.name } }); return o }
  });
  function start() { if (started) return; started = true; sync() }
  window.claude = Object.freeze({
    use: async name => {
      if (name === 'db') { await loggedIn; start(); return db }
      if (name === 'user') { await loggedIn; return user }
      return null;
    }
  });

  if (sess) { loginDone(); showMe() } else showGate('');
})();
