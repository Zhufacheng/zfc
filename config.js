// config.js —— 前端設定（零安裝：純靜態檔，Cloudflare Pages 直接服務）
//
// 這裡的 key 是 Supabase 的**公開 key**（前綴 sb_publishable_），它會出現在前端原始碼裡、
// 也會進 git，這是設計而非外洩：安全靠 Postgres 的 RLS，不靠藏这把 key（SPEC 10.2）。
// 秘密 key（sb_secret_ / service_role）不在這裡：它用来打 admin 端點（列用戶、刪用戶），
// 那些動作目前都在 dashboard 做，前端拿不到它。
//
// 要換專案／換環境：建一個同格式的 config.local.js（已寫進 .gitignore），
// 它在 config.js 之後載入，會覆寫下面的值。
window.STOCK_CONFIG = {
  // 專案代碼是 `dkhgksmcpvvxhelerkbo`（SPEC 10.5）
  supabase_url: "https://dkhgksmcpvvxhelerkbo.supabase.co",
  supabase_public_key: "sb_publishable_kidthFjgE6Xf1Oxv0CbPmQ_qqbB6Usd",

  min_password_length: 6, // 實測值：太短回 422 weak_password（SPEC 10.6.1）

  session_storage_key: "stock.session.v1",
  // access token 實測生命期 3600 秒（SPEC 10.6.2）；提前這個秒數就視為過期、先刷新
  refresh_skew_seconds: 60,

  // 工具頁搜尋清單（SPEC 15）：库里已有個股的 代碼→中文名。
  // 新增個股資料夾的同一個 commit 要在这里加一行（Pages 沒有 build 步驟，手動維護）
  stock_list_path: "/data/stock-list.json",

  // 清單頁最新價摘要（SPEC 15.20）：code → {date, close}，
  // 由 scripts/update-data.py 每次更新時從各 price.csv 末列重寫
  latest_path: "/data/latest.json"
};
