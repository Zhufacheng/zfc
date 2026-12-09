# zfc

A stock analysis tool designed for long-term investors and value investors. `zfc` 是上層 repo；`stock-analysis` 是裡面的工具頁（2026-12-01 由 `stock-analysis`／`stock_analysis` 改名，SPEC 14）。


## 帳號層（已部署：<https://zhufacheng.com/>）

只有註冊＋登入＋登出＋我是誰＋忘記密碼。規格與實測依據在 `SPEC.md` 第 10、11 節。
託管是 **Cloudflare Pages**（`git push` 即部署；`zhufacheng.github.io/zfc` 那站也隨 push 更新）。
純靜態、不跑後端，資料庫與登入用 Supabase（PostgreSQL ＋ GoTrue）。
頁面上顯示的文字全英文（2026-11-30 定案）。

**站體是三個頁面**（2026-11-30 定案，SPEC 13、13.2、13.3）：

| 頁面 | 位址 | 內容 |
|---|---|---|
| 首頁 | `https://zhufacheng.com/` | 標題、stock-analysis 入口、右上角 **Sign in／Sign up**（**只有按鈕，沒有表單**） |
| 帳號頁 | `https://zhufacheng.com/account/` | 全站唯一的登入／註冊／忘記密碼。分頁列只有 **Sign in／Sign up** 兩格；**忘記密碼是登入表單裡 `Sign in` 送出鈕右邊那顆**（2026-11-30 使用者裁決） |
| 工具頁 | `https://zhufacheng.com/stock-analysis/` | 工具本體（U4 查股＋關注清單已動工，見下；U1～U3 尚未動工）＋同一組右上角按鈕 |

首頁與工具頁的按鈕是**連到帳號頁的連結**，連結上帶 `?tab=`（開哪一格）與 `?next=`（從哪一頁來）。帳號頁登入成功就 `location.replace(next)` **跳回按下按鈕那一頁**——將自有第二個工具時同一套照用。`?next=` 只認站內絕對路徑（`//evil.com` 會被退回首頁，擋開放式跳轉）。

三頁同在 `zhufacheng.com` 這個 origin，共用 `localStorage` 裡那支 session（鍵 `stock.session.v1`）→ **任何一頁登入，其他兩頁都認得**。註冊驗證信與重置信的連結落在**根路徑**（Supabase 的 Site URL），首頁與工具頁的接線遇到 `#access_token=…` 就原樣轉進 `/account/`，設密碼在那裡完成。

### 檔案

| 檔 | 角色 |
|---|---|
| `index.html`（首頁）、`stock-analysis/index.html`（工具頁） | 兩頁的右上角行為相同 → 共用同一支接線 `js/session-bar.js`；兩頁都**沒有表單** |
| `account/index.html`＋`js/account.js` | **帳號頁**：分頁列兩格（Sign in／Sign up）＋登入表單裡的忘記密碼、註冊／登入／登出／設新密碼、`?tab=` 與 `?next=` |
| `css/styles.css` | 全站樣式。`button, .btn` 同一套外觀（右上角那兩顆是 `<a>`，因為點了要換頁） |
| `js/auth-api.js` | 呼叫層：只用 `fetch` 打 GoTrue（`/auth/v1/*`），零依賴、零 build。三頁共用同一份 |
| `config.js` | 前端設定。Supabase 的**公開 key** 寫在這裡 —— 它會進 git、會被路人看到，這是設計（安全靠 Postgres 的 RLS） |
| `tests/*.test.js` | `auth-api.test.js`（邏輯層）、`account-dom.test.js`（帳號頁假 DOM）、`session-bar-dom.test.js`（首頁＋工具頁假 DOM） |

靜態檔路徑全寫成**根絕對**（`/css/styles.css`、`/js/session-bar.js`）：工具頁在子目錄，相對路徑會指到 `/stock-analysis/css/` 而 404。

### 測試

```
node --test tests/*.test.js     # 不要用 `node --test tests/`，本機 node 22 不認目錄參數
```

