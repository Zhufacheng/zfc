/* tests/stock-page-dom.test.js —— 測個股詳情頁（js/stock.js，SPEC 15.6～15.15）

   假 DOM 有 stock-title／stock-note／chart-note／chart／zoom-reset／
   dividends／dividend-note／dividends-expand 八格＋document.createElementNS
   （手繪 SVG 圖表與十字準星）＋document.createElement（15.14 股利清單的
   li/span）＋事件與 getBoundingClientRect（15.8 的縮放／平移用）。
   /data/stock-list.json、price.csv、dividend.csv、latest.json（15.31）讀 repo 真檔。

   跑法：node --test tests/*.test.js
*/

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const REPO = path.resolve(__dirname, "..");
const PAGE = "stock-analysis/stock/index.html";

// 與 data/stock-list.json 同步（2026-12-02 加 2002 中鋼、2454 聯發科；2026-12-04 加十檔＋1301 台塑＋2308／2603／2610／1326 四檔＋2881／2884 兩檔；2026-12-07 加十二檔：1201／1304／1722／1802／2344／2345／2379／2617／2885／2892／3034／3037；同日補兩檔：1231 聯華食、2449 京元電子；同日加 2103 台橡（使用者點名代碼、TWSE 核實）；同日加 0050 元大台灣50（ETF，庫內第一檔非個股））
const NAMES = {
  "0050": "元大台灣50",
  "1101": "台泥", "1201": "味全", "1231": "聯華食", "1301": "台塑", "1304": "台聚",
  "1326": "台化", "1722": "台肥", "1802": "台玻", "2002": "中鋼", "2103": "台橡",
  "2301": "光寶科", "2303": "聯電", "2308": "台達電", "2317": "鴻海", "2330": "台積電",
  "2332": "友訊",
  "2344": "華邦電", "2345": "智邦", "2379": "瑞昱", "2383": "台光電", "2408": "南亞科",
  "2449": "京元電子", "2454": "聯發科", "2603": "長榮", "2610": "華航", "2617": "台航",
  "2880": "華南金", "2881": "富邦金", "2882": "國泰金", "2884": "玉山金", "2885": "元大金",
  "2892": "第一金", "3034": "聯詠", "3037": "欣興", "3711": "日月光投控", "5534": "長虹",
  "TAIEX": "加權指數"
};

function readScript(rel) { return fs.readFileSync(path.join(REPO, rel), "utf-8"); }
function priceRows(code) {
  const file = path.join(REPO, "data", code + "_" + NAMES[code], "price.csv");
  return fs.readFileSync(file, "utf-8").trim().split("\n").length - 1; // 減表頭
}

