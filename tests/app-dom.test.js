/* tests/app-dom.test.js —— 測 js/app.js 的 DOM 接線（假 DOM，不連網路）

   為什麼要這一層：`node --test tests/auth-api.test.js` 測的是純邏輯，`app.js` 里的
   「誰該顯示、誰該藏起來」完全沒覆蓋，而 2026-11-27 使用者在瀏覽器裡抓到的三個問題
   （進頁面看不到登入表單、套用新密碼後設密碼面板還留著、最下面那行字）全部在这一層。

   假 DOM 的 id 清單是**從 index.html 掃出來的**：app.js 若引用了 HTML 裡不存在的 id
   （例如 footer 被刪掉卻還去取 #backend-note），會在這裡爆掉，而不是悄悄斷掉後面幾行。

   跑法：node --test tests/*.test.js
*/

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const REPO = path.resolve(__dirname, "..");
// 2026-11-30：app 那頁搬到 /stock-analysis/，根目錄 index.html 是首頁（首頁的測試在 tests/home-dom.test.js）
const HTML = fs.readFileSync(path.join(REPO, "stock-analysis", "index.html"), "utf-8");

function readScript(rel) {
  return fs.readFileSync(path.join(REPO, rel), "utf-8");
}

/** 掃 index.html 取得元素與分頁（順序＝文件順序，與真瀏覽器一致）。
    元素的初始 `hidden` 也從 HTML 讀——真瀏覽器開場就是照 HTML 的 hidden 屬性渲染。 */
function parseIndexHtml() {
  const ids = [];
  const hiddenInitial = {};
  const re = /<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g;
  let m;
  while ((m = re.exec(HTML))) {
    ids.push(m[3]);
    hiddenInitial[m[3]] = /(^|\s)hidden(\s|>|$)/.test(m[2]);
  }

  // 每顆 .tab 記下面板與它自己的 id：有 id 的要沿用 `els` 裡那一個，
  // 否則假 DOM 會出現兩個物件（真瀏覽器是同一個節點），JS 用 id 關掉的隱藏測試會假敗。
  const tabs = [];
  const reTab = /<button([^>]*class="tab"[^>]*data-panel="([^"]+)"[^>]*)>/g;
  let mt;
  while ((mt = reTab.exec(HTML))) {
    const idm = /id="([^"]+)"/.exec(mt[1]);
    tabs.push({ panel: mt[2], id: idm ? idm[1] : null });
  }

  // 分頁列（.tabs 內）那一組：右上角的 Forgot password 也是 .tab，但它不在分頁列裡，
  // app.js 的開場那一格是從這一組找的，測試要能重現同樣的區分。
  const navBlock = (HTML.match(/<nav[^>]*class="[^"]*\btabs\b[^"]*"[\s\S]*?<\/nav>/) || [""])[0];
  const navTabs = [];
  const reNav = /<button[^>]*data-panel="([^"]+)"[^>]*>/g;
  while ((m = reNav.exec(navBlock))) navTabs.push(m[1]);

  const panels = [];
  const rePanel = /<section id="(panel-[^"]+)"/g;
  while ((m = rePanel.exec(HTML))) panels.push(m[1]);

  return { ids: ids, tabs: tabs, navTabs: navTabs, panels: panels, hiddenInitial: hiddenInitial };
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
    _fields: [], // 表單欄位 [name, value]，測試直接設值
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

/**
 * 依路由表造假 fetch。routes: [{method, includes, status, body}]，第一條比中的生效。
 */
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
    body: JSON.stringify({ access_token: "A", refresh_token: "R", expires_in: 3600, user: { id: "u1", email: "a@b.c" } }) },
  { method: "POST", includes: "/auth/v1/token", status: 200, body: JSON.stringify({}) }
];

