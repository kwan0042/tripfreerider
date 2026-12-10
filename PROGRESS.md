# tripfreerider v2 — progress log (for handover)

Read this first if you are continuing the work. Newest status at the top of "Status".

## Goal
Turn tripfreerider (was a single shared Iceland trip page) into a general, no-login
travel planner anyone can use, following the approved design canvas
(Claude design artifact "tripfreerider 介面設計預覽", slug 53228c09-bd8d-49cb-a89d-9c01c3109e70).
UI copy: 書面中文 (Traditional Chinese, written style). Place names: real local names (Icelandic etc.), not Chinese translations.

Pages (hash routes, sidebar layout, small type 13px):
- `#/` landing: my trips (stored on this device), join trip (code + password + name), create trip, explore public trips
- `#/new` create trip (3 steps: basics, members note, password/share)
- `#/p/<id>` public read-only view of a published trip + "copy to my trips"
- `#/t/<id>/overview|itinerary|calendar|map|checklist|packing|budget|info|members`

## Hard requirements from the user
- Cheapest possible Vercel + Mapbox usage:
  - Vercel: static files only, no functions, no image optimisation, long-cache hashed assets, system fonts (no web fonts).
  - Mapbox GL JS only on the Map page, loaded lazily, ONE map instance per page load (billing = map loads).
  - Itinerary page map = Mapbox Static Images API (one image per day, lazy, stable URL so the browser caches it).
  - Directions API called only when a day's stops change (result + signature stored in the day doc, shared by everyone).
  - Place search only on submit (Search Box /forward), never per keystroke.
- Itinerary must use Mapbox too (static image).
- Group (全團) vs personal (個人) for todos and packing; personal items of others are hidden server-side (only owner + done flag returned).
- Budget: per-expense currency, live daily rates from Frankfurter (api.frankfurter.dev / .app, free, no key), cached per day in localStorage; CAD (加幣) must be supported; display currency switch (HKD/CAD/ISK/EUR...).
- Public trips: only if ALL edit members agree (votes); public view shows only days/stops/route; notes and stay names optional; budget only as a rounded per-person range (optional); never todos, packing, expenses, info, members, booking refs.
- Never commit the Iceland trip password. Commit as `kwan0042 <90717173+kwan0042@users.noreply.github.com>` (Vercel Hobby blocks other authors).

## Infra facts
- Repo: github.com/kwan0042/tripfreerider- ; Vercel auto-deploys `main` (static, preset Other, no build; index.html committed).
- Supabase project ref `gxpprixomvlkwqqlbuiu`, URL https://gxpprixomvlkwqqlbuiu.supabase.co, publishable key `sb_publishable_mCKiEiIk7m_cEN1QMNGPcA_DGthWRj2`.
- Old v1 schema `trip` (functions trip_login/trip_sync/trip_write) holds only test tombstones; keep it, v2 uses schema `tfr`.
- Mapbox public token: NOT in the repo (GitHub push protection blocks it). It is stored in Supabase
  table `tfr.config` (key `mapbox_token`) and served to the browser by `public.tfr_config()`; the app caches it in localStorage.
  Read it with SQL if you need it: `select value from tfr.config where key = 'mapbox_token';`
- Cloud env "tripfreerider" allows api.mapbox.com and the Supabase host (Frankfurter is NOT allowed there; mock it in tests).
- Mapbox-derived data for the Iceland seed (coordinates, per-day routes) was generated in the earlier session; seed lives in `supabase/seed_iceland.sql` (see below) once written.

## Plan / checklist
1. [x] Write v2 migration `supabase/migrations/20261208000000_tfr_multitrip.sql` (schema tfr + public.tfr_* RPCs)
2. [x] Apply migration (+ tfr.config table and tfr_config() RPC for the Mapbox token) to Supabase; run security advisors
3. [x] Seed Iceland trip (id `iceland-2027`, edit password hash copied from `trip.secret`, latest 9-day itinerary with Mapbox routes)
4. [x] Frontend: `src/app/` (index.html template, app.css, app.js, sw.js) + `tools/build.py` -> root `index.html`, `assets/app.<hash>.js|css`, `sw.js`, `manifest.webmanifest`
5. [x] vercel.json: cache headers, CSP (self, supabase, api.mapbox.com, events.mapbox.com, frankfurter), noindex; disable preview deploys for the work branch
6. [x] Tests: Playwright e2e against live Supabase (create trip, join, sync between two browsers, personal redaction, publish votes, public view)
7. [~] Review, merge to main, push (= deploy) DONE; smoke-test the live URL PENDING (URL unknown)
8. [x] Update README

## Status
Rule from the user: after EVERY finished step, update this file first, then commit and push to GitHub (branch `claude/v2-planner`).

- 2026-12-07: step 2 DONE. Migration `tfr_multitrip` applied; Mapbox token inserted into tfr.config; trips row `iceland-2027` created (edit_hash copied from trip.secret).
  Security advisors: only expected findings (RLS on with no policies = intended, tables reachable only via SECURITY DEFINER RPCs; tfr_* RPCs executable by anon = intended, every RPC checks a session token or password itself).
- 2026-12-07: step 3 DONE. iceland-2027 has meta/trip + day/d01..d09 (stops, coords, Mapbox route km/min/legs + encoded polyline).
  Generator: `tools/seed_iceland.py` (input `tools/iceland_routes.json`) -> `supabase/seed_iceland.sql`; loaded through the live
  tfr_login/tfr_write RPCs (temporary member `seed` removed afterwards). Login: trip code `iceland-2027` + the old trip password (ask the user; never commit it).
  R3 COZY Studio (D5 stay) confirmed by the user to be in Egilsstaðir (2026-12-07); d05 note updated live and in the seed.
- 2026-12-07: step 4 IN PROGRESS.
  Done: `src/app/core.js` (helpers h()/D/money/LS, rpc, MY device trip list, T store with optimistic writes + offline queue + 20 s incremental sync,
  router, sidebar shell), `services.js` (MB Mapbox helpers: token, staticUrl, overviewUrl, ensureRoute, search, gl lazy-load; FX rates),
  `p_home.js` (landing, join, create 3-step, share dialog, public view + copy), `app.css`, `index.html`, `sw.js`, `manifest`, `tools/build.py`.
  Extra migration `20261208010000_tfr_member_set.sql` applied (change member role / remove member).
  Smoke-tested in Chromium: landing renders, create trip works against live Supabase, sidebar sync OK.
  TODO: `p_plan.js` (overview, itinerary, calendar, map) and `p_prep.js` (checklist, packing, budget, info, members).
  2026-12-07: page work split: `p_plan.js`+`plan.css` (overview, itinerary, calendar, map) and `p_prep.js`+`prep.css`
  (checklist, packing, budget, info, members). First attempt stopped at a usage limit before writing files; restarted.
  `tools/build.py <dir>` builds into another folder (for parallel local tests); CSS = app.css + plan.css + prep.css.
- 2026-12-07: step 5 DONE (done early, independent of step 4): vercel.json = immutable cache for /assets, no-cache for the rest,
  CSP (self + Supabase + api.mapbox.com/events.mapbox.com + Frankfurter/open.er-api), noindex, `git.deploymentEnabled` off for `claude/**`.
  .vercelignore excludes src/, supabase/, tests/, tools/, docs. CSP still needs a check with Mapbox GL in step 6.
  2026-12-07: `p_plan.js` + `plan.css` DONE (overview, itinerary with edit mode, calendar month/timeline + .ics export, map with ONE GL
  instance kept in UI.map). Agent-tested on throwaway trips (all passed, trips deleted). Known gaps: stop reorder = up/down buttons
  (no drag), map has no fuel/supermarket POI layers (cost), todos in .ics are all-day events. `p_prep.js` still being written.
- 2026-12-07: step 4 DONE. `p_prep.js` + `prep.css` (checklist, packing, budget with FX + CAD + display currency + settlement,
  info, members with roles / passwords / publish votes / delete). Agent-tested (11 throwaway trips, all deleted): personal redaction,
  CAD->HKD conversion, offline manual rate, 3-person settlement, publish flow (public_get has no private data), view role.
  Fixes applied: `header.top` CSS scope, sync re-renders when hasView changes. Full bundle built (assets/app.<hash>.js ~155 KB).
  Known gaps: settlement share counts joined + planned people; start-date change does not move todo/expense dates.
- 2026-12-07: step 6 DONE. `node tests/e2e.js` (builds to a temp dir, serves with vercel.json headers incl. CSP, live Supabase,
  throwaway trips deleted at the end, Frankfurter mocked): 30/30 PASS — all 9 trip pages render with no errors under CSP, GL map loads
  (1 canvas), static itinerary image, CAD->HKD, join via link, personal redaction (UI + raw sync), live sync between two users,
  publish needs all editors, public data has no todos/expenses and budget only as a range, public view + copy, view-only cannot write.
- 2026-12-07: step 8 DONE (README rewritten for v2).
- 2026-12-07: step 7 MOSTLY DONE: main fast-forwarded to dcbcf18 (v2) -> Vercel auto-deploys main.
  Live smoke test NOT done: the Vercel project is not in the Vercel account connected to this session (team CHOPSBOOK only has
  `chopsbook`), the production URL is unknown, and the sandbox proxy blocks *.vercel.app. The identical build passed tests/e2e.js
  with the same vercel.json headers. TODO when someone has the URL: open it, create a test trip, check map + itinerary images load,
  delete the test trip; then restrict the Mapbox token to that domain (Mapbox dashboard -> token -> URL restrictions).
  Note: pushing to main triggers a production build; PROGRESS-only commits go to claude/v2-planner only (branch deploys are off).
  Tests must NOT log in to the real trip iceland-2027 (it would add a member); create throwaway trips and delete them (tfr_delete).
- 2026-12-07: step 1 done (migration written, not yet applied). Work branch: `claude/v2-planner`.

## Next request from the user (2026-12-07) — APPROVED (flow + decisions A/B/C below)
Replace "trip password + any name" login with per-member accounts:
1. Entry stays: share link `/#/j/<code>` or home page code + trip password (gate only).
2. Then "你是誰？": pick your name from the trip's members + 4-digit PIN, or 「我是新成員」 = new name + set 4-digit PIN (twice).
3. Owner (trip creator): in 成員與設定 can add members (name + initial PIN, or blank = member sets PIN at first login),
   reset a PIN, change role, remove. Existing members without a PIN set one at their first login.
4. Device remembers the session; 登出 returns to 「你是誰？」.
Security: PIN bcrypt-hashed; per-member throttle 5 wrong -> 15 min lock, plus the existing IP throttle; remove the old
`tfr_login(trip, pass, name)` (it lets anyone act as any name).
User decisions (2026-12-07):
- A: DROP the view-only password; roles are per member (擁有人 / 可編輯 / 只可檢視), set by the owner.
- B: self-join allowed by default; the owner has a switch 「允許新成員自行加入」 (off = only owner-created members).
- C: at trip creation show a one-time 擁有人復原碼 (store bcrypt hash only); with trip code + recovery code the owner can reset their own PIN.

