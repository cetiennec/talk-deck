# talk-deck

A slide deck in one HTML file: a fixed 1600×900 stage scaled to any screen, build steps, speaker notes, light and dark themes, and a progress bar made of your talk's sections. It needs no build step and no dependencies to present.

Two extras turn it into a workflow for writing a talk with an AI assistant such as Claude Code:

- **Edit mode (E):** click any text on a slide and type. The change is written back to `index.html`.
- **Notes panel (N):** for each slide, write instructions for the assistant ("make this diagram smaller", "cite the paper") and notes for yourself. They are saved to `proofread.json`, and the assistant applies them when you ask it to "apply my notes".

It can be published as a Hugging Face Space, where you (the owner) can still edit after signing in.

## Quick start

```bash
git clone https://github.com/cetiennec/talk-deck my-talk
cd my-talk
python3 serve.py --port 8780
```

Open http://localhost:8780. You only need Python 3; the local server uses no extra packages.

You can also open `index.html` directly, or host it on any static host (GitHub Pages, for example). The deck works everywhere; edit mode and the notes panel need `serve.py`.

## Keys

| Key | Action |
|---|---|
| → Space Enter, or a click on the right two thirds | next build step, then next slide |
| ← Backspace, or a click on the left third | previous |
| Home / End | first / last slide |
| F | full screen (the key help disappears when presenting) |
| T | light / dark theme |
| S | speaker notes in a second window that follows the deck |
| E | edit mode (with `serve.py`) |
| N | notes panel (with `serve.py` on localhost) |

The address ends in `#n` for frame n, so a reload keeps your place. `?theme=dark` forces a theme.

## Writing slides

Everything is in `index.html`. Each slide is a `<section>`:

```html
<section class="slide" data-ep="basics">
  <div class="eyebrow">01 · Small label</div>
  <h2>The slide title</h2>
  <p data-step="1">Appears on the first click.</p>
  <p data-step="2">Appears on the second.</p>
  <p class="take" data-step="3">The one sentence to remember.</p>
  <aside class="notes"><p>What to say. Press S to see it.</p></aside>
</section>
```

- **Sections:** `data-ep` groups slides into the segments of the progress bar. Name them in the `names` object at the top of the script, and set `DECK`, the short name shown top-left. A section called `backup` becomes a single dot at the end of the bar, for appendix slides.
- **Build steps:** any element with `data-step="n"` is hidden until the n-th click. Elements with the same number appear together. They work inside SVG too (`<g data-step="2">`).
- **Speaker notes:** an `<aside class="notes">` at the end of a slide. It is never shown on the slide.
- **Dividers:** `class="slide divider"` (accent colour) or `class="slide divider ink"` (dark), with `.ep`, `h2` and `.task` inside.
- **Media:** put files in `media/`. A `<video>` inside `.media` plays from the start when its slide opens and pauses when you leave; the next slide's videos preload.
- **Look:** colours and fonts are CSS variables at the top of the `<style>` block (`--paper`, `--ink`, `--muted`, `--signal`, `--hot`, and the three fonts). Each theme has its own set.

The example deck shows each building block: title slide, build steps, two columns with a ledger, stats, an SVG diagram with build steps, equations and code, question cards, and a sources slide.

## Checking that slides fit

Text that runs into the progress bar is the most common problem. Open the deck, paste `tools/check-overflow.js` into the browser console, and read the table: every element listed crosses the bottom or right margin on that frame. Reload afterwards.

`python3 tools/slide.py index.html 3 5` prints the HTML of frames 3 and 5, which helps when a slide is buried in a long file.

## Writing with Claude Code (or another assistant)

`AGENTS.md` (also read through `CLAUDE.md`) tells the assistant how the deck is built and what to check. A loop that works well:

1. Run `python3 serve.py` and present the deck to yourself.
2. Press N and write what to change on each slide, in the "Instructions for Claude" box.
3. Ask the assistant to "apply my notes". It reads `proofread.json`, edits `index.html`, checks the slides, and clears the notes it applied.
4. Fix small wording yourself in edit mode (E).

## Publishing on a Hugging Face Space

You need the `hf` command line tool, signed in (`hf auth login`).

```bash
SPACE=your-user/my-talk ./push.sh
```

The first push creates the Space as **private**; make it public in its settings when you are ready. `SPACE_README.md` becomes the Space's README: change the title and emoji there.

On the Space, edit mode is for the owner only: open the `*.hf.space` address with `?edit`, sign in with Hugging Face, and press E. Each edit is committed to the Space repo about 30 seconds after the last change, which rebuilds the Space.

After editing online, bring the changes back before you edit locally again:

```bash
SPACE=your-user/my-talk ./pull.sh
```

`push.sh` overwrites the Space's `index.html`, so pull first. `proofread.json`, `.edit-backups/` and `tools/` are never uploaded.

## Files

| File | Role |
|---|---|
| `index.html` | the deck: style, slides and the script that runs them |
| `media/` | images and videos |
| `serve.py` | local server; writes edits to `index.html` and notes to `proofread.json`; on a Space, checks the owner and commits edits |
| `edit.js` | edit mode (E) |
| `proofread.js` | notes panel (N) |
| `Dockerfile`, `SPACE_README.md` | Hugging Face Space setup |
| `push.sh`, `pull.sh` | upload to and download from the Space |
| `tools/` | overflow check and slide dumper |
| `AGENTS.md`, `CLAUDE.md` | instructions for AI assistants |

Fonts (Bricolage Grotesque, IBM Plex Sans and Mono, STIX Two) load from Google Fonts; edit mode on a Space loads `@huggingface/hub` from jsDelivr.

## License

MIT, see `LICENSE`.
