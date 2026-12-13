# AGENTS.md

This repo is a talk: one HTML deck (`index.html`) on a fixed 1600×900 stage. You help write it. Read `README.md` for how the deck works; this file is how to work on it.

## Run it

```bash
python3 serve.py --port 8780
```

Then open http://localhost:8780/#n for frame n. Hash navigation needs a reload: `location.hash = "#12"; location.reload()`.

Test at a 1600×900 viewport when you can, so one stage pixel is one screen pixel.

## Structure

- One `<section class="slide" data-ep="...">` per frame. The frame number is the slide's position in the file, counting from 1 (dividers count).
- `data-ep` is the section. Each section needs a label in the `names` object in the script; `backup` is the appendix.
- Build steps: `data-step="n"` on any element, including SVG `<g>`. Numbers restart on each slide.
- Speaker notes: `<aside class="notes">` as the last child of the slide.
- Diagrams are inline SVG with the `.dg` classes (`bx`, `bx-hot`, `bx-ink`, `t`, `s`, `lab`, `lab-hot`, `ln`, `ln-hot`, `ln-mute`, `dash`). Use them, not fixed colours, so diagrams follow the light/dark theme. Arrowheads: `marker-end="url(#mk-a)"` (ink), `#mk-h` (accent), `#mk-m` (muted).
- Eyebrows are numbered (`<div class="eyebrow">07 · ...`). When you add, move or remove a slide, renumber them in order.
- `python3 tools/slide.py index.html 7 8` prints frames 7 and 8.

## The notes loop

The author writes per-slide notes in the N panel. They live in `proofread.json`:

```json
{"slides": {"12": {"title": "Slide title", "claude": "instructions for you", "me": "the author's own notes"}}}
```

When asked to "apply my notes":

1. Read `proofread.json` and list every slide whose `claude` field is not empty. Keys are frame numbers.
2. Back up `index.html` and `proofread.json` before editing.
3. Apply each note. If a note is a question, answer it in your reply, and change the slide only if the note asks for it.
4. Check every slide you changed (below).
5. Clear the `claude` field of each note you applied. If a note is still open (a question for the author, something you could not do), replace it with a one-line status for the author. Never touch the `me` field.

## Checks after every change

- **Fit:** nothing may cross the bottom margin (95 px above the stage bottom, where the progress bar is) or the right margin (40 px). Paste `tools/check-overflow.js` into the browser console; it lists every element that overflows, with all build steps shown.
- **Look:** take a screenshot with all build steps shown and look at it. The overflow check misses text colliding with text inside an SVG, labels that touch boxes, and things hidden behind other things.
- **Build steps:** a slide's first state (no step shown) should make sense alone, and so should each later step.
- **Console:** no errors.
- **Both themes:** if you used colours, check dark mode (T).

## Conventions

- Deletions the author makes are final: do not bring back what they removed.
- Ask before deleting content the author did not ask you to remove. Prefer moving it to the speaker notes or to an appendix slide.
- Keep one idea per slide, and one `take` (the sentence to remember) at most.
- Credit every figure, video and number you did not make, in the caption or the notes. Collect references on the sources slide.
- Verify numbers before putting them on a slide, and say in the notes where they come from.
- Media goes in `media/`. Prefer MP4 (H.264, `-movflags +faststart`) for video, and keep files small; `preload="none"` on videos that are not on the first slides.
- Publishing (`./push.sh`) is the author's call: never push unless asked. If the author edited on the Space, run `./pull.sh` first, since `push.sh` overwrites `index.html`.
