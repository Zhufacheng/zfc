/* tests/home-dom.test.js —— 測 js/home.js（首頁 / 的 DOM 接線，假 DOM，不連網路）

   為什麼要這一層：首頁與 /stock-analysis/ 是兩頁，共用的只有 localStorage 裡那支 session。
   「首頁只放入口與登入鈕」「按按鈕才展開表單」「信回來的落點在首頁」這三條都是渲染層行為，
   本機沒有圖形瀏覽器，只能靠假 DOM 鎖住。

   元素 id 清單從 index.html 掃出來：home.js 引用了 HTML 裡不存在的 id 會在這裡爆掉。
   跑法：node --test tests/*.test.js
*/

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const REPO = path.resolve(__dirname, "..");
const HTML = fs.readFileSync(path.join(REPO, "index.html"), "utf-8");

function readScript(rel) {
  return fs.readFileSync(path.join(REPO, rel), "utf-8");
}

function parseHtml() {
  const ids = [];
  const hiddenInitial = {};
  const re = /<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g;
  let m;
  while ((m = re.exec(HTML))) {
    ids.push(m[3]);
    hiddenInitial[m[3]] = /(^|\s)hidden(\s|>|$)/.test(m[2]);
  }
  const panels = [];
  const rePanel = /<section id="(panel-[^"]+)"/g;
  while ((m = rePanel.exec(HTML))) panels.push(m[1]);
  return { ids: ids, panels: panels, hiddenInitial: hiddenInitial };
}

function makeElement(id, hidden) {
  return {
    id: id,
    hidden: !!hidden,
    textContent: "",
    className: "",
    attrs: {},
    dataset: {},
    listeners: {},
    _fields: [],
    setAttribute: function (k, v) { this.attrs[k] = String(v); },
    getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    addEventListener: function (type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    dispatch: function (type, ev) {
      const self = this;
      (this.listeners[type] || []).forEach(function (fn) {
        fn(ev || { preventDefault: function () {}, target: self });
      });
    }
  };
}

function makeLocalStorage(initial) {
  const store = Object.assign({}, initial);
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; },
    _store: store
  };
}

function makeFetch(routes, calls) {
  return function (url, opts) {
    const method = (opts && opts.method) || "GET";
    const hit = routes.filter(function (r) {
      return r.method === method && url.indexOf(r.includes) >= 0;
    })[0];
    calls.push({ method: method, url: url });
    const status = hit ? hit.status : 404;
    const body = hit && hit.body !== undefined ? hit.body : "{}";
    return Promise.resolve({
      status: status,
      text: function () { return Promise.resolve(body); }
    });
  };
}

const DEFAULT_ROUTES = [
  { method: "GET", includes: "/auth/v1/user", status: 200, body: JSON.stringify({ id: "u1", email: "a@b.c" }) },
  { method: "PUT", includes: "/auth/v1/user", status: 200, body: JSON.stringify({ id: "u1", email: "a@b.c" }) },
  { method: "POST", includes: "/auth/v1/logout", status: 204, body: "" },
  { method: "POST", includes: "/auth/v1/signup", status: 200,
    body: JSON.stringify({ id: "u9", role: "authenticated", email: "a@b.c",
                           user_metadata: { email: "a@b.c", email_verified: false, sub: "u9" } }) },
  { method: "POST", includes: "/auth/v1/recover", status: 200, body: JSON.stringify({}) },
  { method: "POST", includes: "/auth/v1/token", status: 200,
    body: JSON.stringify({ access_token: "A", refresh_token: "R", expires_in: 3600 }) }
];

