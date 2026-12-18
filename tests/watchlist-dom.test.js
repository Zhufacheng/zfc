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
    appendChild: function (c) {
      if (c.parentNode) c.parentNode.removeChild(c); // 真 DOM：從舊父節點挪走
      c.parentNode = this;
      this.children.push(c);
      return c;
    },
    removeChild: function (c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; },
    insertBefore: function (c, ref) {
      if (ref === null) return this.appendChild(c);
      const i = this.children.indexOf(ref);
      if (i < 0) return this.appendChild(c);
      if (c.parentNode) c.parentNode.removeChild(c);
      c.parentNode = this;
      this.children.splice(i, 0, c);
      return c;
    },
    // 假版面：每列 48px、照父節點內順序定位（拖曳中點判定要用；真版面由瀏覽器量）
    getBoundingClientRect: function () {
      let top = 0;
      if (this.parentNode && this.parentNode.children) {
        for (let k = 0; k < this.parentNode.children.length; k++) {
          if (this.parentNode.children[k] === this) { top = k * 48; break; }
        }
      }
      return { top: top, bottom: top + 48, height: 48, left: 0, right: 0, width: 0 };
    },
    classList: {
      add: function (c) {
        if (e.classList.contains(c)) return;
        e.className = (e.className ? e.className + " " : "") + c;
      },
      remove: function (c) {
        e.className = e.className.split(/\s+/).filter(function (x) { return x && x !== c; }).join(" ");
      },
      contains: function (c) { return e.className.split(/\s+/).indexOf(c) >= 0; }
    }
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
  { method: "GET", includes: "latest.json", status: 200, body: fs.readFileSync(path.join(REPO, "data/latest.json"), "utf-8") },
  { method: "GET", includes: "/auth/v1/user", status: 200, body: JSON.stringify({ id: "u1", email: "a@b.c" }) },
  { method: "GET", includes: "/rest/v1/watchlist", status: 200, body: JSON.stringify([{ code: "2330", added_at: "2026-12-02T08:00:00Z", sort_order: 0 }]) },
  { method: "POST", includes: "/rest/v1/watchlist", status: 201, body: "" },
  { method: "PATCH", includes: "/rest/v1/watchlist", status: 200, body: "" },
  { method: "DELETE", includes: "/rest/v1/watchlist", status: 200, body: "" }
];

// 兩筆的服务器清單（拖曳測試用）：2330 在上、2454 在下
const TWO_ROW_ROUTES = DEFAULT_ROUTES.map(function (r) {
  if (r.method === "GET" && r.includes === "/rest/v1/watchlist") {
    return { method: "GET", includes: "/rest/v1/watchlist", status: 200, body: JSON.stringify([
      { code: "2330", added_at: "2026-12-02T08:00:00Z", sort_order: 0 },
      { code: "2454", added_at: "2026-12-02T07:00:00Z", sort_order: 1 }
    ]) };
  }
  return r;
});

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
  for (const [, id, text] of html.matchAll(/<button[^>]* id="([^"]+)"[^>]*>([^<]+)<\/button>/g)) {
    els[id].textContent = text;
  }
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
    removeEventListener: function (t, fn) {
      const arr = eventListeners[t];
      if (!arr) return;
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    },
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
    // window 層事件（pointermove／pointerup…）：假 DOM 沒有真事件迴圈，測試直接打
    fireWindow: function (type, ev) { (eventListeners[type] || []).slice().forEach(function (fn) { fn(ev); }); },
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

