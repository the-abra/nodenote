#!/usr/bin/env bash
set -euo pipefail

# Builds app/dist/ and writes it as the root of an independent orphan branch ("publish")
# without switching branches, touching main, or carrying over source history.

REPO_ROOT="$(git rev-parse --show-toplevel)"
DIST_DIR="$REPO_ROOT/app/dist"
BRANCH="${PUBLISH_BRANCH:-publish}"

echo "Building app/dist via Vite..."
(cd "$REPO_ROOT/app" && pnpm run build)

if [ ! -f "$DIST_DIR/index.html" ]; then
  echo "ERROR: $DIST_DIR/index.html not found after build." >&2
  exit 1
fi

touch "$DIST_DIR/.nojekyll"

TMP_INDEX="$(mktemp)"
trap 'rm -f "$TMP_INDEX"' EXIT

STAMP="$(date -u +'%Y-%m-%d %H:%M:%S UTC')"
TREE="$(
  GIT_INDEX_FILE="$TMP_INDEX" GIT_WORK_TREE="$DIST_DIR" bash -c '
    git read-tree --empty
    git add -f .
    git rm --cached --ignore-unmatch -f config.json >/dev/null 2>&1 || true
    git write-tree
  '
)"

COMMIT="$(git commit-tree "$TREE" -m "chore(publish): deploy app/dist ($STAMP)")"
git update-ref "refs/heads/$BRANCH" "$COMMIT"

echo "Updated local orphan branch '$BRANCH' -> $COMMIT"
echo "Root entries in '$BRANCH':"
git ls-tree --name-only "$BRANCH"
echo ""
echo "To deploy to GitHub Pages, run:"
echo "  git push --force-with-lease origin $BRANCH"