### PIN login — work log (newest last)
- 2026-12-07: P1 DONE. Migration `supabase/migrations/20261209000000_tfr_pin_login.sql` applied (name `tfr_pin_login`).
  tfr.members + pin_hash/fail_count/locked_until; tfr.trips + owner/allow_join/recovery_hash, view_hash dropped; new table tfr.gates
  (gate tokens, 2 h). RPCs: tfr_gate(trip,pass) -> {gate, owner, join, members[{name,pin}]}, tfr_whois(gate), tfr_pin_login(gate,name,pin)
  (member without PIN: this PIN becomes theirs), tfr_pin_join(gate,name,pin) (allow_join, name_taken), tfr_set_pin(token,old,new),
  tfr_owner_recover(trip,code,pin) (returns a session), tfr_logout(token) -> fresh gate + member list,
  tfr_create(pass,name,pin,meta) -> session + one-time `recovery` code; owner only: tfr_member_add(token,name,pin|'' ,role),
  tfr_pin_reset(token,name,pin|''), tfr_trip_settings(token,allow_join), tfr_recovery_new(token), tfr_set_pass(token,new),
  tfr_member_set (owner cannot be changed/removed), tfr_delete. tfr_sync adds owner, join, members[].pin/.locked (hasView gone).
  Removed: tfr_login, old tfr_create/tfr_set_pass(kind). Wrong PIN -> {ok:false, err:'bad_pin', left} ; 5th -> {err:'member_locked', until} (15 min).
  Throttles per IP: login 8, pin 20, join 20, recover 5 per 15 min. Advisors: only the expected findings (as in step 2).
  API smoke-tested on a throwaway trip (deleted). PRODUCTION FRONTEND IS BROKEN FOR JOINING until the new build is deployed.
  iceland-2027 owner: see P4 (was set with
  `insert into tfr.members (trip_id,name,role) values ('iceland-2027','<name>','edit'); update tfr.trips set owner='<name>' where id='iceland-2027';`
  — the owner sets a PIN at first login and can make a recovery code in 成員與設定).
- 2026-12-07: P2 DONE. Frontend: core.js (MY.gate/setGate/dropGate/signOut, T.owner/T.join/T.isOwner, App.askLogout/logout ->
  tfr_logout gives a fresh gate, clears session + cached docs + queue, goes to #/j/<id>), p_home.js (joinForm = code + trip password ->
  tfr_gate -> #/j/<id>; whoCard 「你是誰？」 list / PIN / first-login PIN twice / 我是新成員; recoverCard (code + new PIN);
  recoveryBox/recoveryModal (must tick 「我已抄低」); create = 4 steps (3: trip password + PIN twice, 4: recovery code; days are uploaded
  before step 4); copyPublic asks PIN and shows the recovery modal), p_prep.js members page (owner: 為成員開戶, 開戶 for planned names,
  role select, 重設 PIN, remove; 擁有人設定 card: 允許新成員自行加入 / 旅程密碼 / 產生新的復原碼; 我的帳戶: 更改我的 PIN;
  danger: 登出 / 從此裝置移除旅程 / 刪除 (owner only)). View-password UI removed. CSS: .in.pin .wholist .whobtn .rcode .switch.
  Gate kept in localStorage `tfr.g.<id>` (115 min client-side, 2 h server-side).
- 2026-12-07: P3 DONE. tests/e2e.js rewritten for the PIN flow: 61/61 PASS (create + recovery step, gate, self-join, logout -> 你是誰,
  name + PIN, wrong-PIN counter, owner 開戶 without PIN + first-login PIN, 5-wrong lock + owner reset unlock, non-owner refused,
  owner cannot remove self, view role read-only, self-join switch (API + UI), recovery code via UI ends old owner sessions,
  tfr_login gone). Throwaway trips deleted. README updated.
- 2026-12-07: P4 DONE (deploy). main fast-forwarded to 8eac4b9 (Vercel deploys main). User confirmed owner of iceland-2027 = Daniel:
  member `Daniel` (edit, no PIN) inserted, trips.owner = 'Daniel', allow_join = true, recovery_hash still empty.
  Daniel: open the link, enter the trip password, pick Daniel, set a PIN, then 成員與設定 -> 產生新的復原碼 and write it down.
  Until Daniel sets a PIN, anyone with the trip password could claim "Daniel" first (same rule as any member without a PIN).
  Live check by the user PENDING (production URL still not reachable from the sandbox).

- 2026-12-07: FIX 導航 name mismatch (user report: Google shows a different name, coordinates nearby). Cause: MB.navUrl sent only
  `destination=lat,lon`, so Google named the point after whatever is nearest. Now MB.search returns `nav` = name + full address
  (Mapbox full_address), stops/stay/from added from search store it, and navUrl sends `nav` (falls back to coordinates for places
  without it: typed-by-name or older data, e.g. the iceland-2027 seed). e2e: +2 checks (search + directions mocked) -> 63/63 PASS. Deployed.

- 2026-12-07: 須預約 -> 待辦清單 (user: 「未預約item check左都會自行加入待辦清單」). Read as: a stop tagged 須預約 appears in 待辦清單 by itself.
  Done as a DERIVED list (no todo docs, so nothing to keep in sync or orphan): `T.bookings()` (core.js) = stops tagged need (not
  ticked 已去) or bk -> {text:'預約 <name>（第 N 天）', due: that day, done: tag==='bk', who: stop.bkwho}. Checklist page shows them in
  全團 (pill 預約, li.bkrow; tick = tag 'bk', untick = 'need', 由我負責 sets stop.bkwho, text links to the day). Overview 待辦完成 +
  需要處理 and the sidebar badge count them; the itinerary 須預約 card has checkboxes (tick = 已預約). `T.setStop(dayId, stopId, patch)`.
  Calendar / .ics unchanged (they still show only real todos).
- 2026-12-07: user: 「md以下唔要scroll bar」 -> scrollbars hidden below 860px (app.css media query; content still scrolls) and in all
  6 preview artboards. User also asked whether every page has its own md+/md- view: today it is one responsive layout (860px
  breakpoint: sidebar -> drawer + top bar, cards stack); only 6 phone screens are in the preview so far.
  e2e: +4 checks -> 67/67 PASS.
- 2026-12-07: user (screenshot of the day header squashed in edit mode on a narrow screen): 「圖要修好」 -> `.dayhead > .grow` keeps
  min 260px, stats wrap below (checked at 390 / 520 / 1280 px). 「日歷default係時間軸」 -> calendar opens in 時間軸 view.
  Also: 「完全唔要總edit btn，係每個可以改嘅field右邊用pen icon edit」, 「出埋其他preview比我」, then 「做哂所有野就去main deploy」 =
  APPROVAL to build the whole mobile redesign + pen icons + country/currency + shared packing lists, then deploy.
  Open questions not answered -> defaults chosen: named shared lists (as drawn), one country per trip, tabs 準備 = 待辦/行李/預算,
  更多 = 日曆/資訊/成員與設定.
- 2026-12-08: BUILD step 1 DONE — no page-wide 編輯 anywhere; pen button (`penBtn`, core.js) right of every editable value.
  Itinerary: title / 出發 time / note / 出發地點 / each stop / 住宿 each have a pen; 「＋ 加入景點」 (desktop) and a FAB (phones)
  open `placeSheet(i, mode)` (search sheet, replaces the inline searchBox); `editStop(i, stopId)` sheet = name, stay stepper ±15 +
  quick chips, tag chips, note, 日子 + 次序 selects (move to another day), 刪除; `timeSheet()` = big HH:MM, ±15, 24 hour cells,
  minute cells every 5; `editText()` for single values. Checklist/packing/budget/info edit buttons are pens too.
  Phones (<=860px): top bar (‹ 所有旅程, trip name, my avatar) + bottom tabs 總覽/行程/地圖/準備/更多 (`#tabs`, badge on 準備);
  sidebar hidden; 準備 pages get a 待辦/行李/預算 segment; new page `#/t/<id>/more` (日曆, 資訊, 成員與設定, 所有旅程, 登出);
  modals become bottom sheets (phone overrides live at the END of app.css, after the base rules); 16px inputs (no iOS zoom).
  e2e: +3 checks (no 編輯 button, time picker, edit-stop sheet move) -> 70/70 PASS. Not deployed yet (deploy after all steps).
- 2026-12-08: BUILD step 2 DONE — country list + local currency. core.js `COUNTRIES` ([ISO, 中文, local name, English, currency],
  ~75 destinations) + 40 more currencies in `CCY`; `countrySheet()` (searchable sheet) / `countryBtn()`; create step 1 and
  成員與設定 → 旅程設定 use it; meta gets `country` + `lccy` (dest = 中文名 kept for older code). Older trips: `tripCountry(m)`
  matches meta.dest (e.g. iceland-2027 「冰島」 -> IS/ISK) — no data change. New expenses default to the local currency.
  FX: after Frankfurter (ECB) loads, currencies ECB lacks (TWD, VND, AED…) are filled once a day from open.er-api.com.
  e2e: +2 checks -> 72/72 PASS.
- 2026-12-08: BUILD step 3 DONE — shared packing lists. Migration `20261210000000_tfr_shared_lists.sql` APPLIED to the live DB
  (backward compatible): tfr_write accepts coll `plist`; `plist/<id>` = {name, members}; shared items = pack with scope 's',
  `list`, `members` (copied from the list; the client rewrites items when members change). view_doc hides list name + item text
  from non-members ({members, hidden} / {scope, list, members, done, hidden}); non-members get not_yours on write; a shared
  doc must list its writer (not_member). Packing page: chips 全團 / 個人 / <my lists> / ＋ 共享清單; `editList()` sheet (name +
  member checkboxes, 刪除清單); others' lists show as progress in 「其他成員的個人行李」. 待辦 全團 ignores scope 's'.
  e2e: +5 checks -> 77/77 PASS.
- 2026-12-08: final polish (phone 待辦 rows: text on its own line), README updated, full e2e on the final build 77/77 PASS,
  security advisors unchanged (only the expected public-RPC / RLS-no-policy findings). DEPLOYED (main).
  Phone screenshots of every page were sent to the user as the preview of the built app.
- 2026-12-08: VERIFIED live — https://tripfreerider.vercel.app/ serves app.8f65eb0428.js + app.07c9819a64.css (same as main 7712529).
  (The Vercel MCP here only sees the CHOPSBOOK team, so the check was done by fetching the live page.)

## Next request from the user (2026-12-07, after PIN login) — APPROVED (「做哂所有野就去main deploy」), BUILT + DEPLOYED 2026-12-08
User asked (show a preview first, then build):
1. Below md (phone/tablet) the app must feel like an app, easy to use.
2. Itinerary: each stop/day gets its own edit button (no single 「編輯」 that unlocks the whole page).
3. The start-time editing (native time input in the day header) looks bad.
4. Personal packing: add members, to share a list with family/partner.
5. Destination = country dropdown; the country sets its local currency automatically.
Preview: Claude design canvas 「tripfreerider 手機版介面預覽」 (slug 461c4595-38ea-4c5b-8899-c185a71ccdd9), 6 phone frames:
行程 (day chips, stat tiles, per-stop ✎ button, FAB 加入景點, bottom tabs 總覽/行程/地圖/準備/更多), 編輯單一景點 (bottom sheet:
name, location, duration stepper + quick chips, tag chips, note, up/down/move to day, delete/save), 編輯當日 (time picker: big
HH:MM, ±15 min, hour grid 05–22, minute chips every 5), 行李 (準備 = 待辦/行李/預算 segment; lists 全團 / 只有我 / named shared
lists e.g. 家庭 with avatars), 建立共享清單 (name + members), 建立旅程 step 1 (searchable country list, local currency card, 結算貨幣).
Planned data changes (after approval): meta.country (ISO code) + meta.lccy; pack scope 's' + list id, doc `plist/<id>` {name, members};
server view_doc/tfr_write must hide shared lists from non-members (migration). Desktop keeps the sidebar but gets the same per-item
edit, time picker, country list and shared lists.
Open questions asked: shared = named lists (as drawn) vs "share my list with X"; one country or several per trip; tab grouping.

