/* tests/account-dom.test.js —— 測 js/account.js（帳號頁 /account/ 的 DOM 接線，假 DOM，不連網路）

   這一頁是全站唯一的登入／註冊／忘記密碼（2026-11-30 使用者裁決：三個分頁單獨做成一頁，
   工具頁那一套完全搬走），所以要鎖的是：
   ① 開場顯示哪一格（?tab=）、② 登入成功跳回按下按鈕那一頁（?next=）、
   ③ 註冊兩條分岔（收信／已註冊）、④ 信的落點（type=signup／type=recovery 在本頁收尾）。

   元素 id 與分頁從 account/index.html 掃出來：接線引用了頁面裡不存在的 id 會在這裡爆掉。
   跑法：node --test tests/*.test.js
*/

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const REPO = path.resolve(__dirname, "..");
const HTML = fs.readFileSync(path.join(REPO, "account", "index.html"), "utf-8");

function readScript(rel) { return fs.readFileSync(path.join(REPO, rel), "utf-8"); }

function parseIndexHtml() {
  const ids = [];
  const hiddenInitial = {};
  const re = /<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g;
  let m;
  while ((m = re.exec(HTML))) {
    ids.push(m[3]);
    hiddenInitial[m[3]] = /(^|\s)hidden(\s|>|$)/.test(m[2]);
  }
  const tabs = [];
  const reTab = /<button[^>]*class="tab"[^>]*data-panel="([^"]+)"[^>]*>/g;
  while ((m = reTab.exec(HTML))) tabs.push(m[1]);
  const panels = [];
  const rePanel = /<section id="(panel-[^"]+)"/g;
  while ((m = rePanel.exec(HTML))) panels.push(m[1]);
  return { ids: ids, tabs: tabs, panels: panels, hiddenInitial: hiddenInitial };
}