### 一次性設定（都已設好，留作重讀紀錄）

1. **Site URL**：`Authentication → URL Configuration` 的 Site URL 設成 `https://zhufacheng.com/`，否則重置信裡的連結會導向 Supabase 預設的 `http://localhost:3000`。實測注意：`GET /auth/v1/settings` 用**公開 key 讀不到 `site_url`**，只能從下一封信的連結驗。
2. **託管**：Cloudflare Pages 的 Build 設定是 Framework preset **None**、Build command **留空**（repo 沒有 `package.json`）、Build output directory **`/`**。
3. **SMTP：現用 Resend**（2026-11-30 換掉 Mailjet）。Host `smtp.resend.com`、Port **587**（要支援 STARTTLS 的 port，填 `465` 會寄不出去）、Username 固定 `resend`、Password＝Resend 的 API key、Sender `noreply@zhufacheng.com`。API key 是秘密，只填在 dashboard，不進 git。免費額度 **100 封/日、3,000 封/月**。DNS 現況（DoH 實查，2026-11-30）：`send.zhufacheng.com` **有 SPF TXT**（Resend 的 Return-Path 預設用 `send` 子網域 → 要看的就是這格，**不是根域名**）＋ 該子網域的 MX；`resend._domainkey.zhufacheng.com` **有 DKIM TXT**；`_dmarc.zhufacheng.com` **有 DMARC**（`v=DMARC1; p=none;` 起步值，過 DMARC 後才可收緊成 `quarantine`）。根域名 `zhufacheng.com` 本身沒有 TXT、也沒有 MX（MX 是**收信**用的，跟寄信無關）。
4. **Confirm email：開著**（註冊要收信驗證）。註冊時 GoTrue 回 user、沒有 token，前端據回應形狀分兩句（2026-11-30 定案，SPEC 12.1）：`user_metadata.sub` 有值＝新建帳號 → 綠字「Signed up. Check your inbox to verify your email.」；`user_metadata` 是空物件＝**帳號已存在**（GoTrue 這支回 **200 ＋佔位回應，不回 422**）→ **紅字**「This email is already registered.」。已註冊那次 GoTrue 照樣寄一封「此 email 已註冊」通知信（前端關不掉，他選保持現況）。等使用者點信裡的連結回到頁面（URL 帶 `type=signup`）才算登入。

### 用戶管理

帳號主檔是 Supabase 內建的 `auth.users`（email、密碼雜湊、驗證狀態、最後登入時間），**代碼裡沒有用戶列表也沒有刪除**。
看清單與刪人在 dashboard：**Authentication → Users**，該列最右邊 `···` → **Delete user**（不可逆）。
公開 key 打不了 admin 端點（實測 `GET /auth/v1/admin/users` → **401 `no_authorization`**），要用 API 列／刪用戶得拿**秘密 key**。

## 關注清單（U4，2026-12-02 動工）

工具頁 `/stock-analysis/` 上的查股＋個人關注清單（規格與實測依據在 `SPEC.md` 第 15 節）：

