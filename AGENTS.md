# AGENTS.md — Engineering Rules for Nodenote

This document defines mandatory architectural, security, UX, and workflow rules for human and AI contributors working on **Nodenote**.

---

## 1. Repository Root Cleanliness

The project root MUST contain **only** special root files and top-level domain directories:
- **Allowed root files:** `.gitignore`, `AGENTS.md`, `LICENSE`, `Makefile`, `README.md`
- **Allowed root directories:** `app/` (frontend SPA/PWA), `backend/` (InfinityFree PHP + MySQL API), `deploy/` (Dockerfile, `.dockerignore`, `publish.sh`, `publish-redirect.sh`), plus gitignored local build output `htdocs/` produced by `make publish`.
- **Do NOT** place `Dockerfile`, `.dockerignore`, committed `docs/` / `dist/`, scripts, or scratch files in the repository root.

---

## 2. Kernel & Engine Architecture (AI-Driven Development)

Both `app/src/` and `backend/` enforce a strict **Kernel / Engine** split:

- **`kernel/`** — Shared, lightweight, reusable primitives used across multiple engines:
  - Frontend (`app/src/kernel/`): `atlas.js`, `crypto.js`, `dom.js`, `graph-schema.js`, `i18n.js`, `locales/{tr,en}.js`, `icons.js`, `storage.js`, `workspace.js`
  - Backend (`backend/kernel/`): `bootstrap.php`, `db.php`, `auth.php`
- **`engines/`** — Heavy workloads, multi-step orchestration, rendering pipelines, and domain features:
  - Frontend (`app/src/engines/`): `audio/`, `graph/`, `io/`, `markdown/`, `render/`, `sync/`, `ui/`
  - Backend (`backend/engines/`): `account-engine.php`, `sync-engine.php`, `share-engine.php`

**Rules:**
- Shared helpers (ID generation, validation, i18n lookup, DOM utilities, crypto primitives, storage, DB/auth helpers) MUST live in `kernel/` — never duplicate them inside engines.
- `app/src/main.js` and `backend/api.php` stay thin entrypoints that wire modules and dispatch events/actions.
- Use clear, lowercase, semantic, AI-friendly file and directory names (e.g. `kebab-case.js`, `kebab-case.php`).

---

## 3. File Size Limits

Every source file (`.js`, `.css`, `.php`, `.sql`) MUST respect these limits:
- **Soft limit:** `250` lines (aim to split responsibilities when approaching or crossing this threshold).
- **Hard limit:** `400` lines (NO source file may exceed 400 lines).

Run `make check-lines` after edits to verify compliance.

---

## 4. Hosting & Branch Strategy (`htdocs/` + `publish` Redirect Branch)

- **`main`** — Full source repository (`app/`, `backend/`, `deploy/`, `AGENTS.md`, `Makefile`, `README.md`). Never commit `docs/`, `app/dist/`, or `htdocs/`.
- **`htdocs/` (gitignored local bundle)** — Built by `make publish` (runs `deploy/publish.sh`). Merges `app/dist/` + PHP `backend/` + same-origin `config.json` (`{"apiUrl":"./api.php"}`) into a single folder ready to upload to InfinityFree. Zero CORS.
- **`publish`** — Completely independent **orphan branch** (no shared Git history with `main`) holding only a minimal redirect `index.html` (+ `.nojekyll`) pointing GitHub Pages traffic to the InfinityFree origin. Built with `make publish-redirect` (reads `REDIRECT_URL` or gitignored `deploy/redirect.url`).
- Push redirect with `git push --force-with-lease origin publish` (or `make publish-redirect-push`).
- GitHub Pages MUST be configured to **Deploy from a branch -> `publish` / `/ (root)`**.

---

## 5. Secrets, Config & Backend URL Discovery

- **NEVER commit** private server credentials or endpoints. These files are gitignored:
  - `backend/config.php`
  - `app/public/config.json`
  - `config.json`
  - `htdocs/`
  - `deploy/redirect.url`