## 2026-12-08: 導航 backfill for iceland-2027 (user: 「補返晒 我要每次按導航去Google都係準確嘅」) — DONE
- Every stop/stay/from with coordinates now has `nav` (the text Google Maps searches for). 42 places, written by SQL straight
  into tfr.docs (rev bumped from tfr.rev_seq so every open app syncs it; only empty `nav` filled, matched by name + coords,
  so edits made meanwhile were kept — Daniel edited day 3 during the run; his changes are intact).
- Each text was checked by opening the exact link the app builds in headless Chromium (`tools/navcheck.js`) and reading
  where Google puts the destination; every one resolves to one place, twice in a row, at or next to the stored point.
  Where a site has two sides / a car park away from the sight, nav points at the car park the plan means:
  Brúarfoss Parking, Fjallsárlón Glacier Parking, Jökulsárlón Glacier Lagoon Parking, the boat-tour cafe (amphibian boat),
  Dettifoss West Parking (note says road 862), Stuðlagil - East Side Parking (2 h stop + 「切勿下水」 = the hike down),
  Katla = Troll.is meeting point in Vík (where the stored point already was; not booked yet).
  Mývatn Nature Baths is now called 「Earth Lagoon Mývatn」 on Google; nav uses that.
- Still without nav (need the user's real address): R3 COZY Studio (d05 stay; Google does not know it, point is
  Egilsstaðir centre), Akureyri 公寓 (d06 stay; placeholder at Akureyri centre), Unit in Seltjarnarnes (d08 stay; no point),
  Day Trip (d03; no place yet).

## Itinerary redesign (2026-12-08, with a screenshot of day 6 on desktop) — APPROVED (「可以 幫我改晒佢 應該行程加多一個直接按鈕去Google」), BUILT
User: 「重新design 每個 btn 都唔align 好醜；md以上以下都可以 drag and drop 改 order；加景點變加行程；"搜尋"變搜尋地點；
加一個純加行程 btn（想加早午晚餐或休息等），個 modal 要問埋 edit 嘅問題（stay 幾耐、使唔使 book 等）」.
Preview = design canvas 461c4595-38ea-4c5b-8899-c185a71ccdd9, artboards 7–10 (ItinDesk, ItinPhone, AddFree, AddSearch):
- every row on one grid: drag handle | time (start + end, no duration) | dot | name + meta (停留 X・note) | 已去 + pen;
  drive legs sit between rows on a dashed rail; day stats = 4 equal boxes (2×2 on phone).
- drag & drop by the handle on desktop and phone (pointer events, handle has touch-action:none); 上移/下移 go away.
- 「＋ 加入行程」 (desktop: end of list; phone: extended FAB). Sheet has two tabs 搜尋地點 / 純加行程 and asks
  類別 (早餐/午餐/晚餐/休息/購物/其他 → default name + duration), 名稱, 停留時間, 是否需要預約 (不用/須預約/已預約/可選行程),
  放在 (after which item), 備註; 搜尋地點 also shows 導航地址 (editable, 「在 Google 地圖試開」).
- an item without a place: fork icon instead of a number, no drive time, no 導航.
Approved, plus: a direct Google 導航 button on every row that has a place (出發地點, stops, 住宿/終點).
Built (src/app/p_plan.js, plan.css, app.css):
- `PAGES.itinerary`: `ol.tl2` of `li.it-item` (data-sid for stops), each = optional `.it-leg` + `.it-row`; CSS grid with
  `--cols` (desktop `28px 60px 28px 1fr auto 32px`; phone `20px 44px 24px 1fr 38px`, 導航/已去 drop under the name).
  `.acts` always has 2 fixed 84px slots (`.act-ph` placeholders) so 導航 and 已去 line up across rows.
- numbering: only stops with coords get 1, 2, 3… (`stopNums`, also on the map + map list); others get a kind icon (`stopDot`).
- stop field `kind`: 'meal'|'rest'|'shop'|'other' for items added with 純加行程 (no lon/lat; never routed).
- `dragSort(ol, dayId)`: pointer events on `.grip` (mouse, touch, pen), drop line, edge auto-scroll, Esc cancels,
  ↑/↓ on a focused handle moves one place; writes `stops` once on drop.
- `addSheet(i)` (加入行程): seg 搜尋地點 / 純加行程 (remembered in UI.itin.addMode), `itemFields` (停留時間 stepper +
  chips, 是否需要預約), 放在 (after which item), 備註; search results are radio buttons, then 導航地址 (`navField`).
- `editStop(i,sid)` (修改行程): 名稱, 地點 (更改地點 / 搜尋地點 inline picker / 移除地點), 導航地址, same fields, 日子.
- `placeSheet(i,'stay'|'from')`: search to replace, or keep the place and edit its 導航地址 (儲存導航地址).
- phone FAB is an extended pill 「＋ 加入行程」; static map image falls back to a note if it fails to load.
- tests/e2e.js: 95 checks (search add + 導航地址, 純加行程 午餐, 導航 hrefs on every place row, 已去, keyboard / mouse /
  touch (CDP) reorder, column alignment desktop + phone, edit sheet nav + move day). ALL PASSED 2026-12-08.
- Deployed: main = 18012b6; https://tripfreerider.vercel.app serves app.4685c72929.js / app.12ec25fa5a.css (checked 2026-12-08).

## Next request (2026-12-08) — 全站・少字多彩 — APPROVED 2026-12-08 (「其他全批 做完哂就deploy」), BUILDING
User: 「唔止一頁 md以上以下所有頁都想少D字 多D icon 多少少唔同顏色開心D」 (every page, desktop + phone: less text,
more icons, more colour, happier). This supersedes the earlier itinerary-only 少字版 preview (「太多文字 睇下有冇地方可以用icon
代替」, canvas page 之前的預覽, artboards 11–13); its 11 items are folded into the new 行程 artboards.
Preview = same design canvas (461c4595-38ea-4c5b-8899-c185a71ccdd9, https://claude.ai/artifact/9f8x6HsGtffV3p9NVUdDma),
new page 「全站・少字多彩」 (id `fun`, opens by default): 26 artboards `project/Fun*.dc.html` = FunKey (顏色及圖示) +
phone & desktop for 總覽 行程 日曆 地圖 待辦 行李 預算 資訊 成員與設定 首頁, phone only for 更多 你是誰 輸入PIN 建立旅程 加入行程.
Two stickies hold the change list (user may pick items):
1 one colour per section (sidebar tile, phone tab icon, page title tile all follow it);
2 one colour per day (day chips, calendar, map route share it);
3 page subtitles removed → 「ⓘ」 next to the title, text shown on tap;
4 tags → icons: 個人 user / 全團 users / 預約 ticket, categories, pinned, owner crown, this device, synced cloud, logout,
  export, print (title tooltip + aria-label);
5 progress bars → rings; stat cards get coloured icon tiles;
6 packing, expense, info and 純加行程 categories get coloured icons;
7 sidebar drops the 規劃/準備/共享 group headings (separators instead); 待辦清單 → 待辦;
8 primary buttons stay blue #1D6FB0.
Kept as text: 須預約 (red), dates, times, place names, amounts, tab names, primary buttons.
Per page: 總覽 「200 天後出發」 countdown card, 3 stat tiles (km / todo ring / spent), 要處理 with scope icons, feed uses
section icons; 行程 = 少字版 + day colours, meal/rest/shop colours; 日曆 view/export → icons, 顯示 checkboxes + legend →
3 coloured toggle chips; 地圖 day chips → 1–9 coloured dots, 景點/住宿 toggles + legend → icons; 待辦 two rings
(全團 / 我的), 「由我負責」→ 「認領」 (hand icon), 「只有你」→ lock; 行李 list members → avatars + lock, coloured category
icons; 預算 five currency buttons → one 「CAD」 picker, category bars coloured; 資訊 112 SOS card pinned on top with 撥打,
form fields with leading icons; 成員與設定 hints → ⓘ, checkboxes → switches; 首頁 long intro → 3 tags + 6 feature icons,
trip cards get coloured covers; 你是誰 big avatars; PIN 4 boxes + keypad; 建立旅程 4-step icon stepper, 4 template cards.
Colour system (graphic / tint / text-on-tint, all text ≥4.5:1):
  總覽 blue #1D6FB0 #E3F0FB #14507F | 行程 teal #0F7C78 #DDF3F1 #0B5F5C | 日曆 violet #6B4FA0 #EEE8F8 #57408A |
  地圖 green #2F7D4F #E2F3E8 #24613D | 待辦 orange #B4530A #FDEBD8 #8A4B08 | 行李 rasp #B3306B #FBE4EE #8F2456 |
  預算 amber #9A6A00 #FFF2CC #7A5600 | 資訊 cyan #0E6F8E #DDF0F7 #0A5A74 | 成員 indigo #4250A8 #E6E9F8 #36438F |
  red #B42318 #FDECEA #8F1C13 (須預約, danger) | gray #59646D #EEF0EC #3F4A52.
  Day colours d1–d9: #1D6FB0 #0F7C78 #6B4FA0 #B3306B #2F7D4F #4250A8 #8A6200 #0E6F8E #8A5A2B (no red/orange: those mean
  須預約 / 住宿).
