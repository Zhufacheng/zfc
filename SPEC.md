# zfc 規格（草案 v0）

最後更新：2026-12-01。本檔是規格記錄，未決項照實寫「未決定」，不代使用者填。第 10～13 節是逐日記錄（當時的位址與已拆的層照原文保留），現況看第 14 節與 README。

## 1. 定位

長期投資者與價值投資者的股票分析工具。第一版只做**台股**：輸入股票代碼（如 `2330`），以新台幣計價。

## 2. 第一版範圍（四個用途全數納入）

## 3. 已決定的前提

- 市場：只有台股。美股、港股第一版不支援。
  
- **資料架構（2026-11-27 定案）**：自建本地資料庫，**資料先进庫、分析只讀庫**。分析時不現場打網路（使用者原話：「你每次需要就去yahoo拿嗎？我不要 我要自己搜集資料庫」）。
  → 含義：資料源被擋或改版，只影響某次更新，不會讓報告開不起來。
- **庫的格式（2026-11-27 定案）**：**純文字 CSV 檔群是唯一真相**。使用者给的條件是「要是你能讀取的」——SQLite 對助手是二進位檔，需經 python3 才看得到內容；CSV 助手直接可讀、使用者直接可改、`git diff` 直接可看。
- **歷史範圍（2026-11-27 定案）**：使用者要的是**一檔股票的全部歷史**，不是十年（原話「我想要不止十年 要有一檔股票的所有歷史」）。
  → 實測：Yahoo 對 `.TW` 有資料下限，**2330、1101（1962 年掛牌的台泥）、2002、2618 四檔老股的第一筆月度資料全都在 1999-12-31**，`meta.firstTradeDate` 全為 2000-01-04，各 324 個月點 ≈ **26.9 年**。掛牌晚於 2000 者從掛牌日起（6449 自 2014-01-31、155 點；3090 自 2007-11-30、229 點）。
  → 含義：在 Yahoo 上「所有歷史」＝**約 27 年**。要 2000 年以前（台泥 1962、中鋼 1976 這批老股的頭 30 年），Yahoo 給不出，得另找源——列為未決。
  → **使用者 2026-11-27 裁決：「沒關係 那就2000年以後的」** → 第一版歷史範圍就是 **1999-12-31 起，2000 年以前不做**。

  → 庫不假設各檔同期：CSV append 天然容納長度不一的序列。

## 4. 未決定的規格點

| 項目 | 現況 | 為什麼重要 |
|---|---|---|
| 資料取得來源 | **取得方式已定**（自建庫，見第 3 節）；**欄位由誰提供**未定——使用者 2026-11-27 說要自己找資料，檔還沒進來 | 見第 5 節，它是 U2/U3 的可行性前提 |
| 庫的更新方式 | **未答**（手動跑一次／cron 排程自動抓，兩案皆已口頭說明） | 決定要不要寫更新腳本與排程，也決定資料最多會舊多久 |
| 輸出形式 | **網頁**（終端層 2026-11-30 拆掉；2026-12-01 使用者要「做出圖表在網頁上給 user 看歷史股價的趨勢」） | 已定：純靜態前端＋Pages，圖表也在網頁上畫 |
| 追蹤清單的存放 | 未定 | U4 需要一個可持久化的清單檔（位置與欄位待選） |
| 股價顆粒度與價格基準 | **顆粒度已定案：每日、只存收盤價**（2026-12-01 使用者裁決，見 7.1）；**價格基準仍未決**（未調整收盤 vs 調整後收盤） | 實測 2330 每日 **6,690 列 = gzip 27.3 KB／檔**；只存收盤一欄比存 OHLCV 五欄小約 5 倍（2026-11-30 那筆 132 KB gzip 的估算是按五欄算的） |
| 使用者自填資料的格式條件 | 未確認（「每股為單位」「民國年＋現金股利屬獲利年度或配發年度」「EPS 與股價同一填權基準」三條由助手提出） | 條件沒定，資料找回來要重工 |

### 7.1 2026-12-01 定案：按個股切資料夾，先做股價與股利兩張

使用者裁決（原話）：「**1. 按照個股去區分文件 2. 每個文件有一些歷史就有的基礎資料，我們存起來，比如2000年以後開始的每日股價，就記錄收盤價就好，因爲我日後希望可以分析歷史股價的走向，做出圖表在網頁上給user看歷史股價的趨勢；再比如歷年的配股配息，這個就看個股情況，有配就記錄，不管是年配還是月配，反正標記清楚時間就好。我覺得目前就先做好股價和股利就好。3. 你先做一個2330的作爲範例。**」

**切法**：一檔股票一個資料夾。上方第 7 節「一個資料表一個 CSV（全市場共用一顆）」作廢，理由是**瀏覽器要抓檔**（Pages 是靜態託管）：全市場共用一顆 giant CSV 在每日顆粒度下是 1.27 GB，單檔就撞 Pages 的 25 MiB 上限。

```
data/
  2330_台積電/
    price.csv        日期,收盤價
    dividend.csv     日期,現金股利,股票股利
  5534_長虹/
    price.csv        日期,收盤價
    dividend.csv     日期,現金股利,股票股利
```

**資料夾命名（2026-12-01 定案）**：`<代碼>_<中文名>`（使用者裁決），如 `2330_台積電`。**中文名必須用來源或使用者證實**：2330 的 `台積電` 取自 Yahoo `meta`（`Taiwan Semiconductor Manufacturing Co.`，已核對；2026-12-04 使用者裁決顯示用「台」，資料夾與顯示名 `臺積電`→`台積電`）；5534 的 `長虹` 由**使用者確認**（Yahoo 股市顯示中文簡稱「長虹」）——抓下來的 Yahoo `meta` 英文是 `Chong Hong Construction / CHONG HONG DEVELOPMENT`，「Chong Hong」正是長虹的羅馬拼音，兩邊一致。（本機無台交所「代碼→中文名」可查，`twse.gov.tw`／`opendata.twse.org.tw` 均 NXDOMAIN，故中文名依賴來源 meta 或使用者確認，不能憑記憶猜——曾憑記憶誤稱「聯電」，聯電代碼印象是 2303，未實查。）

**已落地（2330 範例，2026-12-01 實抓）**：

| 檔 | 列數 | 範圍 | 來源 | raw | gzip（本機 `gzip -9`，非傳輸量） |
|---|---|---|---|---|---|
| `data/2330_台積電/price.csv` | **6,690** | 2000-01-04 ～ 2026-12-01 | `chart/2330.TW?period1=0&interval=1d` | 117,575 B | 27,269 B（26.6 KB） |
| `data/2330_台積電/dividend.csv` | **45** | 2004-06-14 ～ 2026-09-16 | 同上檔的 `events=div` | 798 B | 251 B |

**加兩檔個股（2026-12-02，使用者要求「添加另外兩檔個股的資訊，一個是聯發科，一個是中鋼」）**：

| 檔 | 列數 | 範圍 |
|---|---|---|
| `data/2454_聯發科/price.csv` | **6,287** | 2001-07-23 ～ 2026-12-02（2001-07-23 是該檔掛牌日，非 Yahoo 截斷） |
| `data/2454_聯發科/dividend.csv` | **29** | 2001-08-30 ～ 2026-07-07 |
| `data/2002_中鋼/price.csv` | **6,691** | 2000-01-04 ～ 2026-12-02 |
| `data/2002_中鋼/dividend.csv` | **27** | 2000-06-22 ～ 2026-07-24（股利史比 2330 的 2004 起更早） |

- **同一套端點與處理**：`period1=0&period2=<now>&interval=1d` 抓股價（`close` 缺值丟列，兩檔各 6 筆）、同檔 `interval=1mo&events=div` 抓除息事件（`amount` round 到兩位、股票股利欄兩檔全空）。中文名對 Yahoo 搜尋 meta 核過：`2454.TW` → `MediaTek Corp`、`2002.TW` → `CHINA STEEL CORP`。
- **中鋼的代碼是 2002**：助手起先誤打 0201（Yahoo 404），經 Yahoo 搜尋 `China Steel` 核對是 `2002.TW`。
- **Yahoo 開始要 `period2` 明示**：2026-12-02 實測 `period1=0` 單用回 **400** `start date cannot be after end date. startDate = 0, endDate = -1`（2026-12-01 抓 2330 時可省）——Yahoo 端行為變了，不是本機問題。
- `data/stock-list.json` 同 commit 加兩行（README 規則）。`tests/stock-page-dom.test.js` 的名稱映射改成 `NAMES` 表（四檔）、新增 2454／2002 兩支測試。

**加十檔個股（2026-12-04，使用者要求「根據之前的方法繼續添加台股的其他個股資料」）**：

| 檔 | 列數 | 範圍 | 除息事件 | 除息範圍 |
|---|---|---|---|---|
| `data/2303_聯電/price.csv` | **6,692** | 2000-01-04 ～ 2026-12-03 | **21** | 2005-08-02 ～ 2026-07-08 |
| `data/2317_鴻海/price.csv` | **8,517** | **1993-01-05** ～ 2026-12-03 | **29** | 1993-07-22 ～ 2026-07-02 |
| `data/3711_日月光/price.csv` | **6,692** | 2000-01-04 ～ 2026-12-03 | **21** | 2005-09-07 ～ 2026-07-03 |
| `data/2408_南亞/price.csv` | **6,529** | 2000-08-18 ～ 2026-12-03 | **13** | 2005-07-07 ～ 2026-07-07 |
| `data/2301_光寶/price.csv` | **6,692** | 2000-01-04 ～ 2026-12-03 | **32** | 2001-05-28 ～ 2026-08-19 |
| `data/2332_大聯大/price.csv` | **6,692** | 2000-01-04 ～ 2026-12-03 | **23** | 2000-06-23 ～ 2025-05-27 |
| `data/2383_台光電/price.csv` | **6,692** | 2000-01-04 ～ 2026-12-03 | **21** | 2007-07-26 ～ 2026-08-28 |
| `data/2882_國泰金/price.csv` | **6,692** | 2000-01-04 ～ 2026-12-03 | **24** | 2002-07-18 ～ 2026-06-30 |
| `data/1101_台泥/price.csv` | **6,692** | 2000-01-04 ～ 2026-12-03 | **25** | 2000-07-21 ～ 2026-07-01 |
| `data/2880_華南金/price.csv` | **6,181** | 2001-12-20 ～ 2026-12-04 | **24** | 2002-08-13 ～ 2026-08-13 |

- 十檔各 **7 筆 `close` 缺值**照舊丟列；末行九檔是 2026-12-03 收盤、唯 2880 有 12-04 當天盤中列（末行慣例照「資料品質五條」第 3 條）。`dividend.csv` 一列＝一次除息事件、現金股利 round 兩位、股票股利欄全空。
- **代碼重對（這輪的主事件）**：使用者按**公司名**選的八檔（聯電／鴻海／日月光／群聯／華南金／台泥／南亞／光寶），助手憑記憶給的代碼 **八個全錯**——逐檔對 Yahoo 搜尋 meta 重對：聯電＝2303、鴻海＝2317、日月光＝3711、南亞＝2408、光寶＝2301、群聯＝8299。上節「中文名必須用來源或使用者證實」那條救的（當時就記過「曾憑記憶誤稱聯電」）。使用者最終拍：**上市五檔**（2303／2317／3711／2408／2301）＋**錯代碼順手查到的四檔**（2332 大聯大／2383 精英／2882 國泰金／1101 台泥）；群聯＝8299 是**上櫃 `.TWO`**、不在上市 `.TW` 範圍，未選。
- **華南金＝2880 由使用者給代碼**（Yahoo 搜尋查不到中文簡稱，且中文 query 回 **400** `Invalid Search Query`，只能英文查）；meta `Hua Nan Financial Holdings Co., Ltd.`、firstTradeDate 2001-12-20 即掛牌日（首行＝該日，非共享日期）。
- **台泥＝1101（使用者 2026-12-04 裁決，以使用者為準）**：「China Cement」「Cement」等四輪英文＋模糊搜尋全無 TW equity 結果（autocomplete 端點 `/complete/lookup` 已 404）；Yahoo meta 對 1101 標的是 `TCC Group Holdings`（台塑集團），與使用者「1101＝台泥」的認知衝突。助手重抓＋對照組（2330 正確）排除了本端抓錯的可能，但沒有第二個來源能裁決。使用者對完數據後拍板：**「目前這個 1101 數據看起來真的是台泥的數據，台泥的股票代號是 1101」→ 改名 `1101_台泥`**（同 5534 長虹先例：使用者確認優先，來源衝突照實記在此處）。另：1301＝`Formosa Plastics`（台塑本業），起先資料夾名 `1101_台塑` 與 1301 的常見簡稱撞名，改名後解消。
- **2317 鴻海回得到 1993-01-05**：推翻 2026-11-27「1999-12-31／2000-01-04 是 Yahoo 對 `.TW` 的資料下限」那條——下限**非各檔統一**（本批八檔 2000-01-04、鴻海 1993、華南金 2001-12-20）。判讀規則：首行＝`meta.firstTradeDate` 且日期**非多檔共享**（2317、2880）→ 可當掛牌日；八檔共享的 2000-01-04 → 覆蓋下限。
- **Yahoo 回應結構再變（2026-12-04 實測）**：`timestamp` 從 `indicators.quote[0].timestamp` 移到 `result` **頂層**；`events.dividends` 的值裡 `date` 變成 **epoch**（先前是日期字串），除息日取 `UTC(date)`。解析管線對已落地的 2330 全量核過：**除息 45/45 筆日期＋金額一致、價格前 6,690 列 0 diff**，十檔全走同一支代碼產出。
- `data/stock-list.json` 同 commit 加十行（現 14 筆）。`tests/stock-page-dom.test.js` 的 `NAMES` 表 14 檔、新增一支十檔巡檢測試（標題＋預設視窗點數＋股利列數）。

**加一檔個股（2026-12-04，使用者驗收十檔後要求「把 1301 台塑也加進去」）**：

| 檔 | 列數 | 範圍 | 除息事件 | 除息範圍 |
|---|---|---|---|---|
| `data/1301_台塑/price.csv` | **6,693** | 2000-01-04 ～ 2026-12-04 | **28** | 2000-06-05 ～ 2026-06-30 |

- 同一套端點與解析管線（管線已對 2330 全量核過、十檔巡檢通過後才產出這檔）；`1301.TW` 經 Yahoo 搜尋 meta 核對＝`Formosa Plastics Corporation`（台塑本業——上節 1101 改名「台泥」解消撞名後補上的就是這檔，首行 2000-01-04 為共享覆蓋下限、非掛牌日）。
- price 6 筆 `close` 缺值照丟；末行 2026-12-04 為當天盤中列（同 2880，末行慣例照「資料品質五條」第 3 條）。`dividend.csv` 一列＝一次除息事件、現金股利 round 兩位、股票股利欄全空。
- `data/stock-list.json` 加一行（現 15 筆）。`tests/stock-page-dom.test.js` 的 `NAMES` 表 15 檔、巡檢測試擴成十一檔（1301 股利 28 筆）。

**2882 國泰金來源衝突（使用者 2026-12-04 裁決：2882 是國泰金、2892 才是第一金）**：核對金控序列 2880～2892 時，Yahoo **搜尋端點與 chart 端點一致**標 2882 ＝ `Cathay Financial Holding`（第一金）、CTBC（國泰金）在 2891。使用者判定：**2882 是國泰金、2892 才是第一金**（2892 這格與 Yahoo 的 `First Financial Holding` 一致，分歧只在 2882 那一格）。以使用者認知為準：`2882_國泰金` 維持現名、資料不動，2891 不當作國泰金加入（同 1101 台泥先例：使用者確認優先、衝突照實記此處）。同批驗證過的金控：2881 富邦金、2883 群益金、2884 玉山金（E.SUN）、2885 元大金。

**加四檔個股（2026-12-04，使用者問「為什麼才加這些」後點名：台達電、長榮、華航、台化）**：

| 檔 | 列數 | 範圍 | 除息事件 | 除息範圍 |
|---|---|---|---|---|
| `data/2308_台達電/price.csv` | **6,693** | 2000-01-04 ～ 2026-12-04 | **27** | 2000-07-14 ～ 2026-06-17 |
| `data/2603_長榮/price.csv` | **6,693** | 2000-01-04 ～ 2026-12-04 | **17** | 2001-09-07 ～ 2026-06-17 |
| `data/2610_華航/price.csv` | **6,693** | 2000-01-04 ～ 2026-12-04 | **14** | 2001-08-07 ～ 2026-07-13 |
| `data/1326_台化/price.csv` | **6,693** | 2000-01-04 ～ 2026-12-04 | **27** | 2000-05-29 ～ 2026-06-24 |

- 同一套端點與解析管線；四代碼本輪先經**搜尋端點＋chart meta 雙驗證**（2308＝Delta Electronics、2603＝Evergreen Marine、2610＝China Airlines、1326＝Formosa Chemicals & Fibre）才抓；各 6 筆 `close` 缺值丟列、末行 2026-12-04 盤中列（同 2880／1301 慣例）、四檔 firstTrade 皆 2000-01-04（共享覆蓋下限、非掛牌日）。
- **本批的背景（擴庫範圍這題）**：使用者問「台灣股市有這麽多檔，爲什麽你才加這些」——助手承認先前端出的九檔候選是**記憶裡的知名股、不是系統性清單**（上市市場約 900 檔量級）。助手實測**拿不到全市場代碼＋名稱總表**：Yahoo 無全市場枚舉端點（screener 要未知形狀的 body，4 種變體全 400）、TWSE 清單頁全數 404、`STOCK_DAY` 不帶 `stockNo` 回「沒有符合條件的資料」。擴庫範圍照舊由使用者決定：**使用者報名、助手逐檔驗證後抓**（2026-12-04 定案）。
- `data/stock-list.json` 加四行（現 19 筆）。`tests/stock-page-dom.test.js` 的 `NAMES` 表 19 檔、巡檢測試擴成十五檔。

**加兩檔個股（2026-12-04，使用者點名：玉山金、富邦金）**：

| 檔 | 列數 | 範圍 | 除息事件 | 除息範圍 |
|---|---|---|---|---|
| `data/2884_玉山金/price.csv` | **6,153** | 2002-01-29 ～ 2026-12-04 | **21** | 2004-08-26 ～ 2026-07-01 |
| `data/2881_富邦金/price.csv` | **6,181** | 2001-12-20 ～ 2026-12-04 | **24** | 2002-06-20 ～ 2026-07-01 |

- 同一套端點與解析管線；兩代碼即上節金控序列驗證時核過的（2884＝`E.SUN Financial Holding`、2881＝`Fubon Financial Holding Co, Ltd`，chart meta）；各 6 筆 `close` 缺值丟列、末行 2026-12-04 盤中列（同慣例）。
- **兩檔的首行日期**：2884 首行 2002-01-29＝firstTrade 且非多檔共享 → 可當掛牌日；2881 首行 2001-12-20＝firstTrade，與 2880 華南金首行同日（金控同期掛牌；不是 2000-01-04 那種共享覆蓋下限）。
- `data/stock-list.json` 加兩行（現 21 筆）。`tests/stock-page-dom.test.js` 的 `NAMES` 表 21 檔、巡檢測試擴成十七檔。

**加十二檔個股（2026-12-07，使用者對 26 檔候選清單說「全加」，代碼重驗後收窄到名稱與代碼完全吻合的 12 檔）**：

| 檔 | 列數 | 範圍 | 除息事件 | 除息範圍 |
|---|---|---|---|---|
| `data/1201_味全/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **13** | 2010-07-29 ～ 2026-07-23 |
| `data/1304_台聚/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **23** | 2000-07-26 ～ 2026-07-23 |
| `data/1722_台肥/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **26** | 2000-03-15 ～ 2026-08-25 |
| `data/1802_台玻/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **19** | 2000-05-25 ～ 2022-06-28 |
| `data/2344_華邦電/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **12** | 2001-05-15 ～ 2026-11-18 |
| `data/2345_智邦/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **20** | 2003-06-09 ～ 2026-07-30 |
| `data/2379_瑞昱/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **27** | 2000-07-26 ～ 2026-09-08 |
| `data/2617_台航/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **25** | 2001-08-29 ～ 2026-07-15 |
| `data/2885_元大金/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **21** | 2003-08-07 ～ 2026-07-21 |
| `data/2892_第一金/price.csv` | **5,911** | 2003-01-03 ～ 2026-12-07 | **22** | 2005-08-09 ～ 2026-08-11 |
| `data/3034_聯詠/price.csv` | **6,004** | 2002-08-27 ～ 2026-12-07 | **25** | 2002-08-15 ～ 2026-07-13 |
| `data/3037_欣興/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **26** | 2001-07-19 ～ 2026-07-06 |

- 同一套端點與解析管線（管線已對 2330 全量核過）；各檔 6 筆 `close` 缺值照丟、`dividend.csv` 一列＝一次除息事件、現金股利 round 兩位、股票股利欄全空；末行 12 檔皆 2026-12-07 當天盤中列（同 2880／1301／2308 慣例、末行規則照「資料品質五條」第 3 條）。
- **本輪主事件：代碼重驗的來源從 Yahoo 換成 TWSE（證交所）中文名**：這輪使用者對先前端出的 26 檔候選（全是記憶裡的知名股）說「全加」。重驗發現**憑記憶的代碼大多錯**（智邦記成 3704＝合勤控、中榮記成 2605＝新興、台銀記成 2838＝聯邦銀、群益金記成 2883＝凱基金、大成記成 1215＝卜蜂、聯亞記成 2340＝台亞）。Yahoo 那條 **name→code 路徑不可靠**：search 端點對許多英文名回 0 hits（`KYEC`／`AU Optronics`／`Lihwa Food` 等）、chart meta 的 `shortName` 常回英文／縮寫（如 2882 回 `YUANTA FINANCIAL HOLDING`）對不上中文名。最後改用 **TWSE `STOCK_DAY` 單檔端點的中文名**（code→name，authoritative）逐檔核對。**來源更正**：上方 7.1 那條「本機無台交所『代碼→中文名』可查，`twse.gov.tw`／`opendata.twse.org.tw` 均 NXDOMAIN」——那兩個網域本機確實 NXDOMAIN，但**證交所報表頁 `www.twse.com.tw` 本機連得到**（2026-12-07 實測），`STOCK_DAY?date=YYYYMMDD&stockNo=NNNN` 的 `title` 欄（形如「115年12月 2330 台積電 各日成交資訊」）可抽出代碼→中文名，**可當 code→中文名 的 authoritative 來源**（本輪 12 檔就是照它核的）。
- **重驗結果與使用者裁決**：26 檔裡**名稱與代碼完全吻合 12 檔**（本表）→ 加；**「代碼指向另一家公司」5 檔**（2340＝台亞非聯亞、1215＝卜蜂非大成、2838＝聯邦銀非台銀、2883＝凱基金非群益金、2605＝新興非中榮——代碼都是真股、只是不是我點的那家）；**找不到代碼 5 檔**（京元電子／東聚／台橡／福興／聯華食科）；**無效／存疑 3 檔**（台表＝台電是國營事業**未上市**、群光電科存疑、台鋼存疑且中鋼 2002 已在庫）。使用者裁決：**只加 12 檔乾淨的**，其餘不加（1101／2882 先例：範圍由使用者拍）。
- **首行日期**：其餘十檔首行皆共享 2000-01-04 覆蓋下限、非掛牌日；2892 第一金首行 2003-01-03＝firstTrade 且非共享 → 照既有規則可當掛牌日；3034 聯詠首行 2002-08-27＝firstTrade 且非共享，但明顯遠晚於其真實掛牌（本輪未核掛牌日，只核到 Yahoo 對這檔的覆蓋起點）→ 當 Yahoo 覆蓋、不當掛牌日。
- `data/stock-list.json` 加十二行（現 33 筆）。`tests/stock-page-dom.test.js` 的 `NAMES` 表 33 檔、新增一支十二檔巡檢測試（`NEW12`：標題＋預設視窗點數＋股利列數）。`node --test tests/*.test.js` → **82 條全過**（加本批前 81 條）。