- **搜尋範圍＝库里已有的個股**（2026-12-02 定案）：清單檔 `data/stock-list.json`（現 21 檔）。**新增個股資料夾的同一個 commit 要在這份 JSON 加一行**（Pages 沒有 build 步驟，手動維護）。比對規則：代碼前綴或中文名含子串。
- **清單存 Supabase**：`public.watchlist`（`user_id`＋`code`＋`added_at`＋`sort_order`，primary key `(user_id, code)`），RLS 四條 policy（select／insert／update／delete）只讓本人動自己的列。建表 SQL 在 `sql/watchlist.sql`（冪等），分工照舊：**助手寫 SQL、使用者在 dashboard 的 SQL Editor 貼著跑**。
- **登入門檻**：搜尋公開；Add／Remove／看自己的清單要登入（未登入按 Add 跳 `/account/?tab=signin&next=…`）。
- **清單可拖曳排序（2026-12-04 定案，SPEC 15.17）**：每列右端（Remove 右邊）有 `⣿` 把手，按住上下拖改順序；放開後重編號 0..n-1、**逐列**完整主鍵 PATCH 存進 `sort_order`（array body 配部分主鍵 filter 會 409 PGRST102，2026-12-04 實測改逐列），失敗顯示錯誤並回滾到服务器順序；新增股票排在最上。
- **清單編輯模式（2026-12-04 定案，SPEC 15.18）**：默認清單列只有名稱連結，Remove／拖曳把手隱藏；`My watchlist` 標題右側的 **Edit** 鈕（已登入且清單非空才顯示）切進編輯模式，字變 **Cancel edit**，再點收回。
- **清單顯示最新股價（2026-12-04 定案，SPEC 15.20～15.26）**：檢視模式（非編輯）每列**最右**顯示**最新收盤**，帶漲跌色（對前一交易日：**漲紅、跌綠、平盤黑**）；價後多小括號**（漲跌額）**與**漲跌幅 %**（15.24）；**整列點一下跳個股詳情頁**（15.24）；**每列不顯示日期**，改成**今日日期**顯示在頁面標題 `stock-analysis` 下面（卡框外，15.25／15.26）；`Find a stock` 標題跟搜尋欄說明合併成一行 `Find a stock (Stock code or name)`（15.26）；資料來自 `data/latest.json`（一次 fetch 約 0.6 KB，每日更新 job 跟 price.csv 一起重寫；編輯模式不顯示）。`sort_order` 是**新欄**——**要在 dashboard 重跑 `sql/watchlist.sql`**（冪等；跑之前清單頁會顯示 load 錯誤，跟「表還沒建」同級）。
- 清單以**代碼**為準，名稱顯示時才對 `stock-list.json`。
- **個股詳情頁第一版**（SPEC 15.6～15.24）：搜尋結果的股票名稱是連結、清單**整列點擊**（15.24）跳個股頁，指向 `/stock-analysis/stock/?code=<code>`；顯示代碼＋中文名＋左上角返回鈕（回工具頁）＋**歷史股價折線圖**（手繪 SVG，讀 `data/<code>_<name>/price.csv`；**開頁預設最新 3 個月**，`Reset zoom`／雙擊回全史；**可自由縮放**：滾輪／拖曳／`Reset zoom` 鈕，手機兩指縮放＋單指平移；**十字準星**：指到哪一天，直虛線＋橫虛線交於該日收盤點，**收盤價讀在橫線左端（價軸欄）、日期讀在直線下方（日期軸欄）**，兩讀數都墊**黃底**蓋住該格舊刻度（**15.19：開頁時準星一開始就指著最新收盤**，之後跟手、離開收起，縮放／平移重畫後不畫）；**紅點／綠點**（點旁標價）標出目前縮放範圍內的最高與最低收盤，圖上方一列文字列日期與價（**High 紅字／Low 綠字**，跟點同色），隨縮放變）＋**圖下方的股利清單**（讀 `data/<code>_<name>/dividend.csv`，一列＝一次除息事件，**最新在最上**，格式 `日期　Cash x.xx`／`Stock x.xx`；**默認只露最新 7 筆**，超過 7 筆時清單下有 **Show all／Show less** 開關鈕，點一下全展開、再點收回 7 筆；估值等內容未動工）。

## 資料層（2026-12-01 開工：股價與股利）

**一檔股票一個資料夾**，純文字 CSV 進 git、由 Pages 當靜態檔服務（規格與實測依據在 `SPEC.md` 7.1）：

