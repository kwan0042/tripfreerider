# tripfreerider · 冰島環島 9 日 8 夜

同行者一齊改嘅冰島自駕行程（2027-06-26 → 07-04）：地圖、逐日時間表、每個景點「要做」清單、已去／要預約剔、共享「資訊」分頁。
唔使任何戶口：打開網址，入你個名同行程密碼就用得。

## 點樣用

- **行程**（加減景點、改時間、酒店）：改完撳紅色「儲存」。其他人開住頁會自動更新；如果佢自己都改緊，會叫佢揀用邊個版本。
- **要做清單、已去、要預約、資訊**：一撳就同步，唔使儲存（大約 4 秒內其他人見到）。
- 右上角名牌可以登出，或者換名。
- 有行程密碼嘅人全部都睇到、改到。唔好放護照號碼、密碼或者信用卡號碼。

## 點運作

| 部分 | 位置 |
|---|---|
| 網頁（Vercel 自動 deploy `main`） | `index.html`（由 `src/` build 出嚟，記得一齊 commit） |
| 網頁原始檔 | `src/page.html`、`src/data.js`（景點同路網）、`src/todo.js`（要做清單） |
| 同步層 | `src/shim.js`：用 Supabase 代替 Claude 嘅 `claude.use('db')` |
| 資料庫 | Supabase project `tripfreerider`，schema 喺 `supabase/migrations/` |

資料放喺私人 schema `trip`（API 掂唔到），網頁只可以叫三個 function：
`trip_login`（核對密碼，發 session）、`trip_sync`（攞改動）、`trip_write`（寫入）。
密碼用 bcrypt 存，唔喺 repo 入面；同一個 IP 15 分鐘內錯 8 次會鎖。
Supabase 安全檢查會話「anon 可以執行 SECURITY DEFINER function」同「RLS 冇 policy」：兩樣都係刻意咁設計（function 自己驗密碼；冇 policy＝表直接讀寫全部拒絕）。

## 改網頁

```bash
python3 src/build.py
```

```bash
TRIP_PASS=行程密碼 node tests/e2e.js
```

（e2e 會開兩個瀏覽器互相同步，完咗會還原行程同刪走測試資料。）

## 換行程密碼

喺 Supabase → SQL Editor 跑：

```sql
update trip.secret set pass_hash = extensions.crypt('新密碼', extensions.gen_salt('bf', 10)) where id = 1;
delete from trip.sessions;  -- 所有人要重新入密碼
```

## 注意

- Supabase 免費 project 7 日冇人用會暫停：入 supabase.com 撳 Restore 就得。
- 地圖底圖用 Natural Earth 海岸線；Leaflet 由 cdnjs 載入。