function loadHome(opts) {
  const o = opts || {};
  const html = parseHtml();
  const els = {};
  html.ids.forEach(function (id) { els[id] = makeElement(id, html.hiddenInitial[id]); });
  const document = {
    getElementById: function (id) { return Object.prototype.hasOwnProperty.call(els, id) ? els[id] : null; },
    querySelectorAll: function () { return []; }
  };

  const calls = [];
  const sandbox = {
    console: console,
    document: document,
    location: { hash: o.hash || "", search: "" },
    localStorage: makeLocalStorage(o.storage || (o.session ? { "stock.session.v1": JSON.stringify(o.session) } : {})),
    fetch: makeFetch(o.routes || DEFAULT_ROUTES, calls),
    URLSearchParams: URLSearchParams,
    FormData: function FormData(form) { this._f = (form && form._fields) || []; },
    Promise: Promise,
    Math: Math,
    Date: Date,
    JSON: JSON,
    setTimeout: setTimeout,
    setImmediate: setImmediate
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.FormData.prototype.forEach = function (cb) {
    this._f.forEach(function (pair) { cb(pair[1], pair[0]); });
  };

  const ctx = vm.createContext(sandbox);
  vm.runInContext(readScript("config.js"), ctx);
  vm.runInContext(readScript("js/auth-api.js"), ctx);
  vm.runInContext(readScript("js/home.js"), ctx);

  return {
    els: els,
    calls: calls,
    sandbox: sandbox,
    visiblePanels: function () {
      return html.panels.filter(function (id) { return els[id] && els[id].hidden === false; });
    },
    flush: function () {
      return new Promise(function (resolve) {
        let n = 0;
        (function tick() {
          if (n++ >= 8) return resolve();
          setTimeout(tick, 0);
        })();
      });
    }
  };
}

test("開場只有入口與登入鈕：三個表單全收著，右上角是兩顆按鈕", async function () {
  const home = loadHome({});
  await home.flush();
  assert.deepStrictEqual(home.visiblePanels(), [], "開場不攤任何表單");
  assert.strictEqual(home.els["auth-guest"].hidden, false, "未登入時右上角是 Sign in／Sign up");
  assert.strictEqual(home.els["auth-user"].hidden, true, "未登入時不顯示登入狀態列");
});

test("按右上角按鈕才展開表單，三顆互斥", async function () {
  const home = loadHome({});
  await home.flush();
  home.els["btn-signin"].dispatch("click");
  assert.deepStrictEqual(home.visiblePanels(), ["panel-signin"]);
  home.els["btn-recover"].dispatch("click");
  assert.deepStrictEqual(home.visiblePanels(), ["panel-recover"], "Forgot password 排在 Sign in 旁邊（2026-11-30 使用者裁決）");
  home.els["btn-signup"].dispatch("click");
  assert.deepStrictEqual(home.visiblePanels(), ["panel-signup"]);
});

test("首頁 Forgot password：送出後顯示已寄出，不宣稱送達", async function () {
  const home = loadHome({});
  await home.flush();
  home.els["btn-recover"].dispatch("click");
  home.els["form-recover"]._fields = [["email", "a@b.c"]];
  home.els["form-recover"].dispatch("submit");
  await home.flush();

  const post = home.calls.filter(function (c) { return c.method === "POST" && c.url.indexOf("/auth/v1/recover") >= 0; });
  assert.strictEqual(post.length, 1, "打 POST /auth/v1/recover");
  assert.match(home.els["msg"].textContent, /reset link sent/i, "要說寄了重置信");
  assert.match(home.els["msg"].textContent, /if this email has an account/i, "200 不含送達回條 → 不能宣稱已送達");
});

test("已進頁面就有 session：右上角換成 email ＋ Sign out；登出後清掉身分", async function () {
  const home = loadHome({ session: { access_token: "A", refresh_token: "R", expires_at: Math.floor(Date.now() / 1000) + 3600 } });
  await home.flush();
  assert.strictEqual(home.els["auth-user"].hidden, false, "有 session 要顯示登入狀態");
  assert.strictEqual(home.els["auth-guest"].hidden, true, "已登入時收掉 Sign in／Sign up");
  assert.strictEqual(home.els["who-text"].textContent, "a@b.c", "狀態列顯示 email");

  home.els["btn-logout"].dispatch("click");
  await home.flush();
  assert.strictEqual(home.sandbox.localStorage.getItem("stock.session.v1"), null, "登出要清掉 localStorage 身分");
  assert.strictEqual(home.els["auth-guest"].hidden, false, "登出後按鈕回來");
  assert.strictEqual(home.els["auth-user"].hidden, true);
});

test("登入成功寫入身分、表單收起；失敗顯示紅字", async function () {
  const home = loadHome({});
  await home.flush();
  home.els["btn-signin"].dispatch("click");
  home.els["form-signin"]._fields = [["email", "a@b.c"], ["password", "secret"]];
  home.els["form-signin"].dispatch("submit");
  await home.flush();
  assert.match(home.sandbox.localStorage._store["stock.session.v1"], /"access_token":"A"/, "登入要存身分");
  assert.deepStrictEqual(home.visiblePanels(), [], "登入成功後表單要收起");
  assert.strictEqual(home.els["who-text"].textContent, "a@b.c");

  const bad = loadHome({ routes: DEFAULT_ROUTES.map(function (r) {
    return r.includes === "/auth/v1/token" ? { method: "POST", includes: "/auth/v1/token", status: 422, body: JSON.stringify({ error_code: "invalid_credentials" }) } : r;
  }) });
  await bad.flush();
  bad.els["btn-signin"].dispatch("click");
  bad.els["form-signin"]._fields = [["email", "a@b.c"], ["password", "nope"]];
  bad.els["form-signin"].dispatch("submit");
  await bad.flush();
  assert.match(bad.els["msg"].textContent, /wrong email or password/i, "422 要翻成看得懂的一句話");
  assert.strictEqual(bad.els["msg"].className, "msg err", "錯誤訊息是紅字");
});

test("註冊（Confirm email 開著）：新帳號去收信、帳號已存在顯示紅字，兩者都不攤開表單", async function () {
  const home = loadHome({});
  await home.flush();
  home.els["btn-signup"].dispatch("click");
  home.els["form-signup"]._fields = [["email", "a@b.c"], ["password", "Passw0rd!"], ["confirm_password", "Passw0rd!"]];
  home.els["form-signup"].dispatch("submit");
  await home.flush();
  assert.match(home.els["msg"].textContent, /signed up/i, "新帳號要講註冊完成");
  assert.match(home.els["msg"].textContent, /check your inbox/i, "要告訴使用者去收信");
  assert.deepStrictEqual(home.visiblePanels(), [], "註冊後表單收起");

  const dup = loadHome({ routes: DEFAULT_ROUTES.map(function (r) {
    return r.includes === "/auth/v1/signup"
      ? { method: "POST", includes: "/auth/v1/signup", status: 200, body: JSON.stringify({ id: "x", role: "", email: "a@b.c", user_metadata: {} }) }
      : r;
  }) });
  await dup.flush();
  dup.els["btn-signup"].dispatch("click");
  dup.els["form-signup"]._fields = [["email", "a@b.c"], ["password", "Passw0rd!"], ["confirm_password", "Passw0rd!"]];
  dup.els["form-signup"].dispatch("submit");
  await dup.flush();
  assert.match(dup.els["msg"].textContent, /already registered/i, "佔位回應＝帳號已存在，不能說驗證信已寄出");
  assert.strictEqual(dup.els["msg"].className, "msg err", "已註冊是紅字（2026-11-30 使用者裁決）");
});

test("註冊驗證信落在首頁（type=signup）：存 token 並顯示登入狀態", async function () {
  const home = loadHome({ hash: "#access_token=NEWTOK&refresh_token=R9&expires_in=3600&type=signup" });
  await home.flush();
  assert.match(home.sandbox.localStorage._store["stock.session.v1"], /"access_token":"NEWTOK"/, "信裡的 token 要存下來");
  assert.strictEqual(home.els["auth-user"].hidden, false, "驗證成功後是已登入狀態");
  assert.strictEqual(home.els["who-text"].textContent, "a@b.c");
});

test("重置信落在首頁（type=recovery）：出現設密碼表單，套用後收起", async function () {
  const home = loadHome({ hash: "#access_token=TOK&refresh_token=R1&expires_in=3600&type=recovery" });
  await home.flush();
  assert.deepStrictEqual(home.visiblePanels(), ["panel-reset"], "type=recovery 要出現設密碼表單");

  home.els["form-reset"]._fields = [["password", "Newpass!2026"]];
  home.els["form-reset"].dispatch("submit");
  await home.flush();
  assert.deepStrictEqual(home.visiblePanels(), [], "套用後設密碼表單要收掉");
  assert.strictEqual(home.els["auth-user"].hidden, false, "套用後顯示登入狀態");
  const put = home.calls.filter(function (c) { return c.method === "PUT" && c.url.indexOf("/auth/v1/user") >= 0; });
  assert.strictEqual(put.length, 1, "改密碼打 PUT /auth/v1/user");
});

test("首頁與 app 頁共用同一支 session（同一 origin，鍵取自 config.js）", function () {
  const key = vm.runInNewContext(readScript("config.js") + "\n;window.STOCK_CONFIG", { window: {} }).session_storage_key;
  assert.strictEqual(key, "stock.session.v1");
  assert.match(readScript("js/home.js"), /cfg\.session_storage_key/, "home.js 要用 config 的鍵，不寫死字串");
  assert.match(readScript("js/app.js"), /cfg\.session_storage_key/, "app.js 用同一個鍵 → 登一次兩頁都認得");
});

test("首頁渲染的文字全英文，且入口指向 /stock-analysis/", function () {
  const visible = HTML.replace(/<!--[\s\S]*?-->/g, "");
  assert.doesNotMatch(visible, /[一-鿿]/, "首頁不能出現中文字（開發資訊行也不要）");
  assert.match(HTML, /href="\/stock-analysis\/"/, "入口連結要指向 /stock-analysis/");
  assert.match(HTML, /<title>zhufacheng<\/title>/, "首頁標題是 zhufacheng，不是 stock-analysis");
});