function makeEl(id, hidden) {
  let text = "";
  let html = "";
  const e = {
    id: id, hidden: !!hidden, attrs: {}, dataset: {}, listeners: {},
    children: [], parentNode: null,
    setAttribute: function (k, v) { this.attrs[k] = String(v); },
    getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    addEventListener: function (type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    dispatch: function (type, ev) {
      const self = this;
      (this.listeners[type] || []).forEach(function (fn) { fn(ev || { preventDefault: function () {}, target: self }); });
    },
    appendChild: function (c) { c.parentNode = this; this.children.push(c); return c; },
    insertBefore: function (c, ref) {
      c.parentNode = this;
      const i = this.children.indexOf(ref);
      if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
      return c;
    },
    removeChild: function (c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; },
    // viewBox 座標 1:1，讓縮放／平移的座標換算有定值
    getBoundingClientRect: function () { return { left: 0, top: 0, width: 720, height: 320 }; },
    // 15.11 準星讀數黃底用：假 getBBox，寬照字長 6px/字算，左緣照 text-anchor 推
    // （價讀數是 "end" → 文字往左長，五位數會越過 viewBox 左緣，正是要測的那件事）
    getBBox: function () {
      const s = String(this.textContent);
      const w = s.length * 6;
      const ax = parseFloat(this.getAttribute("x"));
      const anchor = this.getAttribute("text-anchor");
      const x = Number.isNaN(ax) ? 0 : (anchor === "end" ? ax - w : anchor === "middle" ? ax - w / 2 : ax);
      return { x: x, y: 0, width: w, height: 13 };
    }
  };
  Object.defineProperty(e, "textContent", {
    get: function () { return text; },
    set: function (v) { text = String(v); html = ""; }
  });
  // 15.13 的 #chart-note 走 innerHTML（High/Low 分段上色）：去 tag 後同步 textContent
  Object.defineProperty(e, "innerHTML", {
    get: function () { return html; },
    set: function (v) { html = String(v); text = html.replace(/<[^>]*>/g, ""); }
  });
  return e;
}

function loadPage(opts) {
  const o = opts || {};
  const html = readScript(PAGE);
  const els = {
    "stock-title": makeEl("stock-title"),
    "stock-note": makeEl("stock-note"),
    "chart-note": makeEl("chart-note"),
    "chart": makeEl("chart"),
    "zoom-reset": makeEl("zoom-reset", true),
    "dividends": makeEl("dividends"),
    "dividend-note": makeEl("dividend-note"),
    "dividends-expand": makeEl("dividends-expand", true)
  };
  const calls = [];
  const eventListeners = {};
  const sandbox = {
    console: console,
    document: {
      getElementById: function (id) { return Object.prototype.hasOwnProperty.call(els, id) ? els[id] : null; },
      createElementNS: function (ns, tag) { return makeEl(tag); },
      createElement: function (tag) { return makeEl(tag); }
    },
    location: { search: o.search || "" },
    addEventListener: function (t, fn) { (eventListeners[t] = eventListeners[t] || []).push(fn); },
    dispatchEvent: function (ev) { (eventListeners[ev.type] || []).slice().forEach(function (fn) { fn(ev); }); },
    fetch: function (url) {
      calls.push({ url: url });
      if (url.indexOf("stock-list.json") >= 0) {
        return Promise.resolve({ status: 200, text: function () { return Promise.resolve(fs.readFileSync(path.join(REPO, "data/stock-list.json"), "utf-8")); } });
      }
      // 15.31：最新收盤＋漲跌（o.latest 可注入字串測漲/跌/平盤/無 prev；null＝讀不到走 404）
      if (url.indexOf("latest.json") >= 0) {
        if (o.latest === null) {
          return Promise.resolve({ status: 404, text: function () { return Promise.resolve(""); } });
        }
        const body = o.latest !== undefined ? o.latest
          : fs.readFileSync(path.join(REPO, "data/latest.json"), "utf-8");
        return Promise.resolve({ status: 200, text: function () { return Promise.resolve(body); } });
      }
      // URL 裡找代碼，對 NAMES 映射到 data/<code>_<name>/
      const code = Object.keys(NAMES).filter(function (c) { return url.indexOf(c) >= 0; })[0];
      if (url.indexOf("price.csv") >= 0) {
        if (o.price !== undefined) {
          return Promise.resolve({ status: 200, text: function () { return Promise.resolve(o.price); } });
        }
        const file = path.join(REPO, "data", code + "_" + NAMES[code], "price.csv");
        if (fs.existsSync(file)) {
          return Promise.resolve({ status: 200, text: function () { return Promise.resolve(fs.readFileSync(file, "utf-8")); } });
        }
      }
      if (url.indexOf("dividend.csv") >= 0) {
        // o.noDividend → 模擬股利檔不存在（404 路徑）
        if (!o.noDividend) {
          const file = path.join(REPO, "data", code + "_" + NAMES[code], "dividend.csv");
          if (fs.existsSync(file)) {
            return Promise.resolve({ status: 200, text: function () { return Promise.resolve(fs.readFileSync(file, "utf-8")); } });
          }
        }
      }
      return Promise.resolve({ status: 404, text: function () { return Promise.resolve(""); } });
    },
    URLSearchParams: URLSearchParams,
    Promise: Promise, Math: Math, Date: Date, JSON: JSON,
    setTimeout: setTimeout, setImmediate: setImmediate
  };
  if (o.dashboard) {
    els.ranges = makeEl("ranges");
    els.ranges.append = els.ranges.appendChild;
    els.extremes = makeEl("extremes");
    sandbox.ResizeObserver = class { observe() {} };
    sandbox.marketData = {
      chart: true, code: "2330",
      stocks: Promise.resolve([{code:"2330", name:"台積電", kind:"stock"}]),
      latest: Promise.resolve({"2330": {close: 2010, prev: 2000}})
    };
  }
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(readScript("js/stock.js"), ctx);
  return {
    els: els, calls: calls, html: html, sandbox: sandbox,
    flush: function () {
      return new Promise(function (resolve) {
        let n = 0;
        (function tick() { if (n++ >= 8) return resolve(); setTimeout(tick, 0); })();
      });
    }
  };
}

// #chart 的兒子照理只有 svg，但一律用 viewBox 認出，不靠位置
function svgOf(p) {
  return p.els["chart"].children.filter(function (c) { return c.getAttribute("viewBox") !== null; })[0] || null;
}
// 準星群組（沒有就是 null）
function hoverOf(p) {
  const svg = svgOf(p);
  return svg ? svg.children.filter(function (c) { return c.id === "g"; })[0] || null : null;
}
function countPoints(p) {
  const svg = svgOf(p);
  const poly = svg && svg.children.filter(function (c) { return c.getAttribute("points") !== null; })[0];
  return poly ? poly.getAttribute("points").trim().split(/\s+/).length : 0;
}
function pointsString(p) {
  const svg = svgOf(p);
  const poly = svg && svg.children.filter(function (c) { return c.getAttribute("points") !== null; })[0];
  return poly ? poly.getAttribute("points") : null;
}
// 照 stock.js 的 parseCsv 邏輯讀真檔，算出某範圍內的最高／最低
function hiLoInRange(code, a, b) {
  const file = path.join(REPO, "data", code + "_" + NAMES[code], "price.csv");
  const lines = fs.readFileSync(file, "utf-8").trim().split("\n");
  let hi = null, lo = null;
  for (let i = 1; i < lines.length; i++) {
    const col = lines[i].split(",");
    const t = Date.parse(col[0]);
    const p = Number(col[1]);
    if (!isFinite(t) || !isFinite(p)) continue;
    if (t < a || t > b) continue;
    if (!hi || p > hi.p) hi = { t: t, p: p };
    if (!lo || p < lo.p) lo = { t: t, p: p };
  }
  return { hi: hi, lo: lo };
}
const noop = function () {};
function wheel(p, clientX, deltaY) {
  p.els["chart"].dispatch("wheel", { clientX: clientX, deltaY: deltaY, preventDefault: noop });
}

test("詳情頁結構：返回鈕指回工具頁、有圖表區與 Reset 鈕、有股利區、開場無中文字", function () {
  const p = loadPage({ search: "?code=2330" });
  assert.match(p.html, /class="btn"[^>]*href="\/stock-analysis\/"/);
  assert.match(p.html, /Back/);
  assert.match(p.html, /id="chart"/);
  assert.match(p.html, /id="zoom-reset"/);
  assert.match(p.html, /id="dividends"/);
  assert.match(p.html, /id="dividends-expand"/);
  assert.match(p.html, /Show all/);
  assert.match(p.html, /id="dividend-note"/);
  assert.doesNotMatch(p.html.replace(/<!--[\s\S]*?-->/g, ""), /[\u4e00-\u9fff]/, "頁面靜態文字全英文（SPEC 12）");
});

test("?code=2330：代碼＋中文名", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "2330 台積電");
  assert.strictEqual(p.els["stock-note"].textContent, "");
});

