/* js/stock.js —— 個股詳情頁（SPEC 15.6 第一版＋15.7 歷史股價圖＋15.8 自由縮放
   ＋15.9 準星與高低點＋15.10 十字準星讀數改到軸欄、極值點旁標價
   ＋15.11 準星讀數加黃底蓋住舊軸標籤＋15.12 開頁預設最新 3 個月
   ＋15.13 圖上方 High 綠字／Low 紅字＋15.14 圖下方股利清單（最新在上）
   ＋15.15 股利默認只露 7 筆、Show all 展開全部
   ＋15.16 同一顆鈕變開關：展開後 Show less，再點收回 7 筆
   ＋15.19 開頁準星默認指著最新收盤點（之後照舊：跟手、離開收起）
   ＋15.31 圖上方那列最前面加最新收盤＋漲跌額＋漲跌幅%（全域最新、不隨縮放，漲紅跌綠）
   靜態頁：讀 URL 的 ?code=，中文名查 /data/stock-list.json，
   歷史收盤讀 /data/<code>_<name>/price.csv（欄位：日期,收盤價）。
   圖表是手繪 SVG：零依賴、零 build（Pages build command 是空的，
   引圖表庫要嘛加 build 要嘛掛 CDN，兩條都離開現況慣例）。
   縮放（15.8）：wheel 以游標為錨點縮放、拖曳平移、雙擊／Reset zoom 復原；
   手機兩指縮放＋單指平移（#chart 的 touch-action:none → 在圖上單指是平移不是捲頁）。
   準星（15.9＋15.10）：滑鼠指過去 → 直虛線＋橫虛線十字＋該日圓點；
   收盤價讀數在橫線左端（跟 Y 軸價欄同一格）、日期讀數在直線下方（跟 X 軸日期欄同一格）。
   縮放範圍內最高／最低：綠點／紅點標在圖上（點旁標價），圖上方一列文字列日期與價。
   使用者看到的字串全英文（SPEC 12），註解維持中文。
   資料層已知事實（先照實畫）：price.csv 末列是抓取當下的盤中報價不是收盤；
   收盤欄未調整 vs 調整後掛未決 → 未調整時 2330 會看到 45 個除息跳水點。 */
