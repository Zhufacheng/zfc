/* js/watchlist.js —— 工具頁的「查股＋個人關注清單」（SPEC 15，U4 開工）
   只載入在 /stock-analysis/（其他頁面不引這支）。

   兩個資料源：
   - 搜尋清單＝cfg.stock_list_path（/data/stock-list.json）：進 git 的靜態檔，
     內容＝data/ 库里已有的個股（2026-12-02 使用者裁決：只搜库里已有的）。
   - 清單本身＝Supabase 的 public.watchlist 表，RLS 只讓本人讀寫自己的列
     （SQL 在 sql/watchlist.sql，使用者在 dashboard 跑）。
   清單以**代碼**為準，名稱顯示時才對 stock-list.json；對不到就只顯示代碼。

   零依賴、零 build；使用者看到的字串全英文（SPEC 12），註解維持中文。
   本機沒有圖形瀏覽器，渲染結果由使用者的瀏覽器定案。 */
(function () {
  "use strict";

  const cfg = window.STOCK_CONFIG;
  const auth = globalThis.StockAuth.makeClient(cfg);
  const $ = function (id) { return document.getElementById(id); };
  const NEXT = "/stock-analysis/";

  function msg(text, kind) {
    const el = $("msg");
    el.textContent = text || "";
    el.className = "msg" + (kind ? " " + kind : "");
  }

  // ---- session：與 session-bar、/account/ 同 origin 同鍵 ----
  function loadSession() {
    try { return JSON.parse(localStorage.getItem(cfg.session_storage_key) || "null"); }
    catch (e) { return null; }
  }
  function saveSession(s) { localStorage.setItem(cfg.session_storage_key, JSON.stringify(s)); }
  function clearSession() { localStorage.removeItem(cfg.session_storage_key); }

  // ---- PostgREST：/rest/v1/watchlist（每支請求都帶 apikey；涉身分再帶 Bearer）----
  function rest(path, method, token, body) {
    const headers = { apikey: cfg.supabase_public_key };
    if (token) headers["Authorization"] = "Bearer " + token;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return fetch(cfg.supabase_url + "/rest/v1" + path, {
      method: method,
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (res) {
      return res.text().then(function (text) {
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        return { ok: res.status >= 200 && res.status < 300, status: res.status, data: data };
      });
    }, function () {
      return { ok: false, status: 0, data: null };
    });
  }

  // 個股詳情頁（SPEC 15.6）：單一個靜態頁＋query 參數
  function stockUrl(c) { return "/stock-analysis/stock/?code=" + encodeURIComponent(c); }

  // ---- 狀態 ----
  let stocks = [];     // [{code, name}]，來自 stock-list.json
  let following = {};  // code -> added_at（服务器的列；剛加的暫用本機時間）
  let session = null;  // 當前 session（含 user_id）

  // ---- 搜尋 ----
  // 比對規則（SPEC 15.2）：代碼前綴 或 中文名含子串，大小寫不敏感
  // 2026-12-04（使用者裁決）：台／臺 互相通用——比對前兩邊都正規化 臺→台
  function normZh(s) { return s.toLowerCase().replace(/臺/g, "台"); }
  function matches(query, s) {
    const q = normZh(query.trim());
    if (!q) return false;
    return normZh(s.code).indexOf(q) === 0 || normZh(s.name).indexOf(q) >= 0;
  }

  function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function renderResults() {
    const ul = $("stock-results");
    const q = $("stock-q").value;
    ul.textContent = "";
    if (!q || !q.trim()) return;
    const hits = stocks.filter(function (s) { return matches(q, s); });
    if (hits.length === 0) {
      ul.appendChild(el("li", "hint", "No stock matches \"" + q.trim() + "\"."));
      return;
    }
    hits.forEach(function (s) {
      const li = el("li");
      // 名稱是連結→個股詳情頁（SPEC 15.6）；Add／Following 照舊
      const nameLink = el("a", "stock-name", s.code + " " + s.name);
      nameLink.href = stockUrl(s.code);
      li.appendChild(nameLink);
      if (following[s.code] !== undefined) {
        li.appendChild(el("span", "following-tag", "Following"));
      } else {
        const btn = el("button", "small", "Add");
        btn.type = "button";
        btn.addEventListener("click", function () { addStock(s.code); });
        li.appendChild(btn);
      }
      ul.appendChild(li);
    });
  }

  function renderWatchlist() {
    const ul = $("watchlist-rows");
    const guest = $("watchlist-guest");
    ul.textContent = "";
    if (!session) {
      guest.hidden = false;
      ul.hidden = true;
      return;
    }
    guest.hidden = true;
    ul.hidden = false;
    const rows = Object.keys(following).map(function (code) {
      return { code: code, added_at: following[code] };
    }).sort(function (a, b) { return a.added_at < b.added_at ? 1 : -1; });
    if (rows.length === 0) {
      ul.appendChild(el("li", "hint", "Your watchlist is empty. Find a stock above and press Add."));
      return;
    }
    rows.forEach(function (r) {
      const s = stocks.filter(function (x) { return x.code === r.code; })[0];
      const li = el("li");
      // 不顯示 added 時間（2026-12-02 使用者裁決）；added_at 欄仍在表裡，排序還在用
      const nameLink = el("a", "stock-name", s ? r.code + " " + s.name : r.code);
      nameLink.href = stockUrl(r.code);
      li.appendChild(nameLink);
      const btn = el("button", "small row-end", "Remove");
      btn.type = "button";
      btn.addEventListener("click", function () { removeStock(r.code); });
      li.appendChild(btn);
      ul.appendChild(li);
    });
  }

  function renderAll() {
    renderResults();
    renderWatchlist();
  }

  // ---- 動作 ----
  function addStock(code) {
    if (!session) {
      // 未登入 → 帳號頁（?next= 與右上角按鈕同一套），登入成功會跳回工具頁
      location.href = "/account/?tab=signin&next=" + encodeURIComponent(NEXT);
      return;
    }
    rest("/watchlist", "POST", session.access_token, [{ user_id: session.user_id, code: code }])
      .then(function (r) {
        if (r.ok) {
          following[code] = new Date().toISOString();
          renderAll();
        } else if (r.status === 409) {
          // 主鍵衝突＝已在清單 → 當成功，只換顯示
          if (following[code] === undefined) following[code] = new Date().toISOString();
          renderAll();
        } else {
          msg("Could not add " + code + " (HTTP " + r.status + ").", "err");
        }
      });
  }

  function removeStock(code) {
    if (!session) return;
    const path = "/watchlist?user_id=eq." + encodeURIComponent(session.user_id)
               + "&code=eq." + encodeURIComponent(code);
    rest(path, "DELETE", session.access_token).then(function (r) {
      if (r.ok) {
        delete following[code];
        renderAll();
      } else {
        msg("Could not remove " + code + " (HTTP " + r.status + ").", "err");
      }
    });
  }

  // ---- 初始化 ----
  function loadStocks() {
    return fetch(cfg.stock_list_path).then(function (res) { return res.text(); })
      .then(function (text) {
        try { stocks = JSON.parse(text) || []; } catch (e) { stocks = []; }
        renderResults();
      }).catch(function () { stocks = []; });
  }

  function ready(s) {
    session = s;
    const go = function (uid) {
      session.user_id = uid;
      saveSession(session);
      rest("/watchlist?select=code,added_at&order=added_at.desc", "GET", s.access_token)
        .then(function (r) {
          following = {};
          if (!r.ok) {
            // 例如表還沒建（PGRST205 → 404）：照實顯示，不假裝是空清單
            msg("Could not load your watchlist (HTTP " + r.status + ").", "err");
            renderAll();
            return;
          }
          (r.data || []).forEach(function (row) { following[row.code] = row.added_at; });
          renderAll();
        });
    };
    if (s.user_id) { go(s.user_id); return; }
    // 舊 session（改版前存下來的）沒有 user_id → whoami 補一筆再存回（SPEC 15.2）
    auth.whoami(s.access_token).then(function (r) {
      if (!r.ok || !r.data || !r.data.id) {
        clearSession();
        session = null;
        renderAll();
        msg(r.status === 403 ? "Please sign in again." : "Cannot reach Supabase.", "err");
        return;
      }
      go(r.data.id);
    });
  }

  function initSession() {
    const s = loadSession();
    if (!s) { session = null; following = {}; renderAll(); return; }
    if (globalThis.StockAuth.isExpired(s, cfg.refresh_skew_seconds)) {
      auth.refresh(s.refresh_token).then(function (r) {
        if (!r.ok || !r.session) { clearSession(); session = null; following = {}; renderAll(); msg("Session expired. Please sign in again.", "err"); return; }
        saveSession(r.session);
        ready(r.session);
      });
    } else {
      ready(s);
    }
  }

  $("stock-q").addEventListener("input", renderResults);
  // session-bar 清身分時發這支事件（登出／whoami 403／refresh 失敗）→ 清單立刻收掉（SPEC 15.5）
  window.addEventListener("stock-session-cleared", initSession);

  loadStocks();
  initSession();
})();