test("?code=2330：預設視窗＝最新 3 個月（點數＝該窗 CSV 列數）、Reset 鈕一開始就出現", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  assert.ok(svgOf(p), "要有 SVG");
  const { pts } = firstLastT("2330");
  const { a: a0, b: b0 } = initView("2330");
  const DAY = 86400000;
  const inView = pts.filter(function (pt) { return pt.t >= a0 - DAY && pt.t <= b0 + DAY; }).length;
  assert.strictEqual(countPoints(p), inView, "折線點數＝最新 3 個月窗的 CSV 列數（含兩端接邊點）");
  assert.ok(inView < priceRows("2330"), "比全史少");
  assert.ok(p.els["chart-note"].textContent.indexOf(latestSeg(LATEST["2330"]) + " · High ") === 0,
    "15.31：最新收盤那串排最前面");
  assert.match(p.els["chart-note"].textContent, /High .+ \(\d{4}-\d{2}-\d{2}\) · Low .+ \(\d{4}-\d{2}-\d{2}\)$/);
  assert.strictEqual(p.els["zoom-reset"].hidden, false, "預設非全範圍 → Reset 鈕一開始就出現");
});

test("?code=5534：長虹＋預設視窗點數", async function () {
  const p = loadPage({ search: "?code=5534" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "5534 長虹");
  const { pts } = firstLastT("5534");
  const { a: a0, b: b0 } = initView("5534");
  const DAY = 86400000;
  const inView = pts.filter(function (pt) { return pt.t >= a0 - DAY && pt.t <= b0 + DAY; }).length;
  assert.strictEqual(countPoints(p), inView);
});

// 2026-12-02 新增個股（2454 聯發科、2002 中鋼）：同走 stock-list.json 查名＋兩支 fetch
test("?code=2454：聯發科＋預設視窗點數＋股利 29 筆默認露 7 筆", async function () {
  const p = loadPage({ search: "?code=2454" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "2454 聯發科");
  const { pts } = firstLastT("2454");
  const { a: a0, b: b0 } = initView("2454");
  const DAY = 86400000;
  const inView = pts.filter(function (pt) { return pt.t >= a0 - DAY && pt.t <= b0 + DAY; }).length;
  assert.strictEqual(countPoints(p), inView);
  assert.strictEqual(dividendRows("2454"), 29);
  assert.strictEqual(divVisible(p).length, 7, "超過 7 筆 → 默認露 7 筆");
  assert.strictEqual(p.els["dividends-expand"].hidden, false, "Show all 鈕出現");
});

test("?code=2002：中鋼＋預設視窗點數＋股利 27 筆默認露 7 筆", async function () {
  const p = loadPage({ search: "?code=2002" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "2002 中鋼");
  const { pts } = firstLastT("2002");
  const { a: a0, b: b0 } = initView("2002");
  const DAY = 86400000;
  const inView = pts.filter(function (pt) { return pt.t >= a0 - DAY && pt.t <= b0 + DAY; }).length;
  assert.strictEqual(countPoints(p), inView);
  assert.strictEqual(dividendRows("2002"), 27);
  assert.strictEqual(divVisible(p).length, 7, "超過 7 筆 → 默認露 7 筆");
  assert.strictEqual(p.els["dividends-expand"].hidden, false, "Show all 鈕出現");
});

// 2026-12-04 新增十檔個股＋台塑＋四檔（台達電／長榮／華航／台化）＋兩檔金控（富邦金／玉山金）：同走 stock-list.json 查名＋兩支 fetch
const NEW17 = {
  "1101": ["台泥", 25], "1301": ["台塑", 28], "1326": ["台化", 27], "2301": ["光寶科", 32],
  "2303": ["聯電", 21], "2308": ["台達電", 27], "2317": ["鴻海", 29], "2332": ["友訊", 23],
  "2383": ["台光電", 21], "2408": ["南亞科", 13], "2603": ["長榮", 17], "2610": ["華航", 14],
  "2880": ["華南金", 24], "2881": ["富邦金", 24], "2882": ["國泰金", 24], "2884": ["玉山金", 21],
  "3711": ["日月光投控", 21]
};
test("2026-12-04 十七檔：代碼＋中文名、預設視窗點數、股利列數", async function () {
  for (const code of Object.keys(NEW17)) {
    const [name, divs] = NEW17[code];
    const p = loadPage({ search: "?code=" + code });
    await p.flush();
    assert.strictEqual(p.els["stock-title"].textContent, code + " " + name, code + " 標題");
    const { pts } = firstLastT(code);
    const { a: a0, b: b0 } = initView(code);
    const DAY = 86400000;
    const inView = pts.filter(function (pt) { return pt.t >= a0 - DAY && pt.t <= b0 + DAY; }).length;
    assert.strictEqual(countPoints(p), inView, code + " 預設視窗點數");
    assert.strictEqual(dividendRows(code), divs, code + " 股利列數");
  }
});

// 2026-12-07 新增十二檔個股（味全／台聚／台肥／台玻／華邦電／智邦／瑞昱／台航／元大金／第一金／聯詠／欣興）：
// 代碼經 TWSE（證交所）STOCK_DAY 中文名逐檔核對後才抓（本輪主事件：助手記憶代碼多錯，改以證交所中文名為準），同走 stock-list.json 查名＋兩支 fetch
const NEW12 = {
  "1201": ["味全", 13], "1304": ["台聚", 23], "1722": ["台肥", 26],
  "1802": ["台玻", 19], "2344": ["華邦電", 12], "2345": ["智邦", 20],
  "2379": ["瑞昱", 27], "2617": ["台航", 25], "2885": ["元大金", 21],
  "2892": ["第一金", 22], "3034": ["聯詠", 25], "3037": ["欣興", 26]
};
test("2026-12-07 十二檔：代碼＋中文名、預設視窗點數、股利列數", async function () {
  for (const code of Object.keys(NEW12)) {
    const [name, divs] = NEW12[code];
    const p = loadPage({ search: "?code=" + code });
    await p.flush();
    assert.strictEqual(p.els["stock-title"].textContent, code + " " + name, code + " 標題");
    const { pts } = firstLastT(code);
    const { a: a0, b: b0 } = initView(code);
    const DAY = 86400000;
    const inView = pts.filter(function (pt) { return pt.t >= a0 - DAY && pt.t <= b0 + DAY; }).length;
    assert.strictEqual(countPoints(p), inView, code + " 預設視窗點數");
    assert.strictEqual(dividendRows(code), divs, code + " 股利列數");
  }
});

// 2026-12-07 補兩檔（使用者要求把上輪「找不到代碼」的那批查出來，查得著且上市的只有這兩檔）：
// 1231 聯華食（TWSE 簡稱「聯華食」）、2449 京元電子（TWSE 全稱「京元電子」），皆經證交所中文名核對
const NEW2 = {
  "1231": ["聯華食", 27], "2449": ["京元電子", 22]
};
test("2026-12-07 補兩檔：代碼＋中文名、預設視窗點數、股利列數", async function () {
  for (const code of Object.keys(NEW2)) {
    const [name, divs] = NEW2[code];
    const p = loadPage({ search: "?code=" + code });
    await p.flush();
    assert.strictEqual(p.els["stock-title"].textContent, code + " " + name, code + " 標題");
    const { pts } = firstLastT(code);
    const { a: a0, b: b0 } = initView(code);
    const DAY = 86400000;
    const inView = pts.filter(function (pt) { return pt.t >= a0 - DAY && pt.t <= b0 + DAY; }).length;
    assert.strictEqual(countPoints(p), inView, code + " 預設視窗點數");
    assert.strictEqual(dividendRows(code), divs, code + " 股利列數");
  }
});

// 2026-12-07 加 2103 台橡（使用者點名代碼 2103，TWSE 中文名核實；上輪「台橡查無」是只掃猜測區段的錯）
const NEW3 = {
  "2103": ["台橡", 24]
};
test("2026-12-07 加 2103 台橡：代碼＋中文名、預設視窗點數、股利列數", async function () {
  for (const code of Object.keys(NEW3)) {
    const [name, divs] = NEW3[code];
    const p = loadPage({ search: "?code=" + code });
    await p.flush();
    assert.strictEqual(p.els["stock-title"].textContent, code + " " + name, code + " 標題");
    const { pts } = firstLastT(code);
    const { a: a0, b: b0 } = initView(code);
    const DAY = 86400000;
    const inView = pts.filter(function (pt) { return pt.t >= a0 - DAY && pt.t <= b0 + DAY; }).length;
    assert.strictEqual(countPoints(p), inView, code + " 預設視窗點數");
    assert.strictEqual(dividendRows(code), divs, code + " 股利列數");
  }
});

// 2026-12-07 加 0050 元大台灣50（使用者點名代碼 0050；ETF，庫內第一檔非個股；chart meta longName「Yuanta/P-shares Taiwan Top 50 ETF」核對）
const NEW4 = {
  "0050": ["元大台灣50", 25]
};
test("2026-12-07 加 0050 元大台灣50：代碼＋中文名、預設視窗點數、股利列數", async function () {
  for (const code of Object.keys(NEW4)) {
    const [name, divs] = NEW4[code];
    const p = loadPage({ search: "?code=" + code });
    await p.flush();
    assert.strictEqual(p.els["stock-title"].textContent, code + " " + name, code + " 標題");
    const { pts } = firstLastT(code);
    const { a: a0, b: b0 } = initView(code);
    const DAY = 86400000;
    const inView = pts.filter(function (pt) { return pt.t >= a0 - DAY && pt.t <= b0 + DAY; }).length;
    assert.strictEqual(countPoints(p), inView, code + " 預設視窗點數");
    assert.strictEqual(dividendRows(code), divs, code + " 股利列數");
  }
});

test("TAIEX 可開啟走勢圖並顯示最新收盤", async function () {
  const p = loadPage({ search: "?code=TAIEX" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "TAIEX 加權指數");
  assert.ok(countPoints(p) > 0);
  assert.ok(p.els["chart-note"].textContent.startsWith(latestSeg(LATEST.TAIEX)));
});

test("滾輪縮放：Reset 回全範圍後縮放進（點數變少）、同錨點放大回全範圍", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const full = priceRows("2330");
  p.els["zoom-reset"].dispatch("click"); // 預設是最新 3 個月，先回全範圍
  await p.flush();
  assert.strictEqual(countPoints(p), full, "Reset 回全範圍");
  wheel(p, 360, -100); // 縮放進
  await p.flush();
  assert.ok(countPoints(p) < full, "縮放後點數變少");
  assert.strictEqual(p.els["zoom-reset"].hidden, false, "縮放後 Reset 鈕出現");
  wheel(p, 360, 100);  // 同錨點放大
  await p.flush();
  assert.strictEqual(countPoints(p), full, "同錨點放大回全範圍");
  assert.strictEqual(p.els["zoom-reset"].hidden, true);
});

test("拖曳平移：折線要變；雙擊復原全範圍", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const full = priceRows("2330");
  wheel(p, 360, -100);
  await p.flush();
  const before = pointsString(p);
  p.els["chart"].dispatch("mousedown", { clientX: 200, preventDefault: noop });
  p.sandbox.dispatchEvent({ type: "mousemove", clientX: 400 });
  p.sandbox.dispatchEvent({ type: "mouseup" });
  await p.flush();
  assert.notStrictEqual(pointsString(p), before, "平移後折線要變");
  p.els["chart"].dispatch("dblclick", {});
  await p.flush();
  assert.strictEqual(countPoints(p), full, "雙擊復原全範圍");
  assert.strictEqual(p.els["zoom-reset"].hidden, true);
});

test("Reset zoom 鈕：復原全範圍", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const full = priceRows("2330");
  wheel(p, 360, -100);
  await p.flush();
  assert.ok(countPoints(p) < full);
  p.els["zoom-reset"].dispatch("click");
  await p.flush();
  assert.strictEqual(countPoints(p), full);
});

test("縮放下限：連續縮放不會縮到 7 天以下", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  for (let i = 0; i < 60; i++) { wheel(p, 360, -100); await p.flush(); }
  assert.ok(countPoints(p) > 0 && countPoints(p) <= 10, "縮到下限約 7 天（每日資料＝7～9 個點）");
});