Icons: 24-viewBox stroke icons (stroke 2, round caps); the paths are inline in the artboards (read them with the
artifact's read_file). The Python generator that wrote the artboards lived in the session scratchpad and is NOT committed.
Build only after the user approves; then run the full e2e (throwaway trips, tfr_delete) and deploy to main only if all pass.

## Next requests (2026-12-08, while reviewing 全站・少字多彩) — ALL APPROVED 2026-12-08, BUILDING
User (2026-12-08): 「改做加幣」 (new trips default to CAD) + 「其他全批 做完哂就deploy」: A, B, C, D and 全站・少字多彩 are all
approved with every listed item (incl. the optional 上一日／下一日 buttons). Build all, run the full e2e, deploy to main only
if everything passes.
Build order + status (update as each step lands):
  1. [x] new trips default to CAD (create form + copy-trip fallback; seed + e2e now CAD, e2e expense is HKD→CAD)
  2. [x] B desktop ‹ › buttons: `hscroll(el, what)` in core.js (wrapper `.hs`, buttons `.hsbtn`, hidden ≤860px and when it fits;
         centres the selected tab); used on 行程 + 地圖 day tabs and 行李 list tabs
  3. [x] D phone itinerary swipe + 上一日／下一日: `daySwipe(area, page, i, n, goDay)` in p_plan.js (pointer events, touch only;
     ignores .grip/inputs/.daymap/[data-noswipe]; 12px slop, |dx| ≥ 1.5×|dy|; commits at 25% width or a fast flick; rubber-band at
     day 1 / last day; target tab gets `.target`); `goDay` uses history.replaceState (no history flood) + `.enter-r/.enter-l` slide-in;
     `nav.daynav` 上一日／下一日 cards at the bottom (margin-bottom 64px so 加入行程 does not cover them); one-off `.swipehint`
     (「左右滑動可以切換日子」, 知道了) until LS `tfr.swipeHint` is set (set by 知道了, the first swipe or a 上一日／下一日 tap).
     Phone only (≤860px); reduced motion skips the slide.
  4. [x] C receipt photos (tfr.files + RPCs + UI)
     - 4a. [x] migration `supabase/migrations/20261211000000_tfr_files.sql` APPLIED 2026-12-08 (tfr.files, tfr_file_put/get/del;
       edit role for put/del, any member can get; 600 KB per photo, 150 MB / 1000 files per trip; magic-byte check;
       put also drops this trip's unreferenced photos older than a day). RPC tests on two throwaway trips: 15/15 pass
       (other trip refused, view role read-only, bad token, bad bytes/mime/base64, size cap), tfr_delete removes the
       trip's files. Security advisors: only the usual token-gated SECURITY DEFINER / RLS-no-policy notices.
     - 4b. [x] UI. services.js `RCPT` {shrink (long edge 1600, JPEG q .82→.46, ≤560 KB; 96 px thumb data URL), put, url (fetch once,
       object URL cache), del (best effort)}. p_prep.js: `editExp` reordered (項目, 金額 big + 貨幣, ≈, photo, 日期+付款人, 類別+分攤);
       phone: `.rcadd` 「加收據相」 / `.rcrow` thumb + 換一張相 + 移除收據相; desktop: `.modal.wide` + `.rcgrid` with left `.rcside`
       (`.rcdrop` 「拖放收據相」 + 選擇相片, or `.rcbig` photo + 放大 / 換一張相 / 移除收據相); drag-drop onto the photo side.
       The photo uploads only on 儲存 (cancel leaves nothing); replacing / removing the photo or deleting the expense calls
       tfr_file_del. Offline: add button disabled with 「離線時不能加收據相；支出仍可儲存。」. List: extra column `td.rc` with
       `.rcmini` thumbnail → `rcptView` full-screen dark viewer (關閉, title + date + amounts, 下載相片, 移除收據相 with confirm
       above the viewer, 縮小 / 放大 up to 4×, Esc). ERR gains files_full, bad_image.
       Tests: scratchpad rcpt_test.js 28/28 on the dev trip; tests/e2e.js section 14 (13 checks) — full e2e ALL PASSED.
       Known: on phones the expense table still scrolls sideways to reach the thumbnail; step 5 turns it into rows (RcptP4).
  5. [x] 全站・少字多彩 (section colours as CSS variables first, then page by page)
     - 5a. [x] foundation (core.js / app.css): `IC` icon map (94 icons ported from the preview) + `ic(name, size)`; `SECI` page → icon;
       colour classes `.c-<section|colour>` set --c / --t / --x; `tile(icon, sec, size, label, solid)`; `tagIc` (named coloured icon);
       `ring(frac, colour, size, inner)`; `infoBtn(text)` (ⓘ toggles `.infotip`); `DAYC` / `dayC(i)` day colours. `pageHead` =
       tile + h1 + ⓘ (subtitle moved into the tip). Sidebar: coloured tiles, separators instead of 規劃/準備/共享, 待辦清單 → 待辦,
       footer crown / eye + logout icon (e2e now clicks `.navfoot button[aria-label=登出]`). Phone: coloured tab icons with a tint
       pill, cloud sync icon in the top bar, prep segment icons, 更多 = 2×2 coloured tiles + 登出 + sync line.
     - 5b. [x] 總覽: countdown hero (plane tile, 「N 天後出發」, dates + days, avatar stack; phone also 🖨 + 邀請), stat tiles
       (km / todo ring / spent, each a link), 要處理 with scope tiles (個人 / 全團 / 預約 + day badge + 須預約), map card with
       expand button + km / hours / places, 成員進度 bars, 天氣 with ⓘ, feed with section tiles, 每日 cards with day badges.
       Helpers in p_plan.js: `cardHead(icon, sec, title, ...right)`, `avStack(names, size)`; `.dbadge.d1–d9` use day colours.
     - 5c. [x] 行程: title icons (日曆檢視 / 列印) + desktop 加入行程; day tabs = coloured day badge + title + date (selected
       tab filled with the day colour; phone 54×60 badge + date); day line in the day colour; one tint pill `.dpill` (clock
       start–end + pen, car drive, route km) replaces the 4 boxes and the totals line; stop numbers / leg rail in the day colour
       (`.tl2.d<n>`); start = flag tile, stay = house tile on a warm row, 純加行程 kinds = coloured tiles (meal fork rasp,
       rest coffee amber, shop bag indigo, other clock gray); meta with watch / alert / doc icons; tags with icons; 導航 and
       已去 are 42 px icon buttons (aria-labels keep the place name); map card has an expand button; 當日待辦 with tile + scope
       icon / avatar; 須預約 card with ticket tile, day badge and 「已預約」 button (`.needrow .okbtn`, e2e updated); ⓘ holds
       the old notes.
     - 5d. [x] 日曆: 月曆 / 時間軸 are icon tabs (aria-labels), 匯出 is a download icon; the 3 checkboxes + legend are now
       3 toggle chips in their colours (行程 teal, 全團 blue, 個人 orange; `.chip.tog[aria-pressed]`); timeline: date 6/26 +
       週X, day groups with a rail and day badge in the day colour, flag / pin / house icons, 須預約 tag, ✓ 已預約 and ? 可選
       icons; deadlines with an hourglass and scope-coloured pills. 月曆 chips: day colour + number; todos tinted by scope.
       The month view now opens on the trip's month (until the member pages to another month). Calendar chips are
       `.cchip` (the old `.ci` clashed with the colour helper class).
     - 5e. [x] 地圖: 景點 / 住宿 are round icon toggles; day picker = 全部 + coloured day badges 1–9 (selected ringed);
       routes and plain stops drawn in their day colour (須預約 red, 可選 gray, 住宿 orange, 出發 black); side panel: search
       first (icon in the field), then 全程 stats (km / drive hours / days) + day rows (badge, date, pin count, chevron) or the
       chosen day (badge, title, open-itinerary icon, date / km / drive, rows with time + icon + 導航 icon button);
       legend uses icons.
     - 5f. [x] 待辦 (title now 待辦): filter = chips 全部 n / users n / user n (top right); progress = two rings 全團 / 我的
       (aside on desktop, above the list on phones); add bar = text + scope toggle button (users ↔ user, tinted) + date
       button (opens the native date picker; shows 6/20 once chosen) + round + (aria-label 新增); one list (no date group
       headers) sorted by done / due: checkbox, text, scope tile (users blue / user orange / ticket red for 須預約 stops,
       with the day badge after the name), avatar or dashed 認領 (hand icon) or a lock for personal, due with calendar icon
       (red alert icon when overdue) or a green ✓ when done, pen. 其他成員 card = avatar + lock + small ring. 範本 = card on
       desktop, dashed 「從範本加入」 button opening a sheet on phones. Phone rows: 2 lines (text + who / scope + due).
       `dayBadge` moved to core.js. `.mobonly` is now hidden with !important on desktop (it used to leak through when an
       element set its own display); the 待辦/行李/預算 switcher is no longer mobonly (design shows it on desktop too) and
       the 「‹ 更多」 link is phone only. e2e: 須預約 row checks the scope icon's aria-label; 新增 is `button[aria-label=新增]`.
     - 5g. [x] 行李 (title now 行李): list chips with icons (全團 users, 個人 user, shared lists heart) + dashed ＋ (aria-label
       新增共享清單) beside the title; one card = ring (done/total) + list name + sub line (users「大家共用，一人認領攜帶」 /
       lock + member avatars / lock「只有你看到」) + right button (pen = 共享清單設定, or dashed sparkle = 從範本加入), then
       the add row: text + qty + category icon button (native select laid over it, so keyboard / screen readers use the
       select) + round ＋. 全團 = one list (checkbox, name, ×qty when not 1, avatar or 認領, pen). 個人 / shared = category
       cards (icon tile + colour per category: 證件及金錢 idcard amber, 衣物 shirt rasp, 電子產品 plug indigo, 盥洗及個人
       drop cyan, 藥物 pill red, 其他 box gray, custom = tag gray). 其他成員 card = avatar + lock + ring (same as 待辦).
       `avStack` moved to core.js; old othersCard / tplCard removed. Full e2e passed after 5f (108 checks).
     - 5h. [x] 預算 (title now 預算): the 5 currency buttons → one picker (swap icon + code + chevron, native select laid
       over it; disabled options when no rate); 新增支出 button with + (phone shows 「＋ 支出」); rate bar = swap icon + pairs
       + ⓘ (source / date / how conversion works) + refresh icon when stale; 4 stat cards with tiles (target 總預算 + pen,
       ring % 已支出, pie 剩餘 green / red, users 每人); 類別 card: tile + amount (/ budget) + bar in the category colour
       (red when over; categories: 住宿 bed orange, 交通 car teal, 租車及油費 fuel teal, 餐飲 fork rasp, 活動及門票 ticket
       violet, 購物 bag indigo, 其他 box gray, custom tag gray); 明細 / 結算 tabs with icons; the expense TABLE is now rows
       (`li.exprow`: category tile, item = edit button, date + payer avatar + split icon, amount + original, receipt
       thumbnail `.rcmini`, pen on desktop only) — fixes the phone sideways scroll; 結算 transfers wrap as 2 lines on phones.
       Expense sheet: 類別 = 4-column grid of coloured icon buttons + 「新類別」; 分攤 = 全團平分 / 個人 toggle.
       e2e: the receipt test edits via `li.exprow:has-text(...)`.
     - 5i. [x] 資訊: SOS card (solid red phone tile, big number, label, 「撥打」 tel: link) above the chips on phones and on
       top of the aside on desktop; the number follows the trip's country (`SOS_NUM`: 911 US/CA/MX, 119+110 JP/TW, 119+112
       KR, 120/110/119 CN, 999 HK/MO/MY, 000 AU, 111 NZ, 995+999 SG, 1669+191 TH; everything else 112). Category chips with
       icons (short names; aria-label = full category); cards = category tile + title (+ pin icon) + body + 「開啟連結」 +
       avatar · time, pen + ⋯ (置頂 / 刪除 with icons). Add form fields have leading icons (category icon follows the
       select), red lock line 「勿存密碼或證件號碼」; desktop keeps the form in the aside, phones get a round ＋ (sheet).
       Phone search = icon button that opens the field. Fixed: the chip strip must scroll (it widened the phone page).
     - 5j. [x] 成員與設定: every card has a tile title (`cardHead`, now in core.js) and hints moved into ⓘ. 成員 rows =
       avatar + name + icons (crown 擁有人, device 此裝置, green key 已設定 PIN, red 暫時鎖定 tag); owner gets a role picker
       (pen 可編輯 / eye 只可檢視, native select underneath), key 重設 PIN and × per member. Planned names have a dashed
       avatar + 未開戶 + 「開戶」 (the old 「＋ 為成員開戶」 header button is gone: add the name, then 開戶). Owner /
       public settings use switches (`swIn` = a real checkbox, role=switch, drawn by CSS). 旅程設定 = icon fields (local
       currency tag sits inside the country field; dates = one button showing the range + 天數, opens the date picker).
       Phone order: 成員, 邀請, 我的帳戶, 擁有人設定, 旅程設定, 公開分享, 危險區域 (CSS order + display:contents).
       e2e: member flow now uses `#mem-add` + the row's 開戶, and 重設 PIN = `button[aria-label^="重設"]`.
     - 5k. [x] 首頁: `logo()` (blue square + nav arrow, also in the sidebar), white full-width top bar (‹ back on the login
       pages, 以邀請碼加入 = link icon on phones, 「建立」), hero = 2-line title + 3 tags (毋須註冊 / 即時同步 / 各自 PIN 登入)
       + 6 feature tiles + 建立新旅程 / 探索; 進入旅程 card with icon fields. 我的旅程 cards get a mountain cover in one of
       six colours (fixed per trip id) with a badge (✈ N 天 / 需要登入 / 進行中 / 已完成). 探索 = search field + icon chips +
       cards with 天數 / 交通 tags, 公里, 地點, 分享者. e2e: top bar button = `header.top a[href="#/new"]`.
     - 5l. [x] 你是誰 / PIN: trip label, 2-column grid of big avatar cards (crown 擁有人 / green key / sparkle = 首次登入),
       dashed 「我是新成員」 card (`.whonew`), footer 擁有人忘記 PIN？ + 使用其他旅程. PIN = 4 boxes over the real input
       (`#w-pin` etc. still fillable) + number pad; on touch screens the input uses inputmode=none so only the pad shows.
     - 5m. [x] 建立旅程: ‹ 我的旅程, 4-step icon stepper (基本 / 成員 / 密碼 / 復原碼; done = ✓), icon fields (name, country with
       the ISK tag + sr text 「當地貨幣：…」, ✈ start / 🏠 end dates, wallet currency, car transport), 範本 = 4 icon cards
       (role=radio; descriptions in ⓘ and tooltips), 成員 step = list + add row, 密碼 step = icon field + PIN boxes.
     - 5n. [x] 加入行程 / 修改行程 sheets: `modal()` takes `[icon, colour, title]` for a tile title + × close (only those
       sheets get the ×). Rows have an icon instead of a label (`irow`: role=group + aria-label = the old label):
       tag 名稱, pin 地點, watch 停留時間 (− value + and the quick chips), ticket 預約 (chips with icons; 「可選」), list 放在,
       doc 備註, cal 日子. 純加行程 categories = 3×2 tiles (早餐 coffee, 午餐 fork, 晚餐 bowl, 休息 sofa, 購物 bag, 其他 box).
       Phone footer: 取消 ⅓ + 「＋ 加入行程」 ⅔. The create page's stepper class is `.cstep` (`.stepper` = the duration row).
  - Step 5 done: every page has the colour redesign.
  6. [x] A 每人自選顏色 (avatar colour + icon theme). Migration `20261212000000_tfr_member_style.sql` (applied to live DB):
     `tfr.members.color` (one of 12 palette hexes, red left out = 須預約 / warnings) + `theme` jsonb
     ({mode: fun|mono|custom, mono?, custom?: {section: hex}}), `public.tfr_member_style(token, color, theme)` (own row only,
     view-only members allowed; anything outside the palette / unknown mode or section -> bad_data). `tfr_sync` returns
     every member's `color` + the caller's own `theme`; `tfr.whois` (你是誰？) returns `color`.
     Client: core `SWATCH` (name, colour, tint, dark), `setMemColors` / `colorOf` (chosen colour, else the old hash),
     `applyTheme` writes `<style id="tfr-theme">` (mono = all section + category classes; custom = per section; cleared
     outside a trip). Route `#/t/<id>/mycolor` (page 我的顏色: 頭像 swatches 全團看到 + 圖示 繽紛 / 單色 / 自訂, 還原預設);
     opened from the top-bar / sidebar avatar (`a.mylink`), phone 我的帳戶 link, desktop card in 成員與設定 aside.
     Saves are optimistic (`saveStyle`), reverted with a toast on error. e2e section 15 covers RPC + page.
  7. [x] full e2e on throwaway trips: ALL PASSED 2026-12-08 (sections 1–15, incl. receipt photos + 每人自選顏色; both temp
     trips deleted by the test). Deployed 2026-12-08: main fast-forwarded to e2c7646; live site serves app.f368b540b0.js
     (checked: home + 建立旅程 at 1280 / 390, no browser errors). PR #1 closed as merged by the fast-forward.
  Dev throwaway trip `1fn0ibvz` (「DEV 預覽測試 mxexbdcg」) used for screenshots: DELETED 2026-12-08 (tfr_delete).
Same design canvas, three new pages (`mycolor`, `receipt`, `swipe`) plus one change on page 「全站・少字多彩」. Generator: session scratchpad (not committed);
the artboards are in the artifact (`project/MyColor*.dc.html`, `project/Rcpt*.dc.html`, `project/FunItinD.dc.html`).
Canvas: https://claude.ai/artifact/9f8x6HsGtffV3p9NVUdDma (pages `mycolor`, `receipt`, `swipe`; the arrows are on page `fun`).
- Money in every preview is CAD (CA$), user: 「冰島成個default 係CAD 唔係HKD 最後結算用CAD」. The real trip already has
  meta.cur = CAD (結算貨幣) and lccy = ISK (checked 2026-12-08). Preview rate: ECB 2026-12-08, 1 CAD = 88.56 ISK.
  New trips default to CAD too (user 「改做加幣」, step 1 below).

### A. 「唔同user可以自己揀icon色」 → page 「每人自選顏色」 (id `mycolor`, the canvas opens here)
- 我的顏色 screen (phone boards MyColorP1–P3 are interactive: Play to try). Opened from your own avatar (top bar / sidebar)
  or 更多 → 成員與設定 → 我的顏色. Desktop: a 我的顏色 card on 成員與設定 (MyColorMembersD).
- 頭像 colour: each member picks it; everyone sees it (members list, feed, payer). 12 swatches:
  藍 #1D6FB0, 湖藍 #0E6F8E, 青綠 #0F7C78, 綠 #2F7D4F, 橄欖綠 #5E6E14 (tint #EDF2D9, text #4A5710), 金黃 #9A6A00, 橙 #B4530A,
  啡 #8A5A2B (tint #F5EADF, text #6E4720), 玫紅 #B3306B, 紫 #6B4FA0, 靛藍 #4250A8, 灰 #59646D. Red is left out (= 須預約 / warnings).
  White initials ≥4.7:1 on all of them.
- 圖示 colours: only change your own screen. 繽紛 (default, section colours above) / 單色 (every section and category icon
  in one colour, defaults to your avatar colour) / 自訂 (a colour per section, 9 sections). 還原預設 resets.
  Never themed: day colours, red 須預約, the synced green, blue primary buttons.
- Row 2 shows one overview as 陳大文 (繽紛), 陳太 (單色・青綠) and 何美玲 (自訂) see it, plus 陳太's desktop.
- Data (when built): avatar colour must be visible to all → store on the member (e.g. `members.color`, set by the member
  through an RPC); icon theme `{mode, mono, custom}` saved with the member too so it follows them to other devices.
  App: section colours become CSS variables per section, set from the theme at startup.

### B. 「md以上加加左右btn 因為冇人會用電腦y-scroll」 (screenshot: 行程・桌面 day chips cut off)
- Desktop (≥ md): every horizontally scrolling row gets ‹ › buttons (44 px) at its ends; a button is disabled at its end
  and both are hidden when everything fits; they scroll by ~80 % of the visible width. Phones keep swiping.
  Shown on FunItinD (day chips). In the app: one generic helper for all horizontal strips; scroll the selected chip into view.

### C. 收據相片 → page 「收據相片」 (id `receipt`) — REVISED, AI DROPPED
- First ask 「我想用gemini ai api 讀recipt/pdf 填 支出 另外可以upload 收據相」 was previewed as 「收據 AI 入數」 (Gemini reads
  the receipt). The user then said 「唔要收據 AI 入數 人手入item name同金額 同upload 圖就可以」: NO Gemini, NO PDF, NO
  Edge Function. The canvas page was rebuilt (version 1796745766-8d6f) and is pending approval.
- 新增支出 (RcptP1 empty, RcptP2 with photo): 項目 and 金額 typed by hand (big fields first), 貨幣 + 「≈ CA$…」, then the
  receipt-photo row: empty = dashed button 「加收據相」 (camera or photo library); attached = thumbnail + 「收據相」 with
  「換一張相」 and 「移除收據相」 icon buttons. One photo per expense, optional. Then 日期, 付款人, 類別 grid, 分攤 (unchanged).
- RcptP3: tapping a thumbnail opens a dark full-screen viewer (name, date, amount; zoom; 下載相片; 移除收據相).
- RcptP4: 預算明細 rows with a photo show a small thumbnail on the right; rows without one look as today.
- Desktop: two-column dialog, drop zone 「拖放收據相」 or 「選擇相片」 (RcptD1); photo on the left, form on the right (RcptD2).
- Only trip members see receipts. `tfr.public_doc` exposes only day docs (no expenses), so nothing changes there; never
  add a public RPC for files.
- Build plan (no Gemini, no Edge Function, no Vercel function; static files only):
  - Browser: `<input type="file" accept="image/*">` (phones offer camera or library; `capture` not needed). Resize with a
    canvas to ~1600 px long edge, JPEG q≈0.8 (~150 KB), plus a ~96 px thumbnail data URL (~4 KB).
    `Permissions-Policy: camera=()` stays: it only blocks getUserMedia, not file inputs. CSP img-src already has data: blob:.
  - DB: new table `tfr.files (id uuid pk default gen_random_uuid(), trip_id text references tfr.trips on delete cascade,
    mime text, bytes bytea, size int, by_name text, created_at timestamptz default now())`, RLS on, no policies.
  - RPCs (SECURITY DEFINER, search_path ''), token checked with `tfr.who()` like the others:
    `tfr_file_put(token, b64, mime)` → id (edit role only; reject > ~600 KB decoded; per-trip cap e.g. 150 MB),
    `tfr_file_get(token, id)` → {mime, b64} (same trip only), `tfr_file_del(token, id)` (edit role only).
  - Expense doc gains `rcpt: {id, thumb, w, h}`; lists use `thumb`, the viewer fetches the full photo on open (cache it).
    Replacing / removing the photo or deleting the expense calls `tfr_file_del`. Adding a photo needs a connection
    (say so in the form when offline); the expense itself still saves offline as today.
  - Free tier: 500 MB database ≈ 2,000+ receipts at ~150 KB; a trip normally has dozens.
  - Tests: put/get/del with a throwaway trip (never iceland-2027), view role refused, other trip's token refused,
    size cap, tfr_delete removes the trip's files.

### D. 「行程md以下可以左右scroll 睇上一日/下一日」 → page 「行程左右滑動」 (id `swipe`) — PREVIEW SENT, PENDING APPROVAL
- SwipeP1 mid-swipe from day 6 to day 7 (both days move with the finger, target chip outlined), SwipeP2 first-visit hint
  「左右滑動可以切換日子」 + 知道了, SwipeP3 bottom of a day with optional 上一日／下一日 buttons. Sticky n40 lists 8 points
  the user can accept one by one.
- Behaviour: phones only (the app's `narrow()` = max-width 860px). Swipe on the day content: left = next day, right =
  previous; follows the finger; commits past ~25 % of the width or on a quick flick, else springs back. Vertical scroll is
  untouched (`touch-action: pan-y` on the day area; act only when clearly horizontal). No swipe from the day chips,
  the map, drag handles (reorder), inputs or other horizontal scrollers (mark them `data-noswipe`). Target chip
  highlighted while dragging; after the switch the chip strip scrolls the day into view and the page goes to the day's
  top; use replaceState for the day in the URL so Back is not flooded. Rubber-band at day 1 / last day. Hint once per
  device (localStorage) until 知道了 or the first swipe. prefers-reduced-motion: switch without the slide.
- Works with today's itinerary page or the 少字多彩 one, whichever is built first. Desktop unchanged (B's ‹ › buttons).

## Next request (2026-12-08) — 自己定時間・空白時間 — A APPROVED 2026-12-08, DEPLOYED 2026-12-08
User: 「我想行程可以自已改時間 就可以睇到咩時間有free time 而唔係加時間係同一個point 定係加一個自由時間 block入去? 比preivew我先」
Canvas page `freetime` (opens there): https://claude.ai/artifact/9f8x6HsGtffV3p9NVUdDma — boards FreeAP1–3, FreeAD1 (A), FreeBP1–2 (B).
Generator: session scratchpad `fun/pages_g.py` (not committed).
- A (recommended): optional fixed arrival time per stop (修改行程 row 到達時間: 自動 / 固定, −/+ 15 min). If the drive
  gets there earlier, the gap shows as a green dashed 自由時間 row (from–to, length, ＋ adds a stop into it); later stops
  count from the fixed time. If it cannot be reached: red time, 「遲 N 分」, 「預計 HH:MM 到」, red note at the top.
  Optional whole-day bar 8–22 (stops / drives / 自由時間). Free time is computed, never stored. Data: stop gets an optional
  `at: 'HH:MM'` in the day doc; no DB change.
- B: 純加行程 gets a 自由時間 category (sun icon, green) — a block with a length; it pushes later stops (Mývatn 18:09).
- Both can be done together. Build nothing until the user picks.
- APPROVED (user 2026-12-08): 「A我想改名做空白時間 因為未plan」+「A 同卡片都批 做完哂就deploy」 -> build A only (no B),
  with every A item (day bar, calendar/print show fixed times), the gap is called 空白時間 (not 自由時間). Build A + cards,
  full e2e, deploy main only if all pass.

## Next request (2026-12-08, with a phone screenshot of day 1) — 行程收合卡片 — APPROVED 2026-12-08, DEPLOYED 2026-12-08
User: 「行程頁太多每個地點detail 將佢變成收合card 按一下展開睇多D detail, 圖中字又比野cover左 將每一格變成card
但未展開要統一h 同只show 重點資訊 btn 細小小 比左preview我睇先」
Canvas page `cards` (opens there): https://claude.ai/artifact/9f8x6HsGtffV3p9NVUdDma — CardP1 (all collapsed), CardP2
(Blue Lagoon open), CardP3 (360 wide, system text 130%), CardD1 (desktop). Generator: scratchpad `fun/pages_h.py`.
- Bug seen in the screenshot: the phone time column is a fixed 44px (`.tl2 --cols`), so with a larger system text size
  (or a wider font) 「10:00」 runs under the dot. The card design sizes the time column in em (min-width ~3.2em).
- Collapsed card, same height for all (~64px): grip · start/end time · dot · name (1 line) + key line (須預約／已預約 tag,
  停留時間; items that do not fit drop out whole) · small 導航 icon (34px) · chevron. Tap anywhere to expand.
- Expanded: time range + length, 須預約 + 已預約 button, 備註, 地址 (未設地點 for meals); buttons 導航 / 已去 / 修改.
  Done = green check dot + struck name. Drives = thin line between cards. 「全部展開／全部收合」 (optional).
- Desktop uses the same cards; expanded details in two columns.
- If 自己定時間 A is also chosen, 自由時間 becomes a same-height green dashed card.
- BUILT and DEPLOYED to main (2026-12-08) after `node tests/e2e.js`: ALL PASSED (139 checks; new: cards open/close, 全部展開,
  導航 in head + details, aligned columns + drive lines, same-height cards, 130% text fits, 固定 -> 空白時間 / day bar / ＋ into the gap,
  late note + calendar pin, 自動 removes it, Esc closes only the top sheet). Temporary trips deleted.
  Fixed-time pin hangs left of the time column (`margin-left:-14px`) so every dot stays in line.
  - `dayPlan`: stop `at: 'HH:MM'` (固定時間) -> `x.fixed`, `x.gap` + `x.gapFrom` (空白時間), `x.late`, `x.eta`, `x.legFrom`;
    `pl.gap` = total. Times more than 12 h before the arrival are read as after midnight (`fixedMin`).
  - Itinerary page: day card (head, dpill, `dayBar` 全日時間表, red `.latenote`, note), `.itbar` (N 個項目 + 全部展開／收合),
    `ol.tl2 > li.it-item[data-sid]` with `.it-leg`, optional `.it-gap` (空白時間 + ＋ = `addSheet(i, {after, from, to})`), `.it-card`
    (`.ich`: grip | `.tm` (em wide) | dot | `button.ibt[aria-expanded]` (name + `.kl` key line) | small `a.navbtn` | chevron;
    `.ibd` details: `.drow`s + `.iacts` 導航 `a.navfull` / 已去 `.donebtn` / 修改 `.editb`). Open state in `UI.itOpen` by stop id.
  - 修改行程: `.atrow` 到達時間 (seg2 自動／固定, −15 / `.timeb` (timeSheet) / +15, `.athint` 空白時間 or 遲). Save sets/deletes `at`.
  - Calendar 時間軸: pinned mark on fixed times (red when late). Print shows the details, hides chevrons/handles.
  - core: `shrink` icon; Esc closes only the top sheet (time sheet over 修改行程).

## Next request (2026-12-09) — 卡片加「要做甚麼」一行 — user picked A (new field), split into 必做／可做 (see next section)
User: 「每張card想加一行個個地點係做D咩 多過一行就... 按下卡打開就睇到哂 做D咩可能會好多行」
Canvas page `activity` (opens there): https://claude.ai/artifact/9f8x6HsGtffV3p9NVUdDma — ActP1 (collapsed), ActP2 (Blue Lagoon
open), ActP3 (修改行程 with 要做甚麼), ActP4 (360 wide, text 130%), ActD1 (desktop). Generator: scratchpad `fun/pages_i.py`.
- Collapsed card: name / 要做甚麼 (one line; several lines joined with ・, … when longer) / key line (tags + 停留). Same height for
  every card (~84px instead of 64). No 要做甚麼 -> the 備註 in grey; neither -> faint 「未寫要做甚麼」. Start / stay: the address.
