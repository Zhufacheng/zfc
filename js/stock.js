/* js/stock.js —— 個股詳情頁（SPEC 15.6 第一版＋15.7 歷史股價圖）
   靜態頁：讀 URL 的 ?code=，中文名查 /data/stock-list.json，
   歷史收盤讀 /data/<code>_<name>/price.csv（欄位：日期,收盤價）。
   圖表是手繪 SVG：零依賴、零 build（Pages build command 是空的，
   引圖表庫要嘛加 build 要嘛掛 CDN，兩條都離開現況慣例）。
   使用者看到的字串全英文（SPEC 12），註解維持中文。
   資料層已知事實（先照實畫）：price.csv 末列是抓取當下的盤中報價不是收盤；
   收盤欄未調整 vs 調整後掛未決 → 未調整時 2330 會看到 45 個除息跳水點。 */
(function () {
  "use strict";

  const code = (new URLSearchParams(location.search).get("code") || "").trim();
  const title = document.getElementById("stock-title");
  const note = document.getElementById("stock-note");
  const chartEl = document.getElementById("chart");
  const chartNote = document.getElementById("chart-note");

  function unknown() {
    title.textContent = code || "Stock";
    note.textContent = code ? "This stock is not in the database yet." : "No stock selected.";
    chartNote.textContent = "No price data.";
  }

  if (!code) { unknown(); return; }

  fetch("/data/stock-list.json").then(function (res) { return res.text(); })
    .then(function (text) {
      let stocks = [];
      try { stocks = JSON.parse(text) || []; } catch (e) { stocks = []; }
      const s = stocks.filter(function (x) { return x.code === code; })[0];
      if (!s) { unknown(); return; }
      title.textContent = s.code + " " + s.name;
      document.title = s.code + " " + s.name;
      note.textContent = "";
      loadPrice(s.code, s.name);
    })
    .catch(function () { unknown(); });

  function loadPrice(c, n) {
    const path = encodeURI("/data/" + c + "_" + n + "/price.csv");
    fetch(path).then(function (res) {
      if (res.status < 200 || res.status >= 300) throw new Error("http " + res.status);
      return res.text();
    })
      .then(function (text) {
        const pts = parseCsv(text);
        if (pts.length < 2) { chartNote.textContent = "No price data."; return; }
        renderChart(pts);
      })
      .catch(function () { chartNote.textContent = "No price data."; });
  }

  // price.csv 首列是表頭；日期,收盤價；壞列跳過
  function parseCsv(text) {
    const lines = text.trim().split("\n");
    const out = [];
    for (let i = 1; i < lines.length; i++) {
      const col = lines[i].split(",");
      const t = Date.parse(col[0]);
      const p = Number(col[1]);
      if (!isFinite(t) || !isFinite(p)) continue;
      out.push({ t: t, p: p });
    }
    return out;
  }

  // 手繪 SVG 折線：X＝時間（休市日自然留白）、Y＝收盤價（TWD）
  function renderChart(pts) {
    chartNote.textContent = "";
    const NS = "http://www.w3.org/2000/svg";
    const W = 720, H = 320;
    const pad = { t: 14, r: 12, b: 26, l: 52 };
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Price history chart");

    const x0 = pts[0].t, x1 = pts[pts.length - 1].t;
    let pmin = Infinity, pmax = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].p < pmin) pmin = pts[i].p;
      if (pts[i].p > pmax) pmax = pts[i].p;
    }
    const span = (pmax - pmin) || 1;
    pmin -= span * 0.05;
    pmax += span * 0.05;
    const X = function (t) { return pad.l + (t - x0) / ((x1 - x0) || 1) * (W - pad.l - pad.r); };
    const Y = function (p) { return H - pad.b - (p - pmin) / (pmax - pmin) * (H - pad.t - pad.b); };
    const make = function (tag, attrs) {
      const e = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { e.setAttribute(k, String(attrs[k])); });
      return e;
    };
    const label = function (x, y, txt, anchor) {
      const t = make("text", { x: x, y: y, "font-size": 11, fill: "#666", "text-anchor": anchor || "middle" });
      t.textContent = String(txt);
      return t;
    };

    // Y 軸：四條水平格線
    for (let i = 0; i < 4; i++) {
      const p = pmin + (pmax - pmin) * i / 3;
      const y = Y(p);
      svg.appendChild(make("line", { x1: pad.l, y1: y, x2: W - pad.r, y2: y, stroke: "#e5e5e5" }));
      svg.appendChild(label(pad.l - 6, y + 4, p >= 100 ? Math.round(p) : p.toFixed(1), "end"));
    }
    // X 軸：每 5 年一個標記
    const year0 = new Date(x0).getUTCFullYear(), year1 = new Date(x1).getUTCFullYear();
    for (let y = year0; y <= year1; y++) {
      if (y % 5 !== 0) continue;
      const ts = Date.UTC(y, 0, 1);
      if (ts < x0 || ts > x1) continue;
      const x = X(ts);
      svg.appendChild(make("line", { x1: x, y1: H - pad.b, x2: x, y2: H - pad.b + 4, stroke: "#999" }));
      svg.appendChild(label(x, H - pad.b + 16, y));
    }
    // 資料折線
    let points = "";
    for (let i = 0; i < pts.length; i++) {
      points += X(pts[i].t).toFixed(1) + "," + Y(pts[i].p).toFixed(1) + " ";
    }
    svg.appendChild(make("polyline", { points: points, fill: "none", stroke: "#1c1c1c", "stroke-width": 1.2 }));
    chartEl.appendChild(svg);
  }
})();
