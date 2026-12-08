"""Build supabase/seed_iceland.sql for trip `iceland-2027`.

Input: tools/iceland_routes.json (place coords + per-day Mapbox driving routes,
generated earlier with the Mapbox Directions API). Run: python3 tools/seed_iceland.py
Route signature must match the frontend (src/app/app.js: routeSig):
  points = [start] + stops + [stay] (start = day.from or previous day's stay)
  s = ';'.join(f'{lon:.5f},{lat:.5f}')  ->  FNV-1a 32-bit, hex, 8 chars.
"""
import json, os
H = os.path.dirname(os.path.abspath(__file__))
src = json.load(open(os.path.join(H, 'iceland_routes.json')))
G, R = src['geo'], src['routes']

def fnv(s):
    h = 0x811c9dc5
    for b in s.encode():
        h ^= b; h = (h * 0x01000193) & 0xffffffff
    return '%08x' % h

def sig(pts):
    return fnv(';'.join('%.5f,%.5f' % (p[0], p[1]) for p in pts))

def enc(coords):  # Google encoded polyline, precision 5, input [lon,lat]
    out, plat, plon = [], 0, 0
    for lon, lat in coords:
        la, lo = round(lat * 1e5), round(lon * 1e5)
        for v in (la - plat, lo - plon):
            v = ~(v << 1) if v < 0 else v << 1
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1f)) + 63)); v >>= 5
            out.append(chr(v + 63))
        plat, plon = la, lo
    return ''.join(out)

def dp(pts, tol):  # Douglas-Peucker in degrees (lon scaled by cos lat ~0.44)
    if len(pts) < 3: return pts
    k = 0.44
    a, b = pts[0], pts[-1]
    dx, dy = (b[0] - a[0]) * k, b[1] - a[1]
    L = (dx * dx + dy * dy) ** .5
    best, idx = 0, 0
    for i in range(1, len(pts) - 1):
        p = pts[i]
        if L < 1e-9: d = (((p[0] - a[0]) * k) ** 2 + (p[1] - a[1]) ** 2) ** .5
        else: d = abs(dx * (a[1] - p[1]) - dy * (a[0] - p[0]) * k) / L
        if d > best: best, idx = d, i
    if best <= tol: return [a, b]
    return dp(pts[:idx + 1], tol)[:-1] + dp(pts[idx:], tol)

def P(key, name=None):
    g = G[key]
    return {'name': name or g[2], 'lon': g[0], 'lat': g[1]}