- Open card: 要做甚麼 first, one item per line (bulleted, tinted box), then time, 須預約, 備註, address, buttons.
- 修改行程 / 加入行程: a 要做甚麼 textarea (several lines, one item per line) under the place.
- Question for the user: A (recommended) a new optional stop field (e.g. `act`), 備註 stays for practical details; or
  B reuse the existing 備註 as that line (no new field). No DB change either way (stops live in the day doc).

## Next request (2026-12-09) — 必做／可做 + 離線使用 — ALL APPROVED 2026-12-09 (「全批 遲改嘅贏 做完哂就deploy」), DEPLOYED 2026-12-09 (main 32a55f0, live app.0db3dc38a4.js)
Decisions: icons/colours as previewed; card shows 必做 + 「可做 N 項」; same field changed by both -> later edit wins + 「改用我的」.
Deploy to main once everything is built and the e2e passes.
User: 「A 分必做同可做 比edit/add preview我睇下張form / 另外可唔可以加一個btn係 nav/頂 按下就可以離線冇上網都可以用到所有該個旅程所有頁?
做左更改再上線就同步 其他user都改動都唔好撞?」
Canvas https://claude.ai/artifact/9f8x6HsGtffV3p9NVUdDma (version 1796831680-9e62), generator scratchpad `fun/pages_j.py`.

