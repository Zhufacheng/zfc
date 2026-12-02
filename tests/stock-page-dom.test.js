/* tests/stock-page-dom.test.js —— 測個股詳情頁（js/stock.js，SPEC 15.6／15.7）

   假 DOM 只有 stock-title／stock-note／chart-note／chart 四格＋
   document.createElementNS（手繪 SVG 圖表）。/data/stock-list.json 與
   price.csv 都讀 repo 裡的真檔，不打網路。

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

function makeEl(id) {
  let text = "";
  const e = { id: id, attrs: {}, children: [], parentNode: null,
              setAttribute: function (k, v) { this.attrs[k] = String(v); },
              getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
              appendChild: function (c) { c.parentNode = this; this.children.push(c); return c; } };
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
    "chart": makeEl("chart")
  };
  const calls = [];
  const sandbox = {
    console: console,
    document: {
      getElementById: function (id) { return Object.prototype.hasOwnProperty.call(els, id) ? els[id] : null; },
      createElementNS: function (ns, tag) { return makeEl(tag); }
    },
    location: { search: o.search || "" },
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
    els: els, calls: calls, html: html,
    flush: function () {
      return new Promise(function (resolve) {
        let n = 0;
        (function tick() { if (n++ >= 8) return resolve(); setTimeout(tick, 0); })();
      });
    }
  };
}

function findPolyline(p) {
  const svg = p.els["chart"].children[0];
  return svg && svg.children.filter(function (c) { return c.getAttribute("points") !== null; })[0];
}

test("詳情頁結構：返回鈕指回工具頁、有圖表區、開場無中文字", function () {
  const p = loadPage({ search: "?code=2330" });
  assert.match(p.html, /class="btn"[^>]*href="\/stock-analysis\/"/);
  assert.match(p.html, /Back/);
  assert.match(p.html, /id="chart"/);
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
  const poly = findPolyline(p);
  assert.ok(poly, "要有 SVG polyline");
  const n = poly.getAttribute("points").trim().split(/\s+/).length;
  assert.strictEqual(n, priceRows("2330"), "折線點數要等于 CSV 資料列數");
  assert.strictEqual(p.els["chart-note"].textContent, "");
});

test("?code=5534：長虹＋圖表點數", async function () {
  const p = loadPage({ search: "?code=5534" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "5534 長虹");
  const poly = findPolyline(p);
  assert.ok(poly, "要有 SVG polyline");
  assert.strictEqual(poly.getAttribute("points").trim().split(/\s+/).length, priceRows("5534"));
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
