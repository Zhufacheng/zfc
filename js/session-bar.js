/* js/session-bar.js —— 「右上角那一條」的共用接線：首頁（/）與工具頁（/stock-analysis/）都用它。
   核心邏輯在 js/auth-api.js（可用 node --test 測）。無依賴、無 build；渲染結果由使用者的瀏覽器定案。
   使用者看到的字串全英文；註解維持中文。

   这两頁都**沒有表單**（2026-11-30 使用者裁決）：右上角那三顆是連到 /account/ 的連結，
   連結上的 ?next= 記下從哪一頁來，登入成功由帳號頁跳回去。
   這一頁只做三件事——顯示登入狀態、登出、把信裡的連結轉進帳號頁。
   身分與 /account/ 共用：同 origin、同一個 localStorage 鍵（cfg.session_storage_key）。 */
(function () {
  "use strict";

  const cfg = window.STOCK_CONFIG;
  const client = globalThis.StockAuth.makeClient(cfg);
  const $ = function (id) { return document.getElementById(id); };

  function msg(text, kind) {
    const el = $("msg");
    el.textContent = text || "";
    el.className = "msg" + (kind ? " " + kind : "");
  }

  function loadSession() {
    try { return JSON.parse(localStorage.getItem(cfg.session_storage_key) || "null"); }
    catch (e) { return null; }
  }
  function saveSession(s) { localStorage.setItem(cfg.session_storage_key, JSON.stringify(s)); }
  function clearSession() { localStorage.removeItem(cfg.session_storage_key); }

  function setSignedIn(on) {
    $("auth-guest").hidden = on;
    $("auth-user").hidden = !on;
  }

  // 身分被清掉時通知同頁的其他模組（watchlist.js 聽這支，SPEC 15.5）
  function notifySessionCleared() {
    window.dispatchEvent(new Event("stock-session-cleared"));
  }

  function showWho(session) {
    $("who-text").textContent = "Loading…";
    setSignedIn(true);
    return client.whoami(session.access_token).then(function (r) {
      if (!r.ok) {
        clearSession();
        setSignedIn(false);
        notifySessionCleared();
        msg(r.status === 403 ? "Please sign in again." : "Cannot reach Supabase.", "err");
        return;
      }
      $("who-text").textContent = globalThis.StockAuth.accountLabel(r.data);
    });
  }

  // 註冊驗證信與重置信落在根路徑（Supabase 的 Site URL），設密碼的表單在帳號頁 → 原樣轉過去
  function forwardEmailLink() {
    const raw = location.hash.replace(/^#/, "");
    if (!/access_token=/.test(raw)) return false;
    location.replace("/account/" + location.hash);
    return true;
  }

  $("btn-logout").addEventListener("click", function () {
    const s = loadSession();
    clearSession();
    setSignedIn(false);
    notifySessionCleared();
    if (!s) { msg("You are not signed in.", "ok"); return; }
    msg("Signing out…");
    client.logout(s.access_token).then(function (r) {
      msg(r.ok ? "Signed out." : "Cleared the local sign-in (server side: HTTP " + r.status + ")", r.ok ? "ok" : "err");
    });
  });

  if (forwardEmailLink()) return;

  function renderSession() {
    const s = loadSession();
    if (!s) { setSignedIn(false); return; }
    // access token 只有 3600 秒（實測）→ 過期先刷新；refresh 會換新 refresh_token，必須寫回
    if (globalThis.StockAuth.isExpired(s, cfg.refresh_skew_seconds)) {
      client.refresh(s.refresh_token).then(function (r) {
        if (!r.ok || !r.session) { clearSession(); setSignedIn(false); notifySessionCleared(); msg("Session expired. Please sign in again.", "err"); return; }
        saveSession(r.session);
        showWho(r.session);
      });
    } else {
      showWho(s);
    }
  }

  renderSession();
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) renderSession();
  });
})();
