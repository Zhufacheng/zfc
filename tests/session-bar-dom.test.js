/* tests/session-bar-dom.test.js —— 測 js/session-bar.js（首頁與工具頁共用的右上角接線）

   這一層測的是「誰該顯示、誰該藏起來、登出要清什麼、信來了要跳哪」，
   本機沒有圖形瀏覽器，全部靠假 DOM。元素 id 從各頁 HTML 掃出來：
   接線引用了頁面裡不存在的 id 會在這裡爆掉，而不是悄悄斷掉後面幾行。

   跑法：node --test tests/*.test.js
*/

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const REPO = path.resolve(__dirname, "..");
const PAGES = [
  { name: "首頁", file: "index.html", next: "%2F" },
  { name: "工具頁", file: "stock-analysis/index.html", next: "%2Fstock-analysis%2F" }
];

function readScript(rel) { return fs.readFileSync(path.join(REPO, rel), "utf-8"); }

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
  return {
    id: id, hidden: !!hidden, textContent: "", className: "", attrs: {}, dataset: {}, listeners: {},
    setAttribute: function (k, v) { this.attrs[k] = String(v); },
    getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    addEventListener: function (type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    dispatch: function (type, ev) {
      const self = this;
      (this.listeners[type] || []).forEach(function (fn) { fn(ev || { preventDefault: function () {}, target: self }); });
    }
  };
}

const ROUTES = [
  { method: "GET", includes: "/auth/v1/user", status: 200, body: JSON.stringify({ id: "u1", email: "a@b.c" }) },
  { method: "POST", includes: "/auth/v1/logout", status: 204, body: "" },
  { method: "POST", includes: "/auth/v1/token", status: 200,
    body: JSON.stringify({ access_token: "A2", refresh_token: "R2", expires_in: 3600 }) }
];

function makeFetch(routes, calls) {
  return function (url, opts) {
    const method = (opts && opts.method) || "GET";
    const hit = routes.filter(function (r) { return r.method === method && url.indexOf(r.includes) >= 0; })[0];
    calls.push({ method: method, url: url });
    const status = hit ? hit.status : 404;
    const body = hit && hit.body !== undefined ? hit.body : "{}";
    return Promise.resolve({ status: status, text: function () { return Promise.resolve(body); } });
  };
}

function freshSeconds(n) { return Math.floor(Date.now() / 1000) + n; }