```
data/
  1101_台泥/
    price.csv        日期,收盤價                        6,692 列（2000-01-04 ～ 2026-12-03）
    dividend.csv     日期,現金股利,股票股利               25 列（2000-07-21 ～ 2026-07-01）
  1301_台塑/
    price.csv        日期,收盤價                        6,693 列（2000-01-04 ～ 2026-12-04）
    dividend.csv     日期,現金股利,股票股利               28 列（2000-06-05 ～ 2026-06-30）
  1326_台化/
    price.csv        日期,收盤價                        6,693 列（2000-01-04 ～ 2026-12-04）
    dividend.csv     日期,現金股利,股票股利               27 列（2000-05-29 ～ 2026-06-24）
  2002_中鋼/
    price.csv        日期,收盤價                        6,691 列（2000-01-04 ～ 2026-12-02）
    dividend.csv     日期,現金股利,股票股利               27 列（2000-06-22 ～ 2026-07-24）
  2301_光寶/
    price.csv        日期,收盤價                        6,692 列（2000-01-04 ～ 2026-12-03）
    dividend.csv     日期,現金股利,股票股利               32 列（2001-05-28 ～ 2026-08-19）
  2303_聯電/
    price.csv        日期,收盤價                        6,692 列（2000-01-04 ～ 2026-12-03）
    dividend.csv     日期,現金股利,股票股利               21 列（2005-08-02 ～ 2026-07-08）
  2308_台達電/
    price.csv        日期,收盤價                        6,693 列（2000-01-04 ～ 2026-12-04）
    dividend.csv     日期,現金股利,股票股利               27 列（2000-07-14 ～ 2026-06-17）
  2317_鴻海/
    price.csv        日期,收盤價                        8,517 列（1993-01-05 ～ 2026-12-03）
    dividend.csv     日期,現金股利,股票股利               29 列（1993-07-22 ～ 2026-07-02）
  2330_台積電/
    price.csv        日期,收盤價                        6,690 列（2000-01-04 ～ 2026-12-01）
    dividend.csv     日期,現金股利,股票股利               45 列（2004-06-14 ～ 2026-09-16）
  2332_大聯大/
    price.csv        日期,收盤價                        6,692 列（2000-01-04 ～ 2026-12-03）
    dividend.csv     日期,現金股利,股票股利               23 列（2000-06-23 ～ 2025-05-27）
  2383_台光電/
    price.csv        日期,收盤價                        6,692 列（2000-01-04 ～ 2026-12-03）
    dividend.csv     日期,現金股利,股票股利               21 列（2007-07-26 ～ 2026-08-28）
  2408_南亞/
    price.csv        日期,收盤價                        6,529 列（2000-08-18 ～ 2026-12-03）
    dividend.csv     日期,現金股利,股票股利               13 列（2005-07-07 ～ 2026-07-07）
  2454_聯發科/
    price.csv        日期,收盤價                        6,287 列（2001-07-23 ～ 2026-12-02）
    dividend.csv     日期,現金股利,股票股利               29 列（2001-08-30 ～ 2026-07-07）
  2603_長榮/
    price.csv        日期,收盤價                        6,693 列（2000-01-04 ～ 2026-12-04）
    dividend.csv     日期,現金股利,股票股利               17 列（2001-09-07 ～ 2026-06-17）
  2610_華航/
    price.csv        日期,收盤價                        6,693 列（2000-01-04 ～ 2026-12-04）
    dividend.csv     日期,現金股利,股票股利               14 列（2001-08-07 ～ 2026-07-13）
  2880_華南金/
    price.csv        日期,收盤價                        6,181 列（2001-12-20 ～ 2026-12-04）
    dividend.csv     日期,現金股利,股票股利               24 列（2002-08-13 ～ 2026-08-13）
  2881_富邦金/
    price.csv        日期,收盤價                        6,181 列（2001-12-20 ～ 2026-12-04）
    dividend.csv     日期,現金股利,股票股利               24 列（2002-06-20 ～ 2026-07-01）
  2882_國泰金/
    price.csv        日期,收盤價                        6,692 列（2000-01-04 ～ 2026-12-03）
    dividend.csv     日期,現金股利,股票股利               24 列（2002-07-18 ～ 2026-06-30）
  2884_玉山金/
    price.csv        日期,收盤價                        6,153 列（2002-01-29 ～ 2026-12-04）
    dividend.csv     日期,現金股利,股票股利               21 列（2004-08-26 ～ 2026-07-01）
  3711_日月光/
    price.csv        日期,收盤價                        6,692 列（2000-01-04 ～ 2026-12-03）
    dividend.csv     日期,現金股利,股票股利               21 列（2005-09-07 ～ 2026-07-03）
  5534_長虹/
    price.csv        日期,收盤價                        5,546 列（2004-05-24 ～ 2026-12-01）
    dividend.csv     日期,現金股利,股票股利               23 列（2004-07-22 ～ 2026-08-25）
```