function makeElement(id, hidden) {
  return {
    id: id, hidden: !!hidden, textContent: "", className: "", attrs: {}, dataset: {}, listeners: {},
    _fields: [],
    setAttribute: function (k, v) { this.attrs[k] = String(v); },
    getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    addEventListener: function (type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    dispatch: function (type, ev) {
      const self = this;
      (this.listeners[type] || []).forEach(function (fn) { fn(ev || { preventDefault: function () {}, target: self }); });
    }
  };
}

const SIGNUP_NEW = JSON.stringify({
  id: "u9", role: "authenticated", email: "new@b.c",
  confirmation_sent_at: "2026-11-30T07:56:26.460Z", created_at: "2026-11-30T07:56:26.423Z",
  user_metadata: { email: "new@b.c", email_verified: false, sub: "u9" }
});
const SIGNUP_DUP = JSON.stringify({
  id: "28e90684-8858-4424-b8d5-005c384a04e6", role: "", email: "new@b.c", phone: "",
  confirmation_sent_at: "2026-11-30T07:58:47.928Z", created_at: "2026-11-30T07:58:47.928Z",
  user_metadata: {}, identities: []
});
const TOKEN_OK = JSON.stringify({ access_token: "A", refresh_token: "R", expires_in: 3600 });

const DEFAULT_ROUTES = [
  { method: "GET", includes: "/auth/v1/user", status: 200, body: JSON.stringify({ id: "u1", email: "a@b.c" }) },
  { method: "PUT", includes: "/auth/v1/user", status: 200, body: JSON.stringify({ id: "u1", email: "a@b.c" }) },
  { method: "POST", includes: "/auth/v1/logout", status: 204, body: "" },
  { method: "POST", includes: "/auth/v1/recover", status: 200, body: JSON.stringify({}) },
  { method: "POST", includes: "/auth/v1/signup", status: 200, body: SIGNUP_NEW },
  { method: "POST", includes: "/auth/v1/token", status: 200, body: TOKEN_OK }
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

function loadAccount(opts) {
  const o = opts || {};
  const html = parseIndexHtml();
  const els = {};
  html.ids.forEach(function (id) { els[id] = makeElement(id, html.hiddenInitial[id]); });
  const tabEls = html.tabs.map(function (panelId) {
    const e = makeElement("tab-" + panelId);
    e.dataset.panel = panelId;
    return e;
  });
  const document = {
    getElementById: function (id) { return Object.prototype.hasOwnProperty.call(els, id) ? els[id] : null; },
    querySelectorAll: function (sel) { return sel === ".tab" ? tabEls : []; }
  };

  const calls = [];
  const replaced = [];
  const store = Object.assign({}, o.storage || (o.session ? { "stock.session.v1": JSON.stringify(o.session) } : {}));
  const sandbox = {
    console: console,
    document: document,
    location: { hash: o.hash || "", search: o.search || "", replace: function (to) { replaced.push(to); } },
    history: {
      replaceState: function (state, title, to) {
        const url = new URL(to, "https://zhufacheng.com/account/");
        sandbox.location.search = url.search;
        sandbox.location.hash = url.hash;
      }
    },
    localStorage: {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function (k, v) { store[k] = String(v); },
      removeItem: function (k) { delete store[k]; },
      _store: store
    },
    fetch: makeFetch(o.routes || DEFAULT_ROUTES, calls),
    URLSearchParams: URLSearchParams,
    FormData: function FormData(form) { this._f = (form && form._fields) || []; },
    Promise: Promise, Math: Math, Date: Date, JSON: JSON,
    setTimeout: setTimeout, setImmediate: setImmediate
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.FormData.prototype.forEach = function (cb) { this._f.forEach(function (pair) { cb(pair[1], pair[0]); }); };

  const ctx = vm.createContext(sandbox);
  vm.runInContext(readScript("config.js"), ctx);
  vm.runInContext(readScript("js/auth-api.js"), ctx);
  vm.runInContext(readScript("js/account.js"), ctx);

  return {
    els: els, tabEls: tabEls, calls: calls, replaced: replaced, store: store, sandbox: sandbox,
    visiblePanels: function () { return html.panels.filter(function (id) { return els[id] && els[id].hidden === false; }); },
    flush: function () {
      return new Promise(function (resolve) {
        let n = 0;
        (function tick() { if (n++ >= 8) return resolve(); setTimeout(tick, 0); })();
      });
    }
  };
}

const FRESH = { access_token: "A", refresh_token: "R", expires_at: Math.floor(Date.now() / 1000) + 3600 };

test("開場顯示登入那一格（登入排第一，直接開頁就能登）", async function () {
  const a = loadAccount({});
  await a.flush();
  assert.deepStrictEqual(a.visiblePanels(), ["panel-login"]);
  assert.strictEqual(a.els["tabs"].hidden, false, "未登入時分頁列要可見");
  assert.strictEqual(a.els["whoami"].hidden, true, "未登入時狀態列要隱藏");
  assert.strictEqual(a.tabEls[0].dataset.panel, "panel-login", "登入分頁要排第一");
  assert.strictEqual(a.tabEls[0].getAttribute("aria-selected"), "true");
});

test("?tab= 選開場那一格（右上角連結與 ?tab=recover 都靠它）", async function () {
  const su = loadAccount({ search: "?tab=signup&next=%2F" });
  await su.flush();
  assert.deepStrictEqual(su.visiblePanels(), ["panel-signup"], "?tab=signup → 註冊表單");

  const rec = loadAccount({ search: "?tab=recover&next=%2F" });
  await rec.flush();
  assert.deepStrictEqual(rec.visiblePanels(), ["panel-recover"], "?tab=recover → 忘記密碼表單");

  const junk = loadAccount({ search: "?tab=nope" });
  await junk.flush();
  assert.deepStrictEqual(junk.visiblePanels(), ["panel-login"], "?tab= 不認識就回登入");
});

test("分頁切換更新 tab，保留 next，重新整理後維持選擇", async function () {
  const a = loadAccount({ search: "?tab=signup&next=%2Fstock-analysis%2F" });
  await a.flush();
  a.tabEls[0].dispatch("click");
  assert.deepStrictEqual(a.visiblePanels(), ["panel-login"]);
  assert.strictEqual(a.sandbox.location.search, "?tab=signin&next=%2Fstock-analysis%2F");

  const reloaded = loadAccount({ search: a.sandbox.location.search });
  await reloaded.flush();
  assert.deepStrictEqual(reloaded.visiblePanels(), ["panel-login"]);

  a.tabEls[1].dispatch("click");
  assert.deepStrictEqual(a.visiblePanels(), ["panel-signup"]);
  assert.strictEqual(a.sandbox.location.search, "?tab=signup&next=%2Fstock-analysis%2F");
});

// 2026-11-30 使用者裁決：忘記密碼放進登入表單（Sign in 送出鈕右邊），分頁列只剩兩格
test("分頁列只剩兩格；Forgot password 在登入表單的 Sign in 鈕右邊", function () {
  const nav = (HTML.match(/<nav[^>]*class="tabs"[\s\S]*?<\/nav>/) || [""])[0];
  assert.deepStrictEqual(nav.match(/data-panel="([^"]+)"/g),
                         ['data-panel="panel-login"', 'data-panel="panel-signup"'],
                         "分頁列只剩 Sign in／Sign up");
  const form = (HTML.match(/<form id="form-login"[\s\S]*?<\/form>/) || [""])[0];
  assert.match(form, /<button type="submit">Sign in<\/button>[\s\S]*id="btn-recover"/,
               "Forgot password 要排在送出鈕右邊（同一個 .row 內、送出鈕之後）");
});

test("點登入表單裡的 Forgot password：切到忘記密碼表單，且那張表單真的能用", async function () {
  const a = loadAccount({});
  await a.flush();
  const btn = a.tabEls.filter(function (t) { return t.dataset.panel === "panel-recover"; })[0];
  assert.ok(btn, "登入表單裡要有那顆 Forgot password（class=\"tab\" data-panel=\"panel-recover\"）");
  btn.dispatch("click");
  assert.deepStrictEqual(a.visiblePanels(), ["panel-recover"]);
  a.els["form-recover"]._fields = [["email", "a@b.c"]];
  a.els["form-recover"].dispatch("submit");
  await a.flush();
  assert.match(a.els["msg"].textContent, /reset link sent/i, "切過去後送出重置連結要真的打出去");
});

test("登入成功：寫入身分並跳回按下按鈕那一頁（?next=）", async function () {
  const a = loadAccount({ search: "?tab=signin&next=%2Fstock-analysis%2F" });
  await a.flush();
  a.els["form-login"]._fields = [["email", "a@b.c"], ["password", "secret"]];
  a.els["form-login"].dispatch("submit");
  await a.flush();
  assert.match(a.store["stock.session.v1"], /"access_token":"A"/, "登入要存身分");
  assert.deepStrictEqual(a.replaced, ["/stock-analysis/"], "跳回工具頁");
});

test("登入成功沒帶 next 時跳回首頁", async function () {
  const a = loadAccount({});
  await a.flush();
  a.els["form-login"]._fields = [["email", "a@b.c"], ["password", "secret"]];
  a.els["form-login"].dispatch("submit");
  await a.flush();
  assert.deepStrictEqual(a.replaced, ["/"], "預設回首页");
});

test("從未登入的個人資料頁前往登入，成功後回首頁", async function () {
  const profile = readScript("profile/index.html");
  const href = profile.match(/id="profile-signin" href="([^"]+)"/)[1].replace(/&amp;/g, "&");
  const a = loadAccount({ search: new URL(href, "https://zhufacheng.com").search });
  await a.flush();
  a.els["form-login"]._fields = [["email", "a@b.c"], ["password", "secret"]];
  a.els["form-login"].dispatch("submit");
  await a.flush();
  assert.deepStrictEqual(a.replaced, ["/"]);
});

test("?next= 只認站內路徑：//evil.com 不會被拿去跳外部", async function () {
  const a = loadAccount({ search: "?next=%2F%2Fevil.com" });
  await a.flush();
  a.els["form-login"]._fields = [["email", "a@b.c"], ["password", "secret"]];
  a.els["form-login"].dispatch("submit");
  await a.flush();
  assert.deepStrictEqual(a.replaced, ["/"], "//evil.com 是對外跳轉 → 用預設首頁");
});

test("登入失敗：紅字訊息、留在本頁不跳", async function () {
  const a = loadAccount({ search: "?next=%2F", routes: DEFAULT_ROUTES.map(function (r) {
    return r.includes === "/auth/v1/token"
      ? { method: "POST", includes: "/auth/v1/token", status: 422, body: JSON.stringify({ error_code: "invalid_credentials" }) }
      : r;
  }) });
  await a.flush();
  a.els["form-login"]._fields = [["email", "a@b.c"], ["password", "nope"]];
  a.els["form-login"].dispatch("submit");
  await a.flush();
  assert.match(a.els["msg"].textContent, /wrong email or password/i);
  assert.strictEqual(a.els["msg"].className, "msg err", "錯誤訊息是紅字");
  assert.deepStrictEqual(a.replaced, [], "失敗不跳頁");
});

test("註冊（Confirm email 開著）：新帳號去收信、停在本頁", async function () {
  const a = loadAccount({ search: "?tab=signup&next=%2F" });
  await a.flush();
  a.els["form-signup"]._fields = [["email", "new@b.c"], ["password", "Passw0rd!"], ["confirm_password", "Passw0rd!"]];
  a.els["form-signup"].dispatch("submit");
  await a.flush();
  assert.match(a.els["msg"].textContent, /signed up/i, "新帳號要講註冊完成");
  assert.match(a.els["msg"].textContent, /check your inbox/i, "要告訴使用者去收信");
  assert.strictEqual(a.store["stock.session.v1"], undefined, "沒 token 就不寫身分");
  assert.deepStrictEqual(a.replaced, [], "要收信驗證 → 跳頁沒有意義");
  assert.deepStrictEqual(a.visiblePanels(), ["panel-signup"], "停在他剛用的註冊表單");
});

test("註冊：帳號已存在（佔位回應）→ 紅字已註冊，不是驗證信已寄出", async function () {
  const a = loadAccount({ search: "?tab=signup", routes: DEFAULT_ROUTES.map(function (r) {
    return r.includes === "/auth/v1/signup" ? { method: "POST", includes: "/auth/v1/signup", status: 200, body: SIGNUP_DUP } : r;
  }) });
  await a.flush();
  a.els["form-signup"]._fields = [["email", "new@b.c"], ["password", "Passw0rd!"], ["confirm_password", "Passw0rd!"]];
  a.els["form-signup"].dispatch("submit");
  await a.flush();
  assert.match(a.els["msg"].textContent, /already registered/i);
  assert.strictEqual(a.els["msg"].className, "msg err");
});

test("註冊時兩邊密碼不一致：完全不打網路", async function () {
  const a = loadAccount({ search: "?tab=signup" });
  await a.flush();
  const before = a.calls.length;
  a.els["form-signup"]._fields = [["email", "new@b.c"], ["password", "Passw0rd!"], ["confirm_password", "Other!"]];
  a.els["form-signup"].dispatch("submit");
  await a.flush();
  assert.strictEqual(a.calls.length, before, "比對不過不打 Supabase");
  assert.match(a.els["msg"].textContent, /do not match/i);
});

test("忘記密碼：送出後顯示已寄出，不宣稱送達", async function () {
  const a = loadAccount({ search: "?tab=recover" });
  await a.flush();
  a.els["form-recover"]._fields = [["email", "a@b.c"]];
  a.els["form-recover"].dispatch("submit");
  await a.flush();
  assert.match(a.els["msg"].textContent, /reset link sent/i);
  assert.match(a.els["msg"].textContent, /if this email has an account/i, "200 不含送達回條");
  assert.strictEqual(a.calls.filter(function (c) { return c.url.indexOf("/auth/v1/recover") >= 0; }).length, 1);
});

test("註冊驗證信回來（type=signup）：存 token、顯示登入狀態", async function () {
  const a = loadAccount({ hash: "#access_token=NEWTOK&refresh_token=R9&expires_in=3600&type=signup" });
  await a.flush();
  assert.match(a.store["stock.session.v1"], /"access_token":"NEWTOK"/, "信裡的 token 要存下來");
  assert.strictEqual(a.els["whoami"].hidden, false);
  assert.strictEqual(a.els["who-text"].textContent, "a@b.c");
  assert.deepStrictEqual(a.visiblePanels(), [], "接信後不攤分頁表單");
});

test("重置信回來（type=recovery）：出現設密碼表單，套用後收掉", async function () {
  const a = loadAccount({ hash: "#access_token=TOK&refresh_token=R1&expires_in=3600&type=recovery" });
  await a.flush();
  assert.deepStrictEqual(a.visiblePanels(), ["panel-reset"], "type=recovery 要出現設密碼表單");
  assert.strictEqual(a.els["tabs"].hidden, true, "接信時不顯示分頁列");

  a.els["form-reset"]._fields = [["password", "Newpass!2026"]];
  a.els["form-reset"].dispatch("submit");
  await a.flush();
  assert.deepStrictEqual(a.visiblePanels(), [], "套用後設密碼表單要收掉（2026-11-27 使用者回報）");
  assert.strictEqual(a.els["whoami"].hidden, false, "套用後顯示登入狀態");
  assert.strictEqual(a.calls.filter(function (c) { return c.method === "PUT" && c.url.indexOf("/auth/v1/user") >= 0; }).length, 1,
                     "改密碼打 PUT /auth/v1/user");
});

test("開頁就有 session：只顯示狀態列；登出後分頁回來、身分清掉", async function () {
  const a = loadAccount({ session: FRESH });
  await a.flush();
  assert.strictEqual(a.els["whoami"].hidden, false);
  assert.strictEqual(a.els["tabs"].hidden, true, "已登入時藏起分頁");
  a.els["btn-logout"].dispatch("click");
  await a.flush();
  assert.strictEqual(a.store["stock.session.v1"], undefined, "登出要清掉 localStorage 身分");
  assert.strictEqual(a.els["tabs"].hidden, false, "登出後要有東西可看（回到選中的分頁）");
  assert.deepStrictEqual(a.visiblePanels(), ["panel-login"]);
});

test("帳號頁渲染的文字全英文，且沒有開發資訊行", function () {
  const visible = HTML.replace(/<!--[\s\S]*?-->/g, "");
  assert.doesNotMatch(visible, /[一-鿿]/, "頁面不能出現中文字");
  assert.match(HTML, /<title>Account<\/title>/, "標題是 Account（這一頁不叫 stock-analysis）");
  assert.match(HTML, /href="\/"/, "標題要有一條回首頁的路");
});