function loadPage(page, opts) {
  const o = opts || {};
  const html = readScript(page.file);
  const parsed = parseHtml(html);
  const els = {};
  parsed.ids.forEach(function (id) { els[id] = makeElement(id, parsed.hiddenInitial[id]); });
  const document = {
    getElementById: function (id) { return Object.prototype.hasOwnProperty.call(els, id) ? els[id] : null; },
    querySelectorAll: function () { return []; }
  };
  const calls = [];
  const replaced = [];
  const store = Object.assign({}, o.storage);
  const sandbox = {
    console: console,
    document: document,
    location: { hash: o.hash || "", search: o.search || "",
                replace: function (to) { replaced.push(to); } },
    // session-bar 清身分時發 stock-session-cleared（SPEC 15.5）；這組測試不載入 watchlist.js，no-op 即可
    Event: function (type) { return { type: type }; },
    addEventListener: function () {},
    dispatchEvent: function () {},
    localStorage: {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function (k, v) { store[k] = String(v); },
      removeItem: function (k) { delete store[k]; },
      _store: store
    },
    fetch: makeFetch(o.routes || ROUTES, calls),
    URLSearchParams: URLSearchParams,
    Promise: Promise, Math: Math, Date: Date, JSON: JSON,
    setTimeout: setTimeout, setImmediate: setImmediate
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(readScript("config.js"), ctx);
  vm.runInContext(readScript("js/auth-api.js"), ctx);
  vm.runInContext(readScript("js/session-bar.js"), ctx);

  return {
    els: els, calls: calls, replaced: replaced, store: store, html: html,
    flush: function () {
      return new Promise(function (resolve) {
        let n = 0;
        (function tick() { if (n++ >= 8) return resolve(); setTimeout(tick, 0); })();
      });
    }
  };
}

PAGES.forEach(function (page) {
  const session = { access_token: "A", refresh_token: "R", expires_at: freshSeconds(3600) };

  test(page.name + "：開場未登入只顯示按鈕，這一頁沒有表單", async function () {
    const p = loadPage(page, {});
    await p.flush();
    assert.strictEqual(p.els["auth-guest"].hidden, false, "未登入時右上角是按鈕");
    assert.strictEqual(p.els["auth-user"].hidden, true, "未登入時不顯示登入狀態");
    assert.doesNotMatch(p.html, /<form\b/, "表單全在 /account/，這一頁不該有 <form>");
    assert.doesNotMatch(p.html, /<section[^>]*id="panel-/, "這一頁不該有面板區塊");
  });

  test(page.name + "：右上角只有兩顆連結（Sign in／Sign up），都指向帳號頁並帶本頁當 next", function () {
    const hrefs = (loadPage(page, {}).html.match(/href="\/account\/[^"]*"/g) || []);
    assert.strictEqual(hrefs.length, 2, "右上角只留 Sign in／Sign up（忘記密碼挪進登入表單，2026-11-30 使用者裁決）");
    assert.match(hrefs.join("\n"), /tab=signin/, "要有 Sign in 那格");
    assert.match(hrefs.join("\n"), /tab=signup/, "要有 Sign up 那格");
    assert.doesNotMatch(hrefs.join("\n"), /tab=recover/, "右上角不該再有 Forgot password 連結");
    hrefs.forEach(function (h) { assert.ok(h.indexOf("next=" + page.next) > 0, "next 要指回本頁：" + h); });
  });

  test(page.name + "：開頁就有有效 session → 右上角換成 email ＋ Sign out", async function () {
    const p = loadPage(page, { storage: { "stock.session.v1": JSON.stringify(session) } });
    await p.flush();
    assert.strictEqual(p.els["auth-user"].hidden, false, "已登入要顯示狀態列");
    assert.strictEqual(p.els["auth-guest"].hidden, true, "已登入要收掉按鈕");
    assert.strictEqual(p.els["who-text"].textContent, "a@b.c", "狀態列顯示 email");
  });

  test(page.name + "：登出清掉 localStorage 身分、按鈕回來", async function () {
    const p = loadPage(page, { storage: { "stock.session.v1": JSON.stringify(session) } });
    await p.flush();
    p.els["btn-logout"].dispatch("click");
    await p.flush();
    assert.strictEqual(p.store["stock.session.v1"], undefined, "登出要清掉身分");
    assert.strictEqual(p.els["auth-guest"].hidden, false, "登出後按鈕回來");
    assert.strictEqual(p.els["auth-user"].hidden, true);
    const out = p.calls.filter(function (c) { return c.url.indexOf("/auth/v1/logout") >= 0; });
    assert.strictEqual(out.length, 1, "要真的打 /auth/v1/logout");
  });

  test(page.name + "：session 過期 → 先刷新並寫回新 token", async function () {
    const stale = { access_token: "A", refresh_token: "R", expires_at: freshSeconds(-10) };
    const p = loadPage(page, { storage: { "stock.session.v1": JSON.stringify(stale) } });
    await p.flush();
    const refreshed = JSON.parse(p.store["stock.session.v1"]);
    assert.strictEqual(refreshed.access_token, "A2", "refresh 回的新 token 要寫回");
    assert.strictEqual(refreshed.refresh_token, "R2", "refresh 每次輪替 refresh_token（實測）→ 也要寫回");
    assert.strictEqual(p.els["who-text"].textContent, "a@b.c");
  });

  test(page.name + "：帶著信裡的 fragment 進來 → 原樣轉進 /account/", async function () {
    const p = loadPage(page, { hash: "#access_token=TOK&refresh_token=R1&expires_in=3600&type=recovery" });
    await p.flush();
    assert.deepStrictEqual(p.replaced, ["/account/#access_token=TOK&refresh_token=R1&expires_in=3600&type=recovery"],
                           "接信的是帳號頁，這一頁只負責轉過去");
    assert.strictEqual(p.calls.length, 0, "轉頁前不該打 Supabase");
  });
});