- **每日自動更新（2026-12-09 調整）**：`.github/workflows/update-data.yml` 在平日 13:40（台北時間）跑 `scripts/update-data.py`，照 `stock-list.json` 每檔全量重抓、重寫 CSV；無新數據不 commit、任一檔失敗不 commit；新增個股只要進清單檔就自動納入。也可在 GitHub Actions 頁 `Run workflow` 手動跑（SPEC 7.2）。
- **每日顆粒度、只存收盤一欄**（2026-12-01 定案，理由是歷史股價趨勢圖要在網頁上畫）。
- **CSV 裡不寫 `來源`／`取得日期`**（2026-12-01 定案）：整檔同一來源，逐列重複要多付 2.7 倍 raw 換不到東西。溯源看 git 的 commit 時間與 diff，來源記在本檔與 SPEC 7.1。
- 一檔的**實際傳輸量**：`price.csv` **115 KB**、`dividend.csv` 798 B。**Pages 不壓縮 `text/csv`**（實測 `content-encoding` 為空），所以 gzip 數字在這裡不代表落量；同內容副檔名改 `.txt` 就會走 brotli，降到 **25.1 KB**（要拍：`.csv` 還是 `.txt`，見 SPEC 7.1）。对比組：整站 HTML＋CSS＋JS 壓縮後共 13.9 KB。
- 2330 那兩檔是 2026-12-01 從 Yahoo `chart/2330.TW?period1=0&interval=1d` 實抓的（要帶 `User-Agent`）；2454、2002 兩檔 2026-12-02 同一套端點實抓（`period2` 現在要明示，`period1=0` 單用會 400）；其餘十七檔（1101／1301／1326／2301／2303／2308／2317／2332／2383／2408／2603／2610／2880／2881／2882／2884／3711）2026-12-04 同一套端點實抓（1301 是十檔驗收後補上；2308／2603／2610／1326 是使用者問「為什麼才加這些」後點名補上；2881／2884 是同日點名補上的金控），代碼是經 Yahoo 搜尋 meta 逐檔核對的（過程與兩條 Yahoo 端行為變化見 SPEC 7.1）。财務表 `financial.csv` 暫緩。
- **掛未決兩條**：`price.csv` 那一欄要**未調整**還是**調整後**收盤（2330 在 2004～2026 有 45 次除息，未調整會看到 45 個跳水點）；`splits.csv`（分割／增資）Yahoo 對 2330 給 **0 筆**，得另找源。

### 之後（不是缺陷，是範圍外）

- 探測帳號 `probe+…@example.com` 數筆還留在 `auth.users`，要在 dashboard 的 Users 頁刪。
- 用戶自己不能刪自己（v1 沒有這個指令）。
- Supabase 裡那張 `profile` 表（顯示名稱）已經沒有程式在用；要清它在 dashboard 跑 `drop table public.profile;`。
- 股價資料那條線 2026-12-01 開工（現 21 檔各兩檔，台泥＝1101、2882＝國泰金、2383＝台光電經使用者裁決定名，SPEC 7.1）；其餘個檔、財物表、U1～U3 的畫面都還沒動。
- `public.watchlist` 表要使用者在 dashboard 跑 `sql/watchlist.sql` 才存在；跑之前清單那區對登入用戶會顯示 HTTP 404 錯誤訊息。
