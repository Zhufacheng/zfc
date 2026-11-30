/* js/home.js —— 首頁（/）的 DOM 接線。核心邏輯在 js/auth-api.js（可用 node --test 測）。
   本檔無依賴、無 build；渲染結果只能由使用者的瀏覽器驗證（本機沒有圖形瀏覽器）。
   使用者看到的字串全英文；註解維持中文。

   與 /stock-analysis/ 共用同一支身分：兩頁同在 zhufacheng.com 這個 origin，
   localStorage 鍵同為 cfg.session_storage_key → 首頁登入後點進 stock-analysis 不用再登一次。 */
(function () {
  "use strict";

  const cfg = window.STOCK_CONFIG;
  const client = globalThis.StockAuth.makeClient(cfg);
  const $ = function (id) { return document.getElementById(id); };
  const PANELS = ["panel-signin", "panel-signup", "panel-recover", "panel-reset"];
  let recoveryMode = false;  // 從信進來：設密碼收尾時不要把登入表單也開出來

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

  function loadSession() {
    try { return JSON.parse(localStorage.getItem(cfg.session_storage_key) || "null"); }
    catch (e) { return null; }
  }
  function saveSession(s) { localStorage.setItem(cfg.session_storage_key, JSON.stringify(s)); }
  function clearSession() { localStorage.removeItem(cfg.session_storage_key); }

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

  // 表單只有按右上角按鈕才展開；開場三個面板全部收著（首頁只放入口與登入鈕）
  function showPanel(id) { PANELS.forEach(function (p) { $(p).hidden = p !== id; }); }
  function hidePanels() { PANELS.forEach(function (p) { $(p).hidden = true; }); }

  function setSignedIn(on) {
    $("auth-guest").hidden = on;
    $("auth-user").hidden = !on;
    hidePanels();
  }

  function showWho(session) {
    $("who-text").textContent = "Loading…";
    setSignedIn(true);
    return client.whoami(session.access_token).then(function (r) {
      if (!r.ok) { clearSession(); setSignedIn(false); msg(failText(r), "err"); return; }
      $("who-text").textContent = r.data.email;
    });
  }

  function formValues(form) {
    const fd = new FormData(form);
    const out = {};
    fd.forEach(function (v, k) { out[k] = String(v).trim(); });
    return out;
  }

  $("btn-signin").addEventListener("click", function () { showPanel("panel-signin"); });
  $("btn-recover").addEventListener("click", function () { showPanel("panel-recover"); });
  $("btn-signup").addEventListener("click", function () { showPanel("panel-signup"); });

  $("form-signin").addEventListener("submit", function (ev) {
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

  // 實測：Confirm email 開著時 signup 不回 token → 要收信驗證才算登入
  $("form-signup").addEventListener("submit", function (ev) {
    ev.preventDefault();
    const v = formValues(ev.target);
    if (!v.email || !v.password || !v.confirm_password) { msg("Please fill in email, password and confirmation.", "err"); return; }
    if (v.password.length < cfg.min_password_length) { msg(MESSAGES.weak_password, "err"); return; }
    if (v.confirm_password !== v.password) { msg("Passwords do not match.", "err"); return; }
    msg("Signing up…");
    client.signup(v.email, v.password).then(function (r) {
      if (!r.ok) { msg(failText(r), "err"); return; }
      // GoTrue 的 signup 兩種形狀：註冊即登入時有 session；要收信驗證時只回 user 物件本身
      if (!r.session) {
        // 實測（2026-11-30）：Confirm email 開著時「帳號已存在」不走 422，而是回 200 ＋ 佔位回應
        const md = (r.data && r.data.user_metadata) || {};
        if (md.sub) msg(MESSAGES.signup_sent, "ok");
        else msg(MESSAGES.user_already_exists, "err");
        setSignedIn(false);
        return;
      }
      saveSession(r.session);
      msg("Signed up and signed in.", "ok");
      return showWho(r.session);
    });
  });

  // 先清本地 → 再打 /logout（實測打完舊 token 立刻 403 session_not_found）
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

  // 忘記密碼：200 不含送達回條（實測），訊息不能講「已送達」
  $("form-recover").addEventListener("submit", function (ev) {
    ev.preventDefault();
    const v = formValues(ev.target);
    msg("Sending…");
    client.recover(v.email).then(function (r) {
      msg(r.ok ? "Reset link sent (if this email has an account). Check your spam folder." : failText(r), r.ok ? "ok" : "err");
    });
  });

  // 信裡的連結導到 Site URL（本站根路徑），參數在 URL fragment（#access_token=…&type=recovery）
  function linkParams() {
    const raw = location.hash.replace(/^#/, "") || location.search.replace(/^\?/, "");
    const p = new URLSearchParams(raw);
    const type = p.get("type");
    if (p.get("access_token") && (type === "recovery" || type === "signup")) {
      return {
        type: type,
        access_token: p.get("access_token"),
        refresh_token: p.get("refresh_token"),
        expires_in: parseInt(p.get("expires_in") || "3600", 10)
      };
    }
    return null;
  }

  const link = linkParams();
  if (link) {
    recoveryMode = true;
    hidePanels();
  }

  if (link && link.type === "recovery") {
    showPanel("panel-reset");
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
        hidePanels();
        msg("New password applied.", "ok");
        showWho(s);
      });
    });
  }

  if (link && link.type === "signup") {
    const s = { access_token: link.access_token, refresh_token: link.refresh_token,
                expires_at: Math.floor(Date.now() / 1000) + link.expires_in };
    saveSession(s);
    msg("Email verified.", "ok");
    showWho(s);
  }

  $("pw-hint").textContent = "At least " + cfg.min_password_length + " characters.";
  ensureSession().then(function (s) {
    if (s && !link) showWho(s);
    else if (!s && !link) setSignedIn(false);
  });
})();