### 1) 必做／可做 (canvas page `mustdo`, opens there: MustP1–P4, MustD1)
- Two new optional stop fields, plain text, one item per line: `must` (必做) and `may` (可做). 備註 stays for practical details.
  Existing 備註 on iceland-2027 is not touched. No DB change (stops live in the day doc). The existing `tag:'opt'` 可選 (the whole
  stop is optional) stays; 可做 = optional things inside a stop.
- Collapsed card line 2: 必做 items joined with ・ (orange target icon, … when long). Line 3 (key line) ends with 「可做 N 項」 (grey
  sparkle). Only 可做: line 2 grey 「可做：…」. Neither: 備註 in grey, else faint 「未寫要做甚麼」. Start / stay: the address.
  Card height stays 84.
- Open card: orange 必做 list, grey 可做 list (desktop: side by side), then time, 須預約, 備註, address, buttons.
- 修改行程 and 加入行程: an orange box under the place (修改) / under the search result (加入) with two textareas 必做 (3 rows) and
  可做 (2 rows), hint 「一定要做／有時間先做，每行一項」 and 「行程卡只顯示必做一行；按卡打開看全部。」
- Questions: icons/colours OK? Card shows only 必做 + 「可做 N 項」 (alternative: both on one line)?

- BUILT 2026-12-09 (not deployed yet): p_plan.js `doList`/`doClean`, card `.dl` line (必做 / 可做 / 備註 / address / 未寫要做甚麼),
  `.kl .mi.may` 「可做 N 項」, open card `.doboxes` (`.dobox.must` / `.dobox.may`), itemFields `doEl` (`.dogroup` with textareas
  aria-label 「必做（每行一項）」 / 「可做（每行一項）」), empty fields removed on save, ics export lists them. Card head 84px.
  TAGI.opt icon is now `q` (sparkle = 可做). e2e: 5 new checks pass (1 unrelated flaky 我的顏色 timing check fixed with a poll).

### 2) 離線使用 (canvas page `offline`: OffP1–P4, OffD1)
- Header button (phone top bar, replaces the sync cloud; desktop: sidebar foot): blue 「離線」 (not downloaded) -> green cloud + ✓
  (saved) -> amber 「離線・N」 (offline, N edits waiting). Sheet: what is saved (all pages and data, receipt photos ~3 MB) and what
  needs the internet (map tiles / route images, Google nav), 「下載此旅程」, iPhone tip (Safari 加至主畫面 or storage may be cleared
  after 7 days). After download: 有網絡時自動更新 switch, 立即更新, 移除離線資料.
- Offline: amber banner, edited cards show 「未上載」. Back online: 「同步完成」 sheet (uploaded, received from whom, auto-merged,
  same-field conflict row with 「改用我的」).
- What already works today: app shell via sw.js, docs cached in LS `tfr.c.<id>`, write queue `tfr.q.<id>`, status offline.
  Gaps: no explicit download (receipt photos not cached, only thumbs), and a day's whole `stops` array is written as one doc with no
  version check, so an offline edit can overwrite another member's stop changes on the same day.
- Plan: new RPC `tfr_write2(token, coll, id, data, mode, p_base bigint)` = compare-and-swap on the doc rev (returns new rev, or the
  current doc `{d,r,b,u}` on conflict); keep `tfr_write` for old clients. Client keeps the base copy of each pending doc and does a
  three-way merge (base / mine / server): stops by id (add, delete, order, field by field), other docs field by field. Same field
  changed by both: the later edit wins, listed in 同步完成 with 「改用我的」. Receipt photos fetched once into Cache Storage.
  Map stays online only (Mapbox terms/cost). Login, PIN, members, public page need the internet. No serverless, no extra
  Vercel/Mapbox cost.
- Question: same field changed by both -> 「較遲的贏＋可改用我的」 OK? (alternative: always ask which one).
- BUILD LOG: migration `20261213000000_tfr_write2.sql` APPLIED to Supabase 2026-12-09 (tfr_write2 with p_base; tfr_write now wraps
  it with p_base null, same behaviour for old clients). Checked with a temp trip: stale base -> {conflict,d,r,b,u}; ok base -> {r}.
