#!/usr/bin/env bash
set -euo pipefail

# Builds the frontend (app/dist/) and assembles a single ready-to-upload
# InfinityFree directory at <repo-root>/htdocs/ (gitignored).
# Frontend and PHP backend share the exact same origin -> zero CORS.

REPO_ROOT="$(git rev-parse --show-toplevel)"
DIST_DIR="$REPO_ROOT/app/dist"
BACKEND_DIR="$REPO_ROOT/backend"
OUT_DIR="$REPO_ROOT/htdocs"

echo "Building app/dist via Vite..."
(cd "$REPO_ROOT/app" && pnpm run build)

if [ ! -f "$DIST_DIR/index.html" ]; then
  echo "ERROR: $DIST_DIR/index.html not found after build." >&2
  exit 1
fi

echo "Assembling unified InfinityFree bundle -> htdocs/..."
rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"

# 1. Copy compiled static frontend assets
cp -r "$DIST_DIR/." "$OUT_DIR/"
rm -f "$OUT_DIR/.nojekyll" "$OUT_DIR/config.example.json" "$OUT_DIR/config.json"

# 2. Copy PHP backend runtime (exclude schema.sql & config.example.php)
cp "$BACKEND_DIR/.htaccess" "$OUT_DIR/.htaccess"
cp "$BACKEND_DIR/api.php" "$OUT_DIR/api.php"
cp -r "$BACKEND_DIR/kernel" "$OUT_DIR/kernel"
cp -r "$BACKEND_DIR/engines" "$OUT_DIR/engines"

if [ -f "$BACKEND_DIR/config.php" ]; then
  cp "$BACKEND_DIR/config.php" "$OUT_DIR/config.php"
  echo "Included backend/config.php in htdocs/."
else
  echo "NOTE: backend/config.php not found yet. Copy backend/config.example.php -> backend/config.php (or directly to InfinityFree htdocs/config.php) before uploading."
fi

# 3. Same-origin API config (zero CORS)
cat > "$OUT_DIR/config.json" <<'JSON'
{"apiUrl":"./api.php"}
JSON

echo ""
echo "Ready to upload htdocs/ to InfinityFree!"
ls -lh "$OUT_DIR"