test("代碼不在库里：不畫圖，顯示說明", async function () {
  const p = loadPage({ search: "?code=9999" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "9999");
  assert.match(p.els["stock-note"].textContent, /not in the database/);
  assert.strictEqual(p.els["chart"].children.length, 0);
  assert.match(p.els["chart-note"].textContent, /No price data/);
});

test("沒有 code 參數：不畫圖，顯示說明", async function () {
  const p = loadPage({});
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "Stock");
  assert.match(p.els["stock-note"].textContent, /No stock selected/);
  assert.strictEqual(p.els["chart"].children.length, 0);
});

function p2(n) { return (n < 10 ? "0" : "") + n; }
function isoDate(t) {
  const d = new Date(t);
  return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate());
}
function fmtPrice(p) { return p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
// 15.31：照 data/latest.json 算出預期那串（與 js/stock.js 的 fmtSigned／renderNote 同式）
const LATEST = JSON.parse(fs.readFileSync(path.join(REPO, "data/latest.json"), "utf-8"));
function fmtSigned(v, suffix) {
  return (v > 0 ? "+" : v < 0 ? "-" : "") + Math.abs(v).toFixed(2) + (suffix || "");
}
function latestSeg(l) {
  const hasPrev = typeof l.prev === "number" && l.prev > 0;
  const chg = hasPrev ? l.close - l.prev : 0;
  return fmtPrice(l.close) + (hasPrev ? " (" + fmtSigned(chg) + ") " + fmtSigned(chg / l.prev * 100, "%") : "");
}
// 15.31 整行的預期文字：最新收盤那串在最前，High／Low 在後面
function noteExpect(latest, hi, lo) {
  return (latest ? latest + " · " : "") +
    "High " + fmtPrice(hi.p) + " (" + isoDate(hi.t) + ") · Low " + fmtPrice(lo.p) + " (" + isoDate(lo.t) + ")";
}
function firstLastT(code) {
  const file = path.join(REPO, "data", code + "_" + NAMES[code], "price.csv");
  const lines = fs.readFileSync(file, "utf-8").trim().split("\n");
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const col = lines[i].split(",");
    const t = Date.parse(col[0]);
    const p = Number(col[1]);
    if (!isFinite(t) || !isFinite(p)) continue;
    out.push({ t: t, p: p });
  }
  return { a: out[0].t, b: out[out.length - 1].t, pts: out };
}
// SPEC 15.12：開頁預設視窗＝最新 3 個月（90 天）；整段資料不足就整段
function initView(code) {
  const { a, b } = firstLastT(code);
  return { a: Math.max(a, b - 90 * 86400000), b: b };
}

