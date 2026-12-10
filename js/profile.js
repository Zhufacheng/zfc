(function () {
  "use strict";

  const cfg = window.STOCK_CONFIG;
  const auth = window.StockAuth;
  const client = auth.makeClient(cfg);
  const key = cfg.session_storage_key;
  const form = document.getElementById("profile-form");
  const email = document.getElementById("profile-email");
  const name = document.getElementById("profile-name");
  const bio = document.getElementById("profile-bio");
  const save = document.getElementById("profile-save");
  const signIn = document.getElementById("profile-signin");
  const message = document.getElementById("msg");
  let owner;

  function status(text, kind) {
    message.textContent = text;
    message.className = kind ? "msg " + kind : "msg";
  }

  function readSession() {
    try { return JSON.parse(localStorage.getItem(key) || "null"); }
    catch (error) { return null; }
  }

  function matchesOwner(session) {
    return session && (session.user_id
      ? session.user_id === owner.id
      : session.access_token === owner.token);
  }

  function showSignIn() {
    owner = null;
    form.hidden = true;
    email.value = name.value = bio.value = "";
    signIn.hidden = false;
    status("Sign in to view your profile.");
  }

  function handleFailure(result, session, fallback) {
    if (result.status === 401 || result.status === 403 ||
        result.error_code === "refresh_token_not_found" || result.error_code === "session_not_found") {
      if (readSession()?.access_token === session.access_token) localStorage.removeItem(key);
      showSignIn();
    } else {
      status(fallback, "err");
    }
  }

  async function refreshSession(session) {
    if (!auth.isExpired(session, cfg.refresh_skew_seconds)) return session;
    const result = await client.refresh(session.refresh_token);
    const current = readSession();
    if (current?.access_token !== session.access_token) {
      if (owner && matchesOwner(current)) return current;
      showSignIn();
      return null;
    }
    if (!result.ok || !result.session) {
      handleFailure(result, session, "Could not refresh your sign-in. Please try again.");
      return null;
    }
    localStorage.setItem(key, JSON.stringify(result.session));
    return result.session;
  }

  async function loadProfile() {
    const saved = readSession();
    if (!saved?.access_token) { showSignIn(); return; }
    const session = await refreshSession(saved);
    if (!session) return;
    const result = await client.whoami(session.access_token);
    if (readSession()?.access_token !== session.access_token) { showSignIn(); return; }
    if (!result.ok) {
      handleFailure(result, session, "Could not load your profile. Refresh to try again.");
      return;
    }
    const user = result.data;
    const metadata = user.user_metadata || {};
    owner = { id: user.id, token: session.access_token };
    email.value = user.email || "";
    name.value = typeof metadata.display_name === "string" ? metadata.display_name : "";
    bio.value = typeof metadata.bio === "string" ? metadata.bio : "";
    form.hidden = false;
    status("");
  }

  window.addEventListener("storage", function (event) {
    if (owner && (event.key === key || event.key === null) && !matchesOwner(readSession())) showSignIn();
  });

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (save.disabled) return;
    const saved = readSession();
    if (!owner || !matchesOwner(saved)) { showSignIn(); return; }
    const fields = { display_name: name.value.trim(), bio: bio.value.trim() };
    save.disabled = name.disabled = bio.disabled = true;
    status("Saving…");
    try {
      const session = await refreshSession(saved);
      if (!session || !owner) return;
      const result = await client.updateProfile(session.access_token, fields);
      if (!owner || !matchesOwner(readSession())) { showSignIn(); return; }
      if (!result.ok) {
        handleFailure(result, session, "Could not save your profile. Please try again.");
        return;
      }
      name.value = fields.display_name;
      bio.value = fields.bio;
      status("Profile saved.", "ok");
    } catch (error) {
      status("Could not save your profile. Please try again.", "err");
    } finally {
      save.disabled = name.disabled = bio.disabled = false;
    }
  });

  loadProfile().catch(function () {
    status("Could not load your profile. Refresh to try again.", "err");
  });
})();
