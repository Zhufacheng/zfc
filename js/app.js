/* js/app.js —— 頁面接线（DOM）。核心邏輯在 js/auth-api.js（可用 node --test 測）。
   本檔無依賴、無 build；渲染結果只能由使用者的瀏覽器驗證（本機沒有圖形瀏覽器）。
   使用者看到的字串全英文（2026-11-30 定案，含錯誤訊息）；註解維持中文。 */
(function () {
  "use strict";

  const cfg = window.STOCK_CONFIG;
  const client = globalThis.StockAuth.makeClient(cfg);
  const $ = function (id) { return document.getElementById(id); };
  let activeTab = null;  // 目前選中的分頁；setSignedIn(false) 靠它把該顯示的面板還原
  let recoveryMode = false;  // 點信回來時只顯示設密碼面板，不要把登入表單也開出來

  // Supabase 回的是 error_code（實測欄位名），這裡翻成使用者看得懂的一句話
  const MESSAGES = {
    user_already_exists: "This email is already registered.",
    signup_sent: "Signed up. Check your inbox to verify your email.",
    weak_password: "Password must be at least " + cfg.min_password_length + " characters.",
    invalid_credentials: "Wrong email or password.",
    email_not_confirmed: "This email is not confirmed yet.",
    session_not_found: "You already signed out. This sign-in is no longer valid.",
    refresh_token_not_found: "Session expired. Please sign in again.",
    network_error: "Cannot reach Supabase (network, or the URL in config.js)."
  };
  function failText(r) {
    return MESSAGES[r.error_code] || (r.msg ? r.msg : "Failed (HTTP " + r.status + ")");
  }
  function msg(text, kind) {
    const el = $("msg");
    el.textContent = text || "";
    el.className = "msg" + (kind ? " " + kind : "");
  }

  // ── 登入身分的本地存放：localStorage（2026-11-30 起網頁是單一入口，終端層已拆）
  function loadSession() {
    try { return JSON.parse(localStorage.getItem(cfg.session_storage_key) || "null"); }
    catch (e) { return null; }
  }
  function saveSession(s) { localStorage.setItem(cfg.session_storage_key, JSON.stringify(s)); }
  function clearSession() { localStorage.removeItem(cfg.session_storage_key); }

  // Confirm email 開著時註冊不回 token；頁面沒有顯示名稱欄位（2026-11-30 使用者裁決），
  // 所以這條路徑不需暫存東西，驗證信點回來直接顯示登入狀態即可。

  // access token 只有 3600 秒（實測）→ 過期就先刷新。refresh 會換新 refresh_token，必須寫回。
  function ensureSession() {
    const s = loadSession();
    if (!s) return Promise.resolve(null);
    if (!globalThis.StockAuth.isExpired(s, cfg.refresh_skew_seconds)) return Promise.resolve(s);
    return client.refresh(s.refresh_token).then(function (r) {
      if (!r.ok || !r.session) { clearSession(); msg(failText(r), "err"); return null; }
      saveSession(r.session);
      return r.session;
    });
  }

  function setSignedIn(on) {
    $("whoami").hidden = !on;
    $("tabs").hidden = on;
    $("btn-recover").hidden = on;  // 右上角那顆與分頁列同一進退：已登入就不顯示（原本它在分頁列裡，會被一起藏掉）
    ["panel-signup", "panel-login", "panel-recover"].forEach(function (id) { $(id).hidden = true; });
    // 未登入時要把選中的分頁還原，否則頁面只剩分頁按鈕、內容全空（要點一下才出現）
    if (!on && activeTab && !recoveryMode) selectTab(activeTab);
  }

  function showWho(session) {
    $("who-text").textContent = "Loading…";
    setSignedIn(true);
    return client.whoami(session.access_token).then(function (r) {
      if (!r.ok) { clearSession(); setSignedIn(false); msg(failText(r), "err"); return; }
      $("who-text").textContent = r.data.email;  // 頁面不顯示顯示名稱（2026-11-30 使用者裁決）
    });
  }

  // ── 分頁切換
  const tabs = Array.prototype.slice.call(document.querySelectorAll(".tab"));
  // 開場必須是登入表單（2026-11-27 定案）。右上角那顆 Forgot password 也是 .tab，
  // 而且 DOM 順序它排第一 → 預設那格要從分頁列（.tabs）裡找，不能用 tabs[0]。
  const tabRow = Array.prototype.slice.call(document.querySelectorAll(".tabs .tab"));
  function selectTab(btn) {
    activeTab = btn;
    tabs.forEach(function (t) {
      t.setAttribute("aria-selected", t === btn ? "true" : "false");
      $(t.dataset.panel).hidden = t !== btn;
    });
  }
  tabs.forEach(function (t) { t.addEventListener("click", function () { selectTab(t); }); });

  function formValues(form) {
    const fd = new FormData(form);
    const out = {};
    fd.forEach(function (v, k) { out[k] = String(v).trim(); });
    return out;
  }

  // ── 註冊：實測 Confirm email 關掉後 signup 直接回 session → 註冊即登入（SPEC 10.6.2）
  $("form-signup").addEventListener("submit", function (ev) {
    ev.preventDefault();
    const v = formValues(ev.target);
    if (!v.email || !v.password || !v.confirm_password) { msg("Please fill in email, password and confirmation.", "err"); return; }
    if (v.password.length < cfg.min_password_length) { msg(MESSAGES.weak_password, "err"); return; }
    if (v.confirm_password !== v.password) { msg("Passwords do not match.", "err"); return; }
    msg("Signing up…");
    client.signup(v.email, v.password).then(function (r) {
      if (!r.ok) { msg(failText(r), "err"); return; }
      // GoTrue 的 signup 形狀有兩種：註冊即登入時是 {access_token…, user:{id}}；
      // 需要收信驗證時只回 user 物件本身（頂層欄位，無 `user` 這一層）→ 靠 session 在不在分岔。
      if (!r.session) {
        // 實測（2026-11-30）：Confirm email 開著時，「帳號已存在」不走 422，而是回 200 + 佔位回應
        // （role 空字串、user_metadata 空物件、id 每次隨機）；真的新建帳號時 user_metadata.sub 有值。
        const md = (r.data && r.data.user_metadata) || {};
        if (md.sub) msg(MESSAGES.signup_sent, "ok");
        else msg(MESSAGES.user_already_exists, "err");  // 紅字（2026-11-30 使用者裁決）
        setSignedIn(false);
        return;
      }
      saveSession(r.session);
      msg("Signed up and signed in.", "ok");
      return showWho(r.session);
    });
  });

  $("form-login").addEventListener("submit", function (ev) {
    ev.preventDefault();
    const v = formValues(ev.target);
    msg("Signing in…");
    client.login(v.email, v.password).then(function (r) {
      if (!r.ok) { msg(failText(r), "err"); return; }
      saveSession(r.session);
      msg("Signed in.", "ok");
      showWho(r.session);
    });
  });

  // SPEC 10.7 定案：先清本地 → 再打 /logout（實測打完舊 token 立刻 403 session_not_found）
  $("btn-logout").addEventListener("click", function () {
    const s = loadSession();
    clearSession();
    setSignedIn(false);
    if (!s) { msg("You are not signed in.", "ok"); return; }
    msg("Signing out…");
    client.logout(s.access_token).then(function (r) {
      msg(r.ok ? "Signed out." : "Cleared the local sign-in (server side: " + failText(r) + ")", r.ok ? "ok" : "err");
    });
  });

  $("form-recover").addEventListener("submit", function (ev) {
    ev.preventDefault();
    const v = formValues(ev.target);
    msg("Sending…");
    client.recover(v.email).then(function (r) {
      msg(r.ok ? "Reset link sent (if this email has an account). Check your spam folder." : failText(r), r.ok ? "ok" : "err");
    });
  });

  // Supabase 把信裡的連結導到 Site URL，參數在 URL fragment（#access_token=…&type=recovery）。
  // Confirm email 開著時，註冊驗證連結帶的是 type=signup（SPEC 10.8）。
  function linkParams() {
    const raw = location.hash.replace(/^#/, "") || location.search.replace(/^\?/, "");
    const p = new URLSearchParams(raw);
    const type = p.get("type");
    if (p.get("access_token") && (type === "recovery" || type === "signup")) {
      return {
        type: type,
        access_token: p.get("access_token"),
        refresh_token: p.get("refresh_token"),
        expires_in: parseInt(p.get("expires_in") || "3600", 10)  // 實測生命期 3600 秒
      };
    }
    return null;
  }

  const link = linkParams();
  if (link) {
    recoveryMode = true;  // 從信進來：收尾不收尾成「未登入」畫面，內容只有對應面板
    ["panel-signup", "panel-login", "panel-recover"].forEach(function (id) { $(id).hidden = true; });
    $("tabs").hidden = true;
  }

  if (link && link.type === "recovery") {
    $("panel-reset").hidden = false;
    msg("Please set a new password.", "ok");
    $("form-reset").addEventListener("submit", function (ev) {
      ev.preventDefault();
      const v = formValues(ev.target);
      if (v.password.length < cfg.min_password_length) { msg(MESSAGES.weak_password, "err"); return; }
      client.updatePassword(link.access_token, v.password).then(function (r) {
        if (!r.ok) { msg(failText(r), "err"); return; }
        const s = { access_token: link.access_token, refresh_token: link.refresh_token,
                    expires_at: Math.floor(Date.now() / 1000) + link.expires_in };
        saveSession(s);
        $("panel-reset").hidden = true;  // 套用成功後收掉設密碼表單，只留狀態列
        msg("New password applied.", "ok");
        showWho(s);
      });
    });
  }

  // 點「註冊驗證信」回來：存下信裡那支 token，直接顯示登入狀態（頁面沒有顯示名稱要補寫）
  if (link && link.type === "signup") {
    const s = { access_token: link.access_token, refresh_token: link.refresh_token,
                expires_at: Math.floor(Date.now() / 1000) + link.expires_in };
    saveSession(s);
    msg("Email verified.", "ok");
    showWho(s);
  }

  $("pw-hint").textContent = "At least " + cfg.min_password_length + " characters.";
  // 開場顯示登入那一格（從信進來時內容只有對應面板，不要把任何分頁開出來）
  const firstTab = tabRow.filter(function (t) { return t.dataset.panel === "panel-login"; })[0] || tabRow[0];
  if (!link && firstTab) selectTab(firstTab);
  // 從信進來（link）的分支自己會顯示狀態列，這裡不能再收尾成「未登入」畫面
  ensureSession().then(function (s) {
    if (s && !link) showWho(s);
    else if (!s && !link) setSignedIn(false);
  });
})();