// 讀數 x（右對齊）：預設贴價欄格右緣 PAD.l-6；照假 getBBox 的 6px/字，文字左緣
// 會越出 viewBox 左緣時右推到 READOUT_MIN_X（＝stock.js labelBg 的算式）
function readoutX(s, padL, minX) {
  return Math.max(padL - 6, (minX === undefined ? 2 : minX) + String(s).length * 6);
}

test("十字準星：直虛線＋橫虛線＋圓點；價在橫線左端（Y 軸欄）、日期在直線下方（X 軸欄）", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const { pts } = firstLastT("2330");
  const { a: a0, b } = initView("2330"); // 游標下的時間要照預設視窗（最新 3 個月）換算
  const W = 720, H = 320, PAD = { t: 14, l: 52, r: 12, b: 26 };
  const clientX = 360;
  // 照 stock.js 的換算找出游標下的時間，再 linear scan 最近點（與二分同結果）
  const t = a0 + (clientX - PAD.l) / (W - PAD.l - PAD.r) * (b - a0);
  let best = pts[0];
  for (let i = 1; i < pts.length; i++) {
    if (Math.abs(pts[i].t - t) < Math.abs(best.t - t)) best = pts[i];
  }
  p.els["chart"].dispatch("mousemove", { clientX: clientX, clientY: 160 });
  const svg = svgOf(p);
  const g = svg.children.filter(function (c) { return c.id === "g"; })[0];
  assert.ok(g, "要有準星群組");
  assert.strictEqual(g.getAttribute("pointer-events"), "none", "準星不擋事件");
  const kinds = g.children.map(function (c) { return c.id; });
  assert.deepStrictEqual(kinds, ["line", "line", "circle", "rect", "text", "rect", "text"],
    "直線＋橫線＋圓點＋價底＋價＋日期底＋日期");
  const [vln, hln, dot, priceBg, price, dateBg, date] = g.children;
  assert.strictEqual(vln.getAttribute("x1"), vln.getAttribute("x2"), "直線垂直");
  assert.strictEqual(hln.getAttribute("y1"), hln.getAttribute("y2"), "橫線水平");
  assert.strictEqual(vln.getAttribute("stroke-dasharray"), "3,3");
  assert.strictEqual(hln.getAttribute("stroke-dasharray"), "3,3");
  assert.strictEqual(dot.getAttribute("cx"), vln.getAttribute("x1"), "圓點在直線上");
  assert.strictEqual(dot.getAttribute("cy"), hln.getAttribute("y1"), "圓點在橫線上");
  // 收盤價：橫線左端、跟 Y 軸價標籤同一格（右對齊 x＝PAD.l-6；文字左緣會越出
  // viewBox 左緣時右推，見 stock.js 的 READOUT_MIN_X）
  assert.strictEqual(price.textContent, fmtPrice(best.p), "價＝該日收盤");
  assert.strictEqual(price.getAttribute("x"), String(readoutX(fmtPrice(best.p), PAD.l)),
    "右對齊在價欄格內（比價欄寬就右推）");
  assert.ok(Number(price.getAttribute("x")) - fmtPrice(best.p).length * 6 >= 2, "左緣不越出 viewBox");
  assert.strictEqual(price.getAttribute("text-anchor"), "end");
  assert.strictEqual(price.getAttribute("y"), String(Number(hln.getAttribute("y1")) + 4), "跟橫線同一高度");
  // 日期：直線下方、跟 X 軸日期標籤同一格（y＝H-PAD.b+16）
  assert.strictEqual(date.textContent, isoDate(best.t), "日期＝該日");
  assert.strictEqual(date.getAttribute("y"), String(H - PAD.b + 16));
  assert.strictEqual(date.getAttribute("text-anchor"), "middle");
  // 黃底（15.11）：兩片、蓋住讀數文字、在文字底下（children 順序 rect 在 text 前）
  assert.strictEqual(priceBg.getAttribute("fill"), "#ffd54a");
  assert.strictEqual(dateBg.getAttribute("fill"), "#ffd54a");
  assert.strictEqual(priceBg.getAttribute("width"), String(fmtPrice(best.p).length * 6 + 4), "價底寬＝價寬＋邊");
  assert.strictEqual(dateBg.getAttribute("width"), String(isoDate(best.t).length * 6 + 4), "日期底寬＝日期寬＋邊");
  assert.strictEqual(p.els["chart"].children.length, 1, "左上角讀數已拿掉，#chart 只剩 svg");
});

