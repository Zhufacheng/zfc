/* tests/watchlist-dom.test.js —— 測 js/watchlist.js（工具頁查股＋個人關注清單，SPEC 15）

   假 DOM 比 session-bar 那套多三樣：document.createElement、children／appendChild、
   location.href（未登入按 Add 要跳帳號頁）。搜尋清單讀的是真的 data/stock-list.json，
   Supabase 端點全用假 fetch，不打網路。

   跑法：node --test tests/*.test.js
*/

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const REPO = path.resolve(__dirname, "..");
const PAGE = "stock-analysis/index.html";

function readScript(rel) { return fs.readFileSync(path.join(REPO, rel), "utf-8"); }
function freshSeconds(n) { return Math.floor(Date.now() / 1000) + n; }

function parseHtml(html) {
  const ids = [];
  const hiddenInitial = {};
  const re = /<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g;
  let m;
  while ((m = re.exec(html))) {
    ids.push(m[3]);
    hiddenInitial[m[3]] = /(^|\s)hidden(\s|>|$)/.test(m[2]);
  }
  return { ids: ids, hiddenInitial: hiddenInitial };
}

function makeElement(id, hidden) {
  let text = "";
  const e = {
    id: id, hidden: !!hidden, className: "", value: "", attrs: {}, dataset: {}, listeners: {},
    children: [], parentNode: null,
    setAttribute: function (k, v) { this.attrs[k] = String(v); },
    getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    addEventListener: function (type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    dispatch: function (type, ev) {
      const self = this;
      (this.listeners[type] || []).forEach(function (fn) { fn(ev || { preventDefault: function () {}, target: self }); });
    },
    appendChild: function (c) { c.parentNode = this; this.children.push(c); return c; },
    removeChild: function (c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; }
  };
  // textContent 赋值清掉子節點＝真 DOM 的行為（渲染時靠它清空列表）
  Object.defineProperty(e, "textContent", {
    get: function () { return text; },
    set: function (v) { text = String(v); e.children.length = 0; }
  });
  return e;
}

const DEFAULT_ROUTES = [
  { method: "GET", includes: "stock-list.json", status: 200, body: fs.readFileSync(path.join(REPO, "data/stock-list.json"), "utf-8") },
  { method: "GET", includes: "/auth/v1/user", status: 200, body: JSON.stringify({ id: "u1", email: "a@b.c" }) },
  { method: "GET", includes: "/rest/v1/watchlist", status: 200, body: JSON.stringify([{ code: "2330", added_at: "2026-12-02T08:00:00Z" }]) },
  { method: "POST", includes: "/rest/v1/watchlist", status: 201, body: "" },
  { method: "DELETE", includes: "/rest/v1/watchlist", status: 200, body: "" }
];

function makeFetch(routes, calls) {
  return function (url, opts) {
    const method = (opts && opts.method) || "GET";
    const hit = routes.filter(function (r) { return r.method === method && url.indexOf(r.includes) >= 0; })[0];
    calls.push({ method: method, url: url, init: opts || {} });
    const status = hit ? hit.status : 404;
    const body = hit && hit.body !== undefined ? hit.body : "{}";
    return Promise.resolve({ status: status, text: function () { return Promise.resolve(body); } });
  };
}

function loadPage(opts) {
  const o = opts || {};
  const html = readScript(PAGE);
  const parsed = parseHtml(html);
  const els = {};
  parsed.ids.forEach(function (id) { els[id] = makeElement(id, parsed.hiddenInitial[id]); });
  const nav = [];
  let href = "/stock-analysis/";
  const document = {
    getElementById: function (id) { return Object.prototype.hasOwnProperty.call(els, id) ? els[id] : null; },
    createElement: function () { return makeElement("", false); },
    querySelectorAll: function () { return []; }
  };
  const calls = [];
  const store = Object.assign({}, o.storage);
  const eventListeners = {};
  const sandbox = {
    console: console,
    document: document,
    location: { hash: o.hash || "", search: o.search || "", replace: function (to) { nav.push(to); } },
    Event: function (type) { return { type: type }; },
    addEventListener: function (t, fn) { (eventListeners[t] = eventListeners[t] || []).push(fn); },
    dispatchEvent: function (ev) { (eventListeners[ev.type] || []).slice().forEach(function (fn) { fn(ev); }); },
    localStorage: {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function (k, v) { store[k] = String(v); },
      removeItem: function (k) { delete store[k]; },
      _store: store
    },
    fetch: makeFetch(o.routes || DEFAULT_ROUTES, calls),
    URLSearchParams: URLSearchParams,
    Promise: Promise, Math: Math, Date: Date, JSON: JSON,
    setTimeout: setTimeout, setImmediate: setImmediate
  };
  Object.defineProperty(sandbox.location, "href", {
    get: function () { return href; },
    set: function (v) { href = v; nav.push(v); }
  });
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(readScript("config.js"), ctx);
  vm.runInContext(readScript("js/auth-api.js"), ctx);
  vm.runInContext(readScript("js/session-bar.js"), ctx);
  vm.runInContext(readScript("js/watchlist.js"), ctx);

  return {
    els: els, calls: calls, nav: nav, store: store, html: html,
    flush: function () {
      return new Promise(function (resolve) {
        let n = 0;
        (function tick() { if (n++ >= 8) return resolve(); setTimeout(tick, 0); })();
      });
    }
  };
}

const sessionWithUid = { access_token: "A", refresh_token: "R", expires_at: freshSeconds(3600), user_id: "u1" };
const sessionNoUid = { access_token: "A", refresh_token: "R", expires_at: freshSeconds(3600) };

function typeQuery(p, value) {
  p.els["stock-q"].value = value;
  p.els["stock-q"].dispatch("input");
}
function resultRows(p) { return p.els["stock-results"].children; }
function rowText(li) { return li.children.map(function (c) { return c.textContent; }).join(" | "); }
function rowButton(li, label) {
  return li.children.filter(function (c) { return c.textContent === label && c.listeners && c.listeners.click; })[0];
}
function watchlistRows(p) { return p.els["watchlist-rows"].children; }

test("工具頁結構：搜尋框＋結果列＋清單區，仍沒有 <form>", function () {
  const p = loadPage({});
  assert.match(p.html, /id="stock-q"/);
  assert.match(p.html, /id="stock-results"/);
  assert.match(p.html, /id="watchlist-guest"/);
  assert.match(p.html, /id="watchlist-rows"/);
  assert.match(p.html, /Find a stock/);
  assert.match(p.html, /My watchlist/);
  assert.doesNotMatch(p.html, /<form\b/, "工具頁無表單的斷言（session-bar 測試）要照過");
});

test("開場未登入：清單區顯示 Sign in 提示，不打 /rest/v1/watchlist", async function () {
  const p = loadPage({});
  await p.flush();
  assert.strictEqual(p.els["watchlist-guest"].hidden, false);
  assert.strictEqual(p.els["watchlist-rows"].hidden, true);
  assert.strictEqual(p.calls.filter(function (c) { return c.url.indexOf("/rest/v1/watchlist") >= 0; }).length, 0);
});

test("搜尋比對規則：代碼前綴、名稱子串、無匹配、空輸入", async function () {
  const p = loadPage({});
  await p.flush();
  // 預期數照真清單檔實算（2026-12-04 庫 4 檔→14 檔後，寫死的 1 不再成立）；
  // 規則與 js/watchlist.js 一致：代碼前綴 or 名稱含子串，台／臺 先正規化 臺→台
  const list = JSON.parse(fs.readFileSync(path.join(REPO, "data/stock-list.json"), "utf-8"));
  const normZh = function (s) { return s.toLowerCase().replace(/臺/g, "台"); };
  const expectMatches = function (q) {
    return list.filter(function (s) {
      return normZh(s.code).indexOf(normZh(q)) === 0 || normZh(s.name).indexOf(normZh(q)) >= 0;
    }).length;
  };

  typeQuery(p, "2330");
  assert.strictEqual(resultRows(p).length, expectMatches("2330"));
  assert.match(rowText(resultRows(p)[0]), /2330 台積電/);
  assert.ok(rowButton(resultRows(p)[0], "Add"), "未加入時是 Add 鈕");
  assert.strictEqual(resultRows(p)[0].children[0].href, "/stock-analysis/stock/?code=2330", "名稱連結到個股詳情頁");

  typeQuery(p, "23"); // 代碼前綴（多檔同前綴，照清單數）
  assert.strictEqual(resultRows(p).length, expectMatches("23"));
  assert.ok(resultRows(p).length >= 1);

  typeQuery(p, "5534");
  assert.strictEqual(resultRows(p).length, expectMatches("5534"));
  assert.match(rowText(resultRows(p)[0]), /5534 長虹/);

  typeQuery(p, "台"); // 名稱子串（正規化後含「台」的字）
  assert.strictEqual(resultRows(p).length, expectMatches("台"));
  assert.ok(resultRows(p).length >= 1, "至少台積電");
  typeQuery(p, "電");
  assert.strictEqual(resultRows(p).length, expectMatches("電"));
  assert.ok(resultRows(p).length >= 1, "至少聯電");
  typeQuery(p, "長");
  assert.strictEqual(resultRows(p).length, expectMatches("長"));
  assert.ok(resultRows(p).length >= 1, "至少長虹");

  // 2026-12-04 裁決：台／臺 互相通用——打「臺」也能搜到「台」字的名稱
  typeQuery(p, "臺");
  assert.strictEqual(resultRows(p).length, expectMatches("臺"));
  assert.strictEqual(resultRows(p).length, expectMatches("台"), "臺 與 台 命中同一組");
  typeQuery(p, "臺積電");
  assert.strictEqual(resultRows(p).length, expectMatches("臺積電"));
  assert.match(rowText(resultRows(p)[0]), /2330 台積電/, "輸入「臺積電」命中顯示名「台積電」");

  typeQuery(p, "9999"); // 無匹配
  assert.strictEqual(resultRows(p).length, 1);
  assert.match(resultRows(p)[0].textContent, /No stock matches "9999"/);

  typeQuery(p, ""); // 空輸入：不顯示結果
  assert.strictEqual(resultRows(p).length, 0);
});

test("未登入按 Add → 跳帳號頁（tab=signin ＋ next 指回工具頁），不打 /rest/v1", async function () {
  const p = loadPage({});
  await p.flush();
  typeQuery(p, "2330");
  rowButton(resultRows(p)[0], "Add").dispatch("click");
  assert.deepStrictEqual(p.nav, ["/account/?tab=signin&next=%2Fstock-analysis%2F"]);
  assert.strictEqual(p.calls.filter(function (c) { return c.url.indexOf("/rest/v1/watchlist") >= 0; }).length, 0);
});

test("已登入（session 有 user_id）：拉清單、清單列顯示代碼＋名稱＋日期＋Remove，搜尋結果標 Following", async function () {
  const p = loadPage({ storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();

  const gets = p.calls.filter(function (c) { return c.method === "GET" && c.url.indexOf("/rest/v1/watchlist") >= 0; });
  assert.strictEqual(gets.length, 1);
  assert.strictEqual(gets[0].init.headers.Authorization, "Bearer A");

  const rows = watchlistRows(p);
  assert.strictEqual(rows.length, 1);
  assert.match(rowText(rows[0]), /2330 台積電/);
  assert.strictEqual(rows[0].children.length, 2, "清單列只有名稱＋Remove（added 時間不顯示，2026-12-02 裁決）");
  assert.strictEqual(rows[0].children[0].href, "/stock-analysis/stock/?code=2330", "清單名稱也要連結到個股詳情頁");
  const removeBtn = rowButton(rows[0], "Remove");
  assert.ok(removeBtn, "清單列要有 Remove 鈕");
  assert.match(removeBtn.className, /row-end/, "Remove 要靠最右（margin-left:auto）");

  typeQuery(p, "2330");
  const r = resultRows(p)[0];
  assert.ok(r.children.some(function (c) { return c.textContent === "Following"; }), "已在清單的搜尋結果標 Following");
  assert.ok(!rowButton(r, "Add"), "已在清單的不該再有 Add 鈕");
});

test("舊 session（沒有 user_id）：whoami 補一筆並存回 localStorage", async function () {
  const p = loadPage({ storage: { "stock.session.v1": JSON.stringify(sessionNoUid) } });
  await p.flush();
  const whoamis = p.calls.filter(function (c) { return c.url.indexOf("/auth/v1/user") >= 0; });
  assert.ok(whoamis.length >= 1, "沒有 user_id 要先 whoami");
  const stored = JSON.parse(p.store["stock.session.v1"]);
  assert.strictEqual(stored.user_id, "u1", "補到的 user_id 要存回");
});

test("登入狀態按 Add：POST /rest/v1/watchlist 帶 user_id＋code，清單多一列、搜尋結果轉 Following", async function () {
  const p = loadPage({ storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  typeQuery(p, "5534");
  rowButton(resultRows(p)[0], "Add").dispatch("click");
  await p.flush();

  const posts = p.calls.filter(function (c) { return c.method === "POST" && c.url.indexOf("/rest/v1/watchlist") >= 0; });
  assert.strictEqual(posts.length, 1);
  assert.deepStrictEqual(JSON.parse(posts[0].init.body), [{ user_id: "u1", code: "5534" }]);
  assert.strictEqual(posts[0].init.headers.Authorization, "Bearer A");

  assert.ok(watchlistRows(p).some(function (li) { return rowText(li).indexOf("5534 長虹") >= 0; }), "清單要出現 5534");
  typeQuery(p, "5534");
  assert.ok(resultRows(p)[0].children.some(function (c) { return c.textContent === "Following"; }));
});

test("重複加入（409 主鍵衝突）：當成功處理，不報錯", async function () {
  const routes = DEFAULT_ROUTES.map(function (r) {
    if (r.method === "POST" && r.includes === "/rest/v1/watchlist") return { method: "POST", includes: "/rest/v1/watchlist", status: 409, body: "{}" };
    return r;
  });
  const p = loadPage({ routes: routes, storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  typeQuery(p, "5534");
  rowButton(resultRows(p)[0], "Add").dispatch("click");
  await p.flush();
  assert.ok(resultRows(p)[0].children.some(function (c) { return c.textContent === "Following"; }), "409 要當成功：顯示 Following");
  assert.ok(p.els["msg"].className.indexOf("err") < 0, "409 不是錯誤");
  assert.strictEqual(p.els["msg"].textContent, "");
});

test("清單列按 Remove：DELETE 帶 user_id＋code，該列消失，搜尋結果回到 Add", async function () {
  const p = loadPage({ storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  const row = watchlistRows(p).filter(function (li) { return rowText(li).indexOf("2330") >= 0; })[0];
  rowButton(row, "Remove").dispatch("click");
  await p.flush();

  const dels = p.calls.filter(function (c) { return c.method === "DELETE" && c.url.indexOf("/rest/v1/watchlist") >= 0; });
  assert.strictEqual(dels.length, 1);
  assert.match(dels[0].url, /user_id=eq\.u1/);
  assert.match(dels[0].url, /code=eq\.2330/);

  const left = watchlistRows(p);
  assert.strictEqual(left.length, 1);
  assert.match(left[0].textContent, /Your watchlist is empty/);

  typeQuery(p, "2330");
  assert.ok(rowButton(resultRows(p)[0], "Add"), "移除後搜尋結果要能再加");
});

test("session 過期：先刷新、寫回新 token，清單照拉", async function () {
  const routes = DEFAULT_ROUTES.concat([
    { method: "POST", includes: "/auth/v1/token", status: 200,
      body: JSON.stringify({ access_token: "A2", refresh_token: "R2", expires_in: 3600, expires_at: freshSeconds(3600), user: { id: "u1" } }) }
  ]);
  const p = loadPage({ routes: routes, storage: { "stock.session.v1": JSON.stringify({ access_token: "A", refresh_token: "R", expires_at: freshSeconds(-10) }) } });
  await p.flush();
  const stored = JSON.parse(p.store["stock.session.v1"]);
  assert.strictEqual(stored.access_token, "A2");
  assert.strictEqual(stored.refresh_token, "R2");
  const gets = p.calls.filter(function (c) { return c.method === "GET" && c.url.indexOf("/rest/v1/watchlist") >= 0; });
  assert.strictEqual(gets.length, 1, "刷新完要拉到清單");
  assert.strictEqual(gets[0].init.headers.Authorization, "Bearer A2");
});

test("登出：事件通知清單立刻收掉，回到未登入提示", async function () {
  const p = loadPage({ storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  assert.ok(watchlistRows(p).some(function (li) { return rowText(li).indexOf("2330") >= 0; }), "登出前清單要顯示");
  p.els["btn-logout"].dispatch("click");
  await p.flush();
  assert.strictEqual(p.store["stock.session.v1"], undefined, "登出清掉身分");
  assert.strictEqual(p.els["watchlist-guest"].hidden, false, "登出後回到未登入提示");
  assert.strictEqual(p.els["watchlist-rows"].hidden, true);
  assert.strictEqual(p.els["watchlist-rows"].children.length, 0, "清單列要清掉");
});

test("清單拉取失敗（表還沒建 → 404）：照實顯示錯誤，不假裝空清單", async function () {
  const routes = DEFAULT_ROUTES.map(function (r) {
    if (r.method === "GET" && r.includes === "/rest/v1/watchlist") return { method: "GET", includes: "/rest/v1/watchlist", status: 404, body: JSON.stringify({ code: "PGRST205" }) };
    return r;
  });
  const p = loadPage({ routes: routes, storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  assert.match(p.els["msg"].textContent, /Could not load your watchlist \(HTTP 404\)/);
  assert.match(p.els["msg"].className, /err/);
});

test("whoami 回 403（session 被撤銷）：清掉本地身分、退回未登入", async function () {
  const routes = DEFAULT_ROUTES.map(function (r) {
    if (r.method === "GET" && r.includes === "/auth/v1/user") return { method: "GET", includes: "/auth/v1/user", status: 403, body: JSON.stringify({ error_code: "session_not_found" }) };
    return r;
  });
  const p = loadPage({ routes: routes, storage: { "stock.session.v1": JSON.stringify(sessionNoUid) } });
  await p.flush();
  assert.strictEqual(p.store["stock.session.v1"], undefined, "身分要清掉");
  assert.strictEqual(p.els["watchlist-guest"].hidden, false);
  assert.match(p.els["msg"].textContent, /Please sign in again/);
});