# (title, start, note, stay(key,name), [(key, name, dur, tag, note)])
DAYS = [
 ('Reykjavík', '10:00', '08:45 抵達 Keflavík 機場，取車約需 1 小時。', ('thingholt', 'Thingholt by Center Hotels'),
  [('blue', 'Blue Lagoon', 150, 'need', '浸溫泉；預約中午時段'), ('hallg', 'Hallgrímskirkja', 60, '', '登塔俯瞰全市'),
   ('harbour', 'Reykjavík 市中心・舊港', 150, '', '漫步舊港及 Laugavegur，早些吃晚飯')]),
 ('黃金圈', '08:00', '', ('shor', 'Seljalandsfoss Horizons'),
  [('thing', 'Þingvellir 國家公園', 90, '', '走裂谷步道，看 Öxarárfoss'), ('bruar', 'Brúarfoss', 75, '', '步行入內拍攝藍色瀑布'),
   ('geysir', 'Geysir', 45, '', '等候 Strokkur 噴發'), ('gull', 'Gullfoss', 45, '', '上下兩層觀景台'),
   ('selj', 'Seljalandsfoss', 60, '', '黃昏光線最佳，可走到瀑布後方')]),
 ('南岸', '08:00', '', ('shor', 'Seljalandsfoss Horizons'),
  [('skoga', 'Skógafoss', 60, '', '宜早到，沿樓梯登頂'), ('vik', 'Katla 冰洞', 180, 'bk', 'Vík 出發 Super Jeep 團，約 3 小時'),
   ('reyn', 'Reynisfjara', 60, '', '拍攝玄武岩柱，切勿走近水邊')]),
 ('冰川日', '07:30', '', ('hjok', 'Hótel Jökulsárlón'),
  [('fjadr', 'Fjaðrárgljúfur', 60, '', '步行約 1 小時，拍攝青苔峽谷'), ('skaft', 'Skaftafell 冰川徒步', 240, 'bk', '隨導遊走冰川，約 3 至 4 小時'),
   ('fjalls', 'Fjallsárlón', 40, '', '沿岸拍照，不坐船'), ('jokul', 'Jökulsárlón', 30, '', '沿岸漫步'),
   ('diamond', 'Diamond Beach', 45, '', '黃昏光線下拍攝黑沙灘上的冰塊')]),
 ('東部峽灣', '08:36', '住宿：R3 COZY Studio（Egilsstaðir）。', ('r3', 'R3 COZY Studio'),
  [('jokul', 'Jökulsárlón 遊船', 60, 'need', '09:00 水陸兩用船 30 至 40 分鐘，或 Zodiac 約 75 分鐘'),
   ('hofn', 'Höfn', 75, '', '午餐吃龍蝦（langoustine）'), ('djupi', 'Djúpivogur', 45, '', '漁港及蛋雕塑'),
   ('seydis', 'Seyðisfjörður', 90, '', '彩虹街及藍色教堂')]),
 ('北部', '08:00', '', ('condo', 'Akureyri 公寓'),
  [('studl', 'Stuðlagil', 120, '', '東面觀景台；切勿下水'), ('detti', 'Dettifoss', 75, '', '經西面 862 號公路，歐洲水量最大的瀑布'),
   ('hverir', 'Hverir 地熱區', 30, '', '泥漿池'), ('dimmu', 'Dimmuborgir 熔岩區', 60, '', '熔岩步道'),
   ('skutu', 'Skútustaðir 假火山口', 40, '', ''), ('myvbath', 'Mývatn Nature Baths', 90, 'opt', '晚上可選')]),
 ('西北部', '08:00', '', ('valey', 'Valey - Countryside Stays'),
  [('goda', 'Goðafoss', 45, '', '兩邊觀景台'), ('akur', 'Akureyri 市中心', 90, '', '市中心散步及午餐'),
   ('hvits', 'Hvítserkur', 45, '', '留意潮汐時間'), ('kolu', 'Kolugljúfur 峽谷', 30, '', '峽谷瀑布')]),
 ('Snæfellsnes', '07:30', '全日駕駛約 7.5 小時，宜早出發。', ('thingholt', 'Thingholt by Center Hotels'),
  [('ytri', 'Ytri Tunga 海豹灘', 45, '', '於海灘看海豹'), ('arnar', 'Arnarstapi 海岸步道', 90, '', '沿海邊石崖步行至 Hellnar'),
   ('djupa', 'Djúpalónssandur 黑石灘', 45, '', '熔岩地形'), ('buda', 'Búðakirkja', 20, '', '黑色木教堂'),
   ('kirkju', 'Kirkjufellsfoss', 45, '', '經典 Kirkjufell 構圖')]),
 ('回程', '12:30', 'Sky Lagoon 須於 16:00 前完成；17:30 前抵達機場，20:00 起飛。', ('kef', 'Keflavík 機場'),
  [('sky', 'Sky Lagoon', 150, 'need', '預約指定時段')]),
]

def q(s): return "'" + s.replace("'", "''") + "'"

rows = []
meta = {'name': '冰島環島九日行程', 'dest': '冰島', 'start': '2027-06-26', 'end': '2027-07-04', 'cur': 'CAD',
        'transport': '自駕', 'budget': {'total': 0, 'cats': {}}}
rows.append(('meta', 'trip', meta))
prev = None
for n, (title, start, note, (sk, sn), stops) in enumerate(DAYS):
    d = {'title': title, 'start': start, 'note': note, 'stay': P(sk, sn), 'stops': []}
    if n == 0: d['from'] = P('kef', 'Keflavík 機場')
    st = d.get('from') or prev
    for i, (k, nm, dur, tag, nt) in enumerate(stops):
        d['stops'].append(dict(P(k, nm), id='s%d%02d' % (n + 1, i + 1), dur=dur, tag=tag, note=nt, done=False))
    pts = [[st['lon'], st['lat']]] + [[s['lon'], s['lat']] for s in d['stops']] + [[d['stay']['lon'], d['stay']['lat']]]
    r = R[n]
    geom = dp(r['geom'], 0.0015)
    d['route'] = {'sig': sig(pts), 'km': r['km'], 'min': r['min'], 'legs': r['legs'], 'poly': enc(geom)}
    rows.append(('day', 'd%02d' % (n + 1), d))
    prev = d['stay']

sql = ['-- Seed for trip iceland-2027 (generated by tools/seed_iceland.py; no password here).',
       '-- The tfr.trips row is created separately (its edit_hash is copied from the old trip.secret).', 'begin;']
for c, i, d in rows:
    sql.append("insert into tfr.docs (trip_id, coll, id, data, rev, by) values ('iceland-2027', %s, %s, %s::jsonb, nextval('tfr.rev_seq'), 'seed')\n"
               "  on conflict (trip_id, coll, id) do update set data = excluded.data, rev = excluded.rev, by = excluded.by, updated_at = now();"
               % (q(c), q(i), q(json.dumps(d, ensure_ascii=False, separators=(',', ':')))))
sql.append('commit;')
out = os.path.join(H, '..', 'supabase', 'seed_iceland.sql')
open(out, 'w').write('\n'.join(sql) + '\n')
for c, i, d in rows:
    if c == 'day': print(i, d['route']['sig'], d['route']['km'], len(d['route']['poly']))