test("準星價讀數：五位數含小數不越出左緣，萬位看得到（2026-12-08 使用者回報）", async function () {
  const W = 720, PAD = { t: 14, l: 52, r: 12, b: 26 };
  const p = loadPage({ search: "?code=2330", price: "日期,收盤價\n2026-12-08,38976.81\n2026-12-09,39100.35\n" });
  await p.flush();
  p.els["chart"].dispatch("mousemove", { clientX: 360, clientY: 160 });
  const g = hoverOf(p);
  const texts = g.children.filter(function (c) { return c.id === "text"; });
  const price = texts[0];
  const w = price.textContent.length * 6; // 假 getBBox：6px/字
  const x = Number(price.getAttribute("x"));
  assert.ok(/^\d{2,3},\d{3}\.\d{2}$/.test(price.textContent),
    "讀數是五位數含小數格式（現況 " + price.textContent + "）");
  assert.ok(w > PAD.l - 6, "這串字比價欄寬＝會觸發右推（前提）");
  assert.ok(x - w >= 2, "左緣留在 viewBox 內（" + (x - w) + " ≥ 2），萬位不被 svg 左緣裁掉");
  assert.strictEqual(x, readoutX(price.textContent, PAD.l), "x 照右推算式");
  const bg = g.children.filter(function (c) { return c.id === "rect"; })[0];
  assert.strictEqual(Number(bg.getAttribute("x")), x - w - 2, "黃底照右推後的文字位置");
  const date = texts[texts.length - 1];
  assert.ok(Number(date.getAttribute("x")) - date.textContent.length * 6 / 2 >= 2, "日期讀數左緣同樣不越界");
});

test("十字準星：滑鼠離開 → 十字線與兩端讀數全拿掉", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  assert.strictEqual(svgOf(p).children.filter(function (c) { return c.id === "g"; }).length, 1, "開場準星在（15.19）");
  p.els["chart"].dispatch("mousemove", { clientX: 360, clientY: 160 });
  assert.strictEqual(svgOf(p).children.filter(function (c) { return c.id === "g"; }).length, 1, "跟手重畫，仍只有一組");
  p.els["chart"].dispatch("mouseleave", {});
  assert.strictEqual(svgOf(p).children.filter(function (c) { return c.id === "g"; }).length, 0);
});

test("十字準星：開頁默認指著最新收盤（15.19）；縮放／平移重畫後不畫", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const { pts } = firstLastT("2330");
  const last = pts[pts.length - 1];
  const g = hoverOf(p);
  assert.ok(g, "開頁就有準星（不用動滑鼠）");
  const kinds = g.children.map(function (c) { return c.id; });
  assert.deepStrictEqual(kinds, ["line", "line", "circle", "rect", "text", "rect", "text"], "結構照舊");
  const price = g.children[4], date = g.children[6];
  assert.strictEqual(price.textContent, fmtPrice(last.p), "價＝資料末列（最新）收盤");
  assert.strictEqual(date.textContent, isoDate(last.t), "日期＝資料末列日期");
  // 跟手照舊：指到畫面中間改指那一天
  const { a: a0, b: b0 } = initView("2330");
  const W = 720, PAD = { l: 52, r: 12 };
  const clientX = 360;
  const t = a0 + (clientX - PAD.l) / (W - PAD.l - PAD.r) * (b0 - a0);
  let best = pts[0];
  for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i].t - t) < Math.abs(best.t - t)) best = pts[i];
  p.els["chart"].dispatch("mousemove", { clientX: clientX, clientY: 160 });
  const g2 = hoverOf(p);
  assert.strictEqual(g2.children[4].textContent, fmtPrice(best.p), "跟手照舊");
  assert.strictEqual(g2.children[6].textContent, isoDate(best.t));
  // 縮放重畫後不畫（不是常駐準星）
  wheel(p, 360, -100);
  await p.flush();
  assert.strictEqual(hoverOf(p), null, "縮放後準星消失，等滑鼠再動");
});