function loadApp(opts) {
  const o = opts || {};
  const html = parseIndexHtml();
  const els = {};
  html.ids.forEach(function (id) { els[id] = makeElement(id, html.hiddenInitial[id]); });
  const byPanel = {};
  const allTabEls = html.tabs.map(function (t) {
    const e = (t.id && els[t.id]) ? els[t.id]
      : (els[t.panel.replace(/^panel-/, "tab-")] || makeElement("tab-" + t.panel));
    e.dataset.panel = t.panel;
    byPanel[t.panel] = e;
    return e;
  });
  // tabEls 只含分頁列那一組（測試點的就是這兩顆）；".tab" 那組含右上角那顆
  const tabEls = html.navTabs.map(function (panelId) { return byPanel[panelId]; });
  // index.html 的分頁按鈕本身也是元素：id 由 tab 順序補（app.js 用 querySelectorAll）
  const document = {
    getElementById: function (id) { return Object.prototype.hasOwnProperty.call(els, id) ? els[id] : null; },
    querySelectorAll: function (sel) {
      if (sel === ".tab") return allTabEls;
      if (sel === ".tabs .tab") return tabEls;
      return [];
    }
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
  vm.runInContext(readScript("js/app.js"), ctx);

  return {
    els: els,
    tabEls: tabEls,
    // 右上角那顆 Forgot password：帶 class="tab"（接線走 querySelectorAll），同時也是 #btn-recover。
    // 假 DOM 已讓兩者指向同一個物件（見 parseIndexHtml），點得動也測得到隱藏狀態。
    recoverBtn: byPanel["panel-recover"],
    calls: calls,
    sandbox: sandbox,
    visiblePanels: function () {
      return html.panels.filter(function (id) { return els[id] && els[id].hidden === false; });
    },
    flush: function () {
      // app.js 全是 Promise 鏈，多輪巨集任務才跑得完（whoami 那一段要等 fetch Resolve）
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

test("進頁面就顯示登入表單（不需要點分頁）", async function () {
  const app = loadApp({});
  await app.flush();
  assert.deepStrictEqual(app.visiblePanels(), ["panel-login"]);
  assert.strictEqual(app.els["tabs"].hidden, false, "未登入時分頁列要可見");
  assert.strictEqual(app.els["whoami"].hidden, true, "未登入時狀態列要隱藏");
  assert.strictEqual(app.tabEls[0].dataset.panel, "panel-login", "登入分頁要排第一");
  assert.strictEqual(app.tabEls[0].getAttribute("aria-selected"), "true");
});

// 2026-11-30 使用者裁決：Forgot password 從分頁列搬到右上角，分頁列剩 Sign in／Sign up
test("分頁列只剩兩格，且右上角那顆搶不到開場（開場仍是登入表單）", async function () {
  const app = loadApp({});
  await app.flush();
  assert.deepStrictEqual(app.tabEls.map(function (t) { return t.dataset.panel; }),
                         ["panel-login", "panel-signup"], "分頁列只剩 Sign in／Sign up");
  assert.ok(app.recoverBtn, "右上角要有 Forgot password（class=\"tab\" data-panel=\"panel-recover\"）");
  assert.strictEqual(app.els["btn-recover"].hidden, false, "未登入時右上角按鈕要可見");
  assert.strictEqual(app.recoverBtn.getAttribute("aria-selected"), "false", "右上角那顆不能變成選中的那一格");
  assert.deepStrictEqual(app.visiblePanels(), ["panel-login"], "開場顯示的還是登入表單");
});

test("點右上角 Forgot password：顯示重置信表單，分頁那兩格不亮", async function () {
  const app = loadApp({});
  await app.flush();
  app.recoverBtn.dispatch("click");
  assert.deepStrictEqual(app.visiblePanels(), ["panel-recover"]);
  assert.strictEqual(app.recoverBtn.getAttribute("aria-selected"), "true");
  assert.strictEqual(app.tabEls[0].getAttribute("aria-selected"), "false");
});

test("已登入時右上角的 Forgot password 與分頁列一起藏起來", async function () {
  const app = loadApp({ session: { access_token: "A", refresh_token: "R", expires_at: Math.floor(Date.now() / 1000) + 3600 } });
  await app.flush();
  assert.strictEqual(app.recoverBtn.hidden, true, "已登入不顯示 Forgot password（原本它在分頁列裡會被一起藏掉）");
  assert.strictEqual(app.els["tabs"].hidden, true);
});

test("分頁切換：點註冊只显示註冊", async function () {
  const app = loadApp({});
  await app.flush();
  app.tabEls[1].dispatch("click");
  assert.deepStrictEqual(app.visiblePanels(), ["panel-signup"]);
  app.tabEls[0].dispatch("click");
  assert.deepStrictEqual(app.visiblePanels(), ["panel-login"]);
});

test("登出後要有東西可看（回到選中的分頁，不能整頁空白）", async function () {
  const app = loadApp({ session: { access_token: "A", refresh_token: "R", expires_at: Math.floor(Date.now() / 1000) + 3600 } });
  await app.flush();
  assert.strictEqual(app.els["whoami"].hidden, false, "有 session 時顯示狀態列");
  assert.strictEqual(app.els["tabs"].hidden, true, "已登入時藏起分頁");
  app.els["btn-logout"].dispatch("click");
  await app.flush();
  assert.strictEqual(app.els["whoami"].hidden, true);
  assert.deepStrictEqual(app.visiblePanels(), ["panel-login"]);
  assert.strictEqual(app.sandbox.localStorage.getItem("stock.session.v1"), null, "登出要清掉 localStorage 身分");
});

test("點信回來：只顯示設密碼面板；套用後收掉", async function () {
  const app = loadApp({ hash: "#access_token=TOK&refresh_token=R1&expires_in=3600&type=recovery" });
  await app.flush();
  assert.strictEqual(app.els["panel-reset"].hidden, false, "type=recovery 要出現設密碼面板");
  assert.deepStrictEqual(app.visiblePanels(), ["panel-reset"], " recovery 時不顯示註冊/登入/忘記密碼");
  assert.strictEqual(app.els["tabs"].hidden, true);

  app.els["form-reset"]._fields = [["password", "Newpass!2026"]];
  app.els["form-reset"].dispatch("submit");
  await app.flush();

  assert.strictEqual(app.els["panel-reset"].hidden, true, "套用成功後設密碼面板要收掉（2026-11-27 使用者回報）");
  assert.strictEqual(app.els["whoami"].hidden, false, "套用後顯示登入狀態");
  assert.strictEqual(app.els["who-text"].textContent, "a@b.c", "狀態列顯示 email（頁面不再顯示顯示名稱）");
  const put = app.calls.filter(function (c) { return c.method === "PUT" && c.url.indexOf("/auth/v1/user") >= 0; });
  assert.strictEqual(put.length, 1, "改密碼打 PUT /auth/v1/user");
});

test("页面底部不再有 backend-note（那行字已删）", async function () {
  assert.doesNotMatch(HTML, /backend-note/, "index.html 裡不該再有 #backend-note");
  assert.doesNotMatch(readScript("js/app.js"), /backend-note/, "app.js 裡不該再取 #backend-note");
  const app = loadApp({});
  await app.flush();
  assert.ok(app.calls.length >= 0); // 載入過程沒炸（引用不存在的 id 會在這裡噴出來）
});

test("Confirm email 關著（現況）：註冊回有 session → 註冊即登入，頁面不再寫 profile", async function () {
  const app = loadApp({});
  await app.flush();
  app.els["form-signup"]._fields = [["email", "a@b.c"], ["password", "Passw0rd!"], ["confirm_password", "Passw0rd!"]];
  app.els["form-signup"].dispatch("submit");
  await app.flush();

  assert.match(app.sandbox.localStorage._store["stock.session.v1"], /"access_token":"A"/, "註冊即登入要存身分");
  const posted = app.calls.filter(function (c) { return c.method === "POST" && c.url.indexOf("/rest/v1/profile") >= 0; });
  assert.strictEqual(posted.length, 0, "註冊頁沒有顯示名稱欄位 → 不該打 profile");
  assert.strictEqual(app.els["whoami"].hidden, false, "註冊後直接顯示登入狀態");
  assert.strictEqual(app.els["who-text"].textContent, "a@b.c", "狀態列顯示 email");
});

// ── Confirm email 開著時的兩條路徑。回應形狀已於 2026-11-30 對本專案實測（SPEC 10.8）：
//    新建帳號 → 頂層 user 形狀、user_metadata 有 sub；帳號已存在 → 佔位回應（role 空、user_metadata 空）。
test("Confirm email 開著：新帳號註冊回無 session → 提示去收信、不算登入、先不寫 profile", async function () {
  const routes = DEFAULT_ROUTES.map(function (r) {
    return (r.method === "POST" && r.includes === "/auth/v1/signup")
      ? { method: "POST", includes: "/auth/v1/signup", status: 200,
          body: JSON.stringify({
            id: "u9", role: "authenticated", email: "new@b.c",
            confirmation_sent_at: "2026-11-30T07:56:26.460Z", created_at: "2026-11-30T07:56:26.423Z",
            user_metadata: { email: "new@b.c", email_verified: false, sub: "u9" }
          }) }
      : r;
  });
  const app = loadApp({ routes: routes });
  await app.flush();
  app.tabEls[1].dispatch("click");
  app.els["form-signup"]._fields = [["email", "new@b.c"], ["password", "Passw0rd!"], ["confirm_password", "Passw0rd!"]];
  app.els["form-signup"].dispatch("submit");
  await app.flush();

  assert.match(app.els["msg"].textContent, /signed up/i, "新帳號要講「註冊完成」");
  assert.match(app.els["msg"].textContent, /check your inbox/i, "要告訴使用者去收信");
  const store = app.sandbox.localStorage._store;
  assert.strictEqual(store["stock.session.v1"], undefined, "沒有 token 就不該寫登入身分");
  assert.strictEqual(store["stock.pendingProfile.v1"], undefined, "沒有顯示名稱要暫存 → 這一條路徑不寫 localStorage");
  assert.deepStrictEqual(app.visiblePanels(), ["panel-signup"], "註冊後留在他剛用的註冊分頁（訊息顯示在下方），不要跳頁");
  assert.deepStrictEqual(app.calls.filter(function (c) { return c.method === "POST" && c.url.indexOf("/rest/v1/profile") >= 0; }),
                         [], "無 token 時不該打 profile（寫不進去）");
});

// 實測：Confirm email 開著時，已存在的帳號重複註冊不回 422，回 200 + 佔位回應（2026-11-30）
test("Confirm email 開著：帳號已存在（佔位回應）→ 顯示已註冊、不是「驗證信已寄出」", async function () {
  const routes = DEFAULT_ROUTES.map(function (r) {
    return (r.method === "POST" && r.includes === "/auth/v1/signup")
      ? { method: "POST", includes: "/auth/v1/signup", status: 200,
          body: JSON.stringify({
            id: "28e90684-8858-4424-b8d5-005c384a04e6", role: "", email: "new@b.c", phone: "",
            confirmation_sent_at: "2026-11-30T07:58:47.928Z", created_at: "2026-11-30T07:58:47.928Z",
            user_metadata: {}, identities: []
          }) }
      : r;
  });
  const app = loadApp({ routes: routes });
  await app.flush();
  app.tabEls[1].dispatch("click");
  app.els["form-signup"]._fields = [["email", "new@b.c"], ["password", "Passw0rd!"], ["confirm_password", "Passw0rd!"]];
  app.els["form-signup"].dispatch("submit");
  await app.flush();

  const text = app.els["msg"].textContent;
  assert.strictEqual(text, "This email is already registered.", "佔位回應＝帳號已存在，紅字那句話要照使用者定的文字");
  assert.match(app.els["msg"].className, /\berr\b/, "已註冊要用紅字（.msg.err），不是綠色 ok");
  assert.doesNotMatch(text, /signed up/i, "不該再顯示「註冊完成／驗證信已寄出」那句");
  assert.strictEqual(app.sandbox.localStorage._store["stock.session.v1"], undefined, "佔位回應沒有 token，不算登入");
});

test("點註冊驗證信回來（type=signup）：存 token、顯示登入狀態、不打 profile", async function () {
  const app = loadApp({
    hash: "#access_token=NEWTOK&refresh_token=R9&expires_in=3600&type=signup"
  });
  await app.flush();

  assert.strictEqual(app.els["whoami"].hidden, false, "驗證成功後顯示登入狀態");
  assert.strictEqual(app.els["tabs"].hidden, true, "從信進來時不顯示分頁列");
  assert.deepStrictEqual(app.visiblePanels(), [], "從信進來時不該有任何分頁面板");
  const posted = app.calls.filter(function (c) { return c.method === "POST" && c.url.indexOf("/rest/v1/profile") >= 0; });
  assert.strictEqual(posted.length, 0, "頁面沒有顯示名稱 → 點驗證信回來不必補寫 profile");
  const store = app.sandbox.localStorage._store;
  assert.match(store["stock.session.v1"], /NEWTOK/, "信裡的 token 要存下來");
  assert.strictEqual(app.els["who-text"].textContent, "a@b.c", "狀態列顯示 email（頁面不再顯示顯示名稱）");
});

// ── 2026-11-30 使用者裁決：頁面顯示的文字全英文，且不要「台股分析工具 · 帳號層（註冊／登入）」
//    那一行開發者資訊。鎖定兩件事：靜態 HTML 不含中文字、app.js 產出的字串也不含中文字。
//    註解是中文不算（他看的是頁面，不是原始碼）；mock 回的顯示名稱（小美）是使用者資料，也不算。
const CJK = /[\u4e00-\u9fff\u3400-\u4dbf]/;

test("index.html 全英文，且頁首那行說明已刪（不要加回來）", function () {
  const visible = HTML.replace(/<!--[\s\S]*?-->/g, "");  // HTML 註解是中文註解，不顯示在頁面上
  assert.match(HTML, /<html lang="en">/, "lang 要跟著改成 en");
  assert.doesNotMatch(visible, CJK, "頁面上還有中文文字");
  assert.doesNotMatch(HTML, /class="sub"/, "頁首的 .sub 說明行已刪");
  assert.doesNotMatch(HTML, /帳號層|註冊／登入/, "頁首不要留「帳號層（註冊／登入）」這類開發者資訊");
});

test("app.js 顯示在頁面上的訊息全英文", async function () {
  const routes = DEFAULT_ROUTES.map(function (r) {
    return (r.method === "POST" && r.includes === "/auth/v1/token")
      ? { method: "POST", includes: "/auth/v1/token", status: 200,
          body: JSON.stringify({ access_token: "A", refresh_token: "R", expires_in: 3600 }) }
      : r;
  });
  const app = loadApp({ routes: routes });
  await app.flush();
  assert.doesNotMatch(app.els["pw-hint"].textContent, CJK, "密碼提示含中文：" + app.els["pw-hint"].textContent);

  app.els["form-login"]._fields = [["email", "a@b.c"], ["password", "Passw0rd!"]];
  app.els["form-login"].dispatch("submit");
  await app.flush();
  assert.doesNotMatch(app.els["msg"].textContent, CJK, "登入訊息含中文：" + app.els["msg"].textContent);
  assert.strictEqual(app.els["who-text"].textContent, "a@b.c", "狀態列顯示 email（英文）");

  app.els["btn-logout"].dispatch("click");
  await app.flush();
  assert.doesNotMatch(app.els["msg"].textContent, CJK, "登出訊息含中文：" + app.els["msg"].textContent);
});

// ── 2026-11-30 使用者裁決：「你的注冊頁面的Display name沒什麽用，刪掉，不需要這個欄位」
test("註冊頁是 Email／Password／Confirm password（顯示名稱已刪、確認密碼已加）", function () {
  const signup = HTML.slice(HTML.indexOf('id="panel-signup"'), HTML.indexOf('id="panel-recover"'));
  assert.doesNotMatch(signup, /name="display_name"/, "註冊頁不該再有顯示名稱欄位");
  assert.deepStrictEqual(signup.match(/name="\w+"/g),
                         ['name="email"', 'name="password"', 'name="confirm_password"'],
                         "註冊頁欄位順序：Email → Password → Confirm password");
  assert.doesNotMatch(readScript("js/app.js"), /display_name/, "app.js 不該再讀 display_name");
});

// ── 2026-11-30 使用者裁決：「和password一致才可以注冊」→ 比對不過時不打網路、不存身分
test("註冊：兩次密碼不一致 → 提示 do not match，不打 signup", async function () {
  const app = loadApp({});
  await app.flush();
  app.tabEls[1].dispatch("click");
  app.els["form-signup"]._fields = [["email", "a@b.c"], ["password", "Passw0rd!"], ["confirm_password", "Passw0rd?"]];
  app.els["form-signup"].dispatch("submit");
  await app.flush();

  assert.match(app.els["msg"].textContent, /do not match/i, "要明講兩邊不一樣");
  assert.deepStrictEqual(app.calls.filter(function (c) { return c.url.indexOf("/auth/v1/signup") >= 0; }),
                         [], "比對不過就不該打網路");
  assert.strictEqual(app.sandbox.localStorage._store["stock.session.v1"], undefined, "比對不過不該存登入身分");
});

test("註冊：確認密碼沒填 → 提示缺欄位，不打 signup", async function () {
  const app = loadApp({});
  await app.flush();
  app.tabEls[1].dispatch("click");
  app.els["form-signup"]._fields = [["email", "a@b.c"], ["password", "Passw0rd!"]];
  app.els["form-signup"].dispatch("submit");
  await app.flush();

  assert.match(app.els["msg"].textContent, /fill in/i, "缺欄位要提示");
  assert.deepStrictEqual(app.calls.filter(function (c) { return c.url.indexOf("/auth/v1/signup") >= 0; }),
                         [], "缺欄位就不該打網路");
});

