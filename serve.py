"""Server for the deck: static files plus POST /__edit, which writes edited slide text back into index.html.

Local (python3 serve.py): anyone on localhost can edit; index.html on disk is the source.
On a Hugging Face Space (SPACE_ID is set): only the Space owner, signed in with HF OAuth, can edit.
Edits are written to the container's index.html at once and committed to the Space repo after
COMMIT_DELAY seconds of quiet (or when the owner leaves edit mode). Each commit rebuilds the Space.
"""
import argparse
import json
import os
import re
import shutil
import threading
import time
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
INDEX = ROOT / "index.html"
BACKUPS = ROOT / ".edit-backups"
# Local proofreading notes, per slide: {"slides": {"<n>": {"title", "claude", "me"}}}. Never pushed (see push.sh).
PROOFREAD = ROOT / "proofread.json"
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}

SPACE_ID = os.environ.get("SPACE_ID", "")
ONLINE = bool(SPACE_ID)
OWNER = os.environ.get("SPACE_AUTHOR_NAME") or SPACE_ID.split("/")[0]
COMMIT_DELAY = int(os.environ.get("COMMIT_DELAY", "30"))


class Node:
    def __init__(self, tag, attrs=(), start=0, inner_start=0):
        self.tag, self.attrs = tag, dict(attrs)
        self.start, self.inner_start, self.inner_end = start, inner_start, None
        self.children = []


class Tree(HTMLParser):
    def __init__(self, src):
        super().__init__(convert_charrefs=True)
        self.line_starts = [0] + [m.end() for m in re.finditer("\n", src)]
        self.root = Node(None)
        self.stack = [self.root]
        self.feed(src)
        self.close()

    def _off(self):
        line, col = self.getpos()
        return self.line_starts[line - 1] + col

    def _add(self, tag, attrs, push):
        start = self._off()
        node = Node(tag, attrs, start, start + len(self.get_starttag_text()))
        self.stack[-1].children.append(node)
        if push:
            self.stack.append(node)

    def handle_starttag(self, tag, attrs):
        self._add(tag, attrs, tag not in VOID)

    def handle_startendtag(self, tag, attrs):
        self._add(tag, attrs, False)

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                self.stack[i].inner_end = self._off()
                del self.stack[i:]
                return


def slides(node):
    if node.tag == "section" and "slide" in (node.attrs.get("class") or "").split():
        yield node
        return
    for c in node.children:
        yield from slides(c)


def apply_edit(src, slide, path, tag, html):
    sections = list(slides(Tree(src).root))
    if not 0 <= slide < len(sections):
        raise ValueError(f"no slide {slide + 1}")
    node = sections[slide]
    for i in path:
        if not 0 <= i < len(node.children):
            raise ValueError("element not found in index.html (reload the page)")
        node = node.children[i]
    if node.tag != tag or node.inner_end is None:
        raise ValueError(f"expected <{tag}>, found <{node.tag}> in index.html (reload the page)")
    return src[: node.inner_start] + html + src[node.inner_end :]


def read_proofread():
    try:
        data = json.loads(PROOFREAD.read_text(encoding="utf-8"))
        if isinstance(data.get("slides"), dict):
            return data
    except (FileNotFoundError, ValueError, AttributeError):
        pass
    return {"slides": {}}


# ---------- online: owner check and commits to the Space repo ----------
LOCK = threading.Lock()
STATE = {"pending": False, "error": None, "last": None, "token": None, "timer": None,
         "base": INDEX.read_text(encoding="utf-8")}  # what the Hub holds, as far as this container knows
WHO = {}  # token -> (user name, expiry)


def check_owner(header):
    if not header.startswith("Bearer "):
        raise PermissionError("sign in with Hugging Face first")
    tok = header[7:].strip()
    hit = WHO.get(tok)
    if not hit or hit[1] < time.time():
        from huggingface_hub import whoami
        try:
            name = whoami(token=tok)["name"]
        except Exception:
            raise PermissionError("Hugging Face sign-in expired: press E to sign in again")
        WHO[tok] = hit = (name, time.time() + 600)
    if hit[0] != OWNER:
        raise PermissionError(f"only {OWNER} can edit this deck")
    return tok


def schedule_commit(delay):
    with LOCK:
        if STATE["timer"]:
            STATE["timer"].cancel()
        STATE["timer"] = threading.Timer(delay, commit_now)
        STATE["timer"].daemon = True
        STATE["timer"].start()