// 15.20：讀真 price.csv 末列（＝latest.json 的來源），斷言清單顯示的最新價
function latestOf(code) {
  const list = JSON.parse(fs.readFileSync(path.join(REPO, "data/stock-list.json"), "utf-8"));
  const s = list.filter(function (x) { return x.code === code; })[0];
  const lines = fs.readFileSync(path.join(REPO, "data", code + "_" + s.name, "price.csv"), "utf-8").trim().split("\n");
  const col = lines[lines.length - 1].split(",");
  const out = { date: col[0], close: Number(col[1]) };
  if (lines.length >= 2) out.prev = Number(lines[lines.length - 2].split(",")[1]); // 15.21 漲跌色
  return out;
}
function fmtPrice(p) { return p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

test("工具頁結構：搜尋框＋結果列＋清單區，仍沒有 <form>", function () {
  const p = loadPage({});
  assert.match(p.html, /id="stock-q"/);
  assert.match(p.html, /id="stock-results"/);
  assert.match(p.html, /id="watchlist-guest"/);
  assert.match(p.html, /id="watchlist-rows"/);
  assert.match(p.html, /<h2>Find a stock <span class="h2-sub">\((Stock code or name)\)<\/span><\/h2>/, "15.26：標題＋說明同一行（小括號）");
  assert.doesNotMatch(p.html, /<label/, "15.26：獨立的 label 行已移除（input 帶 aria-label）");
  assert.match(p.html, /My watchlist/);
  assert.doesNotMatch(p.html, /<form\b/, "工具頁無表單的斷言（session-bar 測試）要照過");
});

test("開場未登入：清單區顯示 Sign in 提示，不打 /rest/v1/watchlist，沒有 Edit 鈕", async function () {
  const p = loadPage({});
  await p.flush();
  assert.strictEqual(p.els["watchlist-guest"].hidden, false);
  assert.strictEqual(p.els["watchlist-rows"].hidden, true);
  assert.strictEqual(p.els["watchlist-edit"].hidden, true, "未登入不顯示 Edit 鈕（15.18）");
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

test("已登入（session 有 user_id）：拉清單，默認（非編輯）清單列整行可點擊跳個股頁，Edit 鈕可見", async function () {
  const p = loadPage({ storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();

  const gets = p.calls.filter(function (c) { return c.method === "GET" && c.url.indexOf("/rest/v1/watchlist") >= 0; });
  assert.strictEqual(gets.length, 1);
  assert.strictEqual(gets[0].init.headers.Authorization, "Bearer A");
  assert.match(gets[0].url, /select=code,added_at,sort_order/);
  assert.match(gets[0].url, /order=sort_order\.asc,added_at\.desc/);

  const editBtn = p.els["watchlist-edit"];
  assert.strictEqual(editBtn.hidden, false, "已登入且清單非空 → Edit 鈕可見（15.18）");
  assert.strictEqual(editBtn.textContent, "Edit", "默認是 Edit");

  const rows = watchlistRows(p);
  assert.strictEqual(rows.length, 1);
  assert.match(rowText(rows[0]), /2330 台積電/);
  // 15.18：默認沒有 Remove／把手；15.20：名稱右邊多最新收盤＋日期
  assert.ok(!rowButton(rows[0], "Remove"), "默認沒有 Remove");
  assert.strictEqual(rows[0].children.length, 3, "默認清單列＝名稱＋最新價(漲跌)＋漲跌幅（15.25 起無日期）");
  assert.strictEqual(rows[0].children[0].href, undefined, "名稱是純文字、沒有 href（15.24 整行點擊跳轉）");
  assert.match(rows[0].className, /row-link/, "檢視模式列可整行點擊");
  const last = latestOf("2330");
  // 15.21：漲跌色＝對前一交易日（price.csv 次末列）：漲 wl-up 紅、跌 wl-down 綠、平盤無 class（黑）
  const dir = last.close > last.prev ? " wl-up" : last.close < last.prev ? " wl-down" : "";
  assert.match(rows[0].children[1].className, /wl-last/);
  assert.strictEqual(rows[0].children[1].textContent, fmtPrice(last.close), "最新價＝price.csv 末列收盤");
  assert.strictEqual(rows[0].children[1].className, "wl-last" + dir, "價帶漲跌色 class（照真檔算）");
  // 15.24：價後（漲跌額）＋漲跌幅%（帶號、兩位小數、跟價同色）
  const chg = last.close - last.prev;
  const pct = chg / last.prev * 100;
  const sign = chg > 0 ? "+" : chg < 0 ? "-" : "";
  assert.strictEqual(rows[0].children[1].children[0].className, "wl-chg", "漲跌額在價的括號裡");
  assert.strictEqual(rows[0].children[1].children[0].textContent, "(" + sign + Math.abs(chg).toFixed(2) + ")");
  assert.strictEqual(rows[0].children[2].className, "wl-pct" + dir, "漲跌幅跟價同色");
  assert.strictEqual(rows[0].children[2].textContent, sign + Math.abs(pct).toFixed(2) + "%");
  assert.strictEqual(rows[0].dataset.code, "2330", "列帶 data-code（拖曳定位用）");
  // 15.24：整行點一下跳個股頁
  rows[0].dispatch("click");
  assert.deepStrictEqual(p.nav, ["/stock-analysis/stock/?code=2330"], "整行點擊跳個股詳情頁");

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
  // 15.17：新增排最上 → sort_order＝目前最小值−1（2330 是 0 → -1）
  assert.deepStrictEqual(JSON.parse(posts[0].init.body), [{ user_id: "u1", code: "5534", sort_order: -1 }]);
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

test("Edit 顯示 Save、Cancel、Remove 和排序把手，Cancel 回到檢視模式", async function () {
  const p = loadPage({ routes: TWO_ROW_ROUTES, storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  const btn = p.els["watchlist-edit"];
  assert.strictEqual(btn.textContent, "Edit");
  assert.strictEqual(watchlistRows(p)[0].children.length, 3, "默認：名稱＋最新價(漲跌)＋漲跌幅（15.20／15.24／15.25），沒有控件");

  btn.dispatch("click");
  assert.ok(btn.hidden);
  assert.equal(p.els["watchlist-actions"].hidden, false);
  assert.equal(p.els["watchlist-save"].textContent, "Save");
  assert.equal(p.els["watchlist-cancel"].textContent, "Cancel");
  let rows = watchlistRows(p);
  rows.forEach(function (li) {
    assert.strictEqual(li.children.length, 3, "編輯模式：名稱＋Remove＋把手（不顯示最新價，15.20 限檢視模式）");
    assert.ok(!li.children.some(function (c) { return c.className.indexOf("wl-last") >= 0; }), "編輯模式沒有最新價");
    const removeBtn = rowButton(li, "Remove");
    assert.ok(removeBtn, "要有 Remove 鈕");
    assert.match(removeBtn.className, /row-end/, "Remove 靠右");
    const handle = li.children[2];
    assert.match(handle.className, /drag-handle/, "拖曳把手在 Remove 右邊（15.17）");
    assert.strictEqual(handle.getAttribute("aria-label"), "Drag to reorder");
    assert.ok(handle.listeners.pointerdown, "把手綁 pointerdown");
  });

  p.els["watchlist-cancel"].dispatch("click");
  assert.equal(p.els["watchlist-actions"].hidden, true);
  assert.equal(btn.hidden, false);
  rows = watchlistRows(p);
  assert.ok(rows[0].children.some(function (c) { return c.className.indexOf("wl-last") >= 0; }), "控件收回，最新價跟著回來");
  assert.ok(!rowButton(rows[0], "Remove"));
});

test("15.21 平盤＝黑：收盤＝前一日 → span 沒有 wl-up／wl-down（走預設字色）", async function () {
  const routes = DEFAULT_ROUTES.map(function (r) {
    if (r.method === "GET" && r.includes === "/rest/v1/watchlist") {
      return { method: "GET", includes: "/rest/v1/watchlist", status: 200, body: JSON.stringify([
        { code: "FLAT", added_at: "2026-12-02T08:00:00Z", sort_order: 0 }
      ]) };
    }
    if (r.method === "GET" && r.includes === "latest.json") {
      return { method: "GET", includes: "latest.json", status: 200, body: JSON.stringify({ FLAT: { date: "2026-12-04", close: 100, prev: 100 } }) };
    }
    return r;
  });
  const p = loadPage({ routes: routes, storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  const row = watchlistRows(p)[0];
  assert.strictEqual(row.children[1].className, "wl-last", "平盤沒有漲跌 class");
  assert.strictEqual(row.children[1].textContent, fmtPrice(100), "平盤價＝100.00（固定兩位小數）");
  assert.strictEqual(row.children[1].children[0].textContent, "(0.00)", "平盤漲跌額 0.00");
  assert.strictEqual(row.children[2].className, "wl-pct", "漲跌幅同樣沒有漲跌 class");
  assert.strictEqual(row.children[2].textContent, "0.00%");
});

test("15.25／15.26：頁面標題下面顯示今日日期（本機時間 YYYY-MM-DD，卡框外）", async function () {
  const p = loadPage({});
  await p.flush();
  const d = new Date();
  const today = d.getFullYear() + "-"
    + String(d.getMonth() + 1).padStart(2, "0") + "-"
    + String(d.getDate()).padStart(2, "0");
  assert.strictEqual(p.els["page-date"].textContent, today, "今日日期");
});

test("移除最後一筆後仍能按 Save，這時才會刪除該使用者指定的股票", async function () {
  const p = loadPage({ storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  p.els["watchlist-edit"].dispatch("click"); // 15.18：Remove 只在編輯模式顯示
  await p.flush();
  const row = watchlistRows(p).filter(function (li) { return rowText(li).indexOf("2330") >= 0; })[0];
  rowButton(row, "Remove").dispatch("click");
  await p.flush();
  assert.equal(p.els["watchlist-actions"].hidden, false);
  assert.equal(writes(p).length, 0);
  p.els["watchlist-save"].dispatch("click");
  await p.flush();
  assert.ok(p.els["watchlist-actions"].hidden);
  assert.ok(p.els["watchlist-edit"].hidden);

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
  assert.strictEqual(p.els["watchlist-edit"].hidden, true, "登出 → Edit 鈕隱藏（15.18）");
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

// ---- 15.17 拖曳排序 ----
// 假版面 48px 每列：2330 列中點＝24、2454 列中點＝72

test("拖曳只修改草稿，Save 依完整主鍵批次儲存排序", async function () {
  const p = loadPage({ routes: TWO_ROW_ROUTES, storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  const rows = watchlistRows(p);
  assert.strictEqual(rows.length, 2);
  assert.match(rowText(rows[0]), /2330 台積電/);
  assert.match(rowText(rows[1]), /2454 聯發科/);

  // 15.18：先進編輯模式，把手才出現（重畫後 li 是新節點，要重新取）
  p.els["watchlist-edit"].dispatch("click");
  const handle = watchlistRows(p)[1].children[2];
  // 按 2454 列的把手（clientY 72）往上拖到 10（過 2330 中點 24）
  handle.dispatch("pointerdown", { clientY: 72, pointerId: 1, preventDefault: function () {} });
  assert.ok(rows[1].classList.contains("dragging"), "拖動中該列帶 dragging");
  p.fireWindow("pointermove", { clientY: 10, pointerId: 1, preventDefault: function () {} });
  const mid = watchlistRows(p);
  assert.match(rowText(mid[0]), /2454 聯發科/, "拖過 2330 中點 → 2454 排到上面");
  p.fireWindow("pointerup", { clientY: 10, pointerId: 1, preventDefault: function () {} });
  assert.ok(watchlistRows(p).every(function (li) { return !li.classList.contains("dragging"); }), "放開後 dragging 清掉");
  await p.flush();

  const after = watchlistRows(p);
  assert.match(rowText(after[0]), /2454 聯發科/);
  assert.match(rowText(after[1]), /2330 台積電/);
  assert.equal(writes(p).length, 0);
  p.els["watchlist-save"].dispatch("click");
  assert.equal(p.els["watchlist-cancel"].disabled, true);
  p.els["watchlist-save"].dispatch("click");
  await p.flush();
  assert.equal(writes(p).length, 1);
  const [call] = writes(p);
  assert.equal(call.method, "POST");
  assert.equal(call.init.headers.Prefer, "resolution=merge-duplicates");
  assert.deepEqual(JSON.parse(call.init.body), [
    {user_id:"u1",code:"2330",sort_order:1},
    {user_id:"u1",code:"2454",sort_order:0}
  ]);
  assert.ok(p.els["watchlist-actions"].hidden);
  assert.equal(watchlistRows(p)[0].dataset.code, "2454");
});

function writes(p) {
  return p.calls.filter(c => c.method !== "GET" && c.url.includes("/rest/v1/watchlist"));
}

test("儲存失敗仍保留編輯中的順序，可重試或取消", async function () {
  const routes = TWO_ROW_ROUTES.map(r => r.method === "POST" ? {...r, status:400} : r);
  const p = loadPage({ routes: routes, storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  p.els["watchlist-edit"].dispatch("click"); // 15.18：先進編輯模式
  const handle = watchlistRows(p)[1].children[2];
  handle.dispatch("pointerdown", { clientY: 72, pointerId: 1, preventDefault: function () {} });
  p.fireWindow("pointermove", { clientY: 10, pointerId: 1, preventDefault: function () {} });
  p.fireWindow("pointerup", { clientY: 10, pointerId: 1, preventDefault: function () {} });
  await p.flush();
  p.els["watchlist-save"].dispatch("click");
  await p.flush();
  assert.match(p.els["watchlist-error"].textContent, /Could not save/);
  assert.equal(p.els["watchlist-save"].disabled, false);
  assert.equal(watchlistRows(p)[0].dataset.code, "2454");
  p.els["watchlist-cancel"].dispatch("click");
  assert.equal(p.els["watchlist-error"].textContent, "");
  const after = watchlistRows(p);
  assert.match(rowText(after[0]), /2330 台積電/, "失敗要回滾到服务器順序");
  assert.match(rowText(after[1]), /2454 聯發科/);
});

test("輕點把手（移動 <4px）：不算拖曳，順序不變、不打 PATCH", async function () {
  const p = loadPage({ routes: TWO_ROW_ROUTES, storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  p.els["watchlist-edit"].dispatch("click"); // 15.18：先進編輯模式
  const handle = watchlistRows(p)[0].children[2];
  handle.dispatch("pointerdown", { clientY: 12, pointerId: 1, preventDefault: function () {} });
  p.fireWindow("pointermove", { clientY: 14, pointerId: 1, preventDefault: function () {} });
  p.fireWindow("pointerup", { clientY: 14, pointerId: 1, preventDefault: function () {} });
  await p.flush();
  const rows = watchlistRows(p);
  assert.match(rowText(rows[0]), /2330 台積電/, "順序不變");
  assert.strictEqual(p.calls.filter(function (c) { return c.method === "PATCH"; }).length, 0, "誤觸不該打 PATCH");
});

// 回歸（2026-12-04「把手看得到但拖不動」）：真瀏覽器的 element.children 是 HTMLCollection，
// 沒有 .filter/.map 等陣列方法；假 DOM 的 children 是真 Array 所以測不出。
// 修法：一律 Array.from(ul.children) 再動。此測試掃 js/ 全檔，再犯就紅。
test("js/ 不得對 .children 直用陣列方法（真瀏覽器是 HTMLCollection）", function () {
  const files = fs.readdirSync(path.join(REPO, "js")).filter(function (f) { return f.endsWith(".js"); });
  assert.ok(files.length > 0, "js/ 不該是空的");
  files.forEach(function (f) {
    const src = fs.readFileSync(path.join(REPO, "js", f), "utf-8");
    assert.doesNotMatch(
      src,
      /\.children\s*\.\s*(filter|map|forEach|find|findIndex|indexOf|slice|splice|reduce|some|every|push|concat|pop|shift|unshift|sort)\b/,
      f + "：.children 是 HTMLCollection 沒有陣列方法，要 Array.from 包起來"
    );
  });
});

test("取消會還原多次拖曳、移除、搜尋新增與清空的變更，沒有送出任何寫入", async () => {
  const p = loadPage({ routes: TWO_ROW_ROUTES, storage: { "stock.session.v1": JSON.stringify(sessionWithUid) } });
  await p.flush();
  for (const empty of [false, true]) {
    p.els["watchlist-edit"].dispatch("click");
    watchlistRows(p)[1].children[2].dispatch("pointerdown", {clientY:72, preventDefault() {}});
    p.fireWindow("pointermove", {clientY:10, preventDefault() {}});
    p.fireWindow("pointerup");
    rowButton(watchlistRows(p)[0], "Remove").dispatch("click");
    typeQuery(p, "0050");
    rowButton(resultRows(p)[0], "Add").dispatch("click");
    assert.deepEqual(watchlistRows(p).map(r=>r.dataset.code), ["0050","2330"]);
    if (empty) {
      rowButton(watchlistRows(p)[0], "Remove").dispatch("click");
      rowButton(watchlistRows(p)[0], "Remove").dispatch("click");
      assert.equal(p.els["watchlist-actions"].hidden, false);
    }
    p.els["watchlist-cancel"].dispatch("click");
    assert.deepEqual(watchlistRows(p).map(r=>r.dataset.code), ["2330","2454"]);
    assert.ok(rowButton(resultRows(p)[0], "Add"));
    assert.equal(writes(p).length, 0);
  }
});

test("同時新增與移除只在按 Save 後送出最終差異", async () => {
  const p = loadPage({routes:TWO_ROW_ROUTES, storage:{"stock.session.v1":JSON.stringify(sessionWithUid)}});
  await p.flush();
  p.els["watchlist-edit"].dispatch("click");
  typeQuery(p, "0050");
  rowButton(resultRows(p)[0], "Add").dispatch("click");
  rowButton(watchlistRows(p)[1], "Remove").dispatch("click");
  assert.equal(writes(p).length, 0);
  p.els["watchlist-save"].dispatch("click");
  await p.flush();
  assert.deepEqual(writes(p).map(r => r.method), ["POST","DELETE"]);
  assert.deepEqual(JSON.parse(writes(p)[0].init.body), [{user_id:"u1", code:"0050", sort_order:-1}]);
  assert.match(writes(p)[1].url, /user_id=eq\.u1&code=eq\.2330/);
  assert.deepEqual(watchlistRows(p).map(r=>r.dataset.code), ["0050","2454"]);
  p.els["watchlist-edit"].dispatch("click");
  p.els["watchlist-save"].dispatch("click");
  assert.equal(writes(p).length, 2);
});

test("編輯途中登出即丟棄草稿", async () => {
  const p = loadPage({storage:{"stock.session.v1":JSON.stringify(sessionWithUid)}});
  await p.flush();
  p.els["watchlist-edit"].dispatch("click");
  rowButton(watchlistRows(p)[0],"Remove").dispatch("click");
  delete p.store["stock.session.v1"];
  p.fireWindow("stock-session-cleared");
  p.els["watchlist-save"].dispatch("click");
  assert.ok(p.els["watchlist-actions"].hidden);
  assert.ok(p.els["watchlist-rows"].hidden);
  assert.equal(writes(p).length,0);
});

test("混合變更若刪除失敗，撤回已送出的排序並保留草稿", async () => {
  const routes = TWO_ROW_ROUTES.map(r => {
    if (r.method === "DELETE") return {...r,status:400};
    if (r.method === "GET" && r.includes === "/rest/v1/watchlist") {
      return {...r,body:JSON.stringify([...JSON.parse(r.body), {code:"0050",sort_order:2}])};
    }
    return r;
  });
  const p = loadPage({routes, storage:{"stock.session.v1":JSON.stringify(sessionWithUid)}});
  await p.flush();
  p.els["watchlist-edit"].dispatch("click");
  watchlistRows(p)[1].children[2].dispatch("pointerdown", {clientY:72,preventDefault() {}});
  p.fireWindow("pointermove", {clientY:10,preventDefault() {}});
  p.fireWindow("pointerup");
  rowButton(watchlistRows(p)[2],"Remove").dispatch("click");
  p.els["watchlist-save"].dispatch("click");
  await p.flush();
  assert.deepEqual(writes(p).map(c=>c.method), ["POST","DELETE","POST"]);
  assert.deepEqual(JSON.parse(writes(p)[2].init.body), [
    {user_id:"u1",code:"2330",sort_order:0},
    {user_id:"u1",code:"2454",sort_order:1}
  ]);
  assert.deepEqual(watchlistRows(p).map(r=>r.dataset.code), ["2454","2330"]);
  p.els["watchlist-cancel"].dispatch("click");
  assert.deepEqual(watchlistRows(p).map(r=>r.dataset.code), ["2330","2454","0050"]);
});

test("My watchlist 預設展開，收合再展開會保留草稿而不儲存", async () => {
  const p = loadPage({routes:TWO_ROW_ROUTES, storage:{"stock.session.v1":JSON.stringify(sessionWithUid)}});
  await p.flush();
  const toggle = p.els["watchlist-toggle"];
  const content = p.els["watchlist-content"];
  assert.equal(content.hidden, false);
  toggle.dispatch("click");
  assert.ok(content.hidden);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.ok(p.els["watchlist-edit"].hidden);
  toggle.dispatch("click");
  assert.equal(p.els["watchlist-edit"].hidden, false);
  p.els["watchlist-edit"].dispatch("click");
  rowButton(watchlistRows(p)[0], "Remove").dispatch("click");
  toggle.dispatch("click");
  toggle.dispatch("click");
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.equal(content.hidden, false);
  assert.equal(p.els["watchlist-actions"].hidden, false);
  assert.deepEqual(watchlistRows(p).map(row => row.dataset.code), ["2454"]);
  p.els["watchlist-cancel"].dispatch("click");
  assert.deepEqual(watchlistRows(p).map(row => row.dataset.code), ["2330","2454"]);
  assert.equal(writes(p).length, 0);
});
