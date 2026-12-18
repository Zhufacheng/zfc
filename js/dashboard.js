// Shared controls for the overview, market lists and individual securities.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const detail = !!$("stock-title");
  const category = ["stocks", "etfs"].includes(params.get("view")) ? params.get("view") : "";
  const code = detail ? (params.get("code") || "").trim() : "TAIEX";
  const paths = {
    menu: "M3 4h18v16H3z M9 4v16",
    search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
    overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    index: "M3 4v16h18 M6 14l5-6 4 4 6-8",
    stocks: "M5 4v4m-2 0h4v9H3zm2 9v3 M12 2v3m-2 0h4v8h-4zm2 8v5 M19 6v5m-2 0h4v6h-4zm2 6v5",
    etfs: "M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5",
    star: "M12 2l3.1 6.4 7 .95-5.1 5 1.25 7-6.25-3.3-6.25 3.3 1.25-7-5.1-5 7-.95z",
    date: "M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18 M8 14h1m3 0h1m3 0h1m-9 3h1m3 0h1",
    settings: "M4 6h4m4 0h8M4 12h10m4 0h2M4 18h2m4 0h10M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  };
  function icon(name) {
    return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>';
  }
  const stockURL = c => "/stock-analysis/stock/?code=" + encodeURIComponent(c);
  const active = detail ? (code === "TAIEX" ? "index" : "") : category || "overview";
  $("market-nav").innerHTML = '<h2>Market</h2>' + [
    ["overview", "Overview", "/stock-analysis/"],
    ["index", "TAIEX", stockURL("TAIEX")],
    ["stocks", "Stocks", "/stock-analysis/?view=stocks"],
    ["etfs", "ETFs", "/stock-analysis/?view=etfs"],
  ].map(([key, name, href]) => '<a href="'+href+'"'+ (key === active ? ' aria-current="page"' : '') +'>'+ icon(key)+name+'</a>').join("");
  $("menu").innerHTML = icon("menu");
  if ($("follow")) $("follow").insertAdjacentHTML("afterbegin", icon("star"));
  for (const [selector, name] of [[".search","search"],[".settings","settings"],["#watchlist-toggle","star"],[".date","date"]]) {
    document.querySelector(selector).insertAdjacentHTML("afterbegin", icon(name));
  }
  const guestLinks = $("auth-guest").querySelectorAll("a");
  guestLinks.forEach(a => {
    const url = new URL(a.href);
    url.searchParams.set("next", location.pathname + location.search);
    a.href = url.href;
  });
  $("watchlist-guest").querySelector("a").href = guestLinks[0].href;
  const small = matchMedia("(max-width: 850px)");
  function sidebar(open) {
    $("menu").setAttribute("aria-expanded", String(open));
    $("sidebar").hidden = !open;
    $("shade").hidden = !small.matches || !open;
    document.body.classList.toggle("drawer", small.matches && open);
    document.querySelector("main").inert = small.matches && open;
  }
  function resetLayout() {
    let collapsed = false;
    try { collapsed = localStorage.getItem("market.collapsed") === "yes"; } catch {}
    sidebar(!small.matches && !collapsed);
  }
  resetLayout();
  small.addEventListener("change", resetLayout);
  $("menu").onclick = () => {
    sidebar($("sidebar").hidden);
    if (!small.matches) {
      try { localStorage.setItem("market.collapsed", $("sidebar").hidden ? "yes" : "no"); } catch {}
    }
  };
  $("shade").onclick = () => sidebar(false);

  const search = $("stock-q");
  const results = $("stock-results");
  const closeSearch = () => { results.hidden = true; };
  search.onfocus = search.oninput = () => {
    if (small.matches) sidebar(false);
    results.hidden = false;
    results.scrollTop = 0;
  };
  if (/Mac|iPhone|iPad/.test(navigator.platform)) document.querySelector("kbd").textContent = "⌘ K";
  for (const event of ["pointerdown","focusin"]) {
    document.addEventListener(event, e => { if (!e.target.closest(".search")) closeSearch(); });
  }
  document.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      search.focus();
      search.select();
      results.hidden = false;
      return;
    }
    if (e.key === "Escape") {
      if (document.body.classList.contains("drawer")) { sidebar(false); $("menu").focus(); }
      if (results.contains(e.target)) search.focus();
      closeSearch();
    }
    if (e.target !== search && !results.contains(e.target)) return;
    if (e.key === "Enter" && e.target === search && !results.hidden) {
      results.querySelector("a")?.click();
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      results.hidden = false;
      const row = e.target.closest("li");
      const next = e.key === "ArrowDown" ? (row ? row.nextElementSibling : results.firstElementChild) : row?.previousElementSibling;
      (next?.querySelector("a") || search).focus();
    }
  });

  const list = $("quotes");
  if (category && list) {
    $("page-title").textContent = category === "stocks" ? "Stocks" : "ETFs";
    document.title = $("page-title").textContent + " | zhufacheng";
    document.querySelector(".history").hidden = true;
  }
  if (detail && code === "TAIEX") document.querySelector(".dividends").hidden = true;
  // Each view shares the same requests for the directory and closing prices.
  const read = url => fetch(url).then(res => {
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  });
  const stocks = read(STOCK_CONFIG.stock_list_path);
  const latest = read(STOCK_CONFIG.latest_path);
  window.marketData = { stocks, latest, code, chart: detail || !category };
  Promise.all([stocks, latest]).then(([items, prices]) => {
    const date = prices[code]?.date;
    $("page-date").textContent = date ? "As of " + date : "Date unavailable";
    if (!list) {
      const s = items.find(item => item.code === code);
      if (s && s.kind !== "index") {
        $("market-nav").querySelector('[href$="view='+ (s.kind === "ETF" ? "etfs" : "stocks") +'"]').setAttribute("aria-current","page");
      }
      return;
    }
    renderList(items, prices, date);
  }).catch(() => {
    $("page-date").textContent = "Data unavailable";
    if (list) list.textContent = "Market data unavailable. Please reload to retry.";
  });

  function renderList(items, prices, date) {
    let page = 0;
    const size = category ? 20 : 6;
    const featured = ["2330","0050","2317","2454","0056","2881"];
    const all = items.filter(s => category ? s.kind === (category === "etfs" ? "ETF" : "stock") : s.kind !== "index");
    const pct = s => (prices[s.code].close / prices[s.code].prev - 1) * 100;
    const modes = [category ? "All" : "Featured", "Top gainers", "Top losers"];
    list.innerHTML = '<div class="list-head"><h2>'+(category ? "Browse" : "Market highlights")+'</h2><div class="modes"></div></div>' +
      '<div class="quote-row columns"><span>Symbol</span><span>Market</span><span>Close</span><span>Change</span><span>Change %</span><span>30 sessions</span></div>' +
      '<div id="securities"></div><div class="pager"><button>Previous</button><span></span><button>Next</button></div>';
    const pager = list.querySelector(".pager");
    const buttons = list.querySelector(".modes");
    let selection;
    modes.forEach((mode,i) => {
      const btn = document.createElement("button");
      btn.textContent = mode;
      buttons.append(btn);
      btn.onclick = () => {
        for (const b of buttons.children) b.setAttribute("aria-pressed", String(b === btn));
        if (!i) selection = category ? all : featured.map(c => all.find(s => s.code === c)).filter(Boolean);
        else {
          const sign = i === 1 ? 1 : -1;
          selection = all.filter(s => prices[s.code]?.date === date && prices[s.code].prev > 0 && sign * pct(s) > 0)
            .sort((a,b) => sign * (pct(b) - pct(a)));
        }
        page = 0;
        showPage();
      };
    });
    function showPage() {
      observer.disconnect();
      const rows = $("securities");
      rows.replaceChildren();
      const start = page * size;
      selection.slice(start, start + size).forEach(s => {
        const p = prices[s.code];
        const row = document.createElement("a");
        row.href = stockURL(s.code);
        row.className = "quote-row security";
        const cell = (txt, cls="") => {
          const el = document.createElement("span");
          el.className = cls;
          el.textContent = txt;
          row.append(el);
          return el;
        };
        const label = cell("", "ticker");
        const symbol = document.createElement("strong");
        symbol.textContent = s.code;
        label.append(symbol, s.name);
        cell(s.market.toUpperCase(), "exchange");
        const close = cell(p ? p.close.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}) : "—");
        if (p && p.date !== date) {
          const stamp = document.createElement("small");
          stamp.textContent = p.date;
          close.append(stamp);
        }
        const diff = p?.prev > 0 ? p.close - p.prev : null;
        const dir = diff > 0 ? "up" : diff < 0 ? "down" : "";
        const signed = v => (v > 0 ? "+" : "") + v.toFixed(2);
        cell(diff === null ? "—" : signed(diff), dir);
        cell(diff === null ? "—" : signed(pct(s)) + "%", dir);
        const trend = cell("", "trend " + dir);
        if (p) observer.observe(trend);
        trend.dataset.path = encodeURI("/data/"+s.code+"_"+s.name+"/price.csv");
        rows.append(row);
      });
      if (!rows.children.length) rows.textContent = "No matching securities.";
      pager.hidden = !category || selection.length <= size;
      pager.firstElementChild.disabled = page === 0;
      pager.lastElementChild.disabled = start + size >= selection.length;
      pager.querySelector("span").textContent = (page+1)+" / "+Math.ceil(selection.length/size);
    }
    function turn(step) { page += step; showPage(); list.scrollIntoView({block:"start"}); }
    pager.firstElementChild.onclick = () => turn(-1);
    pager.lastElementChild.onclick = () => turn(1);
    const observer = new IntersectionObserver(entries => {
      for (const {isIntersecting, target} of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        drawTrend(target);
      }
    });
    buttons.firstChild.click();
  }
  async function drawTrend(el) {
    try {
      const res = await fetch(el.dataset.path);
      if (!res.ok) return;
      const values = (await res.text()).trim().split("\n").slice(-30).map(r => Number(r.split(",")[1])).filter(Number.isFinite);
      if (values.length < 2) return;
      const min = Math.min(...values);
      const range = Math.max(...values) - min || 1;
      const points = values.map((v,i) => (i*100/(values.length-1))+","+(27-24*(v-min)/range));
      el.innerHTML = '<svg viewBox="0 0 100 30" aria-hidden="true"><polyline points="'+points.join(" ")+'"/></svg>';
    } catch { /* A missing trend line should not hide the quote. */ }
  }
})();