(function () {
  "use strict";

  const market = globalThis.marketData;
  if (market && !market.chart) return;
  const code = market ? market.code : (new URLSearchParams(location.search).get("code") || "").trim();
  const title = document.getElementById("stock-title");
  const note = document.getElementById("stock-note");
  const chartEl = document.getElementById("chart");
  const chartNote = document.getElementById("chart-note");
  const resetBtn = document.getElementById("zoom-reset");
  const divEl = document.getElementById("dividends");
  const divNote = document.getElementById("dividend-note");
  const divExpand = document.getElementById("dividends-expand");
  const DIV_FIRST = 7; // 默認只露 7 筆，其餘收進 .d-more（15.15）

  // 圖形幾何（viewBox 座標）與縮放下限
  let W = 720, H = 320;
  const ranges = document.getElementById("ranges");
  let selectedDays = 90;
  const PAD = { t: 14, r: 12, b: 26, l: 52 };
  const READOUT_MIN_X = 2; // 讀數左緣離 viewBox 左緣的最小距離（見 labelBg 的右推）
  const DAY = 86400000;
  const MIN_SPAN = 7 * DAY; // 最小縮放視窗＝7 天
  const INIT_SPAN = 90 * DAY; // 開頁預設視窗＝最新 3 個月（SPEC 15.12）
  const NS = "http://www.w3.org/2000/svg";

  let pts = [];        // 全部資料 [{t, p}]
  let full = null;     // {a, b} 全範圍
  let view = null;     // {a, b} 目前可見範圍
  let viewScale = null; // 最近一次 renderChart 的座標換算 {x0, x1, pmin, pmax}
  let currentSvg = null;
  let hoverG = null;   // 準星（十字虛線＋圓點＋價／日期讀數）
  let latestEntry = null; // 15.31：data/latest.json 裡這一檔的 {date, close, prev}（全域最新，不隨縮放）
  let lastHi = null;      // 最近一次 renderChart 算出的視窗內最高點（15.31 renderNote 重組用）
  let lastLo = null;

  function unknown() {
    if (!title) { chartNote.textContent = "No price data."; return; }
    title.textContent = code || "Stock";
    note.textContent = code ? "This stock is not in the database yet." : "No stock selected.";
    chartNote.textContent = "No price data.";
    divNote.textContent = "No dividend data.";
  }

  if (!code) { unknown(); return; }

  const directory = market?.stocks || fetch("/data/stock-list.json").then(res => res.text()).then(JSON.parse);
  directory.then(function (stocks) {
      const s = stocks.filter(function (x) { return x.code === code; })[0];
      if (!s) { unknown(); return; }
      if (title) {
        title.textContent = s.code + " " + s.name;
        document.title = s.code + " " + s.name;
        note.textContent = "";
      }
      loadPrice(s.code, s.name);
      if (divEl && s.kind !== "index") loadDividends(s.code, s.name);
      loadLatest(s.code);
    })
    .catch(function () { unknown(); });

  function loadPrice(c, n) {
    const path = encodeURI("/data/" + c + "_" + n + "/price.csv");
    fetch(path).then(function (res) {
      if (res.status < 200 || res.status >= 300) throw new Error("http " + res.status);
      return res.text();
    })
      .then(function (text) {
        pts = parseCsv(text);
        if (pts.length < 2) { renderNote(); return; }
        full = { a: pts[0].t, b: pts[pts.length - 1].t };
        // 開頁預設＝最新 3 個月；整段資料不足 3 個月就整段顯示
        view = { a: Math.max(full.a, full.b - INIT_SPAN), b: full.b };
        bindChartEvents();
        if (ranges) {
          for (const [label, days] of [["1M",30],["3M",90],["6M",180],["1Y",365],["5Y",1826],["All",0]]) {
            const button = document.createElement("button");
            button.textContent = label;
            button.dataset.days = days;
            button.onclick = () => setView(days ? full.b-days*DAY : full.a, full.b, days);
            ranges.append(button);
          }
          new ResizeObserver(() => {
            const width = chartEl.clientWidth;
            if (width && W !== width) {
              W = width;
              H = Math.max(216, Math.min(320, Math.round(W * .285)));
              renderChart();
            }
          }).observe(chartEl);
        }
        renderChart();
        // 儀表板已顯示最新價與末端圓點，滑鼠移入時再顯示準星。
        if (!ranges) drawHover(nearest(view.b));
      })
      .catch(function () { chartNote.textContent = "No price data."; });
  }

  // 股利（15.14）：dividend.csv 一列＝一次除息事件（日期＝除息日）；
  // 現金／股票股利任一欄空＝該次沒配那一種（合法值），只顯示有配的那幾種
  function fmtDiv(p) { return p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  function loadDividends(c, n) {
    const path = encodeURI("/data/" + c + "_" + n + "/dividend.csv");
    fetch(path).then(function (res) {
      if (res.status < 200 || res.status >= 300) throw new Error("http " + res.status);
      return res.text();
    })
      .then(function (text) {
        const rows = [];
        const lines = text.trim().split("\n");
        for (let i = 1; i < lines.length; i++) {
          const col = lines[i].split(",");
          const t = Date.parse(col[0]);
          if (!isFinite(t)) continue;
          rows.push({ t: t, cash: Number(col[1]), stock: Number(col[2]) });
        }
        rows.sort(function (a, b) { return b.t - a.t; }); // 最新在上
        if (!rows.length) { divNote.textContent = "No dividend data."; return; }
        rows.forEach(function (r, i) {
          const li = document.createElement("li");
          // 第 8 筆起收起來，等 Show all（15.15）
          if (i >= DIV_FIRST) li.className = "d-more";
          const d = document.createElement("span");
          d.className = "d-date";
          d.textContent = isoDate(r.t);
          li.appendChild(d);
          if (r.cash > 0) {
            const cc = document.createElement("span");
            cc.className = "d-cash";
            cc.textContent = "Cash " + fmtDiv(r.cash);
            li.appendChild(cc);
          }
          if (r.stock > 0) {
            const ss = document.createElement("span");
            ss.className = "d-stock";
            ss.textContent = "Stock " + fmtDiv(r.stock);
            li.appendChild(ss);
          }
          divEl.appendChild(li);
        });
        // 超過 7 筆才出鈕；初態字樣跟 HTML 靜態的 "Show all" 一致（15.16 起它變開關）
        if (rows.length > DIV_FIRST) { divExpand.hidden = false; divExpand.textContent = "Show all"; }
      })
      .catch(function () { divNote.textContent = "No dividend data."; });
  }

  // 15.31：最新收盤與漲跌（data/latest.json，與清單頁 15.20／15.21 同一支來源、同一套格式）
  // 固定為**全域最新**，不隨縮放視窗變（High/Low 照舊隨視窗重算）→ 只重組這行文字，不重畫圖，
  // 免得重畫把 15.19 開頁就畫好的準星弄掉。
  function loadLatest(c) {
    const quotes = market?.latest || fetch("/data/latest.json").then(res => res.text()).then(JSON.parse);
    quotes.then(function (all) {
        const l = all[c];
        if (!l || typeof l.close !== "number") return; // 库里沒這筆 → 這行只有 High/Low
        latestEntry = l;
        renderNote();
      })
      .catch(function () {});
  }

  // Show all／Show less：股利清單的開關（15.15 只展開；15.16 加收回）
  let divOpen = false;
  function setDivExpanded(open) {
    divOpen = open;
    for (let i = 0; i < divEl.children.length; i++) {
      divEl.children[i].className = (open || i < DIV_FIRST) ? "" : "d-more";
    }
    divExpand.hidden = false; // 收放都是這顆鈕的事，出現後不收回
    divExpand.textContent = open ? "Show less" : "Show all";
  }
  divExpand?.addEventListener("click", function () { setDivExpanded(!divOpen); });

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

  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function isoDate(t) {
    const d = new Date(t);
    return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate());
  }
  // 15.26：固定兩位小數（個股尾零、ETF 如 0050 的 91.65 才顯現；跟 price.csv 存檔精度一致）
  function fmtPrice(p) { return p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  // 15.31：漲跌額／漲跌幅的帶號格式（漲＝＋、跌＝－、平盤不帶號），與清單頁 js/watchlist.js 同式
  function fmtSigned(v, suffix) {
    return (v > 0 ? "+" : v < 0 ? "-" : "") + Math.abs(v).toFixed(2) + (suffix || "");
  }

  // 找時間上最接近的一個點（pts 依 t 排序，二分）
  function nearest(t) {
    if (t <= pts[0].t) return pts[0];
    if (t >= pts[pts.length - 1].t) return pts[pts.length - 1];
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].t < t) lo = mid; else hi = mid;
    }
    return (t - pts[lo].t <= pts[hi].t - t) ? pts[lo] : pts[hi];
  }

  // 重畫：X＝view 時間範圍、Y＝可見點位的 min/max（照實縮放）
  function renderChart() {
    if (currentSvg) { chartEl.removeChild(currentSvg); currentSvg = null; }
    if (ranges) {
      for (const btn of ranges.children) btn.setAttribute("aria-pressed", String(Number(btn.dataset.days) === selectedDays));
    }
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Price history chart");
    currentSvg = svg;

    // 兩端多留一天讓折線接到邊緣，再將線與填色裁切於繪圖區內。
    const vis = [];
    for (let i = 0; i < pts.length; i++) {
      const t = pts[i].t;
      if (t >= view.a - DAY && t <= view.b + DAY) vis.push(pts[i]);
    }
    const x0 = view.a, x1 = view.b;
    let pmin = Infinity, pmax = -Infinity;
    for (let i = 0; i < vis.length; i++) {
      if (vis[i].p < pmin) pmin = vis[i].p;
      if (vis[i].p > pmax) pmax = vis[i].p;
    }
    if (!vis.length) {
      pmin = pmax = nearest(view.a).p;
    }
    const span = (pmax - pmin) || 1;
    pmin -= span * 0.05;
    pmax += span * 0.05;
    viewScale = { x0: x0, x1: x1, pmin: pmin, pmax: pmax };
    const X = function (t) { return PAD.l + (t - x0) / ((x1 - x0) || 1) * (W - PAD.l - PAD.r); };
    const Y = function (p) { return H - PAD.b - (p - pmin) / (pmax - pmin) * (H - PAD.t - PAD.b); };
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
      svg.appendChild(make("line", { x1: PAD.l, y1: y, x2: W - PAD.r, y2: y, stroke: "#e5e5e5" }));
      svg.appendChild(label(PAD.l - 6, y + 4, p >= 100 ? Math.round(p).toLocaleString("en-US") : p.toFixed(1), "end"));
    }
    // X 軸：標記間距隨可見範圍變
    const ticks = xTicks(view.a, view.b);
    const step = Math.ceil(ticks.length / Math.max(2, Math.floor((W-PAD.l)/72)));
    ticks.forEach(function (tk, i) {
      if (ranges && (i % step || X(tk.t) > W-24)) return;
      const x = X(tk.t);
      svg.appendChild(make("line", { x1: x, y1: H - PAD.b, x2: x, y2: H - PAD.b + 4, stroke: "#999" }));
      svg.appendChild(label(x, H - PAD.b + 16, tk.label));
    });
    // 資料折線
    let points = "";
    for (let i = 0; i < vis.length; i++) {
      points += X(vis[i].t).toFixed(1) + "," + Y(vis[i].p).toFixed(1) + " ";
    }
    if (ranges && vis.length) {
      const clip = make("clipPath", {id:"plot-area"});
      clip.appendChild(make("rect", {x:PAD.l, y:0, width:W-PAD.l-PAD.r, height:H-PAD.b}));
      svg.appendChild(clip);
      const fill = make("linearGradient", {id:"area", x1:0, y1:0, x2:0, y2:1});
      fill.appendChild(make("stop", {offset:0, "stop-color":"#10dacf","stop-opacity":.32}));
      fill.appendChild(make("stop", {offset:1, "stop-color":"#10dacf","stop-opacity":0}));
      svg.appendChild(fill);
      const end = vis[vis.length - 1];
      const base = H - PAD.b;
      svg.appendChild(make("polygon", {points:points + X(end.t)+","+base+" "+X(vis[0].t)+","+base, fill:"url(#area)"}));
      if (end.t === full.b) {
        svg.appendChild(make("circle", {cx:X(end.t), cy:Y(end.p), r:8, fill:"#22e4d0", opacity:.18}));
        svg.appendChild(make("circle", {cx:X(end.t), cy:Y(end.p), r:3.5, fill:"#22e4d0"}));
      }
    }
    svg.appendChild(make("polyline", { points: points, fill: "none", stroke: "#1c1c1c", "stroke-width": 1.2 }));

    // 可見範圍內的最高／最低（15.9；15.10 點旁加價）：圖上標點＋圖上方文字
    let hi = null, lo = null;
    for (let i = 0; i < vis.length; i++) {
      const v = vis[i];
      if (v.t < view.a || v.t > view.b) continue;
      if (!hi || v.p > hi.p) hi = v;
      if (!lo || v.p < lo.p) lo = v;
    }
    if (hi) {
      svg.appendChild(make("circle", { cx: X(hi.t), cy: Y(hi.p), r: 4, fill: "#a12626" }));
      const hiLbl = make("text", { x: X(hi.t), y: Y(hi.p) - 8, "font-size": 11, "font-weight": 600, fill: "#a12626", "text-anchor": "middle" });
      hiLbl.textContent = fmtPrice(hi.p);
      if (!ranges) svg.appendChild(hiLbl);
    }
    if (lo) {
      svg.appendChild(make("circle", { cx: X(lo.t), cy: Y(lo.p), r: 4, fill: "#1a6b34" }));
      const loLbl = make("text", { x: X(lo.t), y: Y(lo.p) + 15, "font-size": 11, "font-weight": 600, fill: "#1a6b34", "text-anchor": "middle" });
      loLbl.textContent = fmtPrice(lo.p);
      if (!ranges) svg.appendChild(loLbl);
    }
    lastHi = hi;
    lastLo = lo;
    renderNote();

    chartEl.appendChild(svg);
    resetBtn.hidden = (view.a <= full.a && view.b >= full.b);
  }

  // 圖上方那列：最新收盤＋漲跌（15.31，固定＝全域最新）· High · Low（15.13／15.22，隨視窗重算）
  // 三段各自上色：漲＝紅 var(--err)、跌＝綠 var(--ok)、平盤＝預設色（同清單頁 15.21）
  function renderNote() {
    const segs = [];
    const l = latestEntry;
    if (l) {
      const hasPrev = typeof l.prev === "number" && l.prev > 0;
      const dir = hasPrev ? (l.close > l.prev ? " up" : l.close < l.prev ? " down" : "") : "";
      const chg = hasPrev ? l.close - l.prev : 0;
      // 沒有 prev（只有最新價）→ 只有價、不帶色（同清單頁 15.24 的 hasPrev 路徑）
      segs.push('<span class="last' + dir + '">' + fmtPrice(l.close) +
        (hasPrev ? ' <span class="chg">(' + fmtSigned(chg) + ")</span> " + fmtSigned(chg / l.prev * 100, "%") : "") +
        "</span>");
    }
    // 內容只有自檔的數字與日期，無用戶輸入
    if (lastHi && lastLo) {
      segs.push('<span class="hi">High ' + fmtPrice(lastHi.p) + " (" + isoDate(lastHi.t) + ")</span>");
      segs.push('<span class="lo">Low ' + fmtPrice(lastLo.p) + " (" + isoDate(lastLo.t) + ")</span>");
    }
    if (ranges) {
      if (l) {
        const delta = l.close - l.prev;
        const dir = delta > 0 ? "up" : delta < 0 ? "down" : "";
        chartNote.innerHTML = "<strong>" + fmtPrice(l.close) + "</strong>" +
          (l.prev > 0 ? '<span class="'+dir+'">' + fmtSigned(delta) + ' (' + fmtSigned(delta/l.prev*100,"%") + ')</span>' : "");
      } else chartNote.textContent = lastHi ? "" : "No price data.";
      document.getElementById("extremes").innerHTML = segs.slice(l ? 1 : 0).join(" ");
      return;
    }
    if (segs.length) chartNote.innerHTML = segs.join(" \u00b7 ");
    else chartNote.textContent = "No price data.";
  }

  // X 軸標記：>15 年每 5 年、>4 年每年、>90 天每月（>380 天每 3 月）、否則每 7 天
  function xTicks(a, b) {
    const days = (b - a) / DAY;
    const out = [];
    const aYear = new Date(a).getUTCFullYear(), bYear = new Date(b).getUTCFullYear();
    if (days > 1500) {
      const step = days > 3650 ? 5 : 1;
      for (let y = Math.ceil(aYear / step) * step; y <= bYear; y += step) {
        const t = Date.UTC(y, 0, 1);
        if (t >= a && t <= b) out.push({ t: t, label: String(y) });
      }
    } else if (days > 90) {
      const mstep = days > 380 ? 3 : 1;
      let y = aYear, m = Math.ceil(new Date(a).getUTCMonth() / mstep) * mstep;
      if (m >= 12) { m -= 12; y += 1; }
      for (;;) {
        const t = Date.UTC(y, m, 1);
        if (t > b) break;
        if (t >= a) out.push({ t: t, label: y + "-" + p2(m + 1) });
        m += mstep;
        if (m >= 12) { m -= 12; y += 1; }
      }
    } else {
      const step = 7 * DAY;
      for (let t = Math.ceil(a / step) * step; t <= b; t += step) {
        const d = new Date(t);
        out.push({ t: t, label: p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate()) });
      }
    }
    return out;
  }

  // 改 view：收斂到 7 天～全範圍，並重畫
  function setView(a, b, days = null) {
    selectedDays = days;
    let span = b - a;
    if (!(span > 0)) return;
    if (span < MIN_SPAN) { const c = (a + b) / 2; a = c - MIN_SPAN / 2; b = c + MIN_SPAN / 2; span = MIN_SPAN; }
    // 反向滾輪縮放可能留下不足一毫秒的浮點誤差。
    if (Math.round(span) >= full.b - full.a) {
      view = { a: full.a, b: full.b };
    } else {
      if (a < full.a) { a = full.a; b = a + span; }
      if (b > full.b) { b = full.b; a = b - span; }
      view = { a: a, b: b };
    }
    renderChart();
  }

  // 準星：拿掉十字虛線、圓點與兩端讀數
  function hideHover() {
    if (hoverG && hoverG.parentNode) { hoverG.parentNode.removeChild(hoverG); hoverG = null; }
  }

  // 準星畫法（15.10／15.11）：拿舊的、建新 g（直虛線＋橫虛線＋圓點＋黃底價／日期讀數）。
  // 15.19 抽出來共用：滑鼠跟手照舊，開頁默認先指一次最新收盤點。
  function drawHover(pt) {
    if (!currentSvg || !viewScale) return;
    if (hoverG && hoverG.parentNode) hoverG.parentNode.removeChild(hoverG);
    if (pt.t < view.a || pt.t > view.b) return;
    const x = PAD.l + (pt.t - viewScale.x0) / ((viewScale.x1 - viewScale.x0) || 1) * (W - PAD.l - PAD.r);
    const y = H - PAD.b - (pt.p - viewScale.pmin) / (viewScale.pmax - viewScale.pmin) * (H - PAD.t - PAD.b);
    hoverG = document.createElementNS(NS, "g");
    hoverG.setAttribute("pointer-events", "none"); // 準星只畫不擋：事件照穿到 #chart
    // 直虛線（該日位置）
    const vln = document.createElementNS(NS, "line");
    vln.setAttribute("x1", x); vln.setAttribute("y1", PAD.t);
    vln.setAttribute("x2", x); vln.setAttribute("y2", H - PAD.b);
    vln.setAttribute("stroke", "#999"); vln.setAttribute("stroke-dasharray", "3,3");
    hoverG.appendChild(vln);
    // 橫虛線（該日收盤價位置）
    const hln = document.createElementNS(NS, "line");
    hln.setAttribute("x1", PAD.l); hln.setAttribute("y1", y);
    hln.setAttribute("x2", W - PAD.r); hln.setAttribute("y2", y);
    hln.setAttribute("stroke", "#999"); hln.setAttribute("stroke-dasharray", "3,3");
    hoverG.appendChild(hln);
    // 交點圓點
    const dot = document.createElementNS(NS, "circle");
    dot.setAttribute("cx", x); dot.setAttribute("cy", y); dot.setAttribute("r", 3.5);
    dot.setAttribute("fill", "#1c1c1c");
    hoverG.appendChild(dot);
    // 收盤價：橫線左端，跟 Y 軸價標籤同一格
    const pv = document.createElementNS(NS, "text");
    pv.setAttribute("x", PAD.l - 6); pv.setAttribute("y", y + 4);
    pv.setAttribute("font-size", 11); pv.setAttribute("font-weight", 600);
    pv.setAttribute("fill", "#1c1c1c"); pv.setAttribute("text-anchor", "end");
    pv.textContent = fmtPrice(pt.p);
    hoverG.appendChild(pv);
    // 日期：直線下方，跟 X 軸日期標籤同一格（靠邊收斂免得被裁）
    const dx = Math.min(Math.max(x, PAD.l + 32), W - PAD.r - 32);
    const dv = document.createElementNS(NS, "text");
    dv.setAttribute("x", dx); dv.setAttribute("y", H - PAD.b + 16);
    dv.setAttribute("font-size", 11); dv.setAttribute("font-weight", 600);
    dv.setAttribute("fill", "#1c1c1c"); dv.setAttribute("text-anchor", "middle");
    dv.textContent = isoDate(pt.t);
    hoverG.appendChild(dv);
    currentSvg.appendChild(hoverG);
    labelBg(pv); // 黃底要在 svg 掛上文件後才量得到 getBBox
    labelBg(dv);
  }

  // 讀數的黃底（15.11）：量 getBBox 在讀數文字前插一個 rect，
  // 蓋住同一格里被指的舊軸標籤；rect 要在 svg 掛上文件後才量得準
  function labelBg(txt) {
    let bb = txt.getBBox();
    // 讀數比價欄寬會超出 viewBox 左緣被裁（使用者 2026-12-08：TAIEX 五位數＋小數
    // 「38,976.81」看不到萬位）→ 右推回框內，黃底照新位置量。
    if (bb.x < READOUT_MIN_X) {
      txt.setAttribute("x", parseFloat(txt.getAttribute("x")) + (READOUT_MIN_X - bb.x));
      bb = txt.getBBox();
    }
    const r = document.createElementNS(NS, "rect");
    r.setAttribute("x", bb.x - 2); r.setAttribute("y", bb.y - 1);
    r.setAttribute("width", bb.width + 4); r.setAttribute("height", bb.height + 2);
    r.setAttribute("fill", "#ffd54a");
    txt.parentNode.insertBefore(r, txt);
  }

  // 縮放／平移／準星接線（只綁一次；綁在 #chart 上，svg 重畫不影響）
  function bindChartEvents() {
    const svgNode = function () { return currentSvg; };
    const clientXToTime = function (clientX) {
      const svg = svgNode();
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      const px = (clientX - rect.left) / rect.width * W;
      const frac = (px - PAD.l) / (W - PAD.l - PAD.r);
      return view.a + Math.min(1, Math.max(0, frac)) * (view.b - view.a);
    };

    // 十字準星：指到哪一天讀哪一天（15.10）；
    // 收盤價讀數放橫線左端、跟 Y 軸價欄同一格；日期讀數放直線下方、跟 X 軸日期欄同一格
    chartEl.addEventListener("mousemove", function (e) {
      if (drag) return;
      const svg = svgNode();
      if (!svg || !viewScale) return;
      const rect = svg.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width * W;
      if (px < PAD.l || px > W - PAD.r) { hideHover(); return; }
      const t = view.a + (px - PAD.l) / (W - PAD.l - PAD.r) * (view.b - view.a);
      const pt = nearest(Math.min(full.b, Math.max(full.a, t)));
      drawHover(pt);
    });
    chartEl.addEventListener("mouseleave", hideHover);

    // 滾輪縮放：以游標下的時間為錨點
    chartEl.addEventListener("wheel", function (e) {
      e.preventDefault();
      const ta = clientXToTime(e.clientX);
      if (ta === null) return;
      const f = e.deltaY < 0 ? 1.2 : 1 / 1.2;
      setView(ta - (ta - view.a) / f, ta + (view.b - ta) / f);
    }, { passive: false });

    // 拖曳平移
    let drag = null;
    chartEl.addEventListener("mousedown", function (e) {
      e.preventDefault();
      drag = { x0: e.clientX, a0: view.a, b0: view.b };
    });
    window.addEventListener("mousemove", function (e) {
      if (!drag) return;
      const svg = svgNode();
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dx = (e.clientX - drag.x0) / rect.width * W;
      const dt = dx / (W - PAD.l - PAD.r) * (drag.b0 - drag.a0);
      setView(drag.a0 - dt, drag.b0 - dt);
    });
    window.addEventListener("mouseup", function () { drag = null; });

    // 雙擊復原；Reset zoom 鈕（手機沒有雙擊）
    chartEl.addEventListener("dblclick", function () { setView(full.a, full.b, 0); });
    resetBtn.addEventListener("click", function () { setView(full.a, full.b, 0); });

    // 觸控：單指平移、兩指縮放
    let touch = null;
    chartEl.addEventListener("touchstart", function (e) {
      if (e.touches.length === 1) {
        touch = { mode: "pan", x0: e.touches[0].clientX, a0: view.a, b0: view.b };
      } else if (e.touches.length === 2) {
        const x1 = e.touches[0].clientX, x2 = e.touches[1].clientX;
        touch = { mode: "pinch", d0: Math.abs(x1 - x2) || 1, c0: (x1 + x2) / 2, a0: view.a, b0: view.b };
      }
    }, { passive: false });
    chartEl.addEventListener("touchmove", function (e) {
      e.preventDefault();
      if (!touch) return;
      const svg = svgNode();
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (touch.mode === "pan" && e.touches.length === 1) {
        const dx = (e.touches[0].clientX - touch.x0) / rect.width * W;
        const dt = dx / (W - PAD.l - PAD.r) * (touch.b0 - touch.a0);
        setView(touch.a0 - dt, touch.b0 - dt);
      } else if (touch.mode === "pinch" && e.touches.length === 2) {
        const x1 = e.touches[0].clientX, x2 = e.touches[1].clientX;
        const f = (Math.abs(x1 - x2) || 1) / touch.d0;
        const midpx = (touch.c0 - rect.left) / rect.width * W;
        const frac = (midpx - PAD.l) / (W - PAD.l - PAD.r);
        const ta = touch.a0 + Math.min(1, Math.max(0, frac)) * (touch.b0 - touch.a0);
        setView(ta - (ta - touch.a0) / f, ta + (touch.b0 - ta) / f);
      }
    }, { passive: false });
    chartEl.addEventListener("touchend", function () { touch = null; });
  }
})();