test("高低點：預設視窗（最新 3 個月）時紅點綠點各一，文字＝該窗最高／最低", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const { a, b } = initView("2330");
  const { hi, lo } = hiLoInRange("2330", a, b);
  assert.strictEqual(
    p.els["chart-note"].textContent,
    noteExpect(latestSeg(LATEST["2330"]), hi, lo)
  );
  // 15.13＋15.22：High 段紅字 class、Low 段綠字 class（跟圖上極值點同色）
  assert.match(p.els["chart-note"].innerHTML, /<span class="hi">High /);
  assert.match(p.els["chart-note"].innerHTML, /<span class="lo">Low /);
  const circles = svgOf(p).children.filter(function (c) { return c.id === "circle"; });
  const fills = circles.map(function (c) { return c.getAttribute("fill"); }).sort();
  assert.deepStrictEqual(fills, ["#1a6b34", "#a12626"], "最高紅點、最低綠點各一");
  // 點旁標價（15.10）：紅字＝最高價、綠字＝最低價（axis 標籤 fill 是 #666，不會混進來）
  const hiLbls = svgOf(p).children.filter(function (c) {
    return c.id === "text" && c.getAttribute("fill") === "#a12626";
  }).map(function (c) { return c.textContent; });
  const loLbls = svgOf(p).children.filter(function (c) {
    return c.id === "text" && c.getAttribute("fill") === "#1a6b34";
  }).map(function (c) { return c.textContent; });
  assert.deepStrictEqual(hiLbls, [fmtPrice(hi.p)], "最高點旁邊標出最高價");
  assert.deepStrictEqual(loLbls, [fmtPrice(lo.p)], "最低點旁邊標出最低價");
});

test("高低點：縮放後跟著可見範圍變（一次輪縮後照公式重算對得上）", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const { a, b } = initView("2330"); // 錨點要照預設視窗（最新 3 個月）換算
  const W = 720, PAD = { l: 52, r: 12 };
  // clientX=360 處縮放一次（f=1.2）後的 view，照 stock.js 的公式算
  const ta = a + (360 - PAD.l) / (W - PAD.l - PAD.r) * (b - a);
  const na = ta - (ta - a) / 1.2;
  const nb = ta + (b - ta) / 1.2;
  wheel(p, 360, -100);
  await p.flush();
  const { hi, lo } = hiLoInRange("2330", na, nb);
  assert.strictEqual(
    p.els["chart-note"].textContent,
    noteExpect(latestSeg(LATEST["2330"]), hi, lo)
  );
});

// ---- 15.31：圖上方那列最前面的最新收盤＋漲跌（data/latest.json，全域最新、不隨縮放）----

test("15.31：最新收盤＋漲跌額＋漲跌幅% 排在 High 前面（真 latest.json）", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const { a, b } = initView("2330");
  const { hi, lo } = hiLoInRange("2330", a, b);
  assert.strictEqual(p.els["chart-note"].textContent, noteExpect(latestSeg(LATEST["2330"]), hi, lo));
  // 顏色照真資料的方向（每日更新後方向會變，斷言跟著資料走、不寫死）
  const l = LATEST["2330"];
  const dir = l.close > l.prev ? "up" : l.close < l.prev ? "down" : "";
  const chg = l.close - l.prev;
  assert.ok(p.els["chart-note"].innerHTML.indexOf('<span class="last' + (dir ? " " + dir : "") + '">') === 0,
    "漲＝.up 紅、跌＝.down 綠、平盤＝無 class（同清單頁 15.21）");
  assert.ok(p.els["chart-note"].innerHTML.indexOf(
    '<span class="chg">(' + fmtSigned(chg) + ")</span> " + fmtSigned(chg / l.prev * 100, "%")
  ) > 0, "漲跌額在括號內、接著漲跌幅%（同清單頁 15.24 格式）");
  assert.match(p.els["chart-note"].innerHTML, /<\/span> · <span class="hi">High /, "最新收盤那串在 High 之前（使用者點名要放前面）");
});

test("15.31：漲 → .up（紅）", async function () {
  const p = loadPage({ search: "?code=2330", latest: '{"2330":{"date":"2026-12-08","close":2380,"prev":2260}}' });
  await p.flush();
  assert.ok(p.els["chart-note"].textContent.indexOf("+120.00) +5.31%") > 0, p.els["chart-note"].textContent);
  assert.match(p.els["chart-note"].innerHTML, /^<span class="last up">/);
});

test("15.31：平盤 → 不帶號、不帶色（同清單頁 15.21）", async function () {
  const p = loadPage({ search: "?code=2330", latest: '{"2330":{"date":"2026-12-08","close":2260,"prev":2260}}' });
  await p.flush();
  assert.ok(p.els["chart-note"].textContent.indexOf("2,260.00 (0.00) 0.00% · High ") === 0, p.els["chart-note"].textContent);
  assert.match(p.els["chart-note"].innerHTML, /^<span class="last">/, "平盤不加 up／down");
});

test("15.31：latest.json 沒 prev → 只有收盤價、不帶色（同清單頁 15.24 的 hasPrev 路徑）", async function () {
  const p = loadPage({ search: "?code=2330", latest: '{"2330":{"date":"2026-12-07","close":2140}}' });
  await p.flush();
  assert.ok(p.els["chart-note"].textContent.indexOf("2,140.00 · High ") === 0, p.els["chart-note"].textContent);
  assert.match(p.els["chart-note"].innerHTML, /^<span class="last">2,140\.00<\/span>/);
});

test("15.31：latest.json 沒這檔 → 這行照舊只有 High／Low（不缺前綴也不報錯）", async function () {
  const p = loadPage({ search: "?code=2330", latest: "{}" });
  await p.flush();
  assert.ok(p.els["chart-note"].textContent.indexOf("High ") === 0, p.els["chart-note"].textContent);
  assert.doesNotMatch(p.els["chart-note"].innerHTML, /class="last/);
});

test("15.31：latest.json 讀不到（404）→ High／Low 照樣顯示，圖不受影響", async function () {
  const p = loadPage({ search: "?code=2330", latest: null });
  await p.flush();
  assert.ok(p.els["chart-note"].textContent.indexOf("High ") === 0, p.els["chart-note"].textContent);
  assert.ok(svgOf(p), "圖照畫");
});

test("15.31：縮放後最新收盤那串不變（全域最新），High／Low 照新視窗重算", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const prefix = latestSeg(LATEST["2330"]) + " · ";
  assert.ok(p.els["chart-note"].textContent.indexOf(prefix) === 0);
  // 照 stock.js 的公式算縮放一次的 view（同既有 15.9 那條測法）
  const { a, b } = initView("2330");
  const W = 720, PAD = { l: 52, r: 12 };
  const ta = a + (360 - PAD.l) / (W - PAD.l - PAD.r) * (b - a);
  const na = ta - (ta - a) / 1.2;
  const nb = ta + (b - ta) / 1.2;
  wheel(p, 360, -100);
  await p.flush();
  const { hi, lo } = hiLoInRange("2330", na, nb);
  assert.strictEqual(p.els["chart-note"].textContent, noteExpect(latestSeg(LATEST["2330"]), hi, lo));
  assert.ok(p.els["chart-note"].textContent.indexOf(prefix) === 0, "前綴（最新收盤＋漲跌）不隨縮放變");
});

