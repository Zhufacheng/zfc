這個獨立 Worker 於週一至週五台北時間 16:00 呼叫 GitHub Actions。16:30、17:00 會檢查 main 的 `data/quote-sessions.json`。當日尚未發布或檢查失敗時，再交給 Actions 核對並補跑。GitHub 自帶的排程仍保留。

首次部署時，登入要使用的 Cloudflare 帳號。在本目錄執行 `npx wrangler deploy`，再以 `npx wrangler secret put GITHUB_DISPATCH_TOKEN` 輸入只授權 Zhufacheng/zfc、具有 Actions 寫入權限的 GitHub fine-grained token。金鑰只存放在 Cloudflare Worker secret。部署後可在該 Worker 的 Cron Events 與 GitHub Actions 的 workflow_dispatch 紀錄比對時間。
