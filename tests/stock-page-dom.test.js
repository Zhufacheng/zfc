/* tests/stock-page-dom.test.js —— 測個股詳情頁第一版（js/stock.js，SPEC 15.6）

   假 DOM 比另外兩支簡單：只有 stock-title／stock-note 兩格＋一支
   /data/stock-list.json 的 fetch。URL 參數走 location.search。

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

function makeEl(id) {
  let text = "";
  const e = { id: id };
  Object.defineProperty(e, "textContent", {
    get: function () { return text; },
    set: function (v) { text = String(v); }
  });
  return e;
}

function loadPage(opts) {
  const o = opts || {};
  const html = readScript(PAGE);
  const els = { "stock-title": makeEl("stock-title"), "stock-note": makeEl("stock-note") };
  const calls = [];
  const sandbox = {
    console: console,
    document: { getElementById: function (id) { return Object.prototype.hasOwnProperty.call(els, id) ? els[id] : null; } },
    location: { search: o.search || "" },
    fetch: function (url) {
      calls.push({ url: url });
      const body = url.indexOf("stock-list.json") >= 0
        ? fs.readFileSync(path.join(REPO, "data/stock-list.json"), "utf-8")
        : "[]";
      return Promise.resolve({ status: 200, text: function () { return Promise.resolve(body); } });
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

test("詳情頁結構：返回鈕指回工具頁，開場無中文字", function () {
  const p = loadPage({ search: "?code=2330" });
  assert.match(p.html, /class="btn"[^>]*href="\/stock-analysis\/"/);
  assert.match(p.html, /Back/);
  assert.doesNotMatch(p.html.replace(/<!--[\s\S]*?-->/g, ""), /[\u4e00-\u9fff]/, "頁面靜態文字全英文（SPEC 12）");
});

test("?code=2330：顯示代碼＋中文名", async function () {
  const p = loadPage({ search: "?code=2330" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "2330 臺積電");
  assert.strictEqual(p.els["stock-note"].textContent, "");
});

test("?code=5534：長虹", async function () {
  const p = loadPage({ search: "?code=5534" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "5534 長虹");
});

test("代碼不在库里：只顯示代碼＋說明", async function () {
  const p = loadPage({ search: "?code=9999" });
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "9999");
  assert.match(p.els["stock-note"].textContent, /not in the database/);
});

test("沒有 code 參數：顯示說明", async function () {
  const p = loadPage({});
  await p.flush();
  assert.strictEqual(p.els["stock-title"].textContent, "Stock");
  assert.match(p.els["stock-note"].textContent, /No stock selected/);
});