**補兩檔個股（2026-12-07，使用者點名：「把沒加的那 8 檔代碼找出來」→ 查得且上市的兩檔，裁決「加 2449＋1231」）**：

| 檔 | 列數 | 範圍 | 除息事件 | 除息範圍 |
|---|---|---|---|---|
| `data/1231_聯華食科/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **27** | 2000-08-17 ～ 2026-07-30 |
| `data/2449_京元電子/price.csv` | **6,342** | 2001-05-10 ～ 2026-12-07 | **22** | 2004-07-14 ～ 2026-07-28 |

- 同一套端點與解析管線；代碼經 **TWSE `STOCK_DAY` 中文名核對**（code→name，authoritative）：1231＝**聯華食**、2449＝**京元電子**。庫名「聯華食科」取使用者點名的稱呼，與 TWSE 簡稱差一字，照實記此處（1101／2882 先例）。
- **上輪「找不到代碼 5 檔」的補查結果（本輪主事件）**：TWSE 代碼區段掃描後，**京元電子＝2449、聯華食科＝1231 查得**（皆上市、皆本批）——上輪「找不到」是 **name→code** 方向查不到（Yahoo search 對這兩檔英文名回 0 hits），換 **code→name** 方向（掃代碼區段反查中文名）就找到，兩條路徑的可靠性不對等。該 5 檔的其餘 3 檔：**福興＝9924 是上櫃 9xxx**（`.TWO`，不在 v1 上市 `.TW` 範圍，8299 群聯／6282 精英先例）；**台橡＝2103**（2026-12-07 使用者點名「台橡是2103」，TWSE `STOCK_DAY` 即核實 2103＝**台橡**；使用者裁決「**先記 2103，回頭再掃**」→ 本批不加，只記錄）；**東聚＝仍未查得**（當時只掃了猜測區段；全量 1–10000 掃描未完成，見下條）。另，上一批 12 檔記錄裡「無效／存疑 3 檔」（台表＝台電未上市、群光電科存疑、台鋼存疑）不屬這 5 檔，維持原記錄。（台鋼那條補實：6581＝鋼聯／台鋼聯是另一家 2016 年上市公司，不是台鋼。）
- **陷阱兩筆（照實記，免得日後憑記憶用錯）**：台橡的 Yahoo 搜索回 2107（英文名 Formosan Rubber Group）——TWSE 核 2107＝**厚生**，是**另一家橡膠公司**、英文名撞車，**台橡≠2107**；**台橡＝2103 才是使用者點的那檔**（上條）。台鋼的搜索回 6581＝**鋼聯**，同理不是台鋼。
- **全量 1–10000 掃描裁決與 WAF 事件（2026-12-07）**：使用者裁決**日後按名稱找台股代碼，一律 TWSE code→name 全量掃 1–10000，掃完整段才准下「查無」結論**（本輪助手只掃猜測區段就回報「台橡查無」被使用者糾正）。實跑 10,000 碼撞上 **TWSE WAF 波狀節流**：chrome UA 的 python 請求吃 **308 自跳轉／428 challenge**（一般 UA 的 curl 不鎖時能過）；前 8 併發 10 分鐘 99% 被擋、結果檔併發混行報廢；改 3 併發＋60s 退避又累積約 2 萬筆請求後**整站持續鎖定**（單發也 428）。全量掃描**未完成**（使用者裁決先記 2103、回頭再掃）；要重掃時用「小批＋長間歇」的 duty-cycle，勿持續高併發。（技術細節：併發 worker 輸出到同一 pipe 必混行，要單行一次 write 或各自寫檔。）
- 同一套解析慣例：末行 2026-12-07 盤中列（同慣例）、`dividend.csv` 一列＝一次除息事件。**首行日期**：1231 首行 2000-01-04＝共享覆蓋下限、非掛牌日；2449 首行 2001-05-10＝firstTrade 且非多檔共享 → 照既有規則可當掛牌日（未另核）。
- `data/stock-list.json` 加兩行（現 35 筆）。`tests/stock-page-dom.test.js` 的 `NAMES` 表 35 檔、新增一支兩檔巡檢測試（`NEW2`：標題＋預設視窗點數＋股利列數）。`node --test tests/*.test.js` → **83 條全過**。

**加一檔個股（2026-12-07，使用者點名：「把台橡 2103 加進庫」）**：

| 檔 | 列數 | 範圍 | 除息事件 | 除息範圍 |
|---|---|---|---|---|
| `data/2103_台橡/price.csv` | **6,694** | 2000-01-04 ～ 2026-12-07 | **24** | 2002-07-24 ～ 2026-06-24 |

- 同一套端點與解析管線；代碼 2103 由使用者點名，TWSE `STOCK_DAY` 中文名核實＝**台橡**（code→name，authoritative；2107＝厚生的陷阱見上批記錄）。末行 2026-12-07 盤中列（同慣例）、`dividend.csv` 一列＝一次除息事件。
- **首行日期**：2103 首行 2000-01-04＝共享覆蓋下限、非掛牌日。
- `data/stock-list.json` 加一行（現 36 筆）。`tests/stock-page-dom.test.js` 的 `NAMES` 表 36 檔、新增一支一檔巡檢測試（`NEW3`：標題＋預設視窗點數＋股利列數）。`node --test tests/*.test.js` → **84 條全過**。

**加一檔 ETF（2026-12-07，使用者點名：「請你添加0050」）——庫內第一檔非個股**：

| 檔 | 列數 | 範圍 | 除息事件 | 除息範圍 |
|---|---|---|---|---|
| `data/0050_元大PSE50/price.csv` | **4,388** | 2009-01-02 ～ 2026-12-07 | **25** | 2013-10-24 ～ 2026-07-21 |

- **範圍擴大**：0050 是**上市 ETF**（元大 PSE50 股票指數 ETF，跟蹤中概 50 指數），v1 範圍從「個股」擴到「上市個股＋使用者點名的 ETF」；同一套端點與解析管線直接適用（Yahoo `chart/0050.TW` 的 1d 股價與 `events=div` 分派都回得到，分派一列＝一次除息）。
- **代碼核對**：chart meta `0050.TW` → `instrumentType: ETF`、`longName: Yuanta/P-shares Taiwan Top 50 ETF`（＝元大 PSE50）→ 定案。TWSE 的 ETF 端點（`ETF_DAY`）本輪試的參數 404 未走通，**未用 TWSE 中文名核這檔**（ETF 的 authoritative 端點待找）——照實記此處。
- **首行日期**：0050 首行 2009-01-02＝**Yahoo 覆蓋起點**（該 ETF 掛牌早於 2009，真實掛牌日本輪未核；同 3034 聯詠先例，不當掛牌日）。
- `data/stock-list.json` 加一行（現 37 筆）。`tests/stock-page-dom.test.js` 的 `NAMES` 表 37 檔、新增一支一檔巡檢測試（`NEW4`：標題＋預設視窗點數＋股利列數）。`node --test tests/*.test.js` → **85 條全過**。

**2383 精英→台光電（助手 2026-12-04 命名錯誤，使用者同日裁決改名）**：十檔那批把 2383 命名為「精英」是助手把英文名 **ELITE** 照記憶套成精英（ACBEL）——與「8 個代碼全錯」同源的記憶蓋過來源毛病。重核（2026-12-04 晚間）：chart meta `2383.TW` ＝ `Elite Material Co., Ltd.`、名稱端搜 `Elite Material` → 2383、搜 `ACBEL`（精英）→ **6282.TW（上櫃，非上市）**、搜 `TCL-Royale`（台光電常見英文名）查無。使用者 Google 查得 **2383＝台光電** → 裁決**改名 `2383_台光電`**，資料不動（抓的就是 2383.TW 的股價），來源英文名「Elite Material」與使用者認知對不上照實記此處（1101／2882 先例）。真正的精英（ACBEL）＝6282 是上櫃 `.TWO`，不在 v1 上市 `.TW` 範圍（8299 群聯先例）。

**Pages 不壓縮 `.csv`（2026-12-01 實測，這條推翻了上表 gzip 數字的可用性和 2026-11-30 那筆容量估算的單位）**：同一份 `price.csv` 內容，Cloudflare Pages 的實際傳輸量是——

| 檔名 | content-type | content-encoding | 實傳輸 |
|---|---|---|---|
| `price.csv` | `text/csv` | **無** | **117,575 B（115 KB）** |
| `_probe.txt`（同內容複製） | `text/plain` | `br` | **25,729 B（25.1 KB）** |
| `_probe.json`（同內容複製） | `application/json` | `br` | 25,731 B |

也就是说上表那 26.6 KB 是**本機 gzip 的檔案大小**，瀏覽器開一檔股票實拿 **115 KB**。整站現況的对比要重算：CSS/JS 是被壓縮的（`js/account.js` raw 9,526 → 傳輸 4,108 B），所以一檔未壓縮 CSV 是整站傳輸量（13.9 KB）的 **8 倍**，不是 2 倍。U3 抓 50 檔 = **5.7 MB**（不是 1.4 MB）。

**連带的未決點（要拍）**：CSV 要叫 `.csv` 還是 `.txt`？副檔名改 `.txt`（內容一字不動）就進入 Pages 的壓縮清單，**115 KB → 25.1 KB（省 4.6 倍）**；代價是副檔名不再自帶「這是 CSV」的語意。第三條路是在 Cloudflare dashboard 加壓縮規則把 `text/csv` 收進去（要他進網頁操作，助手操作得到）。

**連帶定案：顆粒度＝每日**（第 4 節那條月/日未決點由使用者拍，理由是趨勢圖）。代價一起量了：一檔 **115 KB 傳輸**（未壓縮）／25.1 KB（副檔名改 `.txt`）＝整站現況（13.9 KB 傳輸）的 8 倍或 1.8 倍；全市場 2,300 檔的**存檔量**是 270 MB raw（Pages 無總量上限、單檔 25 MiB 遠未觸及）。

**估值快照整張砍掉**：本益比＝股價÷EPS、殖利率＝現金股利÷股價，**是計算結果不是資料**；存起來會與自算值並存成兩個真相（Yahoo 給 2330 的 trailing EPS 97.47 與自填 EPS 不同基準）。使用者的原話就是這個判斷：「**valuation爲什麽是隨我開幾次增長？這些不是根據一些歷史固定值就能計算出來嗎**」。

**财務表暫緩**（「目前就先做好股價和股利就好」）→ `financial.csv` 等 U1 的指標清單定案再建。

**第 3 節那條「每列必填 `來源`＋`取得日期`」作廢——CSV 裡不寫這兩欄**（使用者 2026-12-01 裁決：「**你的dividend不需要來源和取得日期**」）。取捨是量過的：整檔同一來源時逐列重複要付 raw **117,575 → 318,295 B（2.7 倍）**、gzip **27,269 → 29,561 B**，換不到東西。溯源改由**檔案本身在 git 裡**承擔：哪時候抓的看 commit 時間，改過什麼看 `git diff`，來源是誰寫在本節與 commit 訊息。**連帶結果**：兩張表都是純資料欄位（`price.csv` 從頭就沒有那兩欄，現在一致）。

**還開著的兩條**：

- **價格基準（未調整收盤 vs 調整後收盤）——未決**，而且是這輪最重要的一條。實測 2026-09-16 那筆 **7.00 元**現金股利的除息日：未調整收盤 09-15 的 **2385** → 09-16 的 **2380**（除息理論跳水 **−7.00**），Yahoo 的 `adjclose` 則把 09-15 寫成 **2378.0** 讓曲線連續。2330 在 2004～2026 之間有 **45 次**除息 → 用未調整收盤畫 26 年趨勢圖，會看到 45 個跳水點。
- **`splits.csv`（分割／增資）**：Yahoo 的 `events` 對 2330 給 **0 筆 split** → 這欄 Yahoo 給不出，得另找源或自填。第 7 節那張表沒有它的位置（第 8 節清單裡的「股數與歷年分割／增資」就是它）。

**資料品質五條（實測，寫下來免得日後重工）**：

1. `events.dividends[].amount` 帶**浮點雜訊**：實測 2024-03-18 回 `3.49979`、2026-06-11 回 `6.000036`、2026-09-16 回 `7.000001` → 存檔一律 round 到二位（範例檔落地值是 3.50／6.00／7.00）。
2. Yahoo 的除息史**只到 2004-06-14**（45 筆裡僅 1 筆在 2004 年以前）→ **2000～2003 年的股利要自填**。
3. `price.csv` 末列 `2026-12-01,2280.00` 是抓取當下**進行中的盤中報價**，不是收盤。更新脚本要決定「覆蓋當天那一列」還是「跳過當天」。
4. Yahoo 的 `close` 對老資料帶小數（2000-01-04 是 69.65、2000-11-17 是 49.33）→ 那是 Yahoo 自己的調整痕跡，**與上面那條價格基準是同一件事**，拍了基準就一起結算。
5. **`dividend.csv` 的 `現金股利`／`股票股利` 兩欄留空是合法資料值，不是待填**（使用者 2026-12-01 裁決）：一列＝一次除息事件，該次可能只配現金、只配股票、或兩者都配——**空的那欄就是「該次沒配那一種」**。所以兩欄都要留，讀取邏輯要把空欄讀成 0，不能當成缺漏或跳列。2330 現況 45 列全有現金、全無股票，符合「這檔歷來只配息不配股」。

### 7.2 每日自動更新（GitHub Actions，2026-12-04 定案）

使用者問「有開盤就有新的值，如何自動更新」→ 裁決走 **GitHub Actions**、**平日盤後 13:40（台北，2026-12-09 調整）**。

- **觸發**：`.github/workflows/update-data.yml`，`schedule: cron "40 5 * * 1-5"`（UTC）＝ 台北週一～五 **13:40**（13:30 收盤後 10 分鐘）；另有 `workflow_dispatch`（Actions 頁 Run workflow 手動跑）。
- **腳本** `scripts/update-data.py`（python3 標準庫、零依賴；照工具腳本慣例：頂端最低需求＋CONFIG 區、參數全走變數）：照 `data/stock-list.json` 每檔從 Yahoo **全量重抓**股價＋股利（7.1 同一套端點與解析管線，含 429 退避），重寫 `data/<code>_<name>/` 兩份 CSV。
- **語意（結掉 7.1 掛未決的「更新腳本對盤中／當天要覆蓋還是跳過」）**：
  - **全量重抓、非增量**：錯過的日子下次跑自動補上（backfill）；
  - **覆蓋當天**：排程設定在 13:40 → 來源公布後，末列才會是當日收盤；「資料品質五條」第 3 條（末列是盤中報價）只套在盤中手動抓的情况；
  - **無新數據＝檔案無 diff＝不 commit**（非交易日 no-op）；
  - **任一檔失敗 → 整個 workflow 紅、不 commit**（all-or-nothing，隔天再補）；
  - **新增個股自動納入**：腳本照 `stock-list.json` 實讀，資料夾＋清單同一 commit 的現慣例不用改。
- **commit 身分**：`${GITHUB_ACTOR}[bot]`（觸發者帳號），訊息「自動更新收盤與股利（台北 YYYY-MM-DD）」；本機 repo-local 身分不動（那是手動 commit 用的）。
- **本地首跑驗證（2026-12-04）**：21 檔全數成功、末列全部補到 2026-12-04 收盤（早上抓的批次原本停在 12-03）。
- **未驗證**：GitHub runner 上的第一次執行（下次排程 2026-12-07 週一 15:05；可從 Actions 頁 Run workflow 立刻試跑）。已知風險兩條：免費方案排程可能延後最多 ~1 小時（盤後數據無感）；Yahoo 對 GitHub runner IP 的行為沒在本機之外的網路實測過（失敗會紅在 Actions 頁，查 log）。

## 8. 要使用者取得的欄位清單（2026-11-27 開單）

**要使用者自己找的（9 項）**：歷年每股現金股利（含股票股利）、歷年 EPS、歷年每股淨值、歷年負債比、歷年 ROE、歷年毛利率／營業利益率、歷年每股現金流、股數與歷年分割／增資紀錄、公司基本欄位。

**最小可用集**：歷年現金股利 + EPS + 每股淨值。湊齊這三項即可算 U2 的歷年本益比與歷年殖利率，其餘是 U1 财務品質的加深。

**手填的量（按第 3 節定案的全史 ≈ 27 年計）**：最小可用集是 3 欄 × 27 年 = **81 個數字／檔**；九欄全填是 **243 個數字／檔**。三十檔追蹤清單對應 2,430 個數字（最小集）或 7,290 個（九欄全填）。

**已驗證可自動取得、不用使用者找的**：股價歷史（10 年）、現行估值快照、近 4 年營收與獲利、官方價量。

## 9. 資料源實測紀錄（2026-11-26，從本機、無 API key）

避免日後重複探測：

- Yahoo `v8/finance/chart/2330.TW?range=10y&interval=1mo` → 200，TWD，121 個月點（2016-11-30～2026-11-26）。
- Yahoo `v10/finance/quoteSummary` → 需先取 cookie（`fc.yahoo.com`）＋ `v1/test/getcrumb`，否則 401 `Invalid Crumb`。2330 實測 PE 22.0、殖利率 1.12%、trailing EPS 97.47、帳面值 269.85、ROE 41.9%、FCF 有值；2330/2002/2412/3090/6449 五檔全 200。
- Yahoo `earnings.financialsChart.yearly` → 近 4 年營收與獲利（2330 為 2022～2025）。
- **對 `.TW` 結構性拿不到**：`incomeStatementHistory`／`balanceSheetHistory`／`cashflowStatementHistory` 回 0 筆；歷年股利三條路徑全空（`chart?interval=1d&events=div` 5 年 0 事件、`dividendsPerShare.hist` 空、`calendarEvents` 只有下一次除息日）。
- TWSE `zh/exchangeReport/STOCK_DAY?response=json&date=YYYYMMDD&stockNo=2330` 與 `MI_INDEX?response=json&type=INDST` → 200 純 JSON 免鑰。
- Goodinfo → 403「Just a moment...」（Cloudflare JS 挑戰，加瀏覽器標頭照樣擋）。MOPS 全站（含 `/mops/web/` 根路徑）回同一段 65 bytes JS 轉址，curl 進不去。
- 網域本身不存在（DoH 查得 NXDOMAIN）：`twse.gov.tw`、`opendata.twse.org.tw`、`api.finfo.tw`、`web-api.usdpc.com.tw`。`ws/fundamentals-timeseries` 連 AAPL 都回 404，是端點形狀問題，非台股專屬。
- **2026-11-27 全史探測**（`period1=0&interval=1mo`）：2330／1101／2002／2618 四檔皆為 324 個月點、首筆 **1999-12-31**、`firstTradeDate` 2000-01-04、跨度 26.9 年；6449 首筆 2014-01-31（155 點）、3090 首筆 2007-11-30（229 點）→ 1999-12-31 是 Yahoo 對 `.TW` 的資料下限，不是各檔掛牌日。
- **2026-12-01 重驗：上列那條「歷年股利三條路徑全空」對 `events=div` 已不成立**。`chart/2330.TW?period1=0&period2=<now>&interval=1mo&events=div` → **200、45 筆除息事件（2004-06-14 ～ 2026-09-16）**；同檔 `events.splits` 對 2330 是 **0 筆**。2026-11-26 那次測的是 `interval=1d&events=div`（5 年 0 事件）與 `dividendsPerShare.hist`（空）——**換參數就有了**，教訓是別把一次探測的結論當結構性限制。連帶的資料品質問題（浮點雜訊、只到 2004 年、`amount` 是調整後值）見 **7.1**。
- **2026-12-01 每日全史落地**：`interval=1d&period1=0` → 2330 **6,690 列**（2000-01-04 起）、**6 筆 `close` 缺值**（寫檔時直接丟那幾列，範例檔是 6,690 列不含缺值）。抓取要帶 `User-Agent`，否則 Yahoo 常回 429。

## 10. 帳號系統（login system，2026-11-27 開規）

使用者 2026-11-27 要求：「在 stock analysis 專案下建立一個 login system，用於使用者注冊和登入的，使用者的數據存在數據庫裏」。

### 10.1 範圍（已定）

**只做註冊＋登入**。使用者 2026-11-27 明示選「只做註冊＋登入」，不要順帶掛追蹤清單。
→ 含義：v1 的帳號層不與 U1–U4 的股票資料建立外鍵關係；U4 追蹤清單屬不屬某個使用者，留給 U4 动工時再定。

v1 帳號層要做**五件事**：註冊（**email＋密碼＋顯示名稱**）、登入、確認自己是誰（已登入身分）、登出、**忘記密碼（寄重置信）**。
（第 10.1 節原本只列四件事，「忘記密碼」是 2026-11-27 使用者拍板納入 v1 的第五件。）

**註冊欄位（2026-11-27 定案）**：使用者拍「**要名字，多一欄**」→ 註冊表單三格（email、密碼、顯示名稱），登入後畫面要能顯示名字。
→ 連帶後果：`auth.users` 沒有現成欄位放暱稱，**必須自建 `public.profile` 表**（見第 10.4 節末），第 10.4 節原本那條「v1 不需要 profile 表」作废。

### 10.2 已決定的技術前提（2026-11-27）

| 項目 | 定案 | 連帶後果 |
|---|---|---|
| 託管 | **GitHub Pages** | 純靜態、**不跑後端**：註冊/登入的驗證只能發生在客戶端（瀏覽器 JS 與終端腳本），沒有伺服器端程式可藏秘密 |
| 資料庫 | **Supabase（PostgreSQL）** | 使用者資料在遠端 Postgres，不在本機檔案 |
| 登入實作 | **Supabase 內建 Auth（GoTrue）** | 密碼由 Supabase 端雜湊，我方不寫雜湊 |
| 介面 | **兩層都要**：網頁 ＋ 終端 | 網頁＝純 HTML/JS 上 GitHub Pages；終端＝python3 3.12 標準庫 |

**選 Supabase Auth 解決的問題**：「兩層都要」原本有個風險——若密碼雜湊自己寫，JS 端（`crypto.subtle`）與終端端（`hashlib`）的演算法、迭代數、編碼要逐字相同，否則網頁註冊的帳號在終端登不進去。改由 Supabase 端雜湊後，兩層都只打同一個端點，**此風險消失**。

**anon key 是公開的**：它會出現在前端 JS 與終端腳本的 CONFIG 裡，不是秘密。安全要靠 Postgres 的 RLS（row level security），不是靠藏 key。

### 10.3 與第 3 節 CSV 定案的關係（不是矛盾，是例外）

第 3 節定「純文字 CSV 檔群是唯一真相」，判準是使用者给的「要是你能讀取的」。該定案的對象是**股票資料**。

**帳號資料落在遠端 Postgres，是該判準的例外**，理由兩條：
- 資料在 Supabase，本機沒有檔案可讀。助手要讀它得經 REST（`curl` ＋ anon key），不能 `read_file`。
- 同一 email 註冊兩次要挡掉，靠的是 Postgres 的 unique 約束，不在本機文字檔裡。

→ 含義：以後看到「帳號資料不在 CSV」不算違反第 3 節；股票資料仍照第 3 節走 CSV。本機**沒有** `sqlite3` CLI 也沒有 `mysql` client，所以連本地 SQL 檔都不便直接開。

### 10.4 要打的端點（2026-11-27 全部實測通過，結果見 10.6.1／10.6.2）

全部打 `https://<專案代碼>.supabase.co`，每次請求都帶 `apikey: <anon key>`，涉及身分的再帶 `Authorization: Bearer <access_token>`：

| 動作 | 端點（暫定） |
|---|---|
| 註冊 | `POST /auth/v1/signup` |
| 登入 | `POST /auth/v1/token?grant_type=password` |
| 刷新 | `POST /auth/v1/token?grant_type=refresh_token` |
| 我是誰 | `GET /auth/v1/user` |
| 登出 | `POST /auth/v1/logout` |

登入成功回 `access_token`、`refresh_token`、`expires_in` 與 `user`。帳號主檔在 Supabase 管的 `auth.users`。
→ **v1 需要一張 `public.profile` 表**（2026-11-27 因使用者拍「要名字」定案；本節原本寫「v1 不需要 profile 表」，作废）：

| 欄位 | 型別 | 說明 |
|---|---|---|
| `user_id` | `uuid`，主鍵，`references auth.users(id) on delete cascade` | 使用者 id，一筆帳號對一筆 |
| 顯示名稱 | `text not null` | 註冊表單的第三格 |
| 建立時間 | `timestamptz default now()` | |

**RLS 一定要補 policy**：專案開著「新表自動開 RLS」（第 10.2 節那條交互作用）→ 沒 policy 時 `anon` 查它回 **0 列**、寫入被直接擋。v1 只需要 `authenticated` 讀寫自己那一筆，`anon` 不給讀（名字不對路人公開）。

**建表由使用者在 dashboard 的 SQL Editor 貼 SQL 執行**：公開 key 連 `GET /rest/v1/` 都回 401「Secret API key required」（10.6.1 實測），DDL 更不在公開 key 的能力內，本機也沒有 psql client → 分工是**助手寫 SQL、使用者貼/run**。

**實測後的五條更正與補充**（2026-11-27，逐條測過）：
1. 五條端點路徑全對，**且每一条都要帶 `apikey`**——`/auth/v1/health`、`/auth/v1/settings` 不帶也回 401，沒有免鑰端點。
2. `logout` 回 **204 無 body**，且會**服务端撤銷 session**（舊 access token 立刻 403 `session_not_found`、refresh 一併失效）。
3. `signup` 在關掉 Confirm email 後**直接回完整 session**，等於註冊即登入，前端不必再打一次登入。
4. `token?grant_type=refresh_token` **每次回一支新的 refresh_token**（輪替），舊的只在短窗口內還可用 → 客戶端一定要存回新值。
5. `GET /rest/v1/`（列錶清單）**只接受秘密 key**（公開 key 回 401「Secret API key required」）；查**已知表名**用公開 key 可以。所以助手用公開 key 讀表要寫死表名，不能靠列舉。

### 10.5 本機實測紀錄（2026-11-27）

- `https://supabase.co/` → **HTTP 307**（跳 www），`https://api.supabase.com/` → **HTTP 404**（根路徑無資源，但可達）→ 本機對外 443 到 Supabase 正常，終端層可用 `python3` 直打。
- **`*.supabase.co` 沒有萬用 DNS 解析**：假專案名 `abcdefghijklmnopqrstuvwxyz.supabase.co` 回 **NXDOMAIN**（`curl: (6) Could not resolve host`）→ 沒有專案代碼就連不過去，**專案代碼是动工前提**。
- `https://zhufacheng.github.io/` → **HTTP 200**（user site 已存在）。本專案現行位址是 `https://zhufacheng.com/`（Cloudflare Pages），GitHub Pages 那站在 `zhufacheng.github.io/zfc/`（見 10.7、14）。
- 本機可用 runtime：`python3` 3.12.3、`node` v22.23.5、`php`（`~/.local/bin` 的 static binary）。**沒有** `sqlite3` CLI、`mysql` client、`docker`。
- 本機**沒有圖形瀏覽器** → 網頁層的實際渲染只能由使用者的瀏覽器驗證。

**使用者的專案（2026-11-27 實測）**：Project URL ＝ `https://dkhgksmcpvvxhelerkbo.supabase.co`。
- 該代碼 **DNS 解析正常**（`time_namelookup` 0.007–0.097s），比對本節上方假代碼的 NXDOMAIN → 專案確實存在且可達。
- `GET /rest/v1/` 不帶 key → **401** `{"message":"No API key found in request","hint":"No \`apikey\` request header or url param was found."}`
- `GET /rest/v1/` 帶假 key → **401** `Invalid API key. Double check your API key.` → 邊緣閘道會驗證 key 真偽，打錯 key 是 401 不是 200。
- **`/auth/v1/health` 與 `/auth/v1/settings` 不帶 key 也回 401**（同上訊息）→ **Auth 端點一樣要帶 `apikey`**，不能免 key 偷看設定。實作時所有請求（含註冊登入）都要帶 `apikey`，第 10.4 節的此前提已實測成立。
- `GET /` 帶 key → 404 `requested path is invalid` → 根路徑沒服務，REST 只掛在 `/rest/v1/`。
- 尚未測（缺公開 key）：第 10.6 節四項。

### 10.6 拿到專案後要先實測的點

Supabase 官方 guide 三頁（`/docs/guides/auth`、`/docs/guides/auth/passwords`）在 2026-11-27 查過，以下四項**文件未寫**，不寫進規格當事實，要在他的專案上實測。
（免鑰探測不可行：`/auth/v1/settings` 不帶 `apikey` 就回 401，見 10.5 → 四項都要用帶公開 key 的請求測。）

1. **註冊後能否立刻登入**——email 確認（dashboard 的 Email provider / Confirm email 開關）預設狀態為何。若確認是開的，註冊後要點信才能登入，v1 的註冊流程就要有一句話告訴使用者「還要看信」。
2. **密碼最短長度**（ dashboard 可調）。
3. **access token 生命期**——決定終端層要不要寫 refresh 逻辑，還是每次指令都重新登入就好。
4. **重複註冊同一 email** 時 `/auth/v1/signup` 回什麼（狀態碼與訊息），前端要顯示什麼。

實測順序：探端點可達 → 註冊一個測試帳號 → 登入 → `GET /auth/v1/user` → 登出 → 重複註冊同一 email。結果補寫進本節。

#### 10.6.1 第一輪實測結果（2026-11-27，本機 python3 3.12 `urllib` 直打，用公開 key）

| 探測 | 結果 |
|---|---|
| `GET /auth/v1/health` | **200**，`{"version":"v2.199.0","name":"GoTrue"}` |
| `GET /auth/v1/settings` | **200**：`external.email: true`、`disable_signup: false`、**`mailer_autoconfirm: false`** → **Confirm email 目前是開的**（註冊要點信）。`phone`、`github`、`google`、`anonymous_users` 全 false |
| `POST /auth/v1/signup`（強密碼） | **429** `over_email_send_rate_limit`「email rate limit exceeded」→ **帳號沒被建立**（事後登入該 email 回 `invalid_credentials` 可證） |
| `POST /auth/v1/signup`（密碼 `abc`） | **422** `weak_password`「Password should be at least 6 characters.」`weak_password.reasons:["length"]` → **最短長度＝6**（實測取得，非文件推斷） |
| `POST /auth/v1/token?grant_type=password`（沒這個帳號） | **400** `invalid_credentials`「Invalid login credentials」 |
| `GET /rest/v1/<未知表>?select=*` | **404** `PGRST205`「Could not find the table ... in the schema cache」→ 公開 key 查表可用；public schema **目前一張表都沒有** |
| `GET /rest/v1/`（OpenAPI 根） | **401**「Secret API key required. Only secret API keys can be used for this endpoint.」→ 要**列錶清單**得用秘密 key；公開 key 只能查已知表名 |

**還沒測到**（被 429 卡住，要能成功註冊才測得了）：`expires_in`（access token 生命期）、重複註冊同一 email 的回覆。

**內建 SMTP 限制**（文件 `https://supabase.com/docs/guides/auth/auth-smtp`，2026-11-27 原文）：
- 「This server imposes a few important restrictions and is **not meant for production use**.」
- 「**Currently this value is set to 2 messages per hour.**」
- 「**Unless you configure a custom SMTP server for your project, Supabase Auth will refuse to deliver messages to addresses that are not part of the project's team.**」

→ 三條合起來的含義：**Confirm email 開著 ＋ 內建 SMTP** 這個組合下，開放註冊會出事——每小時只發 2 封，而且**不是專案團隊成員的 email 收信會被拒**。路人註冊收不到確認信，就永遠登不進去。v1 要開放註冊，要嘛**關掉 Confirm email**，要嘛**接自架 SMTP**。

#### 10.6.2 第二輪實測結果（2026-11-27，使用者依 10.7 裁決**關掉 Confirm email** 並存檔，`mailer_autoconfirm` 實測翻為 `true`）

| 探測 | 結果 | 對實作的含義 |
|---|---|---|
| `POST /auth/v1/signup`（強密碼） | **200**，**直接回完整 session**：`access_token`、`refresh_token`、`expires_in: 3600`、`expires_at`（epoch 秒）、`token_type: "bearer"`、`user`（`email_confirmed_at` 立刻有值、`user_metadata.email_verified: true`） | **註冊即登入**，不用跳「請看你的信箱」。**不發信 → 不吃內建 SMTP 那 2 封/小時上限** |
| `POST /auth/v1/token?grant_type=password` | **200**，頂層 keys＝`access_token`、`expires_at`、`expires_in: 3600`、`refresh_token`、`token_type`、`user`、`weak_password` | **access token 生命期＝3600 秒（1 小時）**（實測值，非文件推斷） |
| `GET /auth/v1/user`（Bearer） | **200**，回 `id`、`aud: "authenticated"`、`role: "authenticated"`、`email`、`confirmed_at`、`last_sign_in_at` | 「我是誰」用這個，不需要另外查表 |
| `POST /auth/v1/logout`（Bearer） | **204**，**body 為空** | 登出成功判準是 204，不要去 parse JSON |
| 登出後拿**舊 access token** 問 `/user` | **403** `session_not_found`「Session from session_id claim in JWT does not exist」 | 登出是**服务端真撤銷**，舊 access token 立刻作廢（不是只剩 1 小時殘命）。前端順序要對：**先清本地再打 `/logout`**，打完舊 token 就不能再用 |
| 登出後用**舊 refresh_token** | **400** `refresh_token_not_found`「Invalid Refresh Token: Refresh Token Not Found」 | 登出把 refresh 一併作廢 → 終端層登出要連 refresh 一起清掉 |
| `POST /auth/v1/signup` 同一 email 第二次 | **422** `user_already_exists`「User already registered」 | 註冊防撞的判定式＝HTTP 422 ＋ `error_code == "user_already_exists"`。前端要顯示「這帳號已註冊」。**但 422 只在 Confirm email 關著時會出現**（2026-11-30 補測：開著時同一支改回 **200 ＋ 佔位回應**，見第 12 節） |
| refresh 輪替（不登出連用三次） | 每次 refresh 都 **200**，且**每次都發一支新的 `refresh_token`**（`4uzocwkozstv` → `pgqv3462wryq` → `rbbkwr7f2zk3`）；**舊的那支在短窗口內仍回 200**，不是立刻失效 | refresh token 會輪替 → **客戶端必須把回傳的新 `refresh_token` 寫回儲存**，否則會一直用舊的（過 reuse 窗口就失效）。實測窗口內連用三次都成功，所以「舊的先別丟」比「先丢再說」安全 |

**CORS（GitHub Pages 前端要跨網域打這支 API，2026-11-27 實測，`Origin: https://zhufacheng.github.io`）**
- `OPTIONS` 預檢 `/auth/v1/token` → **200**，`Access-Control-Allow-Origin: *`、`access-control-allow-headers: apikey,authorization,content-type`、`access-control-allow-methods: GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS,TRACE,CONNECT`、`access-control-max-age: 3600` → 預檢會過，`apikey`／`authorization`／`content-type` 三個標頭都在白名單內。
- 帶 Origin 的 `POST` 登入 → **200**，`Access-Control-Allow-Origin: https://zhufacheng.github.io`（回顯 Origin，非萬用）、`access-control-allow-credentials: true`、`access-control-expose-headers: X-Total-Count, Link, X-Supabase-Api-Version`。
- `/rest/v1/` 的 `OPTIONS` 預檢同样 200 → 之後查表也不會有 CORS 問題。
→ 結論：**純靜態前端可以直接打 Supabase，不需要中介後端**，第 10.2 節「GitHub Pages 不跑後端」这条路走得通。

**探測留下的東西**：`auth.users` 現有一筆 `probe+20261127a@example.com`（id `05ed357f-5e47-406a-86db-baaa96304f74`）。要刪要在 dashboard（Authentication → Users）刪，或用**秘密 key** 打 `DELETE /auth/v1/admin/users/{id}`——公開 key 不能刪（admin 端點要秘密 key）。

### 10.7 帳號系統拍板紀錄與未決點

**已定案（使用者 2026-11-27 逐項拍板）**

| 項目 | 定案 | 連帶要求 |
|---|---|---|
| 註冊欄位 | email＋密碼＋**確認密碼**（2026-11-30 刪掉顯示名稱、加確認密碼，見 12） | 確認密碼是**純前端的打字檢查**，GoTrue 的 `signup` 只吃 email＋password；`public.profile` 表連同這層已退役（12） |
| 欄位命名 | ~~**中文欄名**（與第 7 節的 CSV 表一致）~~ **已退役**：中文欄名是 `profile` 的 `"顯示名稱"` 欄，那層 2026-11-30 拆掉（見 12） | Postgres 識別符**必須包雙引號且大小寫敏感**：`"顯示名稱"`。SQL、PostgREST 的 `select=` 參數、JS 端都要照樣帶引號，漏一個就查不到欄位——股價那條線選中文欄名時這條照舊適用 |
| email 確認 | **開著**（2026-11-30 起開放註冊要收信驗證，見 README「一次性設定」；2026-11-27 曾關掉，實測 `mailer_autoconfirm: true`） | 開著＝註冊即送信、點連結回來才算登入（URL 帶 `type=signup`）；關掉才是「註冊即登入、无『要看信』狀態」 |
| 忘記密碼 | **納入 v1**（第五件事） | → SMTP 需求回來，見下方未決點 |
| 終端身分檔 | ~~**repo 內 gitignored 檔**（`auth-session.json`）~~ **已退役**：終端層 2026-11-30 整層拆掉（見 12） | 要**可寫回**（refresh 每次輪替，見 10.6.2）；要進 `.gitignore` 免得 token 進 git；路徑走相對 repo，符合「clone 即用、不要機器專屬絕對路徑」的慣例 |
| 前端登出 | **真打 `/logout`** | 順序＝**先清本地 → 再打 `/logout`**（實測：打完舊 access token 立刻 403 `session_not_found`，refresh 一併作廢） |

**還未決**

| 項目 | 現況 | 為什麼重要 |
|---|---|---|
| **SMTP 服務**（因「忘記密碼入 v1」而變成必要） | **現用 Resend**：帳號開好、API key 已取得（`re_…`，**秘密，不寫進 repo**），本機 2026-11-27 實測 SMTP AUTH **通過**。2026-11-27 沒域名時用共享域 `onresend.com`；**2026-11-30 起寄件人是 `noreply@zhufacheng.com`**（自有域名上線，DNS 記錄見 README「一次性設定」第 3 條） | 內建 SMTP 不能用於開放註冊（2 封/小時、只發團隊成員、文件自稱 not meant for production），且實測 `/auth/v1/recover` 對 `@example.com` 直接回「Email address is invalid」。**本專案已有自己的域名 `zhufacheng.com`（2026-11-30）**，SPF／DKIM／DMARC 照 README 那條逐條維護；换 SMTP 只改 dashboard 設定，**不改程式碼** |
| Supabase 端 SMTP 設定 | **Port 要填 `587`，不是 465**（2026-11-27 實測：填 465 時 `recover` 回 500「Error sending recovery email」）。其餘：Host `smtp.resend.com`、Username `resend`、Password＝那把 key、Sender Email **現用 `noreply@zhufacheng.com`**（2026-11-27 還沒域名時是 `@onresend.com`） | Sender Email 的域名必須是 Resend 認可的域名；填 gmail.com 這類會被擋。**Port 的由來見 11.1 的 port 實測表**：Supabase 走「明文連線＋STARTTLS」，465 是隱含 TLS 的 port |
| **Site URL** | **已設 `https://zhufacheng.com/`**（2026-11-30；有 Redirect URLs 清單也加同一個） | 重置信裡的連結導向Site URL；不設則導向 Supabase 預設的 `http://localhost:3000` |
| 網頁部署位址 | `https://zhufacheng.com/`（Cloudflare Pages）；GitHub Pages 那站在 `zhufacheng.github.io/zfc/` | 2026-12-01 repo 與本機資料夾一起改名成 `zfc`（原 `stock-analysis`／`stock_analysis`），`stock-analysis` 只剩工具頁那一層子目錄；Pages 的網址取 repo 名，所以舊的 `zhufacheng.github.io/stock-analysis/` 变 404（無轉址）。CORS 已實測對 `zhufacheng.github.io` 通行（10.6.2） |
| profile 的 RLS policy 內容 | **已退役**：policy 寫好並驗收過（11），2026-11-30 連 profile 層一起拆（12）。Supabase 裡那張表與它的 policy 是孤兒表，要清在 dashboard 跑 `drop table public.profile;` | 開著「新表自動開 RLS」→ 沒 policy 查回 0 列、寫入被擋（10.2）——股價那條線建新表時這條照舊適用 |
| 建表的 SQL | 分工已定（助手寫 SQL、使用者在 dashboard SQL Editor 貼/run）。原 `sql/profile.sql` 已隨 profile 層刪除（12），**repo 目前沒有 `sql/`**；股價那條線的表尚未設計 | 公開 key 不能做 DDL（10.6.1），本機也沒有 psql client |

### 10.8 商用化拍板（2026-11-27，使用者三題逐項拍板）

| 項目 | 定案 | 依據與連帶要求 |
|---|---|---|
| SMTP 服務 | **Mailjet**（免域名那一條） | 免費 200 封/日、6,000 封/月；本機實測端點 `in-v3.mailjet.com` 587/25 有廣告 STARTTLS 且升級成功、無預設 IP 白名單。對照：Resend 卡已驗證域名（550）、Brevo 免費卡 Supabase 出口 IP（525）。**寄件人驗證方式尚未核到文件**，註冊後要實測確認 |
| email 確認 | **開起來**（註冊要收信驗證） | 現況是關（實測 `mailer_autoconfirm: true`）。開起來的代價見下方「連帶改動」 |
| Supabase 方案 | **先用免費方案** | 文件實查：免費方案 **50,000 MAU**、DB **500 MB**、頻寬 **5 GB**、**閒置一週專案暫停**；Pro 為 $25/月（不暫停）。用戶數不是瓶頸，暫停才是 |

**開 Confirm email 的連帶改動（這是有代碼工作的，不只是 dashboard 開關）**

1. `signup` 的回應會變：需要收信驗證時，GoTrue 回的是 **user，沒有 `access_token`/`session`**。目前 `js/app.js` 註冊成功分支直接 `saveSession(r.session)` 再 `showWho(r.session)` → 無 token 時會拿到 `undefined`，`showWho` 讀 `session.access_token` 會噴 TypeError。**要加「驗證信已寄出」這個狀態**，註冊後不算登入。
2. **顯示名稱的寫入時機要挪**：signup 沒 token 就寫不了 profile。方向＝註冊時把顯示名稱暫存 localStorage（按 email 鍵），等使用者點驗證連結回到頁面時（URL 帶 `type=signup` 與 token）用那支 token 寫入。
3. 前端要認 **`type=signup`**：目前 `recoveryParams()` 只認 `type=recovery`。
4. 未驗證就登入會回 **`email_not_confirmed`**（前端 `MESSAGES` 已有這句中文翻譯）。
5. 驗證信也走 SMTP → Mailjet 的額度要涵蓋**註冊數**，不只是重置信。
6. 既有帳號（含他自己那兩筆）已經是 confirmed，開開關不會把它們打回未驗證。

**已驗（2026-11-27 開起 Confirm email 後實測）：`signup` 在需要收信驗證時的回應形態**。用 `61548128+Zhufacheng@users.noreply.github.com` 打 `POST /auth/v1/signup`（新地址）→ **HTTP 200**，頂層欄位是 `['app_metadata','aud','confirmation_sent_at','created_at','email','id','identities','is_anonymous','phone','role','updated_at','user_metadata']`：
- **沒有 `access_token`、也沒有 `user` 這一層** → user id 在**頂層 `id`**。註冊即登入那一種是 `{access_token…, user:{id}}`，兩種形狀**不一样**，代碼必須都吃（`user_id_from()` 與 app.js 的 `uid` 就是為這個）。
- 有 `confirmation_sent_at`、**沒有 `email_confirmed_at`** 欄位 → 判「待驗證」不能靠 `email_confirmed_at`。
- 前端那條「暫存顯示名稱 → 點驗證信回來才寫 profile」的路徑依賴此形狀，已按此實作並補測試。

## 11. 帳號層實作交付（2026-11-27，使用者說「全都做」）

| 檔 | 角色 |
|---|---|
| `sql/profile.sql` | `public.profile`（`user_id` uuid PK＋`"顯示名稱"`＋`"建立時間"`）＋四條 RLS policy（本人讀/插/改）。冪等：`create table if not exists`、`drop policy if exists` |
| `config.js` | 前端設定（公開 key、表名、中文欄名、密碼最短 6、Site URL、localStorage key、刷新提前量 60 秒）。`config.local.js` 可覆寫且已 gitignore |
| `js/auth-api.js` | 呼叫層，零依賴零 build。`signup`／`login`／`refresh`／`whoami`／`logout`／`recover`／`updatePassword`／`insertProfile`／`fetchProfile`；錯誤判別一律讀 `error_code` |
| `index.html`＋`css/styles.css`＋`js/app.js` | 網頁層。分頁式三表單＋登入後狀態列；重置連結從 URL fragment 取 `type=recovery`＋`access_token` |
| `account.py` | 終端層，零安裝（標準庫）。`register`／`login`／`whoami`／`logout`／`reset`／`status`；頂端 CONFIG 區全部可用環境變數覆寫 |
| `auth-session.json` | 終端身分檔（gitignored，`chmod 600`） |
| `tests/auth-api.test.js`、`tests/account_test.py` | 兩層各一套邏輯測試，不打網路 |

**規格落地時照著的實測行為**：註冊即登入（不再打一次登入）；`logout` 判 204；先清本地再打 `/logout`；refresh 每次輪替 → 兩層都寫回新 `refresh_token`；`error_code` 是唯一穩定判別欄位；中文欄名在 PostgREST 的 `select=` 要 URL 編碼。

### 11.1 驗證結果（老實分清測到的與沒測到的）

- `node --test tests/*.test.js` → **13/13 通過**。
- `python3 tests/account_test.py` → **33/33 通過**。
- **對使用者的真實專案實跑終端層**：`status`、`register`、`login`、`whoami`、`logout` 全部照預期（帳號 `probe+20261127e@example.com`，id `c543229f-858c-4fab-b657-3dbbfb94b424`）。profile 相關都走「表不存在」那條分支，符合預期（SQL 還沒跑）。
- **對真實專案實跑網頁層的呼叫層**（`node` 載入 `js/auth-api.js` ＋ 真 `fetch`，就是瀏覽器會走的那條代碼路徑）：`login` 200 並拿到 session、`whoami` 200 回 email、`logout` **204**、登出後 `whoami` **403 `session_not_found`**（實測行為在代碼裡判對）、`fetchProfile`／`insertProfile` 都回 **404 `PGRST205`**（表還沒建）。
- `node --check` 與 `python3 -m py_compile` 全過。

**實跑抓到的三條新事實**（寫程式／接服務才浮出來的）：

1. **Python 端把中文欄名放進未編碼的 URL 會炸**：`http.client` 用 ASCII 編碼 request line → `UnicodeEncodeError: 'ascii' codec can't encode characters`。JS 端因為 `encodeURIComponent` 沒這問題。已修（`urllib.parse.quote`）並補兩條測試。**中文欄名的代價在兩層的表現不同**，這是 SPEC 10.7 那條定案的具體成本。
2. **`POST /auth/v1/recover` 對 `probe+…@example.com` 回「Email address … is invalid」**（非 200）→ 與文件「內建 SMTP 只送專案團隊成員地址」一致，**這是「忘記密碼必須接 Resend」的實測證據**，不是推論。接好 Resend 後這句消失，改回 500「Error sending recovery email」→ 證明地址限制已放開，剩下的是連線形態。
3. **Resend 的 SMTP port 形態（本機逐 port 實測，決定 Supabase 要填哪個 port）**：

| Port | 明文連線 EHLO | 明文＋STARTTLS 升級 | 隱含 TLS（TLS-on-connect） |
|---|---|---|---|
| 587 | 250，**不廣告** STARTTLS | **login 成功** | 失敗 `WRONG_VERSION_NUMBER` |
| 25 | 250，不廣告 STARTTLS | login 成功 | 失敗 |
| 2587 | 250，不廣告 STARTTLS | — | 失敗 |
| 465 | 明文連線**直接超時** | 不適用 | **login 成功** |
| 2465 | 明文連線超時 | 不適用 | login 成功 |

   → **結論修正**：填 587 在 SMTP 層可用（本機實測 STARTTLS 升級＋login 成功），465 是隱含 TLS 也通（login 成功）。**但 port 不是這次失敗的原因**——見下面第 4、5 條。
   → 實測過 STARTTLS 的四組端點（Resend 587／Resend 25、Brevo 587、Mailjet 587／25）**都有廣告 STARTTLS 且升級成功**。先前寫「Resend 不廣告 STARTTLS（違反慣例）」是本機測量 bug，見第 6 條。

4. **Resend 的 SMTP 要求「已驗證的域名」，共享域 `onresend.com` 不能直接寄**（2026-11-27 本機實測，逐行 SMTP 對話）：`AUTH PLAIN` → **235 Authentication successful**、`MAIL FROM:<noreply@onresend.com>` → **250 Accepted**、`RCPT TO` → **250 Accepted**、`DATA` → **550「The onresend.com domain is not verified. Please, add and verify your domain on https://resend.com/domains」**。
   → **連帶修正兩條先前結論**：(a)「用共享域就不用綁域名」對 Resend 的 **API 預設寄件人**成立，對 **SMTP 不成立**（助手先前建議錯誤，已收回）；(b) Supabase 那個 500「Error sending recovery email」是**通用訊息**，看不出真因（465 與 587 都回同樣的 500），要分清得自己發一封 SMTP 信看逐行回應。**教訓：Supabase 的 SMTP 錯誤訊息不足以診斷，別照它調 port。**
   → 待決：本專案技術路線是 GitHub Pages、**沒有自己的域名**，而 Resend 寄信要有域名。三條路：綁他買的那个域名（名字尚未提供）、換一家允許「寄件人信箱驗證」的 SMTP（Brevo／Mailjet 這類）、或把「忘記密碼」暫時從 v1 拿掉。

5. **Brevo 免費方案的 SMTP 有 IP 白名單**（2026-11-27 本機實測）：TLS 升級成功、帳密正確，四種機制（CRAM-MD5／PLAIN／LOGIN）逐一试過，**全部回 `525 5.7.1 Unauthorized IP address`** → 不是認證問題，是 IP 未登记。
   → 連帶：Supabase 那边的 `Error sending recovery email` 大概率同一條（Supabase 的出口 IP 也沒登记在 Brevo）。**用 Brevo 就要把 Supabase 的 egress IP 加進 Brevo 的 IP 清單**，而 Supabase 的 egress IP 是一組、專案重啟／升級可能換 → 這是一道會隨時間咬人的耦合。
   → 對照：**Resend 的 SMTP 沒有擋本機 IP**（未登记的 IP 直接 AUTH 成功，死在寄件域名）；Mailjet 免費 **200 封/日、6,000/月、含 SMTP Relay**（官網 pricing 頁原文），端點 `in-v3.mailjet.com` 587／25 本機實測有廣告 STARTTLS 且升級成功。

6. **本機測量 bug 記錄（影響上述結論的可信度）**：Python `smtplib` 的 `SMTP.esmtp_features` **鍵是小寫**（`'starttls'`、`'auth'`），用 `"STARTTLS" in s.esmtp_features`（大寫）查**恆為 False**，不會報錯。本專案的 SMTP 探測一度據此誤判「Resend 不廣告 STARTTLS」。修法：查小寫鍵，或直接看 `set_debuglevel(1)` 的原始 EHLO 行。

#### 11.1.1 第三輪：關掉自訂 SMTP、退回內建 SMTP（2026-11-27，本機 python3 `urllib` 直打）

使用者把 dashboard 的 **Enable SMTP 開關關掉**（存檔）後三步實測：

| 步驟 | 結果 |
|---|---|
| `GET /auth/v1/health` | **HTTP 200**（GoTrue `v2.199.0`）→ 存檔後 Auth 服務正常 |
| `POST /auth/v1/signup` `Zhufacheng@outlook.com` | **HTTP 200 且回 session** → 註冊即登入（與 10.6.2 一致） |
| `POST /auth/v1/recover` 同一地址 | **HTTP 200 → `{}`** |

- 對照組：先前對 `probe+…@example.com`（非團隊地址）recover 回「Email address … is invalid」→ 本條 200 證明 `Zhufacheng@outlook.com` 是內建 SMTP **接受**的團隊成員地址（他用 GitHub 登入 Supabase，團隊成員身分按 GitHub 已驗證的 primary email 計算）。
- **送達已確認**（2026-11-27 使用者回報：「收到了」）→ `Zhufacheng@outlook.com` 收件匣真的有那封重置信。**重置密碼的「寄」與「送達」雨段都驗過**，內建 SMTP 在 v1 够用。
- **邊界要说清**：HTTP 200 `{}` 本身只證明 GoTrue 接受了寄件請求；送達是靠使用者開收件匣確認的，不是靠狀態碼推論。
- **尚未驗的只剩連結那一段**：信裡的連結指向 dashboard 的 **Site URL**，而 Site URL **還沒設**（預設 `http://localhost:3000`），所以「點連結 → 設新密碼 → 登入成功」這一段要等 Site URL 設好、Pages 上線後由使用者的瀏覽器驗。
- 因此 v1 的「忘記密碼」可以**零新帳號**先跑通（內建 SMTP 的 2 封/小時、只發團隊成員兩條限制對 v1 開發階段可接受）；開放路人註冊前仍要接第三方 SMTP（見 11.1 第 4、5 條：有域名 → Resend；沒域名 → 選不卡 IP 白名單的）。

#### 11.1.2 Mailjet 接線實測（2026-11-27，本機 python3 `smtplib` 逐指令看應答）

使用者拍板用 Mailjet 後貼來兩條 key（API key / Secret key，**都是秘密，未寫進 repo 任何檔案**）。按 11.1 那條新擬的規矩，**動 dashboard 之前先從本機驗到真的寄出一封信**：

| 步驟 | 應答 |
|---|---|
| `EHLO`（587） | 250，廣告 `starttls`（小寫鍵）與 `PLAIN LOGIN DIGEST-MD5 CRAM-MD5` |
| `STARTTLS` | 升級成功（587 與 25 都是明文連線＋STARTTLS，符合 Supabase 的連線語意） |
| `LOGIN`（API key ＋ Secret key） | **235 `2.7.0 Authentication successful`** |
| `MAIL FROM:<zhufacheng@yahoo.com>` | **250 `2.1.0 Ok`** → 寄件人沒被擋（沒有 sender-not-validated 類訊息） |
| `RCPT TO:<Zhufacheng@outlook.com>` | **250 `2.1.5 Ok`** |
| `DATA` | **250 `OK queued as 6d35e492-…`** → Mailjet 已收件排送 |
| `QUIT` | 221 |

- **邊界要说清**：`queued` 是「Mailjet 接受並排送」，**等於**寄件端打通，**不等於**送達收件匣。他要在 Outlook 看到標題 `stock-analysis Mailjet probe 4` 那封才算送達驗收。
- **測試碼踩的兩個坑（不是服務壞）**：① `docmd("MAIL FROM", "<a@b.c>")` 發出去是 `MAIL FROM <a@b.c>`（多一個空格）→ Mailjet 回 **501 Syntax**，正解是用 `s.mail()`／`s.rcpt()`（它們發 `MAIL FROM:<…>`）；② `smtplib.data()` 要 **bytes**，`msg + "\r\n"`（str）會 `TypeError: can't concat str to bytes`。另外 `sendmail()` 在 Mailjet 上拋過 `ValueError: not enough values to unpack (expected 2, got 0)`（讀到空應答），是客戶端炸點、不是寄件失敗的證據——逐指令才看得清。

#### 11.1.3 Mailjet 收了信卻沒送（2026-11-27，使用者回報「註冊說已寄信但我沒收到」）

三層逐層定位，卡點在第三層：

1. **Supabase 交了信**：開起 Confirm email 後 `POST /auth/v1/signup` → **HTTP 200** 且回應帶 `confirmation_sent_at`（見 10.8 的形狀記錄）→ GoTrue 認為已委託寄件。
2. **Mailjet 收了信**：SMTP `DATA` 回 **250 queued**（11.1.2），REST `GET /v3/REST/message` 查得到那幾筆。
3. **Mailjet 有投遞，是收件端拒收**（第一版判定「從未投遞」已收回，見下方修正）。

**修正（同日稍晚，逐筆對應收件人後）**：`GET /v3/REST/message` 的 7 筆（`Fields=` 指定欄位、資料鍵名是 **`Data`** 不是 `Messages`；`Sort=0` 會回 400 `Cannot sort on field 0`，要 `Sort=ID`）用 `ContactID` 對上 `GET /v3/REST/contact` 後：

| UTC（本地 +8h） | 狀態 | 收件人 | 大小 |
|---|---|---|---|
| 08:30:30 / 08:30:36 | `softbounced` | `zhufacheng@outlook.com` | 852 |
| 08:35:17 | `softbounced` | `zhufacheng@outlook.com` | 943（＝11.1.2 本機那封 probe，`UUID 6d35e492-…` 對上 `DATA 250 queued as 6d35e492`） |
| 08:41:53 | `queued` | `zhufacheng@outlook.com` | 1551（Auth 信的體積） |
| **09:04:42** | `queued` | **`61548128+zhufacheng@users.noreply.github.com`** | **1578（＝他在瀏覽器的註冊驗證信）** |
| 09:05:49 / 09:19:05 | `queued` | `zhufacheng@yahoo.com` / `zhufacheng@outlook.com` | 926 / 909 |

- **收回的斷言**：「六筆全 `queued`、`AttemptCount=0` → Mailjet 從未嘗試投遞」。`softbounced` 出現即證明**有投遞、收件端回了臨時拒收（4xx）**；且 SMTP 提交的列 `Attempts`／`UsedIP`／`FromEmail`／`Subject` 全是 `null`（11.1.2 那條教訓），**不能**拿 `AttemptCount=0` 當證據。
- **「我沒收到」的直接原因（本機查得，不用再問使用者）**：他瀏覽器註冊填的是 **GitHub 的 ghost 地址** `61548128+zhufacheng@users.noreply.github.com`。那封信 Mailjet 已接到（09:04:42Z，7 筆裡最大的一封），但要 GitHub 再轉一次才進他的信箱 → 在 Outlook 短時間看不到是正常。
- **根因（DNS 實查，DoH）**：寄件人是 `zhufacheng@yahoo.com`，而 `yahoo.com` 的 SPF 是 `v=spf1 redirect=_spf.mail.yahoo.com`，展開＝`v=spf1 ip4:34.2.64.0/19 ptr:yahoo.com ptr:yahoo.net ?all` — **裡面沒有 Mailjet**（對照 `mailjet.com` 有 `include:spf.mailjet.com`）。`_dmarc.yahoo.com` 是 **`v=DMARC1; p=reject; pct=100`** → Mailjet 沒有被 yahoo.com 授權代表它寄信，寄到 `outlook.com`（SPF `include:spf2.outlook.com -all`）時按政策暫拒，正是軟退信的形態。**使用者改不了 `yahoo.com` 的 DNS**，這條是「無自己的域名」路線在 SMTP 上的必付代價（與 Resend 那條 550 同一類）。
- 寄件人在 Mailjet 側是 `Status: Active`、`EmailType: "unknown"`、`IsDefaultSender: false`（`GET /v3/REST/sender`）→ 「寄件人合法」與「域名被授權」是兩件事。
- **修法（下一步）**：寄件人換成**他能改 DNS 的域名**地址 → Mailjet `Senders and Domains` 新增該域名、把 Mailjet 給的 **SPF＋DKIM** 記進 DNS、驗證過後把 Supabase SMTP 的 Sender 改成 `noreply@該域名`，再從本機重驗送達。
- **沙盒假設（未證實，且入口不明）**：左側選單與 Account Information 清單裡找不到 sandbox／手機驗證項，只有 `Senders and Domains` 與 `Setup SPF/DKIM authentication`。旁證：`GET /v3/REST/destination/{id}` **401 `Operation not allowed`**、`GET /v3.1/messages` **404**、`/v3/REST/senderdomain` 與 `sentstatistics` **`Unknown resource`** → 免費方案沒有能診斷投遞的 API 面。

**修法與結果（同日，寄件人換成 `zhufacheng@outlook.com`）**：

1. **換成功了，兩條都是本機證據**：`GET /v3/REST/sender` 出現第二筆 `zhufacheng@outlook.com` — `Status: Active`、`EmailType: "transactional"`（yahoo 那筆是 `"unknown"`）；本機打 `POST /auth/v1/recover`（`Zhufacheng@outlook.com`）→ **200**，且該筆訊息的 `SenderID` 已是新寄件人 → 證明 Supabase 的 Sender 格生效，不只是 Mailjet 側建好寄件人。
2. **結果：使用者在 Outlook 收到了，但落在垃圾郵件夾**（原話「收到了 但是在垃圾郵箱裏」）。判讀：`outlook.com` 的 DMARC 是 **`p=none`** → 收件端不拒收（對比 `yahoo.com` 的 `p=reject` 直接軟退信）；但 `outlook.com` 的 SPF 是 `v=spf1 include:spf2.outlook.com -all`（**Mailjet 不在裡面**）→ SPF 不對齊，Mailjet 的 DKIM 簽在它自己的域名 → DMARC 無對齊 → **降權進垃圾夾**。教訓：**換到 `p=none` 的寄件信箱能換來送達，換不來收件匣**。
3. **再修一條判讀**：`queued` **不是終態**——原本標 `queued` 的 08:41:53 那封，稍後自己變成 `softbounced`（Mailjet 會重試，失敗才改標）。而且這封使用者明明收到的信，在 Mailjet 裡**至今仍是 `queued`、`OpenedCount` 空** → Mailjet 對 SMTP 提交的信**不出現 `sent`**、不回報投遞 → **Mailjet 的狀態欄不能當送達判準，收件匣才是**。
4. **上線判定**：可以開放註冊——信送得進去，用戶在垃圾夾也點得動連結，代价是註冊轉換率會掉。要從垃圾夾升到收件匣就是把 Mailjet 的 **SPF＋DKIM 記進自有域名**（`mailjet.com` 自己的 SPF 是 `include:spf.mailjet.com … -all`，說明這本來就是一條 DNS 記錄的事）。

### 11.2 驗收狀態

**已驗收（2026-11-27，使用者在 dashboard 跑完 `sql/profile.sql` 後由助手實測）**：`profile` 表與 RLS policy 的真實行為三條全通。
- `GET /rest/v1/profile?select=user_id` 帶公開 key（＝`anon` 角色，無 Bearer）→ **HTTP 200 `[]`**，不是 404 → 表存在，且 RLS 讓匿名看不到任何列（第 10.2 節那條 fail-closed 行為在真表上確認）。
- `register` 一筆新帳號 → 顯示名稱寫入成功（`authenticated` + `auth.uid() = user_id` 的 insert policy 過得了）。
- `whoami` 讀回該筆的顯示名稱 → select policy 讓本人讀得到自己那一筆。

**已驗收（2026-11-27，退回內建 SMTP 後）**：重置密碼的**寄件與送達** —— recover 回 200，使用者回報 Outlook 收件匣「收到了」（細節見 11.1.1）。

**已驗收（2026-11-27，commit `34fb464` push 後部署到 GitHub Pages）**：`https://zhufacheng.github.io/stock-analysis/` 六個資產全 **200**，內容形態正確（`index.html` → `text/html`、`css/styles.css` → `text/css`、三個 `.js` → `application/javascript`），且 byte 數與本機 commit 逐檔一致（3190／1841／7816／6015／1533）→ 線上跑的就是這筆 commit。部署流程兩條事實：
- Pages **啟用後第一次建置不會自己跑**，要 `POST /repos/{owner}/{repo}/pages/builds`（sunflower 那次的老坑，這次照著做所以一次就起來）。
- `GET /repos/{owner}/{repo}/pages` 在**剛啟用後匿名會回 404**、帶鑰回 200（`status: built`）→ 驗 Pages 狀態要帶鑰，別用匿名查就斷定「還沒啟用」。
- 本機取 GitHub token 的路徑：`GIT_ASKPASS` 直調回 `Bad status code: 500`（VS Code IPC 失效），`printf 'protocol=https\nhost=github.com\n\n' | git credential fill` 拿得到 `gho_…`（40 字元）→ push 與 API 都走這條。

**已驗收（2026-11-27，使用者在瀏覽器實測 ＋ 助手本機對照）**：帳號層 v1 五件事全部走通，包含只有真瀏覽器能驗的兩段。
- 網頁層渲染與點擊：使用者開 `https://zhufacheng.github.io/stock-analysis/` 註冊成功、登出後再登入成功（本機無圖形瀏覽器，這層只能由他的瀏覽器定案）。
- 重置密碼的「點連結 → 設新密碼」：信裡連結落在本站頁面、出現設新密碼面板、設定後生效。**本機對照證據**：用重置前的舊密碼打 `grant_type=password` → **HTTP 400 `invalid_credentials`** → 密碼真的在服務端被換掉，不是畫面假成功。

**Site URL 的驗收邊界（一條踩過的坑）**：`GET /auth/v1/settings` 帶公開 key 讀得到 `mailer_autoconfirm`、`disable_signup`、`external`，**讀不到 `site_url`** → Site URL 生不生效只能看信裡連結。實測到第一封信的連結落在 `https://zhufacheng.github.io/`（本站根目錄是使用者的 Jekyll 使用者站，title `zhufacheng.github.io | Zhufacheng`，與他「回到 github 主頁」的描述對上），**隔一次重寄就落在 `/stock-analysis/`**。`js/app.js` 的 recovery 分支只換面板、沒有任何 `location` 跳頁，所以落地點是連結本身而非前端跳轉。根因**未證明**，最可能是「按 Save 後幾秒就打 `recover`，Supabase 存 Auth 設定會重啟服務，那封信帶著舊配置出發」→ 教訓：**改完 Auth 設定要等服務重啟再驗**，別照第一封信下結論。

**v1 之後還開著的事（不是缺陷，是範圍外）**：

1. **探測帳號要清**：`probe+20261127a/e/…@example.com` 等數筆留在 `auth.users`。刪要在 dashboard（Authentication → Users），或用**秘密 key** 打 `DELETE /auth/v1/admin/users/{id}`——公開 key 打 admin 端點不行。
2. **開放路人註冊前要接第三方 SMTP**：內建 SMTP 有**兩條不一樣的限流**（2026-11-27 文件＋本機實測）：
   - **專案層級配額**：文件原文「the number of messages **your project** can send is limited… Currently this value is set to **2 messages per hour**」→ **所有用戶共用 2 封/小時**，不是每個帳號 2 封。實測補充：本輪第 3 通 `recover` 仍回 200，所以「恰好 2 封」這個數字我**沒有逐封追到送達**，只引用文件的專案配額說法。
   - **按 email 的冷卻**：同一個 email 連續按 → **HTTP 429 `over_email_send_rate_limit`**「For security purposes, you can only request this after 56 seconds.」；**立刻換另一個 email 就回 200** → 這條是按地址計，不是全域。
   - 還有一條比配額更硬的：**只發給專案團隊成員地址**，其他地址「fail with the error message *Email address not authorized*」（文件原文）→ 路人註冊時重置信根本發不出去，這才是內建 SMTP 不能上生產的主因（文件自稱 not meant for production、best-effort only）。
   有域名 → Resend（SMTP 要已驗證域名，550）；沒域名 → 選不卡 IP 白名單的（Mailjet 那類；Brevo 免費卡 Supabase 出口 IP，525）。
3. **股價資料那條線**（SPEC 第 4 節之後）還沒動，帳號層之外沒有代碼。

## 12. 2026-11-30：頁面定案，並拆掉終端層與 profile 層

託管換成**自己的域名**：`https://zhufacheng.com/` 上 Cloudflare Pages（`git push` 即部署，`zhufacheng.github.io/stock-analysis/` 那站也隨 push 更新）。使用者在瀏覽器確認「我現在可以注冊和登入了」，帳號層在新域名算過關。

同日四條界面裁決（照他的話逐條記，都是單句下達）：

1. 「**頁面請使用全英文**」＋「不要留有像是這種『台股分析工具 · 帳號層（註冊／登入）』的沒用資訊」→ 頁首那行 `.sub` 刪除（連 css 裡已無人用的 `.sub` 規則一起），`<html lang="en">`、`<title>Stock Analysis</title>`，分頁與按鈕改英文（Sign in／Sign up／Forgot password…），**連 `MESSAGES` 的錯誤訊息也全英文**。原始碼註解維持中文（他看頁面不看原始碼）。測試鎖法：掃 `index.html` 先剥掉 `<!-- -->` 再驗有無中文字，並驗 `.sub` 不得加回來。
2. 「**你的注冊頁面的Display name沒什麽用，刪掉，不需要這個欄位**」→ 這反轉了 10.7 那條「註冊要多一欄名字」的定案。連帶：註冊不再打 `POST /rest/v1/profile`；登入後狀態列從 `Hello, 小美 (a@b.c)` 變成**只有 email**；Confirm email 開著時那條「顯示名稱暫存 → 點驗證信回來補寫」路徑整條消失。
3. 「**增加一個欄位，是確認密碼的…要和password一致才可以注冊**」→ 註冊頁第三格 `Confirm password`。檢查順序：三欄都要填 → 密碼 ≥ 6 碼 → 兩邊一致；**比對不過完全不打網路**（測試鎖 `/auth/v1/signup` 呼叫數 0，也不寫 localStorage）。邊界要記：GoTrue 的 `POST /signup` **沒有確認密碼這個參數**，這一格是純前端的打字檢查。
4. 「**沒用的都刪掉**」→ 終端層與 profile 層一起拆（他先前問「終端是誰在用的？」，這層的受眾從沒人點名，三天內也沒人用過）。

**拆掉的東西**：`account.py`、`tests/account_test.py`、`sql/profile.sql`、本機 `auth-session.json`、`.gitignore` 裡的 `auth-session.json` 與 `__pycache__` 項；`js/auth-api.js` 的 `insertProfile`／`fetchProfile`（連 `profileSelect`／`profilePath`／`REST` 常數）；`config.js` 的 `profile_table`／`profile_display_column`／`profile_id_column`／`pending_profile_key`／`site_url`。`site_url` 是順手清掉的：值從頭到尾**沒有任何程式讀它**，內容又停在舊的 `zhufacheng.github.io` 位址，屬過期資訊——Site URL 的真相在 Supabase dashboard（已設成 `https://zhufacheng.com/`）。

**代價（要記）**：這台機器沒有圖形瀏覽器，終端層是助手唯一能自己跑的端對端管道，拆掉之後要重測 GoTrue 行為（token 生命期 3600 秒、refresh 每次輪替、logout 撤銷…）得用 `curl` 或 `node` 現寫。**Supabase 裡的 `profile` 表與它的 RLS policy 沒有動**，裡面的顯示名稱列還在；要清它在 dashboard 跑 `drop table public.profile;`。

**現況檔案**：`index.html`、`css/styles.css`、`js/app.js`、`js/auth-api.js`、`config.js`、`config.local.example.js`、`tests/auth-api.test.js`＋`tests/app-dom.test.js`（`node --test tests/*.test.js` → 24 條全過）。用戶清單與刪除用戶仍然只在 dashboard（公開 key 打 `/auth/v1/admin/*` 實測 401 `no_authorization`）。

### 12.1 重複註冊的訊息分岔（同日晚些，使用者回報「登出再註冊還是顯示有寄一封信」）

使用者先註冊、收到並點了驗證信、能登入，登出後**再按一次 Sign up**，頁面顯示 `Signed up. A verification email is on its way…`，**不是**預期的紅字 `This email is already registered. Just sign in.`，而且這次也收不到信。

並列實測（公開 key 打本專案 GoTrue，`zhufacheng@yahoo.com` 連四次 ＋ 一個全新地址當對照組）：

| `POST /auth/v1/signup` 回應 | 新建帳號（對照組） | 帳號已存在（他的 yahoo） |
|---|---|---|
| HTTP | 200 | 200（**不是 422**） |
| `role` | `"authenticated"` | `""` 空字串 |
| `user_metadata` | `{email, email_verified, phone_verified, sub}` | `{}` 空物件 |
| `id` | 固定＝該列 id | 每次隨機（`f8ec…`→`2ec6…`→`1621…`→`28e9…`） |
| `access_token` | 沒有 | 沒有 |
| 其他 | — | `created_at == confirmation_sent_at`、`identities: []` |

判讀：**Confirm email 開著時，重複註冊一個已存在的帳號不走 422，而是回 200 ＋佔位回應**（GoTrue 這支寄的是「此 email 已註冊」通知信，不是驗證連結）。10.5 那條 422 是**Confirm email 還關著**時量的。前端原本只看「有沒有 `access_token`」，無 token 一律顯示「驗證信已寄出」→ 對已註冊的帳號是誤導，紅字那條在這組設定下**永遠走不到**。

**定案（两道）**：`js/app.js` 用 `user_metadata.sub` 有無分岔——有值＝真的新建帳號 → 綠字 `Signed up. Check your inbox to verify your email.`；空物件＝帳號已存在 → **紅字** `This email is already registered.`（他原話：「**如果已經注冊了就不要寄信了，直接用紅字顯示This email is already registered.就好**」）。422 那支（`user_already_exists`）與佔位回應**共用同一句話、同一支紅色**，`MESSAGES` 不再分兩條。

**寄信那半他選「保持現況」**：已註冊時 GoTrue 那封「此 email 已註冊」通知信**照寄**，不設法抑制（前端只有公開 key，動不到寄信開關）。實測佐證它走的就是寄信那條路——佔位回應裡 `confirmation_sent_at` 填的是**當次呼叫的時刻**，且同一地址 57 秒內再按 `signup` 會回 **429 `over_email_send_rate_limit`**。若日後要真的不寄：關掉 dashboard 的 **Confirm email**（註冊即登入、完全不寄信，重複註冊改回 422，代碼已支援；代價是註冊時不驗信箱）。


**未收掉的嫌疑**：這支分支那封「已註冊」通知信他照樣收不到。DNS 現況是 `resend._domainkey.zhufacheng.com` 的 DKIM TXT 已加，但 `zhufacheng.com` **沒有 SPF TXT**、`_dmarc.zhufacheng.com` 不存在 → 進垃圾夾機率高；Resend 免費額度 **100 封/日**全專案共用。200 不含送達回條，判準一律回到收件匣（含垃圾夾）。

## 13. 2026-11-30：站體拆成首頁（`/`）與工具頁（`/stock-analysis/`）

使用者原話：「**我希望我打開zhufacheng.com看到的是一個首頁，然後有一個選項是stock-analysis點進去才是現在的頁面，并且我希望在首頁就可以用這一套登入注冊系統，右上角有一個sign in和sign up的按鈕可以登入**」

三題拍板（他逐題答）：

1. **app 要放哪裡**：他先答「**那這樣好了，請你把現在的頁面的stock-analysis改成zhufacheng，這樣看起來就是首頁了**」→ 助手把「同一頁用 `#stock-analysis` 兩層」與「拆兩頁」的網址差別講明後，他選「**拆成兩頁，app 搬到 /stock-analysis/**」。
2. **右上角按鈕的行為**：「**就地展開表單**」——按 Sign in 就在首頁原地下展開 email／密碼，不跳頁、不彈窗；登後那塊換成 email ＋ Sign out。
3. **首頁文字**：「**先只放入口與登入鈕**」→ 首頁**沒有介紹文案**，助手不自己編。

**定案**：

- `index.html`（根目錄）＝**首頁**：`<title>zhufacheng</title>`、`h1` 是 `zhufacheng`、一個 stock-analysis 入口連結、右上角 Sign in／Sign up。表單（`panel-signin`／`panel-signup`／`panel-reset`）開場全部收著，按按鈕才展開。
- `stock-analysis/index.html`＝**工具頁**（原本那一頁整頁搬過去，內容不變）。靜態檔路徑全改成**根絕對**（`/css/styles.css`、`/config.js`、`/js/auth-api.js`、`/js/app.js`）——它在子目錄，相對路徑會指到 `/stock-analysis/css/` 而 404。
- **登入狀態共用**：兩頁同在 `zhufacheng.com` 這個 origin，`localStorage` 鍵同為 `cfg.session_storage_key`（`stock.session.v1`）→ **首頁登入後點進工具頁不用再登一次**。這正是放棄子網域（`stock.zhufacheng.com`）那条方案的主因：`localStorage` 不跨子網域，首頁登入了进 app 還要再登一次，要跨得改 cookie。
- **信回來的落點是首頁**：Supabase 的 Site URL 是 `https://zhufacheng.com/`（README 一次性設定第 1 條），所以 `type=signup` 與 `type=recovery` 的 fragment 由首頁接住 → 首頁**必須**有設密碼表單（`panel-reset`），否則點重置信回來會停在一張沒有表單的頁面。
- **新增元素只有一顆**：工具頁的 `h1`（`stock-analysis`）改成回首頁 `/` 的連結——站體拆兩頁後需要一條回頭路。這顆他沒點名，要砍就把那層 `<a>` 拆掉。
- **首頁沒有 Forgot password**（他這輪只點名 Sign in／Sign up）。要從首頁發重置信目前得進工具頁。

**代碼與測試**：新增 `js/home.js`（首頁接線，與 `app.js` 同形、共用 `js/auth-api.js`）、`tests/home-dom.test.js`（9 條：開場只顯示入口與按鈕、按鈕展開且互斥、已登入顯示 email＋登出、登入成功/失敗、註冊兩條分岔、`type=signup`、`type=recovery`、跨頁共用 session 的鍵、首頁全英文且入口指向 `/stock-analysis/`）；`tests/app-dom.test.js` 的 HTML 路徑跟著改到新位置；`css/styles.css` 新增 `.topbar`（標題靠左、按鈕靠右、窄螢幕整列換行）與 `h1 a`（連結外觀維持純文字）。`node --test tests/*.test.js` → **33 條全過**（拆頁前 24 條）。

**未驗的一條**：本機沒有圖形瀏覽器 → 首頁的渲染、按鈕展開、以及「首頁登入後工具頁也認得」這三件都要由他的瀏覽器定案。

**已知連動**：GitHub Pages 那站托的是 repo 根目錄，所以它的位址跟着挪了一層——原本是 `zhufacheng.github.io/stock-analysis/`（工具頁），現在根目錄是首頁、工具頁在 `zhufacheng.github.io/stock-analysis/stock-analysis/`。已實查（push 後）：`…/stock-analysis/` 回 200 且 `<title>zhufacheng</title>`，`…/stock-analysis/stock-analysis/` 回 200 且 `<title>Stock Analysis</title>`。Cloudflare Pages 那站（`zhufacheng.com`）不受影響：`/` 是首頁、`/stock-analysis/` 是工具頁（實測雨邊內容與本機逐字相同；`/stock-analysis` 无尾斜線回 307 導到帶斜線；`/stock-analysis/css/styles.css` 是 **404**，印證了為什麼路徑必須根絕對）。

### 13.1 同日：`Forgot password` 移到兩頁的右上角

使用者原話：「**首頁加一個forgot password在sign in 旁邊，并且把stock-analysis頁面的forget password 也搬到sign in旁邊**」。助手問「app 頁是拿掉分頁列那一格、還是只改分頁順序」，他選「**拿到右上角，分頁列剩兩格**」。

定案：

- **首頁**右上角三顆：`Sign in` ／ `Forgot password` ／ `Sign up`。點了就地展開 `panel-recover`（Email ＋ Send reset link ＋ 原本那行 hint），打 `POST /auth/v1/recover`；訊息與工具頁同一句 `Reset link sent (if this email has an account). Check your spam folder.`——實測 200 不含送達回條，所以不能宣稱送達。
- **工具頁**：`Forgot password` 從 `.tabs` 拿掉，放進 `<header class="topbar">` 右側；分頁列只剩 `Sign in`／`Sign up`。它**保留 `class="tab"` 與 `data-panel="panel-recover"`**，才沿用得上 `app.js` 原有的分頁接線（這一處 JS 零改）。
- **連帶必改的一處 JS**：`app.js` 用 `querySelectorAll(".tab")` 取全部按鈕，而右上角那顆在 DOM 順序裡排第一 → 原本 `selectTab(tabs[0])` 會讓開場變成「忘記密碼」，違反 2026-11-27「進頁面就直接顯示登入表單」的定案。改成從分頁列（`.tabs .tab`）裡找 `panel-login` 那一格當開場。
- **已登入時那顆按鈕與 `#tabs` 同進退**（`setSignedIn` 裡明確寫 `$("btn-recover").hidden = on`）：它原本在分頁列裡會被一起藏掉，搬出去後不寫就會在登入狀態下多出一顆能開重置表單的按鈕。這顆的進退他沒點名，是照「維持原行為」決定的。
- **測試 33 → 37 條**：`app-dom.test.js` 加 3 條（分頁列只剩兩格且開場仍是登入表單、點右上角顯示 `panel-recover` 且分頁那兩格不亮、已登入時與分頁列一起藏起來）、`home-dom.test.js` 加 1 條（首頁那颗的展開與送出，訊息不宣稱送達）。假 DOM 也修了一處：掃 `.tab` 時要沿用 HTML 裡同 id 的節點，否則同一顆按鈕在假 DOM 裡變成兩個物件（真瀏覽器是同一個節點），`#btn-recover` 的隱藏測試會假敗。

### 13.2 同日：三個分頁獨立成 `/account/`，按鈕改成「切頁」

使用者糾正助手的理解（原話）：「**你沒聼懂我的意思，我的意思是 1. sign in和sign up和forget password三個單獨做成一個新的頁面，在主頁右上角只需要顯示sign in 和sign up就好。2. 新增一個forget password的button，放在sign in 的右邊，點擊forget password button再切成現在的forget password頁面。**」

**助手做錯的是哪一點**：13 那輪他在選項裡選過「就地展開表單」，助手據此把表單做進首頁；他這輪要的是**按鈕切頁**——表單獨立成第三頁，首頁與工具頁只留按鈕。13.1 那輪首页的內嵌表單與工具頁的右上角分頁鈕因此全部作废。

四題拍板（逐題他答）：

1. **帳號頁位址**：`/account/`。
2. **工具頁那一套登入註冊**：「**完全搬走**」（`/stock-analysis/` 不再有登入註冊，只剩工具本體＋右上角按鈕＋登入後狀態列）。
3. **登入成功後去哪裡**：「**如果是首頁按的登入就跳回首頁，如果是工具頁的話就跳回工具頁，將來可能有多個工具**」→ 機制是連結帶 `?next=`（按下按鈕那一頁），帳號頁登入成功 `location.replace(next)`。`?next=` 只認**站內絕對路徑**：非 `/` 開頭或 `//` 開頭（對外跳轉）一律退回 `/`，擋掉開放式跳轉被路人亂填。開哪一格由 `?tab=signin|signup|recover` 決定，不認識的值回登入。
4. **信的落點**：他**沒答**這題。助手照現況做——Site URL 是 `https://zhufacheng.com/`，信落根路徑，首頁／工具頁的接線看到 `#access_token=…` 就原樣 `location.replace("/account/" + hash)`，設密碼在帳號頁完成。**要信直接落在帳號頁**就得改 Site URL 為 `https://zhufacheng.com/account/`（改完等 GoTrue 重啟，驗收只能看下一封信的連結）。

**連動的代碼重组**：`js/home.js` 與 `js/app.js` 合併成一支 `js/session-bar.js`（首頁與工具頁的右上角行為完全相同：顯示登入狀態、登出、接信轉頁；不留兩份近似代碼）；帳號頁接線是新的 `js/account.js`（原 `app.js` 的分頁／表單／訊息／recovery 邏輯搬過去）。CSS 把按鈕樣式扩成 `button, .btn`（右上角那三顆是 `<a>`，要換頁，外观必須與真按鈕一致）。

**測試重組**：`tests/app-dom.test.js` → `tests/account-dom.test.js`（15 條：開場那一格、`?tab=` 三值與無效值、分頁切換、登入成功跳 `next`／無 `next` 跳首頁／`//evil.com` 守門、登入失敗紅字不跳、註冊收信與已註冊兩條分岔、密碼不一致不打網路、重置信訊息不宣稱送達、`type=signup`、`type=recovery`、已登入顯示狀態列與登出還原分頁、全英文）、`tests/home-dom.test.js` → `tests/session-bar-dom.test.js`（12 條＝6 條斷言 × 首頁與工具頁逐頁跑：開場只顯示按鈕且頁面無 `<form>`、三顆連結的 `tab`/`next`、有效 session 顯示 email、登出清身分、過期先刷新並寫回、帶 fragment 就轉進 `/account/`）。總數 **37 條全過**。

**未驗的一條**：三頁的渲染、按鈕跳頁、登入後跳回哪一頁，本機沒有圖形瀏覽器，全由他的瀏覽器定案。

### 13.3 第三次糾正：忘記密碼是**表單裡**那顆，不是頁面右上角（2026-11-30）

使用者原話：「**我的意思是 forget password 做到 sign in 用戶打 password 下面的 sign in button 的右邊**」。

**「Sign in 旁邊」指的是哪一顆**：助手兩次理解成**頁面層**（首頁／工具頁右上角 Sign in 連結的旁邊）。他要的是**表單層**——登入表單裡填完密碼後那顆 `Sign in` **送出鈕**的右邊。第三輪才對上。

三項定案：

1. **忘記密碼放進登入表單**：`account/index.html` 的 `#form-login` 內、`.row` 裡送出鈕之後，加一顆 `id="btn-recover"`。
2. **分頁列拿掉第三格**（他選「拿掉第三格（推薦）」）：`#tabs` 只剩 **Sign in／Sign up**，表單只剩登入、註冊、忘記密碼、設新密碼四張面板（`panel-recover` 仍在，由表單內那顆切過去）。
3. **首頁與工具頁右上角只剩兩顆**：`Sign in`／`Sign up`，`Forgot password` 連結拿掉。

**JS 零改**：`js/account.js` 的分頁接線用 `document.querySelectorAll(".tab")` 找按鈕，表單裡那顆照舊掛 `class="tab" data-panel="panel-recover"` 就自動可用——切面板、`aria-selected`、`#msg` 清空全部沿用，不必新增分頁邏輯。

**連動 CSS 一條**：`.row .tab { border-radius: 6px; padding: .45rem 1rem; }`。那顆按鈕借 `.tab` 的**接線**，不借 `.tab` 的**外觀**（膠囊 `border-radius:999px`），否則同一排會一顆方形一顆圓形。

**測試**：`tests/account-dom.test.js` 新增兩條（分頁列只剩兩格且 `btn-recover` 位於送出鈕之後；點它切到 `panel-recover` 且那張表單送出真的打 `/auth/v1/recover`）、`tests/session-bar-dom.test.js` 的連結斷言由 3 顆改成 2 顆並加 `doesNotMatch(/tab=recover/)`。總數 **39 條全過**（前輪 37）。

**踩過的測試假敗**：`#btn-recover` 同時是 HTML 節點與 `.tab` 節點，假 DOM parser 為它建了兩個物件，JS 藏的那顆測不到 → 改成同一 id 沿用既有節點。

## 14. 2026-12-01：上層改名 `zfc`（repo＋本機資料夾）

使用者原話：「**幫我把github專案的最上面一層改成zfc，本地的目錄也從stock_analysis改成zfc，因爲zfc下面有stock-analysis了**」

**動機**：`stock-analysis` 從 2026-11-30 起是**站體裡工具頁那一層**的名字（`/stock-analysis/`，見 13），上層容器再叫同名會撞——上層是容器，底下要放首頁＋`account/`＋多個工具。

**改動**：

| 項目 | 前 | 後 |
|---|---|---|
| GitHub repo | `Zhufacheng/stock-analysis` | `Zhufacheng/zfc`（`PATCH /repos/Zhufacheng/stock-analysis` body `{"name":"zfc"}` → **HTTP 200**） |
| 本機資料夾 | `~/workspace/stock_analysis` | `~/workspace/zfc` |
| `origin` | `https://github.com/Zhufacheng/stock-analysis.git` | `https://github.com/Zhufacheng/zfc.git` |

repo 描述、public 屬性、預設分支 `main` 都沒有動。目錄層級前後相同：`index.html`／`account/`／`stock-analysis/`／`css/`／`js/`／`tests/`。

**代碼只動了一處都沒有**：repo 內所有 `stock-analysis` 字串都是**工具頁的路徑或標題**（首頁入口連結、`?next=%2Fstock-analysis%2F`、工具頁 `h1`、假 DOM 測試的檔案清單與路徑斷言），照舊。改的只有 README 與本檔裡「用 repo 名組出來的網址」。

**已驗（push 後實查，2026-12-01）**：

- **GitHub Pages 站跟著 repo 名走**：`zhufacheng.github.io/zfc/` → 200、`<title>zhufacheng</title>`；`zhufacheng.github.io/zfc/stock-analysis/` → 200、`<title>Stock Analysis</title>`。
- **舊網址不轉址**：`zhufacheng.github.io/stock-analysis/` 與 `…/stock-analysis/stock-analysis/`（13 那節實查過的兩條）改名後都 **404**。
- **Cloudflare Pages 的 push 觸發不受 repo 改名影響**：改名後推 `3204fa1`，約 60 秒後 `zhufacheng.com/README.md` 就是新內容；`zhufacheng.com/` 與 `/stock-analysis/` 都 200、title 分別是 `zhufacheng` 與 `Stock Analysis`。本機沒有 Cloudflare API token，這條是用真實 push 驗的，沒查 project 設定裡的 repo 名。
- 本機 `node --test "tests/*.js"` 在改名後的路徑下 **39 條全過**（測試檔的路徑斷言全是 repo 內相對路徑，沒有寫死 `stock_analysis`）。
- **Site URL 不動**：它在 Supabase 那側，值是 `https://zhufacheng.com/`，與 repo 名無關，所以重置信與註冊信的落點不受改名影響。

**代價（要記）**：舊的 GitHub Pages 網址沒有轉址，改名前抄下 `zhufacheng.github.io/stock-analysis/` 的外部連結會 404；`zhufacheng.com` 這條完全不受影響。VS Code 若開的是舊路徑 `~/workspace/stock_analysis`，要重新開 `~/workspace/zfc`。

## 15. 2026-12-02：個股搜尋＋個人關注清單（U4 開工）

使用者原話：「**我希望這個網站是可以支援每個用戶自己查詢自己關注的股票，可以透過股票代號或是中文名稱進行查詢，比如2330或是臺積電，然後添加這檔股票進入用戶自己的關注列表裏。**」

這是第 2 節四用途裡的 **U4 追蹤清單**＋搜尋入口。兩題拍板（逐題他答）：

1. **搜尋範圍＝只搜库里已有的**（他選）。搜尋清單＝`data/` 資料夾名，現 2330、5534；以後每加一檔個股資料就多一個可搜的。**維護規則：新增資料夾的同一個 commit 要在 `data/stock-list.json` 加一行**（Pages 沒有 build 步驟，這份 JSON 是手動的靜態檔，不是自動生成）。
2. **要移除**（他選）。清單每列有 Remove 鈕。

**助手推導、未經他點名的部分（要砍就講）**：

- **UI 放工具頁** `/stock-analysis/`：`Find a stock` 搜尋框＋結果列、`My watchlist` 清單區。全英文（第 12 節那條照舊）；**沒有 `<form>`**（工具頁無表單的斷言要照過）。
- **登入門檻**：搜尋公開；Add／Remove／看自己的清單要登入。未登入按 Add → 跳 `/account/?tab=signin&next=%2Fstock-analysis%2F`（沿用右上角按鈕那套 `?next=`）。**沒做**「登入回來記得要加哪檔」——深連結未決，範圍外。
- **清單以代碼為準**（不存名稱）：名稱顯示時照 `stock-list.json` 對；對不到（資料夾日後被刪）就只顯示代碼，不炸。
- **清單項目點下去不到個股頁**：個股詳情／圖表頁還沒動工，清單先就是一張清單。
- **欄位用英文**（`user_id`／`code`／`added_at`）：中文欄名在 PostgREST 的 `select=` 要 URL 編碼（第 11 節量過，Python 端直接 UnicodeEncodeError）；這三欄沒有一欄要給使用者看，沒有中文欄名的收益。

### 15.1 表結構與端點

**`sql/watchlist.sql`**（冪等；分工照舊：助手寫 SQL、使用者在 dashboard 的 SQL Editor 貼著跑）：

```sql
create table if not exists public.watchlist (
  user_id  uuid        not null references auth.users (id) on delete cascade,
  code     text        not null,
  added_at timestamptz not null default now(),
  primary key (user_id, code)
);
alter table public.watchlist enable row level security;
-- 三條 policy：select / insert / delete 全部 `auth.uid() = user_id`
-- 沒有 update policy：added_at 不改寫，前端也不打 UPDATE
```

**前端打的端點**（`apikey` 必帶，涉身分再帶 `Authorization: Bearer`）：

| 動作 | 請求 |
|---|---|
| 列清單 | `GET /rest/v1/watchlist?select=code,added_at&order=added_at.desc`（RLS 只回自己的列） |
| 加入 | `POST /rest/v1/watchlist`，body `[{user_id, code}]`；**409 主鍵衝突＝已在清單**，當成功處理 |
| 移除 | `DELETE /rest/v1/watchlist?user_id=eq.<uid>&code=eq.<code>` |

### 15.2 搜尋與 session 的兩個機制

- **比對規則**：輸入 trim 後，**代碼前綴**或**中文名含子串**（大小寫不敏感，中文無所謂）。實例：`23`→2330、`2330`→2330、`台`→台積電、`電`→台積電、`長`→長虹；空輸入不顯示結果；無匹配顯示 `No stock matches "…"`。
- **台／臺 互相通用（2026-12-04 使用者裁決）**：「所有名字有台或臺的都可以互相通用，默認就用 台」——**顯示名一律用「台」**（2330 顯示名與資料夾 `臺積電`→`台積電`）；**搜尋時輸入端與名稱端都先正規化 臺→台 再比對**（`js/watchlist.js` 的 `normZh`），所以打「臺積電」也命中顯示名「台積電」。實例：`臺`／`台`／`臺積電`／`台積電` 都命中 2330 台積電。
- **session 補 `user_id`**：`js/auth-api.js` 的 `toSession` 多存一欄 `user_id`（GoTrue 的 signup／login／refresh 回應都帶 `user.id`）。**舊 session**（改版前存下來的）沒有這欄 → `watchlist.js` 開場照 `whoami` 補一筆再存回（`whoami` 回 `id`，SPEC 10.6.2）。`whoami` 回 403＝session 被撤銷 → 清本地、退回未登入。

### 15.3 代碼與測試

新增：`sql/watchlist.sql`、`data/stock-list.json`（現 2 筆）、`js/watchlist.js`（只載入在工具頁）、`tests/watchlist-dom.test.js`。
修改：`stock-analysis/index.html`（兩區塊＋script tag）、`js/auth-api.js`（`toSession` 多 `user_id`）、`config.js`（`stock_list_path`）、`css/styles.css`（`.stock-results` 等）。

### 15.4 未決與未驗

- **表還沒建**：使用者要在 dashboard 跑 `sql/watchlist.sql`（編號步驟見交付訊息）。跑完助手從本機驗：公開 key 無 Bearer 打 `GET /rest/v1/watchlist` → 期望 **200 `[]`**（表存在＋RLS 對 anon 回空，與第 11.2 節 profile 表同一判準）。
- **瀏覽器驗收歸他**：本機沒有圖形瀏覽器；搜尋、Add／Remove 的真實行為由他的瀏覽器定案。
- 掛未決（這輪不做）：登入回來記得要加哪檔（深連結）、搜尋範圍擴大到全市場（要 代碼→中文名 清單，台交所官方網域本機 NXDOMAIN，來源未定）、個股詳情頁（圖表）。

### 15.5 同日兩條裁決（瀏覽器驗收後）

使用者原話：「**可以了，My watchlist 不要顯示added 2026-12-02 這種added時間。并且我sign out的時候my watch list還會顯示我賬號的watch list，應該要看不到該賬號的watch list才對。**」

1. **不顯示加入時間**：清單列只留 `代碼 名稱`＋Remove。`added_at` 欄**保留在表裡**（清單排序還在用它），只是不畫出來；`fmtDate()` 與 `.watchlist-meta` CSS 連帶刪。
2. **登出後清單要收掉**：根因是 `session-bar.js`（登出清身分）與 `watchlist.js`（清單顯示）兩支 IIFE **互不通氣**——登出只清了 localStorage 與右上角那條，清單區停在最後一次渲染的列。修法：session-bar 在三個清身分的地方（登出、whoami 403、refresh 失敗）發 `window` 事件 `stock-session-cleared`，watchlist 聽事件重跑 `initSession()`（重讀 session＝null → 未登入提示、清掉清單列）。**首頁與工具頁同修**（session-bar 是兩頁共用）。
3. **Remove 靠最右**（同日第三條裁決）：清單列按鈕加 `.row-end`（flex `margin-left:auto`）；搜尋結果的 Add 位置不變。

### 15.6 同日：個股詳情頁第一版（stub）

使用者原話：「**下一步，我希望點擊find a stock裏面的搜尋到的股票或是my watch list裏面的股票，可以跳轉到一個新的頁面，是顯示這檔股票的詳細訊息的，目前你就先顯示股票名稱和代號，左上角新增一個返回按鈕回到原本頁面。**」

- **URL**：`/stock-analysis/stock/?code=<code>`——單一個靜態頁＋query 參數（Pages 沒有 build 步驟，做不出每個股票一個目錄）。
- **點的是列上股票名稱那一段**（搜尋結果與清單的名稱都改成 `<a>`）；`Add`／`Remove` 按鈕功能不變。
- **返回鈕＝連結回工具頁** `/stock-analysis/`（**助手推導、未經他點名**）：不用 `history.back()`，直接開這個網址也有回頭路；這流程的「原本頁面」就是工具頁。
- **第一版內容**：代碼＋中文名（查 `stock-list.json`，`document.title` 也跟著換）＋返回鈕；**沒有登入列**（內容是公開資料）。
- **代碼不在库里**（理論上不會，搜尋與清單都只回库裡的）→ 只顯示代碼＋`This stock is not in the database yet.`；沒有 `?code=` → `No stock selected.`。
- 檔案：`stock-analysis/stock/index.html`、`js/stock.js`、`tests/stock-page-dom.test.js`（5 條）；`watchlist.js` 名稱從 `<span>` 改 `<a>`（CSS 補 `a.stock-name { color:inherit; text-decoration:none }`）。取代 15 節「清單項目點下去不到個股頁」那條。
- 掛未決：詳情頁的「詳細訊息」內容（股利、估值＝U1／U2 本體）、範圍。

### 15.7 同日：詳情頁歷史股價圖

使用者原話：「**下一步是在這個新的頁面下，新增一個對應的圖表，顯示該個股的歷史股價，可以讓用戶直觀的看到股價變化趨勢**」

- **圖表＝手繪 SVG 折線**（**助手取法、未經他點名**）：Pages 的 build command 是空的，引圖表庫要嘛加 build 步驟、要嘛掛 CDN 第三方，兩條都離開「零依賴、零 build」的現況慣例。
- **資料**：`/data/<code>_<name>/price.csv`（`日期,收盤價`）；X＝時間（休市日自然留白）、Y＝收盤價（TWD）；X 軸每 5 年一個標記、Y 軸四條格線；無互動（hover／區間切換＝未決）。
- **照實畫的兩條資料層事實**：末列是抓取當下的**盤中報價**（不是收盤）；收盤欄未調整 vs 調整後**掛未決** → 未調整時 2330 的 45 個除息跳水點會直白地出現在圖上。
- 檔案：`js/stock.js` 擴充（`parseCsv`＋`renderChart`）、`stock/index.html` 加 `Price history` 卡（`#chart`＋`#chart-note`）、CSS `#chart svg` 等比縮放；測試改 7 條（含「折線點數＝CSV 列數減表頭」對真檔量）。

### 15.8 同日：圖表自由縮放

使用者原話：「**我希望這個圖表可以讓用戶自由的縮放，看清楚想要的部分**」

- **互動**：滑鼠**滾輪縮放**（以游標下的時間為錨點，一次 ×1.2）、**拖曳平移**、**雙擊復原**；`Price history` 標題右邊一顆 **`Reset zoom`** 鈕（縮放中才出現）；手機**兩指縮放＋單指平移**。
- **縮放時 Y 軸（價格）照可見範圍重新取 min/max**——這是「看清楚」的關鍵，只看 X 縮放價格軸不動的話，縮進去還是扁的。
- **X 軸標記間距隨範圍變**：>15 年每 5 年、>4 年每年、>90 天每月（>380 天每 3 個月）、否則每 7 天。
- **縮放下限 7 天**、上限＝全範圍；平移出界會收斂回來。
- 檔案：`js/stock.js`（`view`／`setView`／`bindChartEvents`／`xTicks`）、`stock/index.html`（`#zoom-reset` 鈕）、CSS `#chart { touch-action:none }`（**副作用：手機在圖上單指是平移圖表，不會捲頁**——圖佔一整列，要捲頁得碰圖以外的地方）。
- 測試 11 條（＋滾輪縮放、拖曳平移＋雙擊復原、Reset 鈕、縮放下限 4 條），全 62 條過。

### 15.9 同日：準星讀數＋縮放範圍高低點

使用者原話：「**你的收盤價顯示的不清楚，我滑鼠指在哪一天要顯示清楚對應的價格，還有要在我縮放的範圍内顯示最高和最低價格在哪裏分別是多少**」

兩條（都是 15.7 那節掛未決的「hover」落地）：

1. **準星讀數**：滑鼠指在圖上 → **垂直虛線準星**＋該日圓點＋**圖左上角固定讀數**（`YYYY-MM-DD` 一行、`Close <收盤價>` 一行；不跟游標跑，固定左上角才不會擋到折線、也不會在右緣被裁切）。日期取**游標下時間上最接近的交易日**（二分，休市日指在空白處讀最近的一天）。滑鼠離開圖 → 準星與讀數收掉。
2. **縮放範圍內最高／最低**：綠點（`#1a6b34`，跟 `--ok` 同色）標在最高收盤那個點、紅點（`#a12626`，跟 `--err` 同色）標在最低那個點；圖上方 `#chart-note` 一列文字：`High <價> (日期) · Low <價> (日期)`。**隨縮放範圍變**（重畫時照當前 `view` 重算），所以縮到哪一段，看到的極值就是那一段的。

**取法細節（助手拍、要改就講）**：

- 讀數放**左上角**而不是跟游標的 tooltip——tooltip 跟手走會擋線，且指到右緣時會被容器裁掉；固定角落的讀數在任何縮放位置都完整可見（**未經驗收**，他驗收時可能改）。
- 準星圓點直徑 3.5，跟資料折線同色（`#1c1c1c`），跟高低的綠／紅點（直徑 4）區分開。
- 極值只算**完整落在 view 內**的點（view 兩端各多留一天的那兩個「接邊點」不參與，避免剛出界的點被算進來）。
- 手機沒有 hover：準星只在 `mousemove` 生效，觸控不觸發（觸控讀數＝未決）。

**檔案**：`js/stock.js`（`isoDate`／`fmtPrice`／`nearest`／`hideHover`／`viewScale`；`renderChart` 畫極值點與 `#chart-note`；`bindChartEvents` 加 mousemove／mouseleave）、`css/styles.css`（`.chart-tip` 絕對定位、`#chart` 補 `position:relative`）、`tests/stock-page-dom.test.js` 加 4 條（準星讀數＝該日真值、滑鼠離開收掉、全範圍極值＝CSV 真值、縮放一次後極值照公式重算對得上）。

**測試**：全 **66 條過**（前輪 62）。

### 15.10 同日：極值點旁標價＋十字準星（讀數改到軸欄）

使用者原話：「**1. 請在最高和最低點的旁邊標示出價格 2. 目前我鼠標指著某個位置的時候會有一個竪著的虛綫指著那一天的位置和時間，請在加一條橫著的虛綫，并把顯示價格的位置放在橫著的虛綫的最左邊，和y坐標軸一樣的位置。原本竪著的虛綫下方顯示時間，和x坐標一致。現在顯示在左上角的時間和價格就不要了，拆成剛才説的橫竪虛綫上的兩個。**」

15.9 的左上角讀數被整段推翻，改法照他原話逐句落地：

1. **極值點旁標價**：綠點（最高）上方、紅點（最低）下方各加一個同色粗體價（`fmtPrice`），中對齊在點上。
2. **準星升級成十字**：原本一條**直虛線**（該日位置）加一條**橫虛線**（該日收盤價位置），交點圓點照舊（直徑 3.5、`#1c1c1c`）。
3. **兩個讀數拆到軸欄**（左上角那塊 `.chart-tip` 整個拿掉）：
   - **收盤價**放**橫虛線的最左端**，跟 Y 軸價標籤同一格（`x＝PAD.l-6`、右對齊、跟橫線同高）→ 價格直接讀在價軸上。
   - **日期**放**直虛線下方**，跟 X 軸日期標籤同一格（`y＝H-PAD.b+16`、中對齊）；靠左右邊時收斂 32px 免得被 viewBox 裁掉。

**取法細節（助手拍、要改就講）**：

- 兩端讀數用**粗體深色**（`font-weight:600`、`#1c1c1c`）跟軸上原來的灰色（`#666`）標籤區分——同一格裡舊標籤還在，不區分会糊成一塊。
- 極值價的垂直偏移：最高點價在點**上** 8px、最低點價在點**下** 15px（避開圓點本身；最低點往下會逼近 X 軸日期欄，但 Y 軸 5% padding 留得夠）。
- `.chart-tip` CSS 與 `#chart` 的 `position:relative` 連帶刪（讀數改在 SVG 內，不再要絕對定位的 DOM 節點）；假 DOM 的 `document.createElement` 也一併拿掉。

**檔案**：`js/stock.js`（`renderChart` 極值點旁加價標籤；`bindChartEvents` 準星改十字＋兩端軸欄讀數、拿掉 `tip` div）、`css/styles.css`（刪 `.chart-tip` 與 `position:relative`）、`tests/stock-page-dom.test.js` 改 3 條（十字準星結構與兩軸欄讀數＝該日真值、滑鼠離開拿掉、極值點旁標價對真檔）。

**測試**：全 **66 條過**（改寫非新增，總數不變）。

### 15.11 同日：準星讀數加黃底（蓋住舊軸標籤）

使用者原話：「**顯示的位置沒問題，但是我要在指著的時候顯示的日期和價格不要只是加粗體而已，會和背後的日期或價格重叠看不清楚，請你用一個黃色底，蓋住後面的字**」

15.10 把讀數移到軸欄後，讀數與該格原本的灰色軸標籤**疊在同一格**，只加粗不夠——改成在讀數文字底下墊一片**黃底**（`#ffd54a`），把後面的舊標籤蓋掉：

- **做法**：讀數文字掛上 svg 後量 `getBBox()`，在該文字的**前一個 sibling** 插一個 `rect`（黃底、外擴 x±2／y±1）。SVG 的 paint order 跟文件順序走，所以黃底一定在文字底下、在舊軸標籤上面。
- **兩片底**：價（橫線左端）一片、日期（直線下方）一片，各自量各自的 bbox。
- **準星整組 `pointer-events:none`**：準星只畫不擋，事件照穿到 `#chart`（滚輪／拖曳不會被準星自己吃掉）。

**取法細節（助手拍、要改就講）**：

- 底色用 `#ffd54a`（中黃）——夠跳、跟深色粗體字（`#1c1c1c`）對比夠；要換色只動 `labelBg` 一行的 fill。
- `getBBox` 要元素在文件裡才量得準，所以順序是：組好 `hoverG`→掛上 svg→再量 bbox 插黃底（不能在組的时候就量）。
- 假 DOM 補 `getBBox`（寬照字長 6px/字假算）與 `insertBefore`，讓黃底那步在測試裡也走得到。

**檔案**：`js/stock.js`（`labelBg`＋準星 `pointer-events:none`＋掛上後量底）、`tests/stock-page-dom.test.js`（十字準星測試補兩片黃底 rect 的斷言、假 DOM 補 `getBBox`／`insertBefore`）。

**測試**：全 **66 條過**（改寫非新增，總數不變）。

### 15.12 同日：開頁預設視窗＝最新 3 個月

使用者原話：「**目前沒什麽問題，我希望user在點開這個個股頁面的時候顯示的是已經放大過的圖，顯示最新的3個月作爲默認的大小**」

- **開頁不畫全史**：初始 `view` 從全範圍改成**最新 3 個月**（`INIT_SPAN = 90 * DAY`，`a = max(full.a, full.b - 90d)`、`b = full.b`）；整段資料不足 3 個月的照樣整段顯示。
- **副作用（要記）**：`Reset zoom` 鈕的出現條件是「view ≠ 全範圍」→ **開頁第一眼 Reset 鈕就是亮的**，它現在是回全史的唯一入口。Y 軸照 3 個月窗的 min/max 重新縮放（15.8 那條照舊），高低點文字與綠紅點也是 3 個月窗的極值——全部照現行規則，沒有特例。
- **3 個月＝90 天**（**助手取法、未經他點名**：日历天不是曆月；要曆月就改 `setUTCMonth(-3)` 那套）。

**檔案**：`js/stock.js`（`INIT_SPAN` 常數＋`loadPrice` 初始 view）。

**測試**：全 **66 條過**——受初始視窗影響的 5 條改寫（點數＝3 個月窗列數且 Reset 鈕開場就亮、滾輪縮放先 Reset 再縮、準星與縮放極值的錨點照 3 個月窗換算、高低點改斷 3 個月窗真值）。

### 15.13 同日：圖上方 High 綠字／Low 紅字

使用者原話：「**左上角顯示的high low字的顔色換成綠跟紅，和圖標内的點一致**」

圖上方那列 `High … · Low …`（`#chart-note`）原本是整列灰色：改成 **High 那段綠（`--ok`＝`#1a6b34`）、Low 那段紅（`--err`＝`#a12626`）**，跟圖上極值點同色。做法是 `innerHTML` 包兩個 `<span class="hi">`／`<span class="lo">`，顏色與粗體走 CSS（`:root` 現成的 `--ok`／`--err` 變數，不硬編色碼）；`·` 分隔符保持灰色。內容只有自檔 CSV 的數字與日期（無用戶輸入），`innerHTML` 沒有注入面。

**檔案**：`js/stock.js`（`#chart-note` 改 `innerHTML` 分兩段）、`css/styles.css`（`#chart-note .hi`／`.lo`）、`tests/stock-page-dom.test.js`（高低點測試補兩段 class 斷言；假 DOM 補 `innerHTML` getter/setter，set 時去 tag 同步 `textContent`，舊斷言照過）。

**測試**：全 **66 條過**。

### 15.14 同日：圖下方股利清單（最新在上）

使用者原話：「**沒問題，下一個做股利的資訊展示，做在這個圖表的下方，從最新的往最早的列出來**」

- **位置**：`Price history` 卡下方的第二張卡，標題 **`Dividends`**；清單 `#dividends`＋備註 `#dividend-note`。
- **資料**：`/data/<code>_<name>/dividend.csv`（`日期,現金股利,股票股利`，一列＝一次除息事件，日期＝除息日）。**依 2026-12-01 定案的語意**：任一欄空＝該次沒配那一種（合法值）→ **只顯示有配的那幾種**（現 2330／5534 全部只有現金）。
- **排序**：**最新在最上**（`sort(b.t - a.t)`），使用者點名。
- **每列格式**：`2026-09-16　Cash 7.00`（日期粗體；有配股票股利就再多一段 `Stock x.xx`）。金額固定兩位小數（股利慣例，0.48 這種值不能被取整成 0）。
- **缺檔／空檔**：`No dividend data.`（跟 `No price data.` 同一套）；代碼不在库里時兩張卡都走這句。
- **全列不折**：2330 共 45 列、5534 共 23 列，直接全列（要「近三年」之類的折疊＝未決，他沒講就不加）。

**取法細節（助手拍、要改就講）**：

- 標題字串 `Dividends`、列格式 `Cash 7.00`／`Stock 0.50`、單位不標 TWD（整頁就是 TWD）——**未經他點名**。
- 股利與股價**兩支獨立 fetch**：股利缺檔不影響圖表，圖表缺檔不影響股利。
- 日期用 `isoDate`（UTC 格式 `YYYY-MM-DD`），跟準星讀數同一個。

**檔案**：`stock-analysis/stock/index.html`（第二張卡）、`js/stock.js`（`loadDividends`／`fmtDiv`；`unknown()` 多清股利備註）、`css/styles.css`（`.dividend-list`）、`tests/stock-page-dom.test.js`（結構斷言＋3 支：2330 列數與首尾、5534 首列、缺檔走 No dividend data 且圖不受影響；假 fetch 服務 dividend.csv、`noDividend` 選項模擬 404）。

**測試**：全 **69 條過**（前輪 66）。

### 15.15 同日：股利清單默認只露 7 筆、Show all 展開全部

使用者原話：「**默認顯示7筆，在下面添加一個展開，點擊展開再全部顯示**」

- **默認**：只露**最新 7 筆**（`DIV_FIRST = 7`，使用者點名）；第 8 筆起加 class `.d-more` 先藏（CSS `display: none`）。
- **展開鈕**：清單下方一顆 **`Show all`**（`.small` 同款鈕）；**超過 7 筆才出現**（≤7 筆或缺檔 → 不出現）。
- **行為**：點一次 → 把所有列的 `.d-more` 清掉（全露）、**鈕自己收掉**。只展開、不收折（他沒講收折就不加）。
- **順序不變**：展開是改 class 不是重排，最新仍在最上、最舊仍在底。

**取法細節（助手拍、要改就講）**：

- 鈕字串 `Show all`、展開後**不收回**（沒有「Show less」）——**未經他點名**。
- 藏法用 `.d-more` class 而非 `hidden` attribute：一列一個 class，展開時逐列清掉即可，不用搬 DOM。

**檔案**：`stock-analysis/stock/index.html`（`#dividends-expand` 鈕）、`js/stock.js`（`DIV_FIRST`、第 8 筆起 `.d-more`、`divExpand` 點擊清 class 並收鈕）、`css/styles.css`（`.dividend-list .d-more { display: none; }`、鈕 margin）、`tests/stock-page-dom.test.js`（假 DOM 補 `dividends-expand` 格；2330／5534 改斷言「全列數＝CSV、默認露 7 筆、鈕出現」；新增 Show all 展開測試；缺檔測試補「無 Show all 鈕」；結構斷言補鈕與 `Show all` 字樣）。

**測試**：全 **70 條過**（前輪 69）。

### 15.16 同日：展開鈕變開關，可收回 7 筆

使用者原話：「**你show all完要有可以收回原本7筆的方法啊**」

15.15 的「展開一次、鈕收掉」被否決——展開後沒有回頭路。

- **同一顆鈕變開關**：初態 **`Show all`**；點一下全展開、字樣變 **`Show less`**；再點收回 7 筆、字樣變回 `Show all`。
- **鈕出現後不再消失**（15.15 的「展開後自己收掉」廢掉）：收／放都是這顆鈕的事。
- **收回＝重新掛 `.d-more`**（第 8 筆起），不重排、不重建 DOM；順序照舊最新在上。
- 只有 ≤7 筆或缺檔時鈕從不出現（與 15.15 同）。

**取法細節（助手拍、要改就講）**：

- 收回後的字樣 **`Show less`**（跟 `Show all` 配對）——**未經他點名**。

**檔案**：`js/stock.js`（`setDivExpanded(open)` 單一開關路徑：清／掛 `.d-more`＋換字樣；`loadDividends` 出現鈕時同步 `textContent = "Show all"` 當初態）、`tests/stock-page-dom.test.js`（原展開測試改開關測試：展開 45 筆＋`Show less`、再點收回 7 筆＋`Show all`＋第 8 筆起又藏）。

**測試**：全 **70 條過**。

### 15.17 2026-12-04：關注清單拖曳排序

使用者原話：「**我希望我的關注列表可以讓用戶自行調整順序，在右邊remove按鈕的右邊添加一個按住可以拖拉的button。**」

- **表**：`public.watchlist` 加 `sort_order integer`（`sql/watchlist.sql` 冪等：`add column if not exists`＋回填）。回填**只動 null 行**、照目前顯示順序（added_at 新→舊）編號：顯示是 asc（越小越上）→ 全 null 表（第一次跑）最新 0、愈舊愈大，顯示順序不變；已有編號時 null 行排在既有編號之後（`max+1` 起）。**已編號的行一律不碰** → 整檔重跑不會重置他已自訂的順序。（PGlite 真 Postgres 引擎實測：回填、冪等、自訂順序保留、4 policy、RLS 兩向全過，2026-12-04。）
- **RLS**：加第四條 policy `watchlist_update_own`（for update，`auth.uid() = user_id`＋with check）——15.1 的「沒有 update policy」一句被這題取代。前端只寫 `sort_order`，不加寫 `added_at`。
- **UI**：清單每列右端加 `⣿` 把手（`button.small.drag-handle`，`aria-label="Drag to reorder"`），**在 Remove 右邊**（他點名的位置）；Remove 保留 `margin-left:auto`，整組按鈕靠列右端。
- **互動**（pointer 事件，桌面＋手機通用）：
  - 把手 `touch-action:none`（CSS）→ 手機按住拖的是列、不是捲頁。
  - **4px 死區**：移動不足 4px 當誤觸，不改順序、不打 PATCH。
  - 拖動中被拖列**就地換位**（照「中點在指針上方的列排前面」一次掃描判定，不另做佔位元）；列帶 `.dragging`（半透明）到放開。
  - 放開＝新順序照 DOM 重編號 **0..n-1**，只對**編號有變的列**送 PATCH；每列一支、**filter 帶完整主鍵**（`user_id=eq.<uid>&code=eq.<code>`）、body 單物件 `{sort_order}`（`Promise.all`）。**不送** array body 配部分主鍵 filter（`user_id=eq.<uid>`）——那形狀 409 PGRST102「多個行匹配單一物件」，見下方「同日修復（拖曳存檔 409）」。
  - **失敗回滾**：任一列非 2xx → 顯示錯誤（帶第一個失敗的 status）＋重拉服务器順序重畫（不乐观更新）。
- **新增排最上**（助手拍、要改就講）：POST 帶 `sort_order`＝目前最小值−1（空清單＝0）；數字會往負長，拖曳重編號一次就回到 0..n-1，自癒。
- **GET** 改 `select=code,added_at,sort_order&order=sort_order.asc,added_at.desc`（`added_at` 降為同值 tie-breaker，顯示照舊不畫）。
- **前端狀態**：`following` 由 `code → added_at` 改為 `code → {added_at, sort_order}`；開場拉清單抽成 `loadWatchlist()`（拖曳失敗回滾共用）。

**使用者要做的**：dashboard SQL Editor 重跑 `sql/watchlist.sql`（冪等）。跑之前清單頁會顯示「Could not load your watchlist (HTTP 400/404)」——GET 的 select 含還沒存在的 `sort_order` 欄，與 15.4 的「表還沒建」同級。

**檔案**：`sql/watchlist.sql`（欄＋update policy＋回填）、`js/watchlist.js`（`renderWatchlist` 加把手＋`onDragStart/onDragMove/onDragEnd`＋`nextSortOrder`＋`loadWatchlist`；POST/GET 改）、`css/styles.css`（`.drag-handle`、`li.dragging`）、`tests/watchlist-dom.test.js`（假 DOM 加 `insertBefore`／`getBoundingClientRect`（每列 48px 假版面）／`classList`／window 層 `fireWindow`；新增拖曳改順序、PATCH 失敗回滾、誤觸 3 測）。

**同日修復（他瀏覽器回報「看得到把手但拖不動」）**：`ul.children` 在真瀏覽器是 **HTMLCollection，沒有 `.filter`**——第一幀 `pointermove` 就拋 TypeError、拖曳靜默死掉；假 DOM 的 `children` 是真 Array，76 條測試全綠也測不出（假 DOM 量不到的真實 DOM 行為，首例）。修法 `Array.from(ul.children)` 再動；加一條掃 `js/` 全檔的回歸測試（對 `.children` 直用陣列方法就紅）。

**同日修復（他瀏覽器回報「拖得動，但放開不存檔：HTTP 409」）**：第一版的放開存檔用 **array body** 配**部分主鍵 filter**（`PATCH /watchlist?user_id=eq.<uid>`，body `[{code, sort_order}, …]`）——PostgREST 把每個 array 元素拿去比對 filter 命中的**所有**行，一個元素匹配多行就 **409 PGRST102**（multiple rows match single object）；本地假 fetch 不回 409、假 DOM 測不出（第二例假 DOM 量不到的真實 API 行為）。修法：改**逐列** PATCH、filter 帶**完整主鍵** `user_id=eq.<uid>&code=eq.<code>`、body 單物件 `{sort_order}`，且只送編號有變的列。2026-12-04 他在桌面驗過：拖動＋放開存檔 OK（「可以了」）。

**未驗**：本機沒有圖形瀏覽器——桌面／手機的真實拖曳手感（死區大小、換位節奏、手機是否會捲頁）由他的瀏覽器定案。

**測試**：全 **77 條過**（15.18 落地後 78）。

### 15.18 2026-12-04：清單編輯模式（默認藏 Remove／拖曳）

使用者原話：「**下一步，我希望在默認狀態，My watchlist 的右邊有一個編輯按鈕，按下去才顯示目前有的remove 和 拖拉button，并且編輯變成取消編輯，等user編輯完成后，按取消編輯回到隱藏remove的狀態**」。

- **默認＝檢視模式**：清單列只有股票名稱連結；**Remove 與 `⣿` 把手隱藏**。
- **Edit 鈕**：`My watchlist` 標題右側（`<div class="row wl-head">` flex 排，`#watchlist-edit`）；**只在「已登入且清單非空」時顯示**（助手拍，要改就講）。
- 點 **`Edit`** → 編輯模式：每列顯示 Remove＋拖曳把手（行為照 15.17：Remove 即刪、拖曳放開存檔），鈕字變 **`Cancel edit`**。
- 點 **`Cancel edit`** → 回檢視模式：每列只剩名稱連結，字樣回 `Edit`。**沒有「復原」語意**——Remove／拖曳在動作當下就已存檔，取消編輯只收回控件。
- 編輯模式把清單清空 → 鈕自動隱藏、編輯模式自動退出；之後 Add 的新列從檢視模式開始。登出／session 被清 → 同樣回檢視模式。
- 字樣全英文（SPEC 12）：`Edit`／`Cancel edit` 是助手拍的字（他對應中文原話「編輯／取消編輯」），要換字先問。

**檔案**：`stock-analysis/index.html`（wl-head＋鈕）、`css/styles.css`（`.wl-head`）、`js/watchlist.js`（`editMode`＋`updateEditButton()`＋`renderWatchlist` 依模式顯隱控件＋鈕 click 接線）、`tests/watchlist-dom.test.js`（新增 Edit 開關測；Remove／拖曳測先切編輯模式；未登入／登出斷言鈕隱藏）。

**測試**：全 **78 條過**。2026-12-04 他驗過：「可以了」＝編輯模式桌面端收案。

### 15.19 2026-12-04：開頁準星默認指最新收盤

使用者原話：「**在個股點進去后的圖表，我希望默認就指著目前最新的收盤價**」；助手先做成常駐準星，被他否決：「**我不是要常駐準星，我是要一開始指著最新的價格而已，還是要隨著user移動而變化**」。

- 開頁第一次 render 後，準星畫一次在**資料最新點**（price.csv 末列；默認視窗 `view.b`＝全史最右＝末列）。
- **非常駐**：之後照 15.10 舊行為——`mousemove` 跟手、`mouseleave` 收起、縮放／平移／Reset 重畫後不畫（等滑鼠再動才出現）。
- 實作：準星畫法從 `mousemove` handler 裡抽成 `drawHover(pt)` 共用（十字虛線＋圓點＋黃底價／日期讀數照 15.10／15.11）；`hideHover()` 照舊；`loadPrice` 首次 `renderChart()` 後加 `drawHover(nearest(view.b))` 一支。

**檔案**：`js/stock.js`（`drawHover` 抽出＋開場一次）、`tests/stock-page-dom.test.js`（新增「開場默認指最新收盤＋跟手照舊＋縮放後不畫」；滑鼠離開測加開場有準星斷言；加 `hoverOf` helper）。

**測試**：全 **79 條過**。2026-12-04 他驗過：「可以了」。

### 15.20 2026-12-04：清單顯示各股最新股價＋日期（檢視模式）

使用者原話：「**下一步請你在my watchlist 還沒進入edit狀態的時候，顯示每檔股票的最新股價在名字後面，要有股價和日期**」。

- **位置**：清單每列**檢視模式**（非編輯）＝名稱連結右邊 `收盤價  日期`（例 `2,145  2026-12-04`）；**編輯模式不顯示**（照他原話「還沒進入edit狀態的時候」，編輯列＝名稱＋Remove＋把手）。
- **資料源**：新增 `data/latest.json`（約 0.6 KB，`code → {date, close}`，一次 fetch 全部股票）——**不是**前端逐檔抓全量 price.csv（2330 一檔 115 KB，21 檔 >2 MB，手機負擔不起）；內容＝各股 price.csv 末列。
- **同步**：`scripts/update-data.py`（平日台北 13:40／手動 Actions job）21 檔**全部成功**才重寫 latest.json；任一檔失敗 exit 1 不 commit，舊 latest.json 保留（跟 price.csv 永遠同源同步）。首份由 repo 現成 price.csv 生成。
- **顯示值語意**：＝库里最新一個交易日收盤（平日收盤後 30 分鐘更新；週末／假日是最近交易日）。
- **fallback**：latest.json 拿不到、或清單裡有库里沒有的代碼 → 該列只顯示名稱、不報錯（展示用，清單功能不依賴它）。

**檔案**：`data/latest.json`（新）、`scripts/update-data.py`（重寫摘要）、`config.js`（`latest_path`）、`js/watchlist.js`（`loadLatest`＋檢視模式價 span＋`fmtPrice`）、`css/styles.css`（`.wl-last`／`.wl-date`）、`tests/watchlist-dom.test.js`（latest.json 路由；檢視模式＝名稱＋價＋日期、編輯模式無價斷言；`latestOf` helper 讀真 price.csv 末列）。

**測試**：全 **79 條過**。

### 15.21 2026-12-04：清單最新價靠最右＋漲跌色

使用者原話：「**請你把價格和日期放到最右邊，并且帶上顔色，如果相比前一天的收盤價格漲了就顯示紅色，否則顯示綠色。**」＋「**如果一樣價格就顯示黑色**」。

- **位置**：價＋日期從名稱右邊挪到**列最右**（`.wl-last` 帶 `margin-left:auto`，同 Remove 的靠右手法）。
- **顏色**（對**前一交易日**收盤，價與日期同色）：**漲＝紅**（`var(--err)`）、**跌＝綠**（`var(--ok)`）、**平盤＝黑**（預設字色、無 class）——紅漲綠跌照台股慣例，跟個股頁 High／Low 同色。
- **資料**：`data/latest.json` 每筆加 `prev`（price.csv 次末列收盤）；`scripts/update-data.py` 同步生成；只有 1 列的檔沒有 `prev` → 不帶色（實況 21 檔全有）。

**檔案**：`data/latest.json`（加 `prev`）、`scripts/update-data.py`、`js/watchlist.js`（`dir` class：`wl-up`／`wl-down`／平盤無）、`css/styles.css`（`margin-left:auto`＋`.wl-up`／`.wl-down` 色）、`tests/watchlist-dom.test.js`（漲跌 class 照真檔算斷言；新增平盤專測：假資料 `close==prev` → 無色 class）。

**測試**：全 **80 條過**。2026-12-04 他驗過：「可以了」。

### 15.22 2026-12-04：圖表最高／最低點顏色反轉（High 紅、Low 綠）

使用者原話：「**在圖表左上角和裏面的最高最低點的顔色請更正，最高點用紅色，最低用綠色**」。

- 15.13 原裁決是 High 綠／Low 紅；本次**反轉**：圖上**最高點（圓點＋點旁價標籤）＝紅 `#a12626`**、**最低點＝綠 `#1a6b34`**；圖上方文字列同色（`.hi` 紅、`.lo` 綠）。
- 紅＝高／漲，跟 15.21 清單漲紅跌綠、台股慣例一致。
- 位置、標價、跟手／縮放重算行為全部照舊，只換色。

**檔案**：`js/stock.js`（high／low 的 circle＋label `fill` 對調）、`css/styles.css`（`#chart-note .hi`→`var(--err)`、`.lo`→`var(--ok)`）、`tests/stock-page-dom.test.js`（hi／lo 標籤的 fill filter 對調，測題與註解同步）。

**測試**：全 **80 條過**。2026-12-04 他驗過：「可以了」。

### 15.23 2026-12-04：清單最新價也是連結到個股頁

使用者原話：「**我希望點擊my watchlist的名字和股價都可以跳轉到圖表那一頁**」。

- 檢視模式每列的**最新價**（`.wl-last`）從純 span 改成 `<a href="/stock-analysis/stock/?code=...">`（跟名稱同連結）；**日期維持純文字**（他只點名名字與股價）。
- 漲跌色 class（`wl-up`／`wl-down`）與 `margin-left:auto` 靠右照舊；CSS 加 `a.wl-last { color: inherit; text-decoration: none; }` 讓連結外觀跟純文字一樣（名稱那條 `a.stock-name` 同款手法）。
- 編輯模式不顯示價，不受影響。

**檔案**：`js/watchlist.js`（價 span→`a`＋href）、`css/styles.css`（連結外觀）、`tests/watchlist-dom.test.js`（價的 href 斷言）。

**測試**：全 **80 條過**。

**被否決（2026-12-04）**：他驗收回報「**變成按鈕顔色就不對了，全部變成黑色了，我要的是顔色正確，并且點擊my watchlist的整行都可以跳轉，不是把價格變成按鈕而已，并且我要在價格後面添加一個小括號裏面放入漲跌多少，并且在後面繼續顯示漲跌幅度多少趴。**」→ 顏色 bug：`a.wl-last { color: inherit }` 權重 0-2-1 蓋過 `.wl-up`／`.wl-down` 的 0-2-0，價永遠黑。照原話重做＝**15.24**。

### 15.24 2026-12-04：整行跳轉＋價(漲跌額)＋漲跌幅（取代 15.23）

使用者原話見上（15.23 被否決段，逐字）。

- **整行可點**：檢視模式列綁 `click` → `location.href = stockUrl(code)`，列加 `row-link` class（cursor:pointer）；名稱／價／日期全是**純文字**、不做嵌套連結（`a.stock-name` 只留給搜尋結果）；編輯模式不綁（Remove／拖曳把手要照常能用）。
- **顏色修好**：行內不再有任何連結，顏色回到只由 `wl-up`／`wl-down` 決定；CSS 加了警示註解（別再對行內元素設 color，權重高會蓋掉漲跌色）。
- **價後（漲跌額）＋漲跌幅%**：漲跌額＝收盤−前日收盤，小字 `wl-chg` 嵌在價內、帶號兩位小數（平盤 `0.00` 不帶號，例 `(+12.50)`）；漲跌幅＝漲跌額÷前日收盤，`wl-pct` 帶號兩位小數＋`%`（例 `+0.58%`）；沒有 `prev` 就只有價、不帶色。漲跌色 class 價／漲跌額／漲跌幅／日期共用。

**檔案**：`js/watchlist.js`（整行 click 綁定、`fmtSigned`、`wl-chg`／`wl-pct`，名稱與價回純 span）、`css/styles.css`（刪 `a.wl-last`；加 `wl-chg`／`wl-pct`／`li.row-link`）、`tests/watchlist-dom.test.js`（4 子元素、整行點擊跳轉斷言、平盤 `(0.00)`／`0.00%`）。

**測試**：全 **80 條過**。

### 15.25 2026-12-04：清單拿掉每列日期，今日日期顯示在 Find a stock 上面

使用者原話：「**my watchlist 不要顯示日期了，把今日的日期顯示在Find a stock 上面**」。

- 檢視模式每列**不再顯示日期**（`.wl-date` 移除）；每列＝名稱、價(漲跌額)、漲跌幅。
- 工具頁 `Find a stock` 標題**上面**加一行**今日日期**（`#page-date`，**本機時間** `YYYY-MM-DD`，開頁寫一次；15.25 定案是「今日」不是「資料日期」，週末／假日顯示的仍是当天日曆日）。
- `data/latest.json` 的 `date` 欄保留（資料源不變），只是不再逐列顯示。

**檔案**：`stock-analysis/index.html`（`#page-date`）、`js/watchlist.js`（刪 `wl-date` span、開頁寫 `page-date`）、`css/styles.css`（刪 `.wl-date`、加 `.page-date`）、`tests/watchlist-dom.test.js`（列改 3 子元素、`page-date` 專測）。

**測試**：全 **81 條過**。

### 15.26 2026-12-04：日期移到頁面標題下面＋Find a stock 標題合併一行

使用者原話：「**1. 我不是要把時間放在Find a stock這個區域内的上面，是框框外面，在最上面的stock-analysis的下面顯示時間。 2. 把Find a stock 和它的下一行stock code or name整合成一行，用小括號**」。

- `#page-date` 從 Find a stock 卡**裡面**移到**頁面標題 `stock-analysis` 下面、卡框外面**（topbar 之後第一行）；內容照 15.25＝本機今日 `YYYY-MM-DD`。
- `Find a stock` 與下一行 label `Stock code or name` **合併成一行**：`Find a stock (Stock code or name)`，括號段是小字灰（`.h2-sub`）；獨立 `<label>` 移除，input 改帶 `aria-label="Stock code or name"` 保留可及性。

**檔案**：`stock-analysis/index.html`（`#page-date` 搬家、h2 合併、刪 label）、`css/styles.css`（`.page-date` 邊距、`.h2-sub`）、`tests/watchlist-dom.test.js`（標題合併＋無 label 斷言、`page-date` 測題更新）。

**測試**：全 **81 條過**。

### 15.27 2026-12-04：日期與卡的間距收小；email 與 Sign out 垂直居中

使用者原話：「**1. 日期顯示和下方的Find a stock中間的間隔太大了請減少中間的間距。 2. 整個頁面的右上角用戶的郵箱和右邊的Sign out沒有對齊，請讓用戶名的位置垂直位置在sign out 按鈕的中間位置，稍微往下一點**」。

- 日期到卡的間距：原本中間夾著空的 `#msg`（min-height 1.5em＋margin-top 1rem）→ `#page-date` 下邊距改 0、`#page-date + .msg` margin-top .25rem（`#page-date` 只有工具頁有，不會影響首頁／帳號頁）。
- `#auth-user`（email＋Sign out 那排）：`.row` 預設 `align-items: stretch` 讓 email 文字貼著列頂、比按鈕中間高 → 加 `align-items: center`，email 視覺中心＝按鈕中心；首頁與工具頁是同一組元件，一起生效（他點的是工具頁，首頁同步修是合理推論，他要首頁不同可再拆）。

**檔案**：`css/styles.css`（兩條，純 CSS）。

**測試**：全 **81 條過**（CSS 對 node --test 透明，渲染以他瀏覽器驗收為準）。

### 15.28 2026-12-07：價格顯示固定兩位小數

使用者原話：「**你的價格精度有些不對，你都只有精確到一位小數，但是有些股票是精確到2位小數的。**」

- **根因**：`fmtPrice` 用 `maximumFractionDigits: 1`，ETF 如 0050（真實收盤 91.65）被顯示成 `91.7`。存檔層其實是 2 位小數（`scripts/update-data.py` 寫 `%.2f`、`price.csv` 每列如 `2026-12-07,91.65`），是**顯示層**把第 2 位小數吃掉了。
- **修法**：`js/stock.js` 與 `js/watchlist.js` 兩支 `fmtPrice` 都改 `{ minimumFractionDigits: 2, maximumFractionDigits: 2 }`（固定兩位小數，跟存檔精度一致）。影響的顯示點：**個股頁**＝準星讀數、圖上 High/Low 點價、圖上方 High/Low 文字；**清單頁**＝最新價。個股會帶尾零（`2,140.00`）、ETF 顯現真實 2 位（`91.65`）；`latest.json` 的 `prev`（如 0050 的 96.40）不再顯示成 `96.4`。
- **Y 軸格線標籤不改**：那是比例尺不是真實價，維持 `p>=100 ? Math.round(p) : p.toFixed(1)` 慣例。
- **測試鏡像同步**：兩支測試檔各有一份 `fmtPrice`（用它斷言 DOM 輸出）一併改 2 位；平盤專測硬編碼的 `"100"` 改成 `fmtPrice(100)`（＝`100.00`）。

**檔案**：`js/stock.js`、`js/watchlist.js`、`tests/stock-page-dom.test.js`、`tests/watchlist-dom.test.js`。

**測試**：全 **85 條過**。

### 15.29 2026-12-07：加大盤（TAIEX 加權指數，來源 TWSE、近 5 年）

使用者原話：「**有沒有大盤資料**」。選定：大盤用 **TAIEX 加權指數本尊**（非市場 ETF）、來源 **TWSE 證交所**、歷史範圍 **近 5 年**。

- **為何不用 Yahoo**：Yahoo 沒有 TAIEX（`^TWSE` 各參數形式皆 404），台股 ETF 覆蓋也不完整（00001/0054 404、0056/006204 才有）→ 大盤只能走 TWSE。
- **來源端點**：`https://www.twse.com.tw/zh/exchangeReport/MI_INDEX?type=ALL&date=YYYYMMDD`（**逐日**，非區間）。TAIEX 在**第 0 張表**「價格指數」→ 行「發行量加權股價指數」→「收盤指數」。
- **提速關鍵**：完整 `type=ALL` 回應 **5.7MB**（結尾 table[8]「每日收盤行情(全部)」有 42,515 列）→ 拉全檔單筆 23.5s。但 TAIEX 在開頭 → 只 `curl -s … | head -c 100000` 下載前 100KB（SIGPIPE 中斷）＋ regex `發行量加權股價指數","([\d,]+…)` 抽 TAIEX，單筆降到 **~1.2s**。
- **WAF 安全**：TWSE 有波狀節流，高併發／累積量大會全站 428 鎖（memory：全量掃描實測）。本方案 plain UA `curl`（chrome UA 的 TLS 指紋會被擋）、逐日 **1.3s** 延遲、每 150 筆額外冷卻 45s、單日被擋退避 60s 重試 3 次、假日（無 TAIEX 行）→ 跳過。~1300 筆（5 年）遠低於會鎖的量。
- **資料層**：`data/TAIEX_加權指數/price.csv`（`日期,收盤價`，值＝收盤指數；**沒有 dividend.csv**——指數不分紅）。`stock-list.json` 加 `{ "code": "TAIEX", "name": "加權指數" }`（code 用字串 `TAIEX`，非 4 位數）、`latest.json` 加 TAIEX 筆。
- **每日更新**：`update-data.py` 的 TAIEX 分支只回看 **14 天**（upsert、idempotent），個股照舊走 Yahoo 全量重抓。`--taiex-only --taiex-lookback-days N` 供一次性 bootstrap（本次 5 年＝1830 天）。
- **可斷點續抓**：bootstrap 每 50 筆寫檔 checkpoint、已抓日期跳過——中斷重跑不重抓、不全丟。
- **顯示層不改**：個股頁／清單頁通用（照 code 讀 price.csv＋latest.json），TAIEX 照畫折線、標題「TAIEX 加權指數」；無 dividend.csv → 股利區顯示 `No dividend data`（`loadDividends` 的 404 catch 路徑）。

**檔案**：`scripts/update-data.py`（TAIEX 抓取＋upsert＋`--taiex-only`／`--taiex-lookback-days` flags）、`data/stock-list.json`、`data/latest.json`、`data/TAIEX_加權指數/price.csv`、`tests/stock-page-dom.test.js`（NAMES 加 TAIEX＋一筆測試）。

**測試**：全 **86 條過**（加 TAIEX 一筆：標題、預設視窗點數、無股利檔）。

### 15.30 2026-12-08：更新腳本縮水防呆（來源少給一天，不再無聲刪歷史）

起因：2026-12-08 檢查 zfc 發現 **bot 那班更新把 2026-12-07 那列從 36 檔 `price.csv` 蓋掉了**。助手提三條下一步（1 本地快進／2 補 12-07／3 縮水防呆），使用者點「**1 3**」→ 做 1 與 3，**2 掛著未做**。

**事證（全部實測）**

- Actions `Update stock data`（schedule 觸發）`2026-12-07T20:41:25Z` 開跑、`20:43:25Z` success → commit `fe0b2cf「自動更新收盤與股利（台北 2026-12-08）」`＝**台北 12-08 04:41**，比排定 `5 7 * * 1-5`（UTC 07:05＝台北 15:05）**晚 13.5 小時**（GitHub 對靜音 repo 的排程延遲，同 12-04／12-05 那兩班）。
- 逐檔數 `origin/main` 的 38 檔 `price.csv` 最後一列：**36 檔止於 2026-12-04**、2 檔有 12-07（`0050`、`TAIEX`）。`2330` 的 diff 是純刪除 `-2026-12-07,2140.00`、**沒有新增 12-08 列**。
- `data/latest.json` 同步倒退：36 筆 `date=2026-12-04`、2 筆 `date=2026-12-07`（0050、TAIEX）→ 清單頁 36 檔顯示 12-04 的價。
- 12-07 中午手跑存進去的收盤在 git 歷史 `93fdc42` 裡，**沒真的丟**。
- 同日晚間（台北 12-08 09:0x）實查 Yahoo：`2330.TW` 與 `0050.TW` 最後一列都是 `2026-12-07`（2330 = 2140.0、0050 = 91.65，與庫裡原值一致）→ 重跑就補得回來。

**根因**：個股走 Yahoo `period1=0` 全量重抓，抓回什麼就 `open(..., "w")` **整檔覆蓋**（`scripts/update-data.py`）。抓取當下 Yahoo 對那 36 檔只給到 12-04，「少給一天」在覆蓋式寫入下等於**刪一列歷史**；`latest.json` 的 `date`／`prev` 也照抓回的行列算，job 照樣 success、commit 訊息照寫「台北 2026-12-08」→ 外表看是正常更新，倒退看不出來。

**修法（`scripts/update-data.py`）**

- `existing_price_count(pfile)`：數現檔的**資料列數**（不含表頭；無檔／讀不到 → 0＝新檔，不算縮水）。
- 寫入前比列數：`len(price_rows) < old_n` 且未給 `--allow-shrink` → 印「縮水 5→3 列（最新只到 …）」、**該檔不寫入**、計入 `failures`、`continue`。
- `failures` 非空 → 腳本照既有行為 `exit 1`，workflow 的 `git diff --quiet -- data/` 那關就不會 commit。
- 手動出口：`--allow-shrink`（列數變少也照覆蓋）。
- **TAIEX 不加防呆**：它走 TWSE 逐日 **upsert**（讀現檔 → merge → 寫回），結構上列數只增不減。

**副作用**

1. 縮水的檔**保留舊資料**（不會被來源的臨時缺日蓋掉），但該檔這輪也不更新。
2. `failures` 非空 → **整批不 commit**，同輪其他檔抓到的新資料這輪一起不入庫（下一班排程自動補）。
3. `latest.json` 在 `failures` 非空時完全不重寫（既有 fail-fast）→ 不會寫進半套摘要。
4. 來源**合法**變少（例：手動砍過幾列、Yahoo 真的重算歷史）時，那檔會每輪都拒絕更新，要手動 `--allow-shrink` 覆蓋一次。
5. 順帶收掉一個既有崩潰：`price_rows` 為空（來源回 0 列）時 `price_rows[-1]` 會擲 `IndexError`（無保護）→ 現在走縮水分支，乾淨 `exit 1`。

**檔案**：`scripts/update-data.py`（`existing_price_count()`＋寫入前比對＋`--allow-shrink`）、`SPEC.md`。

**測試**：JS 那 **86 條照過**（顯示層未動）。縮水防呆以 `importlib` 載入模組＋假 `fetch_price`／`fetch_dividend` 在 `/tmp` 合成 repo（清單 1 檔、現檔 5 列）驗五個 case，全過：縮水 5→3 預設 → `exit 1`、現檔維持 5 列、不寫 `latest.json`；縮水 5→3 ＋ `--allow-shrink` → `exit 0`、寫成 3 列；來源回空 `[]` → `exit 1`、現檔 5 列；正常 5→6 → `exit 0`、6 列；不縮水 5→5 → `exit 0`、5 列。

**掛著**：#2（補回 12-07）未做——現在跑 `python3 scripts/update-data.py`＋push，或 Actions 頁 Run workflow 都補得回來；今天台北 15:05 那班（12-08 07:05 UTC）會把 12-08 收盤一起帶進來。

### 15.31 2026-12-08：個股頁圖上方那列加最新收盤＋漲跌（排在 High／Low 前面）

使用者原話：「**我要在個股點進去后，price history下面不止有最高和最低價，前面再加上my watchlist顯示的最新收盤價和前一天漲跌幅度，顔色根據漲跌來**」

**三點裁決（助手提問、使用者選）**

1. **顯示項目＝三件組**（收盤價＋（漲跌額）＋漲跌幅%），跟清單頁每列右側那組（15.24）完全一致，不是只顯示收盤＋%。
2. **不加標籤**——直接數字，跟 High／Low 用 ` · ` 隔開（不寫 `Latest`／`Last`）。
3. **縮放連動＝新那兩項固定為全域最新**：收盤與漲跌取 `data/latest.json`，**不隨縮放視窗變**；High／Low 照舊隨視窗重算。他接受「同一行有兩種基準」這個含義。

**形狀**（`#chart-note`，「Price history」標題正下方那行）：

```
High 2,585.00 (2026-10-06) · Low 2,000.00 (2026-11-20)          ← 15.13／15.22 舊況
2,140.00 (-120.00) -5.31% · High 2,585.00 (2026-10-06) · Low 2,000.00 (2026-11-20)   ← 15.31
```

- **資料源**：`data/latest.json`（跟清單頁 15.20／15.21 **同一支**，`{code: {date, close, prev}}`）→ 個股頁與清單頁的數字必然一致。個股頁因此**多一支 fetch**（原有 `stock-list.json`＋`price.csv`＋`dividend.csv` → 四支）；新增的這支 **2,766 B**，對照同頁 `2330` 的 `price.csv` 117,651 B ＝ 2.4%。`stock.js` 沒有載 `config.js`，路徑寫字串 `"/data/latest.json"`（與 `config.js` 的 `latest_path` 同值）。
- **格式與色**：`fmtPrice`（千分位、固定兩位）＋`fmtSigned`（漲＝＋、跌＝－、平盤不帶號）與 `js/watchlist.js` **同式**；漲＝紅 `var(--err)`、跌＝綠 `var(--ok)`、平盤＝預設色，同清單頁 15.21。CSS 新增 `#chart-note .last`（粗體）／`.last.up`／`.last.down`／`.chg`（漲跌額小一號）；顏色只走 `.up`／`.down`，不對 `.last` 內元素設 color（15.23 的權重教訓）。
- **缺資料的三條路徑**（照清單頁慣例，不報錯）：`latest.json` 沒這檔 → 那行照舊只有 High／Low；有這檔但沒 `prev` → 只有收盤價、不帶色（同 15.24 的 `hasPrev` 路徑）；`latest.json` 讀到 404 → 同上，圖與股利區不受影響。
- **大盤頁適用**：`latest.json` 有 `TAIEX` 筆 → `?code=TAIEX` 那頁同一行照顯示（測過）。

**實作要點**（`js/stock.js`）

- `renderChart()` 裡原本直接寫 `chartNote.innerHTML` 的段落抽成 **`renderNote()`**：renderChart 只把視窗極值存進 `lastHi`／`lastLo` 再呼叫它 → 三段（最新收盤、High、Low）在一處組字串，縮放重畫自動帶上前綴。
- `loadLatest(code)` 抓完**只重組這行文字、不重畫圖**：重畫會移除 `currentSvg`，連帶把 15.19「開頁準星默認指最新收盤點」清掉。兩支 fetch 誰先到都安全——`latest` 先到時 `renderNote()` 因 `lastHi` 還空而寫空字串，等 `renderChart()` 補上。

**副作用**

1. 這行有兩種基準：左邊永远是 `latest.json` 的最新交易日，右邊 High／Low 是**你目前視窗**的極值 → 縮放到歷史區間時，左邊仍是今天的價（他選的形狀）。
2. 數字跟清單頁同源，`latest.json` 倒退（見 15.30）時兩邊會一起顯示舊價。
3. 多一支 2.7 KB 的 fetch（同站同檔，清單頁已抓過、瀏覽器有快取）。
4. 圖、準星、股利區沒動。

**檔案**：`js/stock.js`（`loadLatest()`／`renderNote()`／`fmtSigned()`／`lastHi`·`lastLo`·`latestEntry`）、`css/styles.css`（`#chart-note .last*`）、`tests/stock-page-dom.test.js`（假 DOM 的 fetch 加 `latest.json` 分支＋`o.latest` 注入；`LATEST`／`latestSeg()`／`noteExpect()` 三個測試工具）、`SPEC.md`。

**測試**：全 **94 條過**（原 86＋新 8 條 15.31：三件組文字與排序、漲→紅、平盤→不帶號不帶色、無 `prev`→只有價、库里無此檔、`latest.json` 404、縮放後前綴不變且 High／Low 照新視窗重算、TAIEX 頁）。關鍵斷言都照 `data/latest.json` 現檔算預期（不寫死數字）→ 每日更新後方向改變也不會假紅燈。渲染由使用者瀏覽器定案。

### 15.32 2026-12-08：TAIEX 補歷史到來源下限 2009-01-05；TWSE 第四種回應「來源拒答」不再被當假日

使用者原話（順序）：「**加權指數 這一欄可以找到的資料最早到什麽時候**」→「**補**」→「**重跑 不能漏掉**」→「**請你盡量快 不要拖**」→「**跑完了就 commit push**」

**來源下限**：TWSE `MI_INDEX?type=ALL` 有 TAIEX 的最早日期是 **2009-01-05**（逐日探過：2009-01-02 回「很抱歉，沒有符合條件的資料!」＝元旦休市；2007～2008 回有效 JSON 但「價格指數」表是空的）。`data/TAIEX_加權指數/price.csv` **1,214 列（2021-12-03 起）→ 4,382 列（2009-01-05..2026-12-08）**，85,515 B。

**指數行的名字有兩種**（同一節第二個坑）：多數日子那行叫 **`發行量加權股價指數`**，少數日子叫短名 **`加權股價指數`**（實測 **2019-04-29**：該日是交易日、表裡有 `加權股價指數 10,939.06`，長名 regex 找不到 → 被當假日）。regex 改 `(?:發行量)?加權股價指數","([\d,]+\.?\d*)` 兩者都認。

**四種回應，只有前兩種是答案**（`taiex_close_for_date()` 的分類，這是本節的重點）：

| 回應 | 舊版行爲 | 正解 |
|---|---|---|
| 有「發行量加權股價指數」行 | 收盤價 | ✔ |
| 有效 JSON＋`"stat":"很抱歉，沒有符合條件的資料!"` | 假日 → None | ✔ 休市，合法留白 |
| **有效 JSON＋`"stat":"每日1:30PM到1:45PM為網站尖峰時間，查詢全部資料功能暫停使用!"`** | **假日 → None** | **`type=ALL` 暫被關掉，不是休市 → 退避重試** |
| 非 JSON（WAF 擋） | 退避重試 | ✔ |

第三種是這輪挖出來的：回應開頭是 `{`、結尾沒有指數行，舊版一句 `startswith("{") → None` 就把它當假日，**不重試、不印字** → **無聲漏日**。殘留缺日驗收裡 **297 日中過 106 次**（105 OTHER＋1 EMPTY），時段不只 13:30–13:45 台北，是負載相關的拒答。修法：只有「有指數行」與「沒有符合條件的資料」才算答案，其餘一律退避重試；超限 → `ERR` → 該檔失敗 → 整批 exit 1 不 commit（同 15.30 的 fail-closed 精神）。**每日 15:05 那班也照這判据**：以前在尖峰時段跑會無聲少一天。

**加速（使用者要「盡量快」）**：串行版每請求 0.7–4.5s 再加腳本內 1.3s 固定間隔 ≈ 15 日/分 → 改 **3 併發**（TWSE WAF 併發上限 ≤3）＋全域 0.25s 啟動節流＝**61–74 日/分**；2,319 個缺日探完 **38.4 分**、被擋重試 15 次全在第 1 次就過。`CONFIG["twse_retries"]` **3 → 8**（第一輪串行在 2013-08-01 連 4 次被擋 → `raise` → 整輪 abort、exit 1）。

**「不漏」驗收（使用者的結果約束）**：把 2009-01-05 起所有「缺的 weekday」逐日直打 TWSE 分類 → 第一輪 297 個殘留缺日裡 **STAT 293（回「沒有符合條件的資料!」＝證明休市）**、**HAS 2 個真的漏抓**：**2026-12-08**（那班沒跑的 bot 缺的今天收盤 38,976.81）與 **2019-04-29**（短名指數行，見上）、UNVERIFIED 3（連續拒答 → 再探：2020-01-22／23 用不帶 `type=ALL` 的同報告回「沒有符合條件的資料!」＝休市證明；2019-04-29 稍後拒答解除、證實是交易日已補）。

**收斂輪（名字彈性 regex，295 個殘留缺日，13.0 分）**：**HAS 0**、STAT 292，UNVERIFIED 3（2016-01-01、2016-02-08、2016-02-09——每輪換一組、是暫時拒答，不是同一批卡住）→ 逐日直打全部回「沒有符合條件的資料!」＝休市證明。**結論：295 個缺日全數是休市，沒有漏抓。**連假留白是合法的：春節一段 7～8 個 weekday、和平紀念日 2 個。缺口對顯示層的含義：折線圖 X 軸是時間軸，連假那幾天是**直線連過去**，不是資料。

**副作用**

1. `data/latest.json` 的 `TAIEX` 筆跟進 **2026-12-08**（`{date, close 38976.81, prev 38886.28}`）；個股那 37 筆仍停在 12-07——今天台北 15:05 那班 bot 沒跑（`origin/main` 無新 commit），與 15.30 記的排程延遲/跳過一致。
2. 大盤頁 `price.csv` 從 24 KB 變 **85 KB**（Pages 不壓縮 CSV），Reset zoom 是 17 年；默認視窗仍是最新 90 天（15.12）→ 開頁成本沒變。
3. 只動 TAIEX 那條分支與它的判据，個股那 37 檔的 Yahoo 路徑與 15.30 縮水防呆沒動。
4. 補歷史用的一次性驅動在 `/tmp`（`taiex-parallel.py` 併發補齊、`taiex-verify.py`／`taiex-fill2.py` 驗收），不進 repo；repo 裡只有 `--taiex-only` / `--taiex-lookback-days` 那兩個既有 flag 在用。

**檔案**：`scripts/update-data.py`（`taiex_close_for_date()` 分類＋`twse_retries` 8）、`data/TAIEX_加權指數/price.csv`、`data/latest.json`、`SPEC.md`。

**測試**：補資料前後都跑 `node --test "tests/*.js"` → **94 條全過**（測試是資料驅動、不寫死數字，TAIEX 加 3,166 列不影響斷言）。渲染由使用者瀏覽器定案。

### 15.33 2026-12-08：準星價讀數比價欄寬時右推回框內（大盤五位數被裁掉萬位）

使用者回報：「**price history 的圖表 滑鼠指著某個點位時，左邊顯示的黃底黑字當有5位數+2位小數的時候，看不到萬位數字了，顯示問題**」

**根因**（`js/stock.js` 的 `drawHover()`）：收盤價讀數是 `text-anchor="end"`、右緣钉在 `PAD.l - 6 = 46`，文字**往左**長；`PAD.l = 52` → `38,976.81`（9 字元）左緣落在 viewBox **負座標**，被 svg 左緣裁掉，最左那位（萬位）看不見。個股四位數（`2,145.00`）剛好擦邊，所以這事只在**大盤那頁**明顯——是 15.32 補長歷史後才暴露的既有缺陷，不是新程式碼壞掉。

**修法**：`labelBg()` 量完 `getBBox()` 後，若左緣 `< READOUT_MIN_X`（＝2）就把文字 `x` 右推到 `2 + 文字寬`，黃底照**右推後**的位置量。實測由 `getBBox` 保證，與字體實際渲染寬度無關。

**副作用**：讀數变寬時會**蓋進圖區左側幾 px**（橫虛線從 `PAD.l` 起、黃底壓過去一小段），這是 15.11「黃底蓋住同格舊軸標籤」的既有行爲，不是新行爲；`PAD`、折線、Y 軸刻度位置全沒動（只動讀數那兩串字）。日期讀數原本已有 ±32px 的靠邊收斂，這次同一條左緣檢查對它一起生效。

**檔案**：`js/stock.js`（`READOUT_MIN_X`、`labelBg()` 的右推）、`tests/stock-page-dom.test.js`（假 `getBBox` 的 `x` 改成照 `text-anchor` 推，`end`→`x-寬`、`middle`→`x-寬/2`；新增 `readoutX()` 與 1 條大盤五位數測試）、`SPEC.md`。

**測試**：全 **95 條過**（原 94＋新 1 條：大盤頁準星價讀數左緣 ≥2px、`x` 照右推算式、黃底照新位置）。渲染由使用者瀏覽器定案。


