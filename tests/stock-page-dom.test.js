/* tests/stock-page-dom.test.js —— 測個股詳情頁（js/stock.js，SPEC 15.6／15.7／15.8）

   假 DOM 只有 stock-title／stock-note／chart-note／chart／zoom-reset 五格＋
   document.createElementNS（手繪 SVG 圖表）＋事件與 getBoundingClientRect
   （15.8 的縮放／平移用）。/data/stock-list.json 與 price.csv 讀 repo 真檔。

   跑法：node --test tests/*.test.js
*/

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const REPO = path.resolve(__dirname, "..");
const PAGE = "stock-analysis/stock/index.html";

function readScript(rel) { return fs.readFileSync(path.join(REPO, rel), "utf-8"); }
function priceRows(code) {
  const name = code === "5534" ? "長虹" : "臺積電";
  const file = path.join(REPO, "data", code + "_" + name, "price.csv");
  return fs.readFileSync(file, "utf-8").trim().split("\n").length - 1; // 減表頭
}

function makeEl(id, hidden) {
  let text = "";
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
    removeChild: function (c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; },
    // viewBox 座標 1:1，讓縮放／平移的座標換算有定值
    getBoundingClientRect: function () { return { left: 0, top: 0, width: 720, height: 320 }; }
  };
  Object.defineProperty(e, "textContent", {
    get: function () { return text; },
    set: function (v) { text = String(v); }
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
    "zoom-reset": makeEl("zoom-reset", true)
  };
  const calls = [];
  const eventListeners = {};
  const sandbox = {
    console: console,
    document: {
      getElementById: function (id) { return Object.prototype.hasOwnProperty.call(els, id) ? els[id] : null; },
      createElementNS: function (ns, tag) { return makeEl(tag); }
    },
    location: { search: o.search || "" },
    addEventListener: function (t, fn) { (eventListeners[t] = eventListeners[t] || []).push(fn); },
    dispatchEvent: function (ev) { (eventListeners[ev.type] || []).slice().forEach(function (fn) { fn(ev); }); },
    fetch: function (url) {
      calls.push({ url: url });
      if (url.indexOf("stock-list.json") >= 0) {
        return Promise.resolve({ status: 200, text: function () { return Promise.resolve(fs.readFileSync(path.join(REPO, "data/stock-list.json"), "utf-8")); } });
      }
      if (url.indexOf("price.csv") >= 0) {
        const file = path.join(REPO, "data", url.indexOf("5534") >= 0 ? "5534_長虹" : "2330_臺積電", "price.csv");
        if (fs.existsSync(file)) {
          return Promise.resolve({ status: 200, text: function () { return Promise.resolve(fs.readFileSync(file, "utf-8")); } });
        }
      }
      return Promise.resolve({ status: 404, text: function () { return Promise.resolve(""); } });
    },
    URLSearchParams: URLSearchParams,
    Promise: Promise, Math: Math, Date: Date, JSON: JSON,
    setTimeout: setTimeout, setImmediate: setImmediate
  };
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

function countPoints(p) {
  const svg = p.els["chart"].children[0];
  const poly = svg && svg.children.filter(function (c) { return c.getAttribute("points") !== null; })[0];
  return poly ? poly.getAttribute("points").trim().split(/\s+/).length : 0;
}
function pointsString(p) {
  const svg = p.els["chart"].children[0];
  const poly = svg && svg.children.filter(function (c) { return c.getAttribute("points") !== null; })[0];
  return poly ? poly.getAttribute("points") : null;
}
const noop = function () {};
function wheel(p, clientX, deltaY) {
  p.els["chart"].dispatch("wheel", { clientX: clientX, deltaY: deltaY, preventDefault: noop });
}

test("詳情頁結構：返回鈕指回工具頁、有圖表區與 Reset 鈕、開場無中文字", function () {
  const p = loadPage({ search: "?code=2330" });
  assert.match(p.html, /class="btn"[^>]*href="\/stock-analysis\/"/);
  assert.match(p.html, /Back/);
  assert.match(p.html, /id="chart"/);
  assert.match(p.html, /id="zoom-reset"/);
  assert.doesNotMatch(p.html.replace(/<!--[\s\S]*?-->/g, ""), /[\u4e00-\u9fff]/, "頁面靜態文字全英文（SPEC 12）");
});

test("?code=2330：代碼＋中文名", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "2330 臺積電");
  assert.strictEqual(p.els["stock-note"].textContent, "");
});

test("?code=2330：圖表點數＝price.csv 列數（減表頭）", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  assert.ok(p.els["chart"].children.length === 1, "要有 SVG");
  assert.strictEqual(countPoints(p), priceRows("2330"), "折線點數要等于 CSV 資料列數");
  assert.strictEqual(p.els["chart-note"].textContent, "");
  assert.strictEqual(p.els["zoom-reset"].hidden, true, "全範圍時 Reset 鈕隱藏");
});

test("?code=5534：長虹＋圖表點數", async function () {
  const p = loadPage({ search: "?code=5534" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "5534 長虹");
  assert.strictEqual(countPoints(p), priceRows("5534"));
});

test("滾輪縮放：縮小可見範圍（點數變少）、Reset 鈕出現；放大回全範圍", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  const full = priceRows("2330");
  wheel(p, 360, -100); // 縮放進
  await p.flush();
  assert.ok(countPoints(p) < full, "縮放後點數變少");
  assert.strictEqual(p.els["zoom-reset"].hidden, false, "縮放後 Reset 鈕出現");
  wheel(p, 360, 100);  // 放大
  await p.flush();
  assert.strictEqual(countPoints(p), full, "放大回全範圍");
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