- BUILT 2026-12-09 (not deployed yet), client:
  - core.js store: queue `tfr.q.<id>` is now a deduped list of `{c,i}`; a pending doc entry keeps `o` = the server copy it was
    based on. `T.flush` sends `tfr_write2` with `p_base` (= `r` when `o` is kept); on `{conflict}` it runs `mergeDoc(c,i,o,mine,
    theirs,myAt,theirAt,who)` (three-way: stops by id = add/delete/field/order, other docs field by field, nested objects atomic,
    delete vs edit keeps the edit, same field -> later `u` wins and is listed; `route` merged silently) and resends (max 6 tries).
  - Report `T.rep {up, conf, recv, merged}` -> `App.syncReport(rep)` 「同步完成」 sheet (上載 / 收到 / 已自動合併 / 同一欄同時被改
    with 「改用我的」 or 「照樣刪除」). Shown only after an offline spell with uploads, or when there was a clash.
  - OFF module (core.js): LS `tfr.off.<id>` = {at, auto}; `OFF.download()` syncs all docs and puts every receipt photo in Cache
    Storage `tfr-rcpt-<trip>` (key `/__rcpt/<id>`), asks `navigator.storage.persist()`; `OFF.after()` caches new photos after each
    sync when auto is on. `OFF.state()` drives the phone header pill `#topsync`, the desktop sidebar button `#syncst`, the 更多
    line `#syncst2` and the amber `#offban` banner. `OFF.sheet()` = the 離線使用 sheet (before / after download).
  - services.js RCPT: `url()` reads the cache first; offline save keeps the photo locally (`putLocal`, id `L…`), `T.flush` uploads it
    first (`upLocal`) and swaps the id in the expense. Itinerary cards show 「未上載」 while offline and changed. Map page says
    「離線中：地圖要上網才可顯示」.
  - build.py exports `window.TFR` (T, App, OFF, RCPT, mergeDoc, …) for tests.
  - Tested with scratchpad `offtest.js` (two members on a temp trip, both edit while one is offline, photo taken offline): 20 checks
    pass, temp trip deleted. Fixed: header pill showed 「null」 (native `append(null)`).
  - Fixes after the first e2e run: (a) 同步完成 sheet only after a real offline spell (offline >= 60 s, `T.offAt`, `T.wentOff()` /
    `T.back()`) or a same-field clash; a short network blip / 5xx only shows in the status pill (it had popped the sheet in e2e and
    blocked clicks). (b) `T.sync` never replaces a newer local copy with an older reply (`cur.r > x.r`), and a full reload keeps
    edits still in the queue.
  - That test is now `tests/offline.js` (port 8796, own temp trip, deleted at the end). Before a deploy run BOTH:
    `NODE_PATH=$(npm root -g) node tests/e2e.js` and `NODE_PATH=$(npm root -g) node tests/offline.js`.
  - 2026-12-09: e2e ALL PASSED (143 checks) and tests/offline.js ALL PASSED (23 checks), temp trips deleted. DEPLOYED: live site serves app.0db3dc38a4.js, smoke test no errors.
  Users: reopen the app once to get the new version; press the header 「離線」 button before the trip (iPhone: Safari 加至主畫面).

## Next request (2026-12-09, after the offline deploy) — 入住／退房時間 + 預訂頁 + 新行程表格 — APPROVED 2026-12-09 (「做得」, all defaults), DEPLOYED 2026-12-09
User: 「我想酒店/機埸 可以手動加最早checkin同最晚checkout時間 / 另外加多一個booking頁 link去行程 每個book 可以加upload confirm圖/pdf
錢link去budget ,要加一欄入link比activites link/酒店link/book車個D link / 要改加/改行程modal form 太亂 簡單易用又齊func / 比preview我先改」
and 「另外預訂頁都有唔同type 要加fitler 可能要搬資訊頁D booking去預訂頁」.
Canvas https://claude.ai/artifact/9f8x6HsGtffV3p9NVUdDma (now version 1796851193-202a), pages `staytime`, `booking`, `stopform`
(3) is revised by the next section).
Generator: session scratchpad `fun/pages_k.py` + `fun/build_k.py` (not committed).

### 1) 入住／退房時間 (StayP1–P5)
- Start / end place sheet gets a type switch 住宿／機場／其他. 住宿: 最早入住 + 最晚退房 (next day). 機場 as day start: flight no., arrival
  time, 離開機場 time, switch 「第 1 天行程由離開機場時間開始」. 機場 as last end: flight no., 起飛, 最早辦理登機, 最遲辦理登機.
- Itinerary hints only (no auto changes): amber 「早到：15:00 起可入住」, amber/green checkout line on the next day's start card, red
  「遲過最遲辦理登機」 on the airport card + a red banner on the day.
- Question: is the airport interpretation right (or just two fields check-in / check-out like hotels)?
- Data idea: fields on `day.stay` / `day.from` (`kind:'stay'|'air'`, `ci`, `co`, `flight`, `arr`, `out`, `dep`, `ckFirst`, `ckLast`). No DB change.

### 2) 預訂頁 (BookP1–P6, BookD1)
- New page 預訂 in the 準備 group (phone 準備 segment: 待辦・預訂・行李・預算; desktop sidebar under 待辦). Section colour navy #2D4F86
  (red stays for 未預約 / warnings). Summary (已預約 n/N, 未預約, 已記入預算), filters: type chips 全部/住宿/交通/活動/餐廳(/其他) +
  status 全部/未預約/已預約 + sort 按日子/按類型. List grouped by day.
- Auto-listed: stops tagged need/bk, each stay (consecutive nights merged), airport flights. 「加入」 for things outside the itinerary
  (租車 with 取車/還車 day+time, 航班, 巴士／船, 其他).
- Booking detail: 未預約/已預約, type, link to its itinerary stop (在行程查看), 預訂編號, 連結 (開啟), 預約人, 確認信 photos/PDFs
  (several; PDF ≤ 5 MB, same storage as receipts, offline after download), 金額 + 貨幣 + 付款 已付/到場付/不記錄 → an `exp` doc
  linked both ways (到場付 marked amber in 預算), 備註.
- Itinerary open card shows a 預訂 box (status, 編號, 確認信, 開啟連結, amount); collapsed card shows a paperclip count.
- 資訊 page 「預約確認」 (11 notes) move to 預訂, matched by name + day (Sky Lagoon → day 1 and day 9); body → 備註, url → 連結;
  show the user the mapping before moving. 資訊 keeps 交通, 實用資訊, 文件, 緊急聯絡.
- Questions: navy colour OK? 到場付 counted in 預算? move all 預約確認?
- Data idea: new collection `book/<id>` {type, sub, name, ref:{day, sid|'stay'|'from'}, status, no, url, who, files:[{id,name,kind,size}],
  amt, ccy, pay:'paid'|'later'|'none', payer, exp:'<exp id>', note, from/to day+time for rentals}. Server: allow coll 'book' in
  tfr_write2 / views; PDF support in tfr_file_put (size limit).

### 3) 新行程表格 (FormP1–P3, FormD1)
- 修改行程: place card on top (name editable, 更改地點), grouped rows: 時間 (到達 自動/固定, 停留 −/+, live 11:16 – 14:16),
  要做甚麼 (必做 / 可做 as item lists with × and 「加一項」), 預約 (需要預約 switch, 未預約/已預約, 預訂資料 → 預訂頁),
  其他 (備註, 可選行程 switch, 類型, 日子, 導航地址). Sticky footer: trash + 儲存. Desktop: same groups in two columns.
- 加入行程 in two steps: ① search result or a quick no-place chip (早餐/午餐/晚餐/休息/購物/自由時間), 「只用名稱加入」;
  ② place card + 時間 (放在, 到達, 停留 + quick chips) and 「＋ 必做／可做」「＋ 預約」「＋ 備註」 chips that open those groups.
- Question: grouped style OK? two-step add OK?

## Next request (2026-12-09, while viewing the stopform FormD1 board) — 今日匯率 + 資訊收合 + 行程名／地點分開 — APPROVED 2026-12-09 (「做得」), DEPLOYED 2026-12-09
Approval 「做得」 (while viewing the stopform page) is read as: all of both previews, every question answered with the proposed default:
airport = flight arrival/leave + departure/check-in window; navy 預訂 colour; 到場付 counted in 預算 (amber); move all 11 預約確認 to 預訂
(show the mapping in the reply); grouped form + two-step add; 首頁 = 總覽; converter only on 資訊; 資訊 starts collapsed; no 座標導航
option for now. Build order: 今日匯率 → 資訊收合 → stop form → 入住／退房 → 預訂頁 → tests → deploy (only if all tests pass).
User: 「首頁同資訊都要有當日$1 deflaut貨幣=幾多當地貨幣 / 資訊 要有filter 同閉合card唔係show哂出黎太多 / 行程表格 加行程同改行為應該要分
行程名同address(自動fill address 同名 唔比人手改 但要確保google搵岩), edit可以改行程名」.
Canvas version 1796851193-202a: new page `rateinfo` 「匯率・資訊」 (opens there: RateP1, RateD1, InfoP1, InfoP2, InfoD1); `stopform`
redone (FormP1–P4, FormD1); `staytime` StayP1–P3 use the same 名稱及地點 block. Generator: scratchpad `fun/pages_k.py` (section
"request C"), not committed.

Build log (newest last):
- 今日匯率 BUILT: `rateCard(conv)` in p_prep.js (next to fxGet; fxGet now re-renders 總覽/資訊/預算 when rates arrive). 總覽 phone under
  the hero, desktop top of the aside; 資訊 phone under SOS + desktop aside, with the converter (UI.rate.a, two inputs). Rate shown
  with 2 decimals (CA$1 = ISK 88.31); reverse in a round local amount (ISK 1,000 ≈ CA$11.32); stale → 「上次取得的匯率」 + refresh.
- 資訊收合 BUILT: chips only for categories with items + counts; 全部 = groups (已置頂 first, then INFO_CATS order) in CSS columns
  (2 on desktop, 1 on phone); cards collapsed (button.ihead aria-expanded, first line preview, link icon), open = body, link, who,
  pen, menu; 「全部展開／全部收起」 (UI.info.open); search shows matches flat and opened. New icon `chevu`.
  Dev screenshots: scratchpad `c/h.js <scenes>` (throwaway trip, deleted after).
- 新行程表格 BUILT (p_plan.js 加入／修改行程 block, plan.css 「grouped form」 block): grouped rows (`fgrp` heading + white `fcard`,
  `frow` icon・label・control). 行程名 (`input.npname`, typed) is separate from 地點 (`namePlace`: official name + address from the
  search result, never typed; 「在 Google 地圖查看」 = `MB.checkUrl` → maps/search/?api=1&query=<nav>; 更改地點 opens an inline search;
  移除地點). Each search result also has a Google check link (`a.gchk`). 加入行程 is two steps (modal cls `fwide step1` hides the footer
  until step 2): ① search or a quick item (早餐…其他) or 「只用名稱加入」 ② name/place, 時間 (放在, 到達 自動・HH:MM／固定, 停留), and
  要做甚麼／預約／備註 only via 「需要時才加」. 修改行程: two columns on desktop (modal width 880), one on phones; 必做／可做 are lists
  (× per item, 「加一項」 + Enter; typed text is kept on save); 預約 = switch 需要預約 + 未預約／已預約; 可選行程 switch; 類型 only for
  items without a place; 日子 moves the item. Footer: 刪除 (icon only on phones), 取消 (desktop), 儲存. modal() gained `cls`, action
  `aria`, and `close.box`. e2e updated (new selectors; nav no longer editable; rename keeps the place) — ALL PASSED (146).
- 入住／退房 BUILT: `placeSheet` redone with the same grouped form: type 住宿／機場／其他 (`kind` on day.stay / day.from; old places
  default by name: 機場/airport/flugvöllur → 機場), 名稱及地點 (`namePlace`, search opens straight away for a new place), then
  住宿: 最早入住 `ci` + 最晚退房 `co` (出發地點: 退房 only); 機場 as 出發地點: `flight`, `arr`, `out`, `startOut` (on save the day's start
  = `out`); 機場 as 終點/住宿: `flight`, `dep`, `ckFirst`, `ckLast`; 備註 `note`. `placeHints(days,i,pl)` → start card: flight line,
  「11:00 前退房」 green / 「遲過退房」 red; stay card: 「早到・15:00 入住」 amber (+ detail row 可先寄存行李), airport 「遲過辦理登機」 red
  (+ red banner with the other 趕不及 notes) / 「早到・登機」 / 「登機時間內」. Public view still shows only the stay name.
  e2e: 5 new checks — ALL PASSED (151).
