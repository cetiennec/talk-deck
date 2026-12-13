// Proofreading panel (local server only): N toggles it. Two boxes per slide, saved to proofread.json:
// "Instructions for Claude" (changes to make) and "My notes" (for yourself).
(async () => {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return;
  let data;
  try {
    const r = await fetch("/__proofread");
    if (!r.ok) return;                                  // plain static server: no panel
    data = await r.json();
  } catch { return; }

  const W = 400;
  const stage = document.getElementById("stage");
  const slides = [...stage.querySelectorAll("section.slide")];
  const cur = () => Math.max(0, slides.findIndex(s => s.classList.contains("active")));
  const titleOf = i => (slides[i].querySelector("h1, h2, h3")?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 100);

  const css = document.createElement("style");
  css.textContent = `
    #proofread { position: fixed; top: 0; right: 0; bottom: 0; width: ${W}px; z-index: 9998; display: none;
      flex-direction: column; gap: 10px; padding: 16px; box-sizing: border-box; background: #111; color: #eee;
      font: 500 13px/1.35 "IBM Plex Mono", ui-monospace, monospace; box-shadow: -4px 0 16px rgba(0,0,0,.25); }
    html.proofreading #proofread { display: flex; }
    html.proofreading #viewport { right: ${W}px; }
    #proofread .head { display: flex; justify-content: space-between; gap: 8px; color: #aaa; }
    #proofread .head b { color: #fff; }
    #proofread .title { color: #fff; font-weight: 600; min-height: 1.35em; }
    #proofread label { display: flex; flex-direction: column; gap: 6px; flex: 1; min-height: 0; }
    #proofread label span { letter-spacing: .06em; text-transform: uppercase; font-size: 11px; }
    #proofread .for-claude span { color: #f5b301; }
    #proofread .for-me span { color: #7cc4ff; }
    #proofread textarea { flex: 1; resize: none; background: #1c1c1c; color: #fff; border: 1px solid #333;
      border-radius: 6px; padding: 10px; font: 400 14px/1.45 system-ui, sans-serif; }
    #proofread .for-claude textarea:focus { outline: 2px solid #f5b301; border-color: transparent; }
    #proofread .for-me textarea:focus { outline: 2px solid #7cc4ff; border-color: transparent; }
    #proofread .foot { display: flex; justify-content: space-between; gap: 8px; color: #888; font-size: 12px; }
    #proofread .foot .err { color: #ff6b6b; }
    #proofread .jump { background: none; border: 1px solid #444; color: #ccc; border-radius: 4px; padding: 3px 8px;
      font: inherit; cursor: pointer; }
    #proofread .jump:hover { border-color: #f5b301; color: #fff; }`;
  document.head.appendChild(css);

  const panel = document.createElement("aside");
  panel.id = "proofread";
  panel.innerHTML = `
    <div class="head"><span>PROOFREAD · <b class="num"></b></span><span>N to close</span></div>
    <div class="title"></div>
    <label class="for-claude"><span>Instructions for Claude</span>
      <textarea placeholder="What should change on this slide…"></textarea></label>
    <label class="for-me"><span>My notes</span>
      <textarea placeholder="Notes for yourself: what to say, what to check…"></textarea></label>
    <div class="foot"><span class="st">saved</span><span class="count"></span></div>
    <div class="foot"><button class="jump prev">← previous with notes</button><button class="jump next">next with notes →</button></div>`;
  document.body.appendChild(panel);
  const [taClaude, taMe] = panel.querySelectorAll("textarea");
  const st = panel.querySelector(".st");
  const status = (t, err) => { st.textContent = t; st.classList.toggle("err", !!err); };

  let shown = -1, timer = null;
  const entry = i => data.slides[String(i + 1)] || {};

  function refreshCount() {
    const v = Object.values(data.slides);
    const c = v.filter(e => e.claude?.trim()).length, m = v.filter(e => e.me?.trim()).length;
    panel.querySelector(".count").textContent = `Claude: ${c} slide${c === 1 ? "" : "s"} · notes: ${m}`;
  }

  async function save(i) {
    clearTimeout(timer); timer = null;
    const e = { title: titleOf(i), claude: taClaude.value, me: taMe.value };
    const old = entry(i);
    if ((old.claude || "") === e.claude && (old.me || "") === e.me) return;
    if (e.claude.trim() || e.me.trim()) data.slides[String(i + 1)] = e; else delete data.slides[String(i + 1)];
    refreshCount();
    status("saving…");
    try {
      const r = await fetch("/__proofread", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slide: i + 1, ...e }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
      if (!timer) status("saved");
    } catch (err) { status("not saved: " + err.message, true); }
  }

  function show(i) {
    if (shown >= 0 && timer) save(shown);
    shown = i;
    const e = entry(i);
    taClaude.value = e.claude || ""; taMe.value = e.me || "";
    panel.querySelector(".num").textContent = `slide ${i + 1} / ${slides.length}`;
    panel.querySelector(".title").textContent = titleOf(i);
  }

  for (const ta of [taClaude, taMe]) {
    ta.addEventListener("input", () => { const i = shown; clearTimeout(timer); timer = setTimeout(() => save(i), 600); status("editing…"); });
    ta.addEventListener("blur", () => { if (timer) save(shown); });
  }
  // typing in the panel never moves slides or triggers deck shortcuts; Esc leaves the box
  panel.addEventListener("keydown", e => {
    e.stopPropagation();
    if (e.key === "Escape") e.target.blur?.();
  });

  // the deck has no slide-change event: watch which slide is active
  new MutationObserver(() => { if (cur() !== shown) show(cur()); })
    .observe(stage, { attributes: true, attributeFilter: ["class"], subtree: true });

  // keep the slide fully visible beside the panel (runs after the deck's own fit on resize)
  function fit() {
    if (!document.documentElement.classList.contains("proofreading")) return;
    const s = Math.min((window.innerWidth - W - 32) / 1600, (window.innerHeight - 16) / 900);
    stage.style.transform = `scale(${Math.max(s, 0.05)})`;
  }
  window.addEventListener("resize", fit);

  function toggle(force) {
    const on = force ?? !document.documentElement.classList.contains("proofreading");
    if (!on && timer) save(shown);
    document.documentElement.classList.toggle("proofreading", on);
    try { localStorage.setItem("deckProofread", on ? "1" : ""); } catch {}
    window.dispatchEvent(new Event("resize"));      // deck refits, then fit() above shrinks it
  }

  function jump(dir) {
    const has = Object.keys(data.slides).map(n => +n - 1).sort((a, b) => a - b);
    const target = dir > 0 ? has.find(i => i > cur()) : has.reverse().find(i => i < cur());
    if (target == null) return status(dir > 0 ? "no notes after this slide" : "no notes before this slide");
    location.hash = "#" + (target + 1);
    location.reload();
  }
  panel.querySelector(".prev").addEventListener("click", () => jump(-1));
  panel.querySelector(".next").addEventListener("click", () => jump(1));

  window.addEventListener("keydown", e => {
    if (e.target.closest?.("#proofread") || e.target.isContentEditable) return;
    if ((e.key === "n" || e.key === "N") && !e.metaKey && !e.ctrlKey && !e.altKey) { e.stopPropagation(); toggle(); }
  }, true);

  const hint = document.querySelector(".hint");
  if (hint) hint.textContent += " · N for notes";
  refreshCount();
  show(cur());
  try { if (localStorage.getItem("deckProofread")) toggle(true); } catch {}
})();
