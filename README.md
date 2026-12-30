# Nodenote — 3D Mind Atlas & E2EE Spatial Notes

A 3D spatial knowledge graph & interactive Markdown workspace built with **Three.js (WebGL + 2D Canvas fallback)**, **Vanilla ES Modules**, **PWA Offline Support**, and an optional **InfinityFree PHP + MySQL** end-to-end encrypted sync backend.

**Live Demo (GitHub Pages):** https://the-abra.github.io/nodenote/

![Three.js](https://img.shields.io/badge/Three.js-WebGL%20%2B%20Canvas-blueviolet?style=for-the-badge&logo=three.js)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite)
![PWA](https://img.shields.io/badge/PWA-Offline%20Ready-0f766e?style=for-the-badge)
![E2EE](https://img.shields.io/badge/E2EE-AES--GCM--256-1d4ed8?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-success?style=for-the-badge)

---

## Screenshots

<!-- SCREENSHOT PLACEHOLDER 1: Main 3D Milky Way Workspace (Desktop) -->
> **[TODO — SCREENSHOT 1: Desktop Main View]**
> Take a full-bleed `1920x914` screenshot of the default **Milky Way** sky with the sample constellation (`Zihin Atlası` / `Mind Atlas`) open.
> Existing preview: <img width="1920" height="914" alt="Nodenote 3D Workspace" src="https://github.com/user-attachments/assets/445b1304-fbf9-4b5e-8e9c-ce664e9e6d82" />

<!-- SCREENSHOT PLACEHOLDER 2: Markdown Editor & Split Preview -->
> **[TODO — SCREENSHOT 2: Markdown Editor & Split Preview]**
> Capture the editor open with split preview showing `[[WikiLinks]]`, `#tags`, task checkboxes, and an embedded sketch/image.

<!-- SCREENSHOT PLACEHOLDER 3: Shared Note & Account/Sync Modal -->
> **[TODO — SCREENSHOT 3: Account Sync & Shared Note Panel]**
> Capture the **Account & Sync** modal (showing the 3-minute batch countdown / synced badge) and the **Shared Note** panel inside the *Links & color* tab.

<!-- SCREENSHOT PLACEHOLDER 4: Mobile PWA View -->
> **[TODO — SCREENSHOT 4: Mobile PWA Bottom Sheet]**
> Capture a `390x844` mobile screenshot showing the responsive dock, Milky Way background, and swipeable note drawer.

<!-- SCREENSHOT PLACEHOLDER 5: Language Switcher (TR / EN) -->
> **[TODO — SCREENSHOT 5: Turkish / English UI Comparison]**
> Capture a side-by-side view of the Main Menu showing the `TR | EN` switcher and localized UI.

---

## Key Features

- **Milky Way Galaxy Default Background:** Optimized `4096x2048` WebP sky dome (`104 KB`, down from `1.9 MB` 8K JPEG) so it loads fast on free GitHub Pages and fits within mobile WebGL `4096px` texture limits. Switchable between **Milky Way**, **Nebula (Cirrus)**, and **Void**.
- **Bilingual i18n (`TR` / `EN`):** Automatically detects the browser language on first launch (`tr` if browser prefers Turkish, otherwise `en`). Switch instantly from **Menu -> Language (`TR | EN`)**.
- **PWA & Full Offline Support:** Installable on desktop and mobile with proper PNG/maskable icons and a scoped Service Worker that caches the app shell, fonts, icons, and Milky Way sky while bypassing PHP API calls and `config.json`.
- **Guest Mode & Offline-First Sync:**
  - Use Nodenote completely without an account — everything persists immediately on-device (`localStorage` + `IndexedDB`).
  - If a signed-in user works offline and later reconnects, local changes **auto-sync** to the server.
  - If a guest later registers or signs into an account with existing local notes, a **confirmation modal** asks whether to merge and encrypt them into the server account.
- **3-Minute Debounced Batch Sync (InfinityFree Friendly):**
  - Edits save locally immediately (`260ms` debounce).
  - Server backup runs **once, 3 minutes after the last edit**, sending all vault changes and shared note edits + pulling server updates in **a single batched HTTP `POST` request**.
  - A manual **Sync now** button and live countdown are available in the Account modal.
- **End-to-End Encryption (Web Crypto API, Zero Dependencies):**
  - Simple username + password sign-in UX.
  - Domain-separated auth verifier (`PBKDF2-SHA256`) sent over HTTPS; server hashes with PHP `password_hash()`.
  - Private vault encrypted client-side with **`AES-GCM-256`**. The server never sees plaintext note titles, contents, tags, or coordinates.
- **Encrypted Shared Notes (Multi-User Collaboration):**
  - Share any note inside *My Universe* by entering a collaborator's username (**Node Context Menu -> Share** or **Editor -> Links & color -> Shared note**).
  - Only the shared note's **title and content** are encrypted with a per-note `AES-GCM-256` key wrapped per member via **`ECDH P-256` + `HKDF-SHA256`**.
  - Each collaborator keeps **completely independent** 3D position, color, icon, bookmark, and connections inside their own universe.
- **Unified Same-Origin InfinityFree Bundle (`htdocs/`):** `make publish` builds the Vite frontend + PHP backend + `{"apiUrl":"./api.php"}` into a single gitignored `htdocs/` folder (zero CORS, ~340 KB gzip first visit, 0 hits on offline repeat visits).
- **InfinityFree Session Challenge Handler & Mobile PWA Debugger:** Detects expired `__test` cookie HTML responses safely (never tries to bypass them), preserves all local edits, offers a one-tap session refresh with anti-loop cooldown, refuses to poison SW cache with HTML challenges, and includes a collapsible **Connection & PWA diagnostics** panel inside **Account & Sync** (sanitized ring buffer, health test, latency, copyable report).
- **Free-Tier Hosting Optimizations:**
  - `milky-way-4k.webp` (`104 KB`) replaces eager loading of the `1.9 MB` 8K JPEG.
  - Ambient audio track (`4.9 MB`) is **lazy-loaded** only when the user clicks Play.
  - Single-entrypoint PHP router (`api.php?action=...`) + batched `sync` + gzip (`ob_gzhandler` + `.htaccess`) + 30-day cache headers for hashed assets.

---

## Architecture (Kernel & Engines)

The repository is structured for **AI-Driven Development** with clean separation between shared primitives (`kernel/`) and domain-heavy multi-operation modules (`engines/`). Source files follow a **soft limit of 250 lines** and a **hard limit of 400 lines** (checked via `make check-lines`).

```text
nodenote/
├── .gitignore                  # Ignores config secrets, dist, node_modules, tests
├── AGENTS.md                   # Engineering rules for AI & human contributors
├── LICENSE
├── Makefile                    # Dev, build, publish, test, check-lines, docker targets
├── README.md
├── app/                        # Frontend (GitHub Pages static site)
│   ├── index.html
│   ├── package.json
│   ├── pnpm-lock.yaml
│   ├── playwright.config.js
│   ├── vite.config.js
│   ├── public/
│   │   ├── .nojekyll
│   │   ├── config.example.json # Template -> copy to config.json (gitignored)
│   │   ├── manifest.json
│   │   ├── orbit.svg
│   │   ├── icon-192.png / icon-512.png / icon-maskable-512.png / apple-touch-icon.png
│   │   └── texture_pack/
│   ├── src/
│   │   ├── main.js             # App bootstrap & global event wiring
│   │   ├── service-worker.js   # Scoped offline shell + API bypass
│   │   ├── assets/             # milky-way-4k.webp, cirrus.webp, cirrus-360.webp
│   │   ├── kernel/             # Shared core primitives used across engines
│   │   │   ├── atlas.js        # Colors, uid, hash, tags, TR/EN sample universes
│   │   │   ├── crypto.js       # Web Crypto E2EE (PBKDF2, AES-GCM, ECDH, IndexedDB keys)
│   │   │   ├── dom.js          # $, notify toast, confirm dialog, URL sanitizer
│   │   │   ├── graph-schema.js # Validation, normalization, LWW merge, sync sanitizer
│   │   │   ├── i18n.js         # Browser language detection, t(), setLang(), applyI18n()
│   │   │   ├── locales/        # tr.js, en.js
│   │   │   ├── icons.js        # SVG path registry
│   │   │   ├── storage.js      # IndexedDB + localStorage media helpers
│   │   │   └── workspace.js    # Local state, immediate save, debounced flush, GC
│   │   ├── engines/            # Heavy-duty & multi-operation domain engines
│   │   │   ├── audio/          # sound-engine.js, media-engine.js
│   │   │   ├── graph/          # layout-engine.js, link-engine.js, node-engine.js, node-interact.js
│   │   │   ├── io/             # export-engine.js (JSON, Markdown, HTML, drag-drop)
│   │   │   ├── markdown/       # md-renderer.js, editor-engine.js, editor-tools.js
│   │   │   ├── render/         # scene-engine.js, sky-engine.js, starfield.js, node-shader.js,
│   │   │   │                   # filament-shader.js, canvas-fallback.js, canvas-sky.js, minimap-engine.js
│   │   │   ├── sync/           # sync-client.js, sync-engine.js, share-engine.js
│   │   │   └── ui/             # search-engine.js, panel-engine.js, auth-modal.js, tour-engine.js
│   │   └── styles/             # base.css, chrome.css, panels.css, editor.css
│   └── tests/                  # Playwright E2E tests (scene.spec.js, workspace.spec.js)
├── backend/                    # PHP + MySQL E2EE sync API (InfinityFree)
│   ├── .htaccess               # Blocks config/sql/internals, enables gzip
│   ├── api.php                 # Single-endpoint router (?action=...)
│   ├── config.example.php      # Template -> copy to config.php (gitignored)
│   ├── schema.sql              # MySQL schema for phpMyAdmin import
│   ├── kernel/                 # bootstrap.php, db.php, auth.php
│   └── engines/                # account-engine.php, sync-engine.php, share-engine.php
├── deploy/                     # Deployment helpers (Dockerfile, .dockerignore, publish.sh, publish-redirect.sh)
└── htdocs/                     # Unified InfinityFree bundle (gitignored, built by `make publish`)
```

---

## Configuration & `.gitignore` Security

> [!IMPORTANT]
> **Never commit real backend credentials or private endpoints to Git.**
> The following files are explicitly ignored in `.gitignore`:
> - `backend/config.php`
> - `app/public/config.json`
> - `config.json` (excluded from `publish` branch as well)
>
> The repository safely runs in **local/guest-only mode** even when `config.json` is absent.

## How Frontend Discovers the Backend (No Hardcoded URLs)

The backend API URL is **never hardcoded** into the frontend source code or build bundle. At runtime, [`SyncClient`](app/src/engines/sync/sync-client.js) resolves the endpoint using this exact priority order:

1. **User override in browser (`localStorage`):** `nodenote.sync.apiUrl` — entered directly in the **Account & Sync** modal inside the app. This is the simplest way to connect your GitHub Pages deployment to your InfinityFree PHP server without committing any URL to Git.
2. **Optional runtime file (`./config.json`):** At startup the frontend runs `fetch('./config.json', { cache: 'no-store' })` (bypassing the Service Worker cache).
   - For **local dev**, copy `app/public/config.example.json` to `app/public/config.json` (gitignored).
   - For **custom static hosting**, place a `config.json` next to `index.html` on the server (note: `deploy/publish.sh` intentionally excludes `config.json` from the public `publish` branch).
3. **Fallback (Local / Guest-only mode):** If neither is configured (or `./config.json` returns `404` / device is offline), Nodenote silently runs 100% locally in the browser with zero errors.

### Where Every Server Setting Lives

| Side | Setting | File / Location | Committed to Git? |
| :--- | :--- | :--- | :--- |
| **Frontend** | InfinityFree `api.php` URL (local dev) | `app/public/config.json` | **No** (`.gitignore`) |
| **Frontend** | InfinityFree `api.php` URL (GitHub Pages / user) | In-app **Account & Sync** modal (`localStorage`) | **No** (browser-only) |
| **Frontend** | Example template | `app/public/config.example.json` | Yes |
| **Backend** | MySQL host, db, user, password | `backend/config.php` (on InfinityFree `htdocs/`) | **No** (`.gitignore`) |
| **Backend** | Allowed CORS origins, payload & rate limits | `backend/config.php` | **No** (`.gitignore`) |
| **Backend** | Example template | `backend/config.example.php` | Yes |
| **Backend** | Database tables | `backend/schema.sql` (imported via phpMyAdmin) | Yes |

### Filled Example: `backend/config.php`

Copy `backend/config.example.php` to `backend/config.php` on your InfinityFree host:

```php
<?php
return [
    'db' => [
        'host'    => 'sql305.infinityfree.com',
        'port'    => 3306,
        'name'    => 'if0_38123456_nodenote',
        'user'    => 'if0_38123456',
        'pass'    => 'REPLACE_WITH_YOUR_VPANEL_PASSWORD',
        'charset' => 'utf8mb4',
    ],
    'cors_origins' => [
        'https://the-abra.github.io',
        'http://localhost:3000',
        'http://127.0.0.1:4179',
    ],
    'max_payload_bytes' => 4 * 1024 * 1024, // 4 MB
    'session_ttl_days'  => 60,
    'rate_limit' => [
        'auth_max_attempts' => 20,
        'auth_window_sec'   => 900,
    ],
    'debug' => false,
];
```

### Filled Example: `app/public/config.json`

Copy `app/public/config.example.json` to `app/public/config.json` (gitignored, for local dev) — on GitHub Pages you can set the server URL in the **Account & Sync** modal:

```json
{
  "apiUrl": "https://your-nodenote-subdomain.infinityfreeapp.com/api.php",
  "note": "Copy this file to app/public/config.json (gitignored) or configure the URL in Account & Sync. Excluded from the publish branch."
}
```

Users can also override or enter the API URL directly inside the **Account & Sync** modal (stored in `localStorage`).

---

## Unified Deployment: InfinityFree (`htdocs/`) + Optional GitHub Redirect (`publish`)

Hosting **both frontend and PHP backend on InfinityFree** puts everything on the **exact same origin**, eliminating CORS completely while keeping daily hits tiny:
- First visit downloads only **~340 KB gzip** (~12–15 requests) vs InfinityFree's **50,000 hits/day** free quota.
- Repeat/offline visits use **0 hits** via the PWA Service Worker.
- Edits sync in **1 batched `POST ./api.php?action=sync`** request 3 minutes after the last edit.

```mermaid
flowchart LR
    M["main branch\n(app/, backend/, deploy/)"] -->|"make publish"| H["htdocs/ (gitignored)\napp/dist + backend + config.json (./api.php)"]
    H -->|"FTP upload"| I["InfinityFree Origin\n(Zero CORS + PWA + PHP/MySQL)"]
    M -->|"make publish-redirect"| P["publish orphan branch\n(minimal redirect index.html)"]
    P -->|"GitHub Pages"| G["https://the-abra.github.io/nodenote/"]
    G -.->|"302/meta refresh"| I
```

### 1. Build & Upload `htdocs/` to InfinityFree
1. Create a MySQL database in InfinityFree **vPanel -> MySQL Databases**.
2. Import [`backend/schema.sql`](backend/schema.sql) via **phpMyAdmin**.
3. Copy `backend/config.example.php` to `backend/config.php` and fill in your DB credentials (and your InfinityFree domain in `cors_origins`).
4. Build the unified bundle:
   ```bash
   make publish
   ```
   This outputs a single gitignored `htdocs/` directory containing the compiled frontend, PHP backend (`api.php`, `kernel/`, `engines/`, `.htaccess`, `config.php` if present), and `config.json` set to `{"apiUrl":"./api.php"}`.
5. Upload everything inside `htdocs/` to your InfinityFree `htdocs/` directory via FTP (e.g. FileZilla).
6. Verify health endpoint: `https://your-subdomain.infinityfreeapp.com/api.php?action=health` should return `{"ok":true,"service":"nodenote-sync",...}`.

> [!NOTE]
> **Mobile PWA & `__test` Cookie Diagnostics:**
> If InfinityFree's session cookie expires during a background sync, Nodenote keeps all local edits safe, shows a non-blocking **Refresh session** banner (legitimate first-party reload with a 60s anti-loop cooldown), and logs sanitized events inside **Account & Sync -> Connection & PWA diagnostics** (live status, HTTP latency, SW state, copyable JSON report, and connection tester). No passwords, tokens, or note contents are ever logged.

### 2. Optional GitHub Pages Redirect (`publish` Orphan Branch)
1. Set your InfinityFree URL in gitignored `deploy/redirect.url` (single line) or pass `REDIRECT_URL`:
   ```bash
   REDIRECT_URL="https://your-site.infinityfreeapp.com/" make publish-redirect
   ```
2. Push to GitHub Pages:
   ```bash
   git push --force-with-lease origin publish
   ```
3. In GitHub **Settings -> Pages -> Source: Deploy from a branch**, select **`publish` / `/ (root)`**.

---

## Local Development & Verification

```bash
# Install dependencies (using pnpm)
cd app && pnpm install

# Start Vite dev server (http://localhost:3000)
make dev

# Verify soft (250) & hard (400) line limits
make check-lines

# Build for production + run Playwright E2E suite
make test
```

### Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| <kbd>N</kbd> | Create New Note |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> | Search / Command Palette |
| <kbd>C</kbd> | Connect Nodes |
| <kbd>O</kbd> | Open Layout Selector |
| <kbd>H</kbd> | Toggle Focus Mode |
| <kbd>0</kbd> | Center Camera |
| <kbd>+</kbd> / <kbd>−</kbd> | Zoom In / Out |
| <kbd>?</kbd> | Shortcuts Modal |
| <kbd>Esc</kbd> | Close Modal / Cancel Mode |

---

## License

Distributed under the MIT License. See [`LICENSE`](LICENSE).
