#!/bin/bash
# Bring the online edits back: replace the local index.html with the Space's (the old one goes to .edit-backups/).
#   SPACE=your-user/your-talk ./pull.sh
set -e
cd "$(dirname "$0")"
SPACE="${SPACE:?set SPACE=your-user/space-name}"
tmp="$(mktemp -d)"
hf download "$SPACE" index.html --repo-type space --local-dir "$tmp" >/dev/null
if cmp -s "$tmp/index.html" index.html; then echo "index.html already up to date"; rm -rf "$tmp"; exit 0; fi
mkdir -p .edit-backups
cp index.html ".edit-backups/index-before-pull-$(date +%Y%m%d-%H%M%S).html"
diff -u index.html "$tmp/index.html" | head -40 || true
mv "$tmp/index.html" index.html
rm -rf "$tmp"
echo "index.html updated from $SPACE"
