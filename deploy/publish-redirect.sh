#!/usr/bin/env bash
set -euo pipefail

# Builds an orphan "publish" branch containing only a minimal redirect index.html
# (and .nojekyll) pointing GitHub Pages traffic to the unified InfinityFree origin.
#
# Target URL resolution order:
#   1. REDIRECT_URL environment variable
#   2. deploy/redirect.url (gitignored, single line URL)

REPO_ROOT="$(git rev-parse --show-toplevel)"
BRANCH="${PUBLISH_BRANCH:-publish}"
URL_FILE="$REPO_ROOT/deploy/redirect.url"
TARGET_URL="${REDIRECT_URL:-}"

if [ -z "$TARGET_URL" ] && [ -f "$URL_FILE" ]; then
  TARGET_URL="$(tr -d '[:space:]' < "$URL_FILE")"
fi

if [ -z "$TARGET_URL" ]; then
  echo "ERROR: Set REDIRECT_URL or create deploy/redirect.url with your InfinityFree URL (e.g. https://your-site.infinityfreeapp.com/)." >&2
  exit 1
fi

if ! python3 -c '
import sys
from urllib.parse import urlparse
u = urlparse(sys.argv[1])
assert u.scheme in ("http", "https") and u.netloc
' "$TARGET_URL" 2>/dev/null; then
  echo "ERROR: Invalid redirect URL: $TARGET_URL" >&2
  exit 1
fi

TMP_DIR="$(mktemp -d)"
TMP_INDEX="$(mktemp)"
trap 'rm -rf "$TMP_DIR" "$TMP_INDEX"' EXIT

SAFE_HTML="$(python3 -c 'import html,sys; print(html.escape(sys.argv[1], quote=True))' "$TARGET_URL")"
SAFE_JS="$(python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$TARGET_URL")"

touch "$TMP_DIR/.nojekyll"
cat > "$TMP_DIR/index.html" <<HTML
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Nodenote</title>
  <meta http-equiv="refresh" content="0; url=${SAFE_HTML}">
  <link rel="canonical" href="${SAFE_HTML}">
  <style>
    html,body{margin:0;height:100%;display:grid;place-items:center;background:#03060b;color:#f7f7f9;font:500 15px/1.6 system-ui,sans-serif;text-align:center}
    a{color:#7dd3fc}
  </style>
  <script>location.replace(${SAFE_JS});</script>
</head>
<body>
  <main>
    <p>Redirecting to Nodenote…</p>
    <p><a href="${SAFE_HTML}">${SAFE_HTML}</a></p>
  </main>
</body>
</html>
HTML

STAMP="$(date -u +'%Y-%m-%d %H:%M:%S UTC')"
TREE="$(
  GIT_INDEX_FILE="$TMP_INDEX" GIT_WORK_TREE="$TMP_DIR" bash -c '
    git read-tree --empty
    git add -f .
    git write-tree
  '
)"
COMMIT="$(git commit-tree "$TREE" -m "chore(publish): redirect GitHub Pages to InfinityFree ($STAMP)")"
git update-ref "refs/heads/$BRANCH" "$COMMIT"

echo "Updated local orphan branch '$BRANCH' -> $COMMIT (redirect -> $TARGET_URL)"
echo "Root entries in '$BRANCH':"
git ls-tree --name-only "$BRANCH"
echo ""
echo "To push, run:"
echo "  git push --force-with-lease origin $BRANCH"
