# zfc 台股分析

給長期投資人使用的台股工具，可以查上市、上櫃、興櫃股票與 ETF 的歷史價格和股利，也能查台灣加權指數（TAIEX），並把常看的股票加入個人關注清單。

[開啟台股分析](https://zhufacheng.com/stock-analysis/)

## 怎麼用

- 輸入股票代碼或名稱，搜尋已收錄的股票。
- 點進個股查看最新收盤、可縮放的歷史股價圖和股利紀錄。
- 登入後可新增、移除及排序關注清單，並查看清單中各檔股票的最新收盤與漲跌。

## 資料更新

GitHub Actions 在週一至週五台北時間 15:30 排程更新收盤與股利。程式會檢查上市、上櫃、興櫃及加權指數的官方日報，整批發布並回補最近 14 天內漏跑的交易日。可在 [Update stock data](https://github.com/Zhufacheng/zfc/actions/workflows/update-data.yml) 查看結果或手動執行。

## 本機開發

在專案根目錄執行 `python3 -m http.server 8000`，再開啟 `http://localhost:8000/stock-analysis/`。測試指令為 `node --test tests/*.test.js`。

資料來源、帳號設定與實作細節見 [專案規格](SPEC.md)。
