// Overflow check: paste into the browser console with the deck open (any window size).
// For every slide it shows all build steps and lists the elements that cross the bottom
// margin (above the progress bar) or the right margin. An empty list means every slide fits.
// Reload the page afterwards: the check leaves every build step shown.
(() => {
  const slides = [...document.querySelectorAll("#stage section.slide")];
  const active = slides.findIndex(s => s.classList.contains("active"));
  const stage = document.getElementById("stage").getBoundingClientRect();
  const k = stage.width / 1600;                       // the stage is scaled to the window
  const bottom = stage.bottom - 95 * k, right = stage.right - 40 * k;
  const skip = "aside, script, style, svg *, .mk";
  const out = [];
  slides.forEach((s, i) => {
    slides.forEach(x => x.classList.toggle("active", x === s));
    s.style.animation = "none";
    s.querySelectorAll("[data-step]").forEach(e => e.classList.add("shown"));
    for (const el of s.querySelectorAll("*")) {
      if (el.matches(skip) || el.children.length && !(el instanceof SVGSVGElement)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.bottom > bottom + 1 || r.right > right + 1)
        out.push({ frame: i + 1, el: el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.split(" ").join(".") : ""),
                   text: (el.textContent || "").trim().slice(0, 50), over_bottom: Math.round((r.bottom - bottom) / k), over_right: Math.round((r.right - right) / k) });
    }
    s.style.animation = "";
  });
  slides.forEach((x, i) => x.classList.toggle("active", i === active));   // reload the page to reset the build steps
  console.table(out.length ? out : [{ result: `all ${slides.length} slides fit` }]);
  return out;
})();
