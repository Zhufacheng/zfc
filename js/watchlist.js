/* js/watchlist.js —— 工具頁的「查股＋個人關注清單」（SPEC 15，U4 開工）
   首頁、清單頁和個股頁共用。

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
  const NEXT = window.marketData ? location.pathname + location.search : "/stock-analysis/";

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
  function rest(path, method, token, body, prefer) {
    const headers = { apikey: cfg.supabase_public_key };
    if (prefer) headers.Prefer = prefer;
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
    }).catch(function () {
      return { ok: false, status: 0, data: null };
    });
  }

  // 個股詳情頁（SPEC 15.6）：單一個靜態頁＋query 參數
  function stockUrl(c) { return "/stock-analysis/stock/?code=" + encodeURIComponent(c); }

  // ---- 狀態 ----
  let stocks = [];     // [{code, name}]，來自 stock-list.json
  let following = {};  // code -> {added_at, sort_order}（服务器的列；剛加的暫用本機值，15.17）
  let session = null;  // 當前 session（含 user_id）
  // 編輯期間 following 是畫面上的草稿。原始記錄只讀，改排序時換成新物件。
  let beforeEdit = null;
  let saving = false;
  let pendingWrites = 0;
  let latest = {};   // 15.20：code -> {date, close}（data/latest.json，清單檢視模式顯示最新價）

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

  // 15.26：價的格式跟個股頁圖表一致（千分位、固定兩位小數；個股尾零、ETF 如 0050 的 91.65 才顯現）
  function fmtPrice(p) { return p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  // 15.24：漲跌額／漲跌幅的帶號格式（漲＝＋、跌＝－、平盤不帶號），固定兩位小數
  function fmtSigned(v, suffix) {
    return (v > 0 ? "+" : v < 0 ? "-" : "") + Math.abs(v).toFixed(2) + (suffix || "");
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
        btn.disabled = saving;
        btn.addEventListener("click", function () { addStock(s.code); });
        li.appendChild(btn);
      }
      ul.appendChild(li);
    });
  }

  function updateEditButton() {
    const edit = $("watchlist-edit");
    edit.hidden = $("watchlist-content").hidden || !session || !!beforeEdit || !Object.keys(following).length;
    edit.disabled = pendingWrites > 0;
    $("watchlist-actions").hidden = !beforeEdit;
    $("watchlist-save").disabled = $("watchlist-cancel").disabled = saving;
    $("watchlist-save").textContent = saving ? "Saving…" : "Save";
  }

  const follow = $("follow");
  if (follow) {
    follow.onclick = () => {
      const code = window.marketData.code;
      if (following[code]) removeStock(code);
      else addStock(code);
    };
  }

  function renderWatchlist() {
    if (follow) {
      const code = window.marketData.code;
      follow.disabled = saving;
      follow.hidden = !stocks.some(s => s.code === code);
      const saved = !!following[code];
      follow.setAttribute("aria-pressed", String(saved));
      follow.lastChild.textContent = saved ? "Following" : "Add to watchlist";
      follow.title = saved ? "Remove from watchlist" : "Add to watchlist";
    }
    const ul = $("watchlist-rows");
    const guest = $("watchlist-guest");
    ul.textContent = "";
    updateEditButton();
    if (!session) {
      guest.hidden = false;
      ul.hidden = true;
      return;
    }
    guest.hidden = true;
    ul.hidden = false;
    const rows = Object.keys(following).map(function (code) {
      const f = following[code];
      return { code: code, added_at: f.added_at, sort_order: f.sort_order };
    }).sort(function (a, b) {
      // 15.17：使用者自訂順序優先；同值（不該發生）退回 added_at 新→舊
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      return a.added_at < b.added_at ? 1 : -1;
    });
    if (rows.length === 0) {
      ul.appendChild(el("li", "hint", "Your watchlist is empty. Find a stock above and press Add."));
      return;
    }
    rows.forEach(function (r) {
      const s = stocks.filter(function (x) { return x.code === r.code; })[0];
      const li = el("li");
      li.dataset.code = r.code;
      // 不顯示 added 時間（2026-12-02 使用者裁決）；added_at 欄仍在表裡，同值排序用
      li.appendChild(el("span", "stock-name", s ? r.code + " " + s.name : r.code));
      // 15.24：檢視模式整行點一下跳個股頁；名稱／價／日期全是純文字，不做嵌套連結
      // （15.23 把價做成連結被否決：color:inherit 權重蓋掉漲跌色 → 全黑）
      if (!beforeEdit) {
        li.classList.add("row-link");
        li.tabIndex = 0;
        li.setAttribute("role", "link");
        li.addEventListener("keydown", function (e) {
          if (e.key === "Enter") location.href = stockUrl(r.code);
        });
        li.addEventListener("click", function () { location.href = stockUrl(r.code); });
      }
      // 15.20：檢視模式（非編輯）顯示最新收盤（15.21 起靠最右；15.25 起每列不顯示日期）；
      // 库里沒有這檔（latest.json 沒這筆）就只显示名稱。
      // 15.21 漲跌色（對前一交易日收盤）：漲＝紅、跌＝綠、**平盤＝黑（預設色）**
      // 15.24：價後面（漲跌額）＋漲跌幅%；沒有 prev 就只有價、不帶色
      if (!beforeEdit) {
        const l = latest[r.code];
        if (l) {
          const hasPrev = typeof l.prev === "number" && l.prev > 0;
          const dir = hasPrev ?
            (l.close > l.prev ? " wl-up" : l.close < l.prev ? " wl-down" : "") : "";
          const chg = hasPrev ? l.close - l.prev : 0;
          // 順序：價（內嵌漲跌額）→ 漲跌幅（15.25 起每列不再顯示日期）
          const lastEl = el("span", "wl-last" + dir, fmtPrice(l.close));
          if (hasPrev) lastEl.appendChild(el("span", "wl-chg", "(" + fmtSigned(chg) + ")"));
          li.appendChild(lastEl);
          if (hasPrev) li.appendChild(el("span", "wl-pct" + dir, fmtSigned(chg / l.prev * 100, "%")));
        }
      }
      // 15.18：默認只有名稱連結；Remove＋拖曳把手只在編輯模式顯示
      if (beforeEdit) {
        const btn = el("button", "small row-end", "Remove");
        btn.type = "button";
        btn.disabled = saving;
        btn.addEventListener("click", function () { removeStock(r.code); });
        li.appendChild(btn);
        // 15.17：拖曳把手在 Remove 右邊；pointer 事件（桌面＋手機通用），CSS touch-action:none
        const handle = el("button", "small drag-handle", "⣿");
        handle.type = "button";
        handle.disabled = saving;
        handle.setAttribute("aria-label", "Drag to reorder");
        handle.addEventListener("pointerdown", function (e) { onDragStart(e, li); });
        li.appendChild(handle);
      }
      ul.appendChild(li);
    });
  }

  // ---- 拖曳排序（SPEC 15.17）：按住把手 → 列就地換位 → 放開只更新草稿 ----
  // pointer 事件桌面＋手機通用；把手 CSS touch-action:none 讓手機拖的是列不是捲頁。
  let dragState = null; // { li, code, startY, moved }

  function onDragStart(e, li) {
    if (dragState || !beforeEdit || saving) return;
    e.preventDefault();
    dragState = { li: li, code: li.dataset.code, startY: e.clientY, moved: false };
    li.classList.add("dragging");
    window.addEventListener("pointermove", onDragMove);
    window.addEventListener("pointerup", onDragEnd);
    window.addEventListener("pointercancel", onDragEnd);
  }

  function onDragMove(e) {
    if (!dragState) return;
    if (!dragState.moved) {
      // 4px 死區：點一下不算拖，避免誤觸重排
      if (Math.abs(e.clientY - dragState.startY) < 4) return;
      dragState.moved = true;
    }
    e.preventDefault();
    const ul = $("watchlist-rows");
    // children 是 HTMLCollection（沒有 .filter）→ 先 Array.from；假 DOM 的 children 是 Array，兩邊都過
    const rows = Array.from(ul.children).filter(function (c) { return c.dataset && c.dataset.code; });
    // 應排到「中點在指針上方」的那些列之後（中點隨 DOM 順序單調，一次掃描）
    let beforeCount = 0;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i] === dragState.li) continue;
      const r = rows[i].getBoundingClientRect();
      if (e.clientY > r.top + r.height / 2) beforeCount++;
      else break;
    }
    // 目前所在位置（同一座標：被拖列前面有幾列）
    let curBefore = 0;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i] === dragState.li) break;
      curBefore++;
    }
    if (curBefore === beforeCount) return; // 位置沒變，不動 DOM
    const others = rows.filter(function (c) { return c !== dragState.li; });
    if (beforeCount >= others.length) ul.appendChild(dragState.li);
    else ul.insertBefore(dragState.li, others[beforeCount]);
  }

  function onDragEnd() {
    if (!dragState) return;
    window.removeEventListener("pointermove", onDragMove);
    window.removeEventListener("pointerup", onDragEnd);
    window.removeEventListener("pointercancel", onDragEnd);
    const st = dragState;
    dragState = null;
    st.li.classList.remove("dragging");
    if (!st.moved || !beforeEdit) return;
    Array.from($("watchlist-rows").children).forEach(function (li, i) {
      const code = li.dataset.code;
      if (following[code]) following[code] = { ...following[code], sort_order: i };
    });
  }

  // 用複合主鍵批次寫入新增與排序，保留既有 added_at。移除只限本次刪掉的代碼。
  function upsert(owner, rows) {
    return rest("/watchlist", "POST", owner.access_token, rows, "resolution=merge-duplicates");
  }

  function deleteCodes(owner, codes) {
    const filter = codes.length === 1 ? "eq." + encodeURIComponent(codes[0])
      : "in.(" + codes.map(encodeURIComponent).join(",") + ")";
    return rest("/watchlist?user_id=eq." + encodeURIComponent(owner.user_id) +
      "&code=" + filter, "DELETE", owner.access_token);
  }

  async function saveEdits() {
    if (!beforeEdit || saving || !session) return;
    onDragEnd();
    const owner = session;
    const original = beforeEdit;
    const removed = Object.keys(original).filter(code => !following[code]);
    const changed = Object.keys(following).filter(code =>
      !original[code] || following[code].sort_order !== original[code].sort_order);
    const rows = (codes, source) => codes.map(code => ({
      user_id: owner.user_id, code, sort_order: source[code].sort_order
    }));
    saving = true;
    $("watchlist-error").textContent = "";
    renderAll();
    let result = { ok: true };
    let restored = true;
    if (changed.length) result = await upsert(owner, rows(changed, following));
    if (result.ok && removed.length) {
      result = await deleteCodes(owner, removed);
      if (!result.ok && changed.length) {
        // 兩次 REST 呼叫無法共用交易。刪除失敗時，盡可能復原先前的批次。
        const added = changed.filter(code => !original[code]);
        const reordered = changed.filter(code => original[code]);
        const undo = [];
        if (added.length) undo.push(deleteCodes(owner, added));
        if (reordered.length) undo.push(upsert(owner, rows(reordered, original)));
        restored = (await Promise.all(undo)).every(r => r.ok);
      }
    }
    if (beforeEdit !== original) return;
    saving = false;
    if (result.ok) {
      beforeEdit = null;
    } else {
      $("watchlist-error").textContent = restored && result.status
        ? "Could not save changes. Try again or cancel."
        : "Save could not be verified. Reload to check your watchlist.";
    }
    renderAll();
  }

  function renderAll() {
    renderResults();
    renderWatchlist();
  }

  // ---- 動作 ----
  // 新增股票排最上（15.17）：目前最小 sort_order − 1；空清單＝0。拖曳重編號後回到 0..n-1
  function nextSortOrder() {
    let min = null;
    Object.keys(following).forEach(function (c) {
      const so = following[c].sort_order;
      if (typeof so !== "number") return;
      if (min === null || so < min) min = so;
    });
    return min === null ? 0 : min - 1;
  }

  async function addStock(code) {
    if (saving || following[code]) return;
    if (!session) {
      // 未登入 → 帳號頁（?next= 與右上角按鈕同一套），登入成功會跳回工具頁
      location.href = "/account/?tab=signin&next=" + encodeURIComponent(NEXT);
      return;
    }
    const entry = { added_at: new Date().toISOString(), sort_order: nextSortOrder() };
    if (beforeEdit) {
      following[code] = entry;
      renderAll();
      return;
    }
    const owner = session;
    pendingWrites++;
    updateEditButton();
    const r = await rest("/watchlist", "POST", owner.access_token,
      [{ user_id: owner.user_id, code, sort_order: entry.sort_order }]);
    pendingWrites--;
    if (owner !== session) return;
    if (r.ok || r.status === 409) {
      if (!following[code]) following[code] = entry;
    } else {
      msg("Could not add " + code + " (HTTP " + r.status + ").", "err");
    }
    renderAll();
  }

  async function removeStock(code) {
    if (!session || saving) return;
    if (beforeEdit) {
      delete following[code];
      renderAll();
      return;
    }
    const owner = session;
    pendingWrites++;
    updateEditButton();
    const r = await deleteCodes(owner, [code]);
    pendingWrites--;
    if (owner !== session) return;
    if (r.ok) delete following[code];
    else msg("Could not remove " + code + " (HTTP " + r.status + ").", "err");
    renderAll();
  }

  // ---- 初始化 ----
  function loadStocks() {
    const data = window.marketData?.stocks || fetch(cfg.stock_list_path).then(res => res.text()).then(JSON.parse);
    return data.then(function (value) {
        stocks = value || [];
        renderAll();
      }).catch(function () { stocks = []; msg("Could not load stocks. Please refresh.", "err"); });
  }

  // 15.20：最新價摘要是展示用——拿不到就 quietly 空（清單功能不依賴它，不報錯）
  function loadLatest() {
    const data = window.marketData?.latest || fetch(cfg.latest_path).then(res => res.text()).then(JSON.parse);
    return data.then(function (value) {
        latest = value || {};
        renderWatchlist();
      }).catch(function () { latest = {}; });
  }

  // 讀取登入者已儲存的清單。
  function loadWatchlist() {
    const owner = session;
    rest("/watchlist?select=code,added_at,sort_order&order=sort_order.asc,added_at.desc", "GET", session.access_token)
      .then(function (r) {
        if (session !== owner) return;
        following = {};
        if (!r.ok) {
          // 例如表還沒建（PGRST205 → 404）、或 sort_order 欄還沒加（PGRST204 → 400）：照實顯示，不假裝是空清單
          msg("Could not load your watchlist (HTTP " + r.status + ").", "err");
          renderAll();
          return;
        }
        (r.data || []).forEach(function (row) {
          following[row.code] = { added_at: row.added_at, sort_order: row.sort_order };
        });
        renderAll();
      });
  }

  function ready(s) {
    session = s;
    const go = function (uid) {
      session.user_id = uid;
      saveSession(session);
      loadWatchlist();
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
    onDragEnd();
    beforeEdit = null;
    saving = false;
    $("watchlist-error").textContent = "";
    following = {};
    session = null;
    renderAll();
    const s = loadSession();
    if (!s) return;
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

  // 15.25：今日日期（本機時間 YYYY-MM-DD）顯示在 Find a stock 上面
  (function () {
    if (window.marketData) return;
    const d = new Date();
    $("page-date").textContent = d.getFullYear() + "-"
      + String(d.getMonth() + 1).padStart(2, "0") + "-"
      + String(d.getDate()).padStart(2, "0");
  })();

  $("stock-q").addEventListener("input", renderResults);
  // 收合只改變顯示狀態，保留編輯中的清單。
  $("watchlist-toggle").addEventListener("click", function () {
    const content = $("watchlist-content");
    content.hidden = !content.hidden;
    $("watchlist-toggle").setAttribute("aria-expanded", String(!content.hidden));
    updateEditButton();
  });

  $("watchlist-edit").addEventListener("click", function () {
    if (!session || beforeEdit || pendingWrites) return;
    beforeEdit = following;
    following = { ...beforeEdit };
    renderWatchlist();
  });
  $("watchlist-save").addEventListener("click", saveEdits);
  $("watchlist-cancel").addEventListener("click", function () {
    if (!beforeEdit || saving) return;
    onDragEnd();
    following = beforeEdit;
    beforeEdit = null;
    $("watchlist-error").textContent = "";
    renderAll();
  });
  // session-bar 清身分時發這支事件（登出／whoami 403／refresh 失敗）→ 清單立刻收掉（SPEC 15.5）
  window.addEventListener("stock-session-cleared", initSession);
  window.addEventListener("pageshow", event => { if (event.persisted) initSession(); });

  loadStocks();
  loadLatest();
  initSession();
})();