- 預訂 server APPLIED (migration `20261214000000_tfr_book.sql`): coll `book` allowed in tfr_write2; tfr.files takes `application/pdf`;
  tfr_file_put accepts PDFs ≤ 5 MB (magic `%PDF-`, b64 ≤ 7,000,000) and keeps photos ≤ 600 KB; its clean-up also keeps files named in
  `book.files[].id`. Checked on a throwaway trip (PDF in, fake PDF refused, 3 MB PDF in, book write, tfr_file_get), trip deleted.
  Client (page, sheet, itinerary box, budget link, offline, 預約確認 move) is next.
- 預訂 client BUILT: new `src/app/p_book.js` + `src/app/book.css` (build ORDER/CSS updated). `bookItems()` is DERIVED + stored:
  airports (`bf-<day>` arrival, `by-<day>` leaving), 須預約/已預約 stops (`bs-<stop id>`, status = the stop's tag), stays (`by-<first day>`,
  consecutive nights at the same name merged), manual docs (租車 etc., `d/t` + `d2/t2` = pick-up / return), and `gone` docs whose stop was
  removed (listed only if they hold files/no/url/amount/note). A `book` doc is written only when the user saves something.
  Page: summary (ring, 已預約, 未預約, 已記入預算, 確認信), type chips with counts, 全部/未預約/已預約, 按日子/按類型, list grouped by day;
  phone = sheet (`.modal.bkmodal`), desktop = list + right panel (`.bkpanel`, kept while editing). Form: 名稱, status + type, 在行程中
  (在行程查看) or 日子及時間, 預訂編號, 連結 (開啟), 預約人, 確認信 (≤ 10 files, photo → RCPT.shrink, PDF ≤ 5 MB checked for `%PDF-`),
  金額 + 已付/到場付/不記錄 + 付款人 → one linked exp (`book` = booking id, `later` = 到場付; deleted when 不記錄). A 未預約 item that
  gets a confirmation becomes 已預約 (stop tag → bk). 預算: 「預訂」/「到場付」 tags, 已支出 notes 「含到場付」, settlement skips `later`;
  editExp of a booked expense links back (查看預訂) and has the 到場付 switch. 行程: open card → `bkBox` (status, 編號, 確認信, 開啟連結,
  amount, 查看及修改預訂); closed card → paperclip count; 修改行程 has 「預訂資料」 → the sheet. Offline download includes confirmations.
  p_plan.js is a block, so it shares helpers through `PLAN` (core.js: `const PLAN = {}`; end of p_plan: `Object.assign(PLAN, {...})`;
  p_book.js: `const { mseg, ... } = PLAN`). e2e: 19 new checks (desktop panel, PDF upload → 已預約, amount → exp in CAD, itinerary box +
  clip, remove file, 租車 + 到場付, filters, delete, phone sheet, public/copy have no bookings) — ALL PASSED (170); offline ALL PASSED (23).
  DEPLOYED 2026-12-09 (main 0cc36e4, live app.7cd330dd99.js).
- iceland-2027 預約確認 → 預訂 DONE 2026-12-09 (one SQL statement, no login; by = Daniel, revs from tfr.rev_seq): the 11 info notes were
  how-to-book notes (price, where, how early), not confirmations, so nothing is marked 已預約. 12 `book` docs, note = full body, url kept:
  Sky Lagoon → bs-s101 (d01) + bs-s901 (d09); Skaftafell 冰川健行 → bs-s402 (d04); Sólheimajökull 冰川健行 → bs-4cpakhjgsz (d03 「Day Trip」,
  INFERRED); Jökulsárlón 遊船 → bs-s501 (d05); Friðheimar・午餐 → bs-jlc93jx4p2 (d02); Pakkhús Höfn・午餐 → bs-jhfnn0ga17 (d05);
  Earth Lagoon Mývatn → manual `lp3q4e9sie` (d06, no stop for it); Strikið Akureyri・晚餐 → bs-k0k2r4tacv (d06); Messinn Reykjavík・晚餐 →
  bs-57k0h9nxb6 (d01 「晚餐」); Bjargarsteinn Grundarfjörður・午餐 → bs-katyrmlvcl (d08); Sjávarborg Hvammstangi・晚餐 → bs-k6son17f2w (d07).
  The 11 info docs deleted (data null); stops 午餐 Pakkhús (d05) and 晚餐 Hvammstangi (d07) tagged need (were untagged). 11 info notes remain.

### a) 今日匯率 (RateP1 phone 總覽, RateD1 desktop 總覽, also in InfoP1/InfoD1)
- 總覽 phone: one slim card under the hero: 「今日匯率・12月9日」 「CA$1 = ISK 88.31」, right 「ISK 1,000 ≈ CA$11.32」. Desktop: top
  of the right column. 資訊: same card + a two-way converter (type CA$ or ISK, the other side updates).
- Default currency = the member's 預算 display currency, else the trip's settle currency; local = the trip country's currency.
  Hidden when both are the same. Source = the existing FX (Frankfurter/ECB, cached once a day, free); offline shows the last rate + date.
- Interpretation: 「首頁」 = the trip 總覽 page (first tab, home icon), not the trip list. Asked the user to say if they meant the list.
- Questions: converter only on 資訊 OK? (總覽 shows the rate only)

### b) 資訊: filter + collapsed cards (InfoP1, InfoP2, InfoD1)
- Category chips with counts (全部 11, 交通 4, 實用 5, 文件 1, 緊急 1); empty categories hidden. 「全部」 = grouped by category with
  a heading + count. Cards collapsed by default: tile, title, first line of the body, link icon; tap to open (full body, 開啟連結,
  who/when, 修改, 更多). 「全部展開／全部收起」 toggle. Pinned items still first. 預約確認 leaves for 預訂 (if that page is approved).
- Question: start all collapsed (or remember each card's open state)?

### c) 行程名 and 地點 separate (FormP1 edit, FormP2/P3 add, FormP4 no place, FormD1 desktop; StayP1–P3)
- Top group 「名稱及地點」: 行程名 = editable input (add flow: prefilled from the picked place, 「已按地點自動填入，可修改」);
  地點 = official name + address from the search result, read-only, tag 「由搜尋自動填入」, buttons 「在 Google 地圖查看」 (opens the
  same name+address query that 導航 uses, so the user can check Google finds it) and 「更改地點」/「重新選擇」 (search again).
- Search results each get a Google-maps icon to check before choosing. No-place items show 「未選擇地點（不計車程、不能導航）」 +
  「選擇地點」. 「只用名稱加入」 kept.
- The editable 導航地址 row is removed (住宿 and 機場 too). Data unchanged: `name` = 行程名, `nav` = 地點 name + address (set only by
  picking a search result). iceland-2027's hand-checked `nav` values stay as they are.
- Question: add a 「改用座標導航」 fallback for places Google still mis-finds? (coords are exact but Google shows a dropped pin).

## Next request (2026-12-10) — 機票分開付款 — PREVIEW SENT, PENDING APPROVAL
User: 「機票可能分開買分開比錢有唔同pdf」. Canvas https://claude.ai/artifact/9f8x6HsGtffV3p9NVUdDma page `splitpay` (機票分開付款),
version 1796874679-4685: SplitP1 (booking sheet, 付款及機票: 一次付款／分開付款, one row per ticket), SplitP2 (one ticket: 乘客, 金額,
付款人, 已付/到場付/不記錄, 代付 note, 機票編號, 電子機票 PDF), SplitP3 (預訂 list: per-person chips, red when no e-ticket; return flight row
「來回機票」), SplitP4 (預算: one exp per ticket, 個人 / 代付 tags, 結算 includes 代付). Generator: scratchpad fun/pages_l.py + build_l.py.
Proposed data: `book.pay2 = 'split'` + `book.tix: [{id, who (passenger), amt, ccy, pay, payer, no (e-ticket no), files:[...], exp}]`;
each ticket → its own exp: payer = passenger → split 'self' (個人); payer ≠ passenger → new split 'for' with `for: passenger`
(settlement: passenger owes payer); 「每位成員各一張」 makes one per member. Return flight: `by-<last day>` item can point at the
arrival booking (`book.ret = 'by-d09'`) so it shows 「來回機票」 and shares files. Server: file GC must also keep `book.tix[].files[].id`.
Questions asked: (1) 代付 → passenger pays back payer OK? (2) merge 來回機票 into one booking? (3) 分開付款 for all booking types
(suggested yes) or flights only? Build only after approval.

## Frontend conventions (src/app)
- Build: `python3 tools/build.py` concatenates core.js, services.js, p_home.js, p_plan.js, p_prep.js, p_book.js into one IIFE -> `assets/app.<hash>.js`; commit the outputs.
- A page is `PAGES.<name> = (page, args) => {...}` filling the given element; it is re-run on every data change (App.render), so keep UI state in `UI.<page>`.
- Data: `T.meta()`, `T.days()`, `T.all(coll)` (array with `id`, `_by`, `_at`), `T.doc(c,i)`, `T.set/update/del(c,i,data)`, `T.canEdit`, `T.me`, `T.people()`, `T.members`, `T.pub`.
- UI helpers: `h(tag, attrs, ...kids)`, `pageHead`, `seg`, `field`, `modal`, `confirmBox`, `toast`, `avatar`, `money`, `D.*` dates, `dur`, `hm`.

## Route signature (frontend must match tools/seed_iceland.py)
- Day start point = `day.from` if set, else previous day's `stay`. Points = [start] + stops + [stay].
- `sig` = FNV-1a 32-bit (hex, 8 chars) of `points.map(p => lon.toFixed(5)+','+lat.toFixed(5)).join(';')`.
- If `route.sig` != computed sig -> call Mapbox Directions once (driving, overview=simplified, geometries=polyline) and write the day back.
- `route.poly` = Google encoded polyline precision 5 (lat,lon order inside the encoding), used directly in Static Images `path-...(poly)`.

## Data model (docs in tfr.docs, per trip)
- `meta/trip`: {name, dest (中文名), country (ISO, e.g. 'IS'), lccy (local currency), start:'YYYY-MM-DD', end, cur (settle currency), transport, budget:{total, cats:{name:amount}}}
- `day/dNN` (d01, d02, ...): {title, start:'08:00', note, from?:{name,lon,lat,nav?}, stay:{name,lon,lat,nav?}, stops:[{id,name,lon?,lat?,nav?,kind?:'meal'|'rest'|'shop'|'other',dur,tag:''|'bk'|'need'|'opt',bkwho?,note,done}], route:{sig,km,min,legs:[[km,min]],poly}}
- `todo/<id>`: {text, scope:'g'|'p', owner (server-set for p), who (assignee for g), due:'YYYY-MM-DD', done}
- `pack/<id>`: {name, qty, scope:'g'|'p'|'s', owner, who, cat, done, note, list? (plist id, scope s), members? (scope s)}
- `plist/<id>`: {name, members:[person]} — shared packing list; non-members get only members + progress (tfr.view_doc)
- `exp/<id>`: {date, item, cat, payer, amt, ccy, rate, base (amount in trip currency), split:'all'|'self'}
- `info/<id>`: {cat, title, body, url, pin}
- `book/<id>`: {type, name, ref?:{d: day id, s: stop id|'stay'|'from'|'end'}, status:'bk'|'need', no, url, who, files:[{id,name,mime,size,thumb?}],
  amt, ccy, pay:'paid'|'later'|'none', payer, exp (exp id), note, d?/t? + d2?/t2? (manual items: day id + time; rentals: pick-up / return)};
  ids: `bs-<stop id>`, `by-<day>` (stay / leaving airport), `bf-<day>` (arrival airport), uid (manual). Linked exp carries `book` (+ `later` = 到場付)