- Always keep filled templates in sync: `backend/config.example.php` and `app/public/config.example.json`.
- **Never hardcode** the backend API URL inside JS/HTML source files. The frontend (`SyncClient`) resolves it dynamically at runtime in this exact priority order:
  1. `localStorage['nodenote.sync.apiUrl']` (user-entered override in the **Account & Sync** modal)
  2. Runtime `./config.json` fetched with `cache: 'no-store'` (optional; ignored cleanly on 404/offline)
  3. Empty URL -> runs cleanly in **local/guest-only mode** with zero errors.

---

## 6. Core Product & UX Invariants

Preserve these behaviors unless the user explicitly asks to change them:

- **Default background:** Milky Way galaxy (`sky: 'milky'`), backed by optimized `app/src/assets/milky-way-4k.webp` (`4096x2048` WebP for mobile WebGL & PWA speed). Do not eagerly load the legacy `8k_stars_milky_way.jpg` or the `4.9 MB` ambient MP4 on page load.
- **i18n:** Default to browser language (`navigator.languages`), supporting `tr` and `en`. Route all user-visible UI strings, toasts, dialogs, ARIA labels, and speech dictation locale through `kernel/i18n.js` (`t()`, `speechLang()`). Never hardcode Turkish or English UI strings inside engines.
- **Unified Note Surface:** Existing notes open directly in **Preview** (`data-mode="preview"`). Double-click (desktop) / double-tap (touch) switches inline to **Edit**. Right-click / long-press (`520ms`) inside the note opens the standalone **Sketch modal** (`<dialog id="sketch-modal">`). Unfocusing the editor or closing/clicking the backdrop of the sketch modal (when strokes exist) **auto-saves (flushes immediately)** and returns to **Preview**. Pressing `Esc` in Edit mode exits to Preview before closing the note on a second press.
- **E2EE & Shared Notes:**
  - Private vaults are encrypted client-side with `AES-GCM-256` (`PBKDF2-SHA256` derived Master Key).
  - Shared notes encrypt only `{ title, content }` with a per-note `AES-GCM-256` key wrapped per collaborator via `ECDH P-256` + `HKDF-SHA256`. Each collaborator keeps independent 3D position, color, icon, bookmark, and links.
- **Sync & Offline Strategy:**
  - Local writes save immediately (`260ms` debounce).
  - Server sync runs **3 minutes** after the last edit in **one batched `POST api.php?action=sync`** request (vault + shared note push/pull) to respect InfinityFree free-tier limits.
  - Signed-in offline users **auto-sync** on `online` reconnect.
  - Guests signing in or registering with existing local notes MUST see a confirmation modal before merging local notes into the server account.
- **PWA / Service Worker:** Always bypass SW cache for cross-origin requests, `*.php`, and `/config.json`.
- **InfinityFree PHP & PWA Compatibility:**
  - Keep single-entrypoint routing (`api.php?action=...`, no `mod_rewrite` dependency), accept bearer token via `Authorization`, `X-Auth-Token`, and JSON body `token`, enable gzip (`ob_gzhandler` + `.htaccess`).
  - Service Worker MUST refuse to cache HTML cookie-challenge responses over static assets or offline `index.html`.
  - Never attempt to solve, spoof, or bypass InfinityFree's `__test` cookie challenge in JS; detect it (`sync-debugger.js`), keep local edits safe (`dirty = true`), log sanitized diagnostics (no tokens/passwords/notes), and offer a legitimate one-tap browser session refresh (`session-guard.js`, anti-loop cooldown).

---

## 7. Verification & Clean Commits

Before finishing any change, run all applicable checks:

```bash
make check-lines                                       # Verify soft (250) / hard (400) limits
(cd app && pnpm install --frozen-lockfile --lockfile-only) # Lockfile hygiene (if package.json changed)
make build                                             # Verify production Vite build
(cd app && pnpm exec playwright test)                  # Run full E2E suite
git status                                             # Ensure no secrets, dist, or stray files
```

If `backend/**/*.php` files are edited, run `php -l` when `php` is available (otherwise verify structure and note that PHP CLI was unavailable).
