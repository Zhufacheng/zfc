/* js/stock.js —— 個股詳情頁第一版（SPEC 15.6）：代碼＋中文名＋返回鈕。
   靜態頁：讀 URL 的 ?code=，中文名查 /data/stock-list.json。
   沒有登入列（內容目前是公開資料）；往後在這一頁加 U1／U2 的內容。
   使用者看到的字串全英文（SPEC 12），註解維持中文。 */
(function () {
  "use strict";

  const code = (new URLSearchParams(location.search).get("code") || "").trim();
  const title = document.getElementById("stock-title");
  const note = document.getElementById("stock-note");

  function unknown() {
    title.textContent = code || "Stock";
    note.textContent = code ? "This stock is not in the database yet." : "No stock selected.";
  }

  if (!code) { unknown(); return; }

  fetch("/data/stock-list.json").then(function (res) { return res.text(); })
    .then(function (text) {
      let stocks = [];
      try { stocks = JSON.parse(text) || []; } catch (e) { stocks = []; }
      const s = stocks.filter(function (x) { return x.code === code; })[0];
      if (s) {
        title.textContent = s.code + " " + s.name;
        document.title = s.code + " " + s.name;
      } else {
        unknown();
      }
    })
    .catch(function () { unknown(); });
})();
