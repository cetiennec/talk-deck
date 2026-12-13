// Edit mode: E toggles it, click any text to edit, changes are written to index.html.
// Local server (localhost): always available.
// Hugging Face Space: only after opening the deck once with ?edit, and only for the Space owner,
// signed in with Hugging Face. Saves are committed to the Space repo (see serve.py).
(async () => {
  const LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const HUB = "https://cdn.jsdelivr.net/npm/@huggingface/hub@2.17.11/+esm";
  const rd = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
  const wr = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  let cfg = null, auth = null, autoStart = false;
  if (!LOCAL) {
    await new Promise(ok => { const s = document.createElement("script"); s.src = "/edit-config.js"; s.onload = s.onerror = ok; document.head.appendChild(s); });
    cfg = window.__EDIT_CONFIG;
    if (!cfg?.clientId) return;                       // static host, or a Space without OAuth: no edit mode
    const q = new URLSearchParams(location.search);
    if (q.has("edit")) wr("deckEdit", 1);
    auth = rd("deckAuth");
    if (q.has("code") && q.has("state")) {            // back from the Hugging Face sign-in page
      try {
        const res = await (await import(HUB)).oauthHandleRedirectIfPresent();
        if (res) { wr("deckAuth", res); wr("deckAutoEdit", 1); }
      } catch (e) { console.warn("sign-in failed", e); }
      const hash = rd("deckHash") || ""; wr("deckHash", null);
      location.replace(location.pathname + hash);     // reload on the slide we left from
      return;
    }
    if (!rd("deckEdit")) return;
    autoStart = !!rd("deckAutoEdit"); wr("deckAutoEdit", null);
  }
  const live = () => auth && (!auth.accessTokenExpiresAt || new Date(auth.accessTokenExpiresAt) > new Date(Date.now() + 60e3));
  const authHeaders = () => (auth ? { Authorization: "Bearer " + auth.accessToken } : {});

  const stage = document.getElementById("stage");
  const slides = [...stage.querySelectorAll("section.slide")];
  let on = false, editables = [], pollTimer = null;
  const timers = new Map(), inflight = new Set();

  const css = document.createElement("style");
  css.textContent = `
    html.editing [data-edit] { outline: 2px dashed color-mix(in srgb, currentColor 30%, transparent); outline-offset: 4px; cursor: text; }
    html.editing [data-edit]:hover { outline-color: #f5b301; }
    html.editing [data-edit]:focus { outline: 3px solid #f5b301; }
    #edit-bar { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 9999; display: none;
      font: 500 13px/1 "IBM Plex Mono", monospace; background: #111; color: #fff; padding: 9px 14px; border-radius: 6px;
      box-shadow: 0 4px 16px rgba(0,0,0,.25); gap: 12px; align-items: center; white-space: nowrap; }
    html.editing #edit-bar, #edit-bar.flash { display: flex; }
    #edit-bar .st { color: #f5b301; }
    #edit-bar .st.err { color: #ff6b6b; }`;
  document.head.appendChild(css);
  const bar = document.createElement("div");
  bar.id = "edit-bar";
  const who = cfg ? ` · ${cfg.owner} on HF` : "";
  bar.innerHTML = `<span>EDIT MODE${who} · click text to edit · Esc to stop typing · E to leave</span><span class="st">saved</span>`;
  document.body.appendChild(bar);
  const status = (t, err) => { const s = bar.querySelector(".st"); s.textContent = t; s.classList.toggle("err", !!err); };

  const hasText = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  function collect() {
    const out = [];
    const walk = el => {
      for (const c of el.children) {
        if (c.closest("svg") || ["SCRIPT", "STYLE", "VIDEO", "IMG"].includes(c.tagName)) continue;
        if (hasText(c)) out.push(c); else walk(c);
      }
    };
    slides.forEach(walk);
    return out;
  }

  function address(el) {
    const slide = slides.findIndex(s => s.contains(el));
    const path = [];
    for (let n = el; n !== slides[slide]; n = n.parentElement) path.unshift([...n.parentElement.children].indexOf(n));
    return { slide, path, tag: el.tagName.toLowerCase() };
  }

  // online: once the server has committed, say so (the commit rebuilds the Space)
  function watchCommit(delay) {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(async () => {
      try {
        const j = await (await fetch("/__status")).json();
        if (j.error) return status("not published: " + j.error, true);
        if (j.pending) return watchCommit(5);
        if (!timers.size && !inflight.size) status(`published ${j.last} · the Space rebuilds in ~2 min`);
      } catch { watchCommit(10); }                 // the Space is restarting
    }, delay * 1000);
  }

  async function save(el) {
    clearTimeout(timers.get(el)); timers.delete(el);
    status("saving…");
    const p = (async () => {
      const r = await fetch("/__edit", { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ ...address(el), html: el.innerHTML }) });
      const j = await r.json().catch(() => ({ error: "server unavailable (" + r.status + ")" }));
      if (!r.ok) throw new Error(j.error || r.status);
      return j;
    })();
    inflight.add(p);
    try {
      const j = await p;
      if (!timers.size) status(j.commitIn ? `saved · publishing in ${j.commitIn} s` : "saved");
      if (j.commitIn) watchCommit(j.commitIn + 3);
    } catch (e) { status("not saved: " + e.message, true); }
    finally { inflight.delete(p); }
  }

  async function signIn() {
    wr("deckHash", location.hash);
    const h = await import(HUB);
    location.href = await h.oauthLoginUrl({ clientId: cfg.clientId, scopes: cfg.scopes, hubUrl: cfg.hub,
      redirectUrl: location.origin + location.pathname });
  }

  function toggle(force) {
    const want = force ?? !on;
    if (want && cfg) {
      if (!live()) { status("signing in…"); signIn(); return; }
      if (auth.userInfo?.name && auth.userInfo.name !== cfg.owner) {
        bar.classList.add("flash"); status(`only ${cfg.owner} can edit this deck`, true);
        setTimeout(() => bar.classList.remove("flash"), 3000);
        return;
      }
    }
    on = want;
    document.documentElement.classList.toggle("editing", on);
    if (on) {
      editables = collect();
      editables.forEach(el => { el.dataset.edit = ""; el.contentEditable = "true"; el.spellcheck = false; });
      status("saved");
    } else {
      [...timers.keys()].forEach(save);
      if (stage.contains(document.activeElement)) document.activeElement.blur();
      editables.forEach(el => { delete el.dataset.edit; el.removeAttribute("contenteditable"); el.removeAttribute("spellcheck"); });
      editables = [];
      if (cfg) {                                     // publish now instead of waiting for the quiet period
        setTimeout(async () => {
          await Promise.allSettled([...inflight]);
          fetch("/__commit", { method: "POST", headers: authHeaders() }).catch(() => {});
        }, 50);
      }
    }
  }

  // runs before the deck's own key handler, so typing never changes slides
  window.addEventListener("keydown", e => {
    if (e.target.closest?.("#proofread")) return;      // typing in the proofreading panel (proofread.js)
    const inField = e.target.isContentEditable;
    if (inField) {
      e.stopPropagation();
      if (e.key === "Escape") e.target.blur();
      else if (e.key === "Enter") { e.preventDefault(); document.execCommand("insertLineBreak"); }
      else if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); save(e.target); }
      return;
    }
    if ((e.key === "e" || e.key === "E") && !e.metaKey && !e.ctrlKey && !e.altKey) { e.stopPropagation(); toggle(); }
    else if (e.key === "Escape" && on) toggle(false);
  }, true);

  window.addEventListener("click", e => {
    if (on && stage.contains(e.target) && !e.target.closest("button, a")) e.stopPropagation();
  }, true);

  document.addEventListener("input", e => {
    const el = e.target.closest?.("[data-edit]");
    if (!el) return;
    clearTimeout(timers.get(el));
    timers.set(el, setTimeout(() => save(el), 700));
    status("editing…");
  });
  document.addEventListener("focusout", e => { if (timers.has(e.target)) save(e.target); });
  document.addEventListener("paste", e => {
    if (!e.target.closest?.("[data-edit]")) return;
    e.preventDefault();
    document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
  });

  const hint = document.querySelector(".hint");
  if (hint) hint.textContent += " · E to edit";
  if (autoStart && live()) toggle(true);
})();