def commit_now():
    from huggingface_hub import CommitOperationAdd, HfApi, hf_hub_download
    with LOCK:
        if not STATE["pending"]:
            return
        tok, src, base = STATE["token"], INDEX.read_text(encoding="utf-8"), STATE["base"]
    try:
        api = HfApi(token=tok, library_name="talk-deck")
        head = api.space_info(SPACE_ID).sha
        remote = Path(hf_hub_download(SPACE_ID, "index.html", repo_type="space", revision=head,
                                      token=tok, cache_dir="/tmp/hf-cache")).read_text(encoding="utf-8")
        if remote != base:
            raise RuntimeError("index.html changed on the Hub since this Space started, so it was not "
                               "overwritten. Wait for the rebuild, reload, and redo the edit.")
        if src != remote:
            api.create_commit(SPACE_ID, repo_type="space", parent_commit=head,
                              operations=[CommitOperationAdd("index.html", src.encode("utf-8"))],
                              commit_message="Online edit: index.html")
        with LOCK:
            STATE.update(base=src, error=None, last=time.strftime("%H:%M:%S"))
            STATE["pending"] = INDEX.read_text(encoding="utf-8") != src  # edited again meanwhile
        print(f"committed index.html to {SPACE_ID}", flush=True)
    except Exception as e:
        with LOCK:
            STATE.update(error=str(e).strip().split("\n")[0], pending=False)
        print(f"commit failed: {e}", flush=True)
        return
    if STATE["pending"]:
        schedule_commit(COMMIT_DELAY)


class Handler(SimpleHTTPRequestHandler):
    backed_up = False

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/edit-config.js":
            # the Space's OAuth app is only known at run time (hf_oauth: true in README.md)
            cid = os.environ.get("OAUTH_CLIENT_ID")
            if not (ONLINE and cid):
                return self.send_error(404)
            cfg = {"clientId": cid, "scopes": os.environ.get("OAUTH_SCOPES", "openid profile read-repos write-repos"),
                   "hub": os.environ.get("OPENID_PROVIDER_URL", "https://huggingface.co"),
                   "owner": OWNER, "commitDelay": COMMIT_DELAY}
            data = f"window.__EDIT_CONFIG = {json.dumps(cfg)};\n".encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            return self.wfile.write(data)
        if self.path == "/__proofread":
            if ONLINE:
                return self.send_error(404)
            with LOCK:
                return self._json(200, read_proofread())
        if self.path == "/__status":
            with LOCK:
                return self._json(200, {k: STATE[k] for k in ("pending", "error", "last")})
        super().do_GET()

    def do_POST(self):
        if self.path == "/__proofread" and not ONLINE:
            try:
                req = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
                n, entry = str(int(req["slide"])), {k: str(req.get(k) or "") for k in ("title", "claude", "me")}
            except (ValueError, KeyError, TypeError) as e:
                return self._json(400, {"error": str(e)})
            with LOCK:
                data = read_proofread()
                if entry["claude"].strip() or entry["me"].strip():
                    data["slides"][n] = entry
                else:
                    data["slides"].pop(n, None)
                data["slides"] = dict(sorted(data["slides"].items(), key=lambda kv: int(kv[0])))
                tmp = PROOFREAD.with_suffix(".json.tmp")
                tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
                os.replace(tmp, PROOFREAD)
            return self._json(200, {"ok": True})
        if self.path not in ("/__edit", "/__commit"):
            return self._json(404, {"error": "not found"})
        tok = None
        if ONLINE:
            try:
                tok = check_owner(self.headers.get("Authorization", ""))
            except PermissionError as e:
                return self._json(403, {"error": str(e)})
        if self.path == "/__commit":
            if ONLINE and STATE["pending"]:
                schedule_commit(0)
            return self._json(200, {"ok": True})
        try:
            req = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            with LOCK:
                src = INDEX.read_text(encoding="utf-8")
                out = apply_edit(src, int(req["slide"]), [int(i) for i in req["path"]], str(req["tag"]), str(req["html"]))
                if out != src:
                    if not Handler.backed_up:
                        BACKUPS.mkdir(exist_ok=True)
                        shutil.copy2(INDEX, BACKUPS / time.strftime("index-%Y%m%d-%H%M%S.html"))
                        Handler.backed_up = True
                    tmp = INDEX.with_suffix(".html.tmp")
                    tmp.write_text(out, encoding="utf-8")
                    os.replace(tmp, INDEX)
                    if ONLINE:
                        STATE.update(pending=True, token=tok, error=None)
        except (ValueError, KeyError, TypeError) as e:
            return self._json(409, {"error": str(e)})
        if ONLINE and STATE["pending"]:
            schedule_commit(COMMIT_DELAY)
            return self._json(200, {"ok": True, "commitIn": COMMIT_DELAY})
        self._json(200, {"ok": True})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8780)))
    args = ap.parse_args()
    where = f"online edit for {OWNER} on {SPACE_ID}" if ONLINE else "press E in the deck to edit"
    print(f"Serving {ROOT} on http://{args.host}:{args.port}  ({where})", flush=True)
    ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()
