#!/bin/bash
# Upload the deck to a Hugging Face Space (created private on first push).
#   SPACE=your-user/your-talk ./push.sh "optional commit message"
# It overwrites the Space's index.html: run ./pull.sh first if you edited online.
set -e
cd "$(dirname "$0")"
SPACE="${SPACE:?set SPACE=your-user/space-name}"
hf repos create "$SPACE" --repo-type space --space-sdk docker --private --exist-ok >/dev/null
hf upload "$SPACE" . . --repo-type space \
  --exclude ".git/*" --exclude ".edit-backups/*" --exclude "proofread.json" --exclude "*.tmp" --exclude ".DS_Store" \
  --exclude "__pycache__/*" --exclude "tools/*" --exclude "README.md" --exclude "AGENTS.md" --exclude "CLAUDE.md" \
  --commit-message "${1:-Update deck from local}"
# the Space's README carries its settings (Docker, port, sign-in for edit mode)
hf upload "$SPACE" SPACE_README.md README.md --repo-type space --commit-message "Space settings" >/dev/null
echo "https://huggingface.co/spaces/$SPACE"