// ---- 股利清單（SPEC 15.14）----

function dividendData(code) {
  const file = path.join(REPO, "data", code + "_" + NAMES[code], "dividend.csv");
  return fs.readFileSync(file, "utf-8").trim().split("\n").slice(1); // 減表頭
}
function dividendRows(code) { return dividendData(code).length; }
function divDate(p, i) { return p.els["dividends"].children[i].children[0].textContent; }
function divCash(p, i) { return p.els["dividends"].children[i].children[1].textContent; }
// 15.15：露出的列＝沒有 .d-more class 的 li（假 DOM 不跑 CSS，只能照 class 數）
function divVisible(p) {
  return p.els["dividends"].children.filter(function (li) { return li.className !== "d-more"; });
}

test("股利：2330 全列數＝dividend.csv、默認只露 7 筆、最新在最上、Show all 鈕出現", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const n = dividendRows("2330");
  assert.strictEqual(p.els["dividends"].children.length, n, "一次除息事件一列");
  assert.strictEqual(divVisible(p).length, 7, "默認只露 7 筆（15.15）");
  const [latestDate, latestCash] = dividendData("2330").at(-1).split(",");
  assert.strictEqual(divDate(p, 0), latestDate, "最新在最上");
  assert.strictEqual(divCash(p, 0), "Cash " + Number(latestCash).toFixed(2));
  assert.strictEqual(p.els["dividends"].children[n - 1].className, "d-more", "第 8 筆起收起來");
  assert.strictEqual(p.els["dividends-expand"].hidden, false, "超過 7 筆 → Show all 鈕出現");
  assert.strictEqual(p.els["dividend-note"].textContent, "");
});

test("股利：5534 默認只露 7 筆、最新在最上（2026-08-25 Cash 5.06）", async function () {
  const p = loadPage({ search: "?code=5534" });
  await p.flush();
  const n = dividendRows("5534");
  assert.strictEqual(p.els["dividends"].children.length, n);
  assert.strictEqual(divVisible(p).length, 7, "默認只露 7 筆（15.15）");
  assert.strictEqual(divDate(p, 0), "2026-08-25");
  assert.strictEqual(divCash(p, 0), "Cash 5.06");
  assert.strictEqual(p.els["dividends-expand"].hidden, false);
});

test("股利：Show all 展開全部、Show less 收回 7 筆（開關）", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const n = dividendRows("2330");
  const latestDate = dividendData("2330").at(-1).split(",")[0];
  assert.strictEqual(divVisible(p).length, 7);
  assert.strictEqual(p.els["dividends-expand"].textContent, "Show all", "初態字樣");
  p.els["dividends-expand"].dispatch("click");
  assert.strictEqual(divVisible(p).length, n, "展開後全部露出");
  assert.strictEqual(p.els["dividends"].children.length, n, "列數不變");
  assert.strictEqual(p.els["dividends-expand"].hidden, false, "展開後鈕還在（15.16）");
  assert.strictEqual(p.els["dividends-expand"].textContent, "Show less", "展開後變 Show less");
  assert.strictEqual(divDate(p, 0), latestDate, "順序不變，最新仍在最上");
  assert.strictEqual(divDate(p, n - 1), "2004-06-14", "最舊仍在底");
  p.els["dividends-expand"].dispatch("click");
  assert.strictEqual(divVisible(p).length, 7, "收回後回到 7 筆");
  assert.strictEqual(p.els["dividends-expand"].textContent, "Show all", "收回後變回 Show all");
  assert.strictEqual(divDate(p, 0), latestDate, "收回後順序仍不變");
  assert.strictEqual(p.els["dividends"].children[n - 1].className, "d-more", "第 8 筆起又收起來");
});

test("股利：檔不存在 → No dividend data.，不列清單、無 Show all 鈕；圖表不受影響", async function () {
  const p = loadPage({ search: "?code=2330", noDividend: true });
  await p.flush();
  assert.strictEqual(p.els["dividends"].children.length, 0);
  assert.match(p.els["dividend-note"].textContent, /No dividend data/);
  assert.strictEqual(p.els["dividends-expand"].hidden, true, "沒有股利 → 沒有 Show all 鈕");
  assert.ok(svgOf(p), "圖表照樣畫");
});

test("Dashboard shares the directory and latest prices and resets ranges", async () => {
  const page = loadPage({dashboard:true});
  await page.flush();
  const controls = page.els.ranges.children;
  assert.deepEqual(controls.map(b => b.textContent), ["1M","3M","6M","1Y","5Y","All"]);
  assert.equal(controls[1].getAttribute("aria-pressed"), "true");
  assert.match(page.els["chart-note"].textContent, /2,010.00/);
  assert.match(page.els.extremes.textContent, /High .*Low /);
  assert.ok(!page.calls.some(c => c.url.endsWith(".json")));
  const original = countPoints(page);
  controls[0].onclick();
  assert.ok(countPoints(page) < original);
  assert.equal(controls[0].getAttribute("aria-pressed"), "true");
  page.els["zoom-reset"].dispatch("click");
  assert.ok(countPoints(page) > original);
  assert.equal(controls[5].getAttribute("aria-pressed"), "true");
});
