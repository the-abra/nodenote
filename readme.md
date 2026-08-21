# 3D Mind Universe & Markdown Space

3D Spatial Knowledge Graph & Interactive Markdown Note-Taking Workspace built with **Three.js WebGL**, **CSS3DRenderer**, and **Vanilla JS**.

![https://the-abra.github.io/nodenote/](https://the-abra.github.io/nodenote/)

![3D Mind Universe](https://img.shields.io/badge/Three.js-WebGL%20%2B%20CSS3D-blueviolet?style=for-the-badge&logo=three.js)
![Vite](https://img.shields.io/badge/Vite-6.4.3-646CFF?style=for-the-badge&logo=vite)
![License](https://img.shields.io/badge/License-MIT-success?style=for-the-badge)


---


<img width="1920" height="914" alt="image" src="https://github.com/user-attachments/assets/445b1304-fbf9-4b5e-8e9c-ce664e9e6d82" />

## Key Features

### 3D Spatial Visualization & High Performance Engine

- **Dual WebGL & CSS3D Hybrid Renderer:** Blends 3D WebGL core spheres, camera-facing star halos, and interactive CSS3D HTML labels.
- **200+ Node High Performance Optimization:** Distance Level of Detail (LOD) and Frustum Culling keep DOM layout reflows under 60 FPS even with hundreds of active nodes.
- **Multi-Layout Auto-Organization:** Switch between **Sphere**, **Tree (3D Pyramid)**, and **Orbital Clusters** positioning algorithms.
- **3D Neural Energy Cable Pulses:** Animated energy pulses travel continuously along connection cables between connected nodes.

### Advanced Markdown & Media Architecture

- **Markdown Note Editor & Live Preview:** Full GitHub Flavored Markdown (GFM) support including headings, code blocks, checklists, quotes, and wiki links (`[[Note Title]]`).
- **LocalStorage Media Storage Architecture:** Uploaded images generate lightweight reference tags (`localmedia:media_img_...`) and store binary payloads safely in browser LocalStorage.
- **Automatic Garbage Collector:** Automatically purges unreferenced media payloads from storage when images are deleted or notes are removed.
- **Voice-to-Text Dictation:** Hands-free voice typing via Web Speech API in Turkish (`tr-TR`) and English (`en-US`).

### Ergonomic Mobile UX

- **Responsive Mobile Bottom Sheet Drawer:** Automatically transforms into a swipeable glassmorphic bottom sheet drawer on touch devices.
- **Touch Gestures:** Touchscreen 3D node dragging and pinch-zoom controls.
- **Floating Mobile Dock:** Dedicated mobile action bar for Add, Layout, Search, and Export.

### Audio Soundscapes & Analytical Tools

- **Multi-Track Audio Engine:** Select between **Deep Space Drone** (55Hz A1), **Cosmic Soft Rain**, and **432Hz Alpha Focus Chord**.
- **Linear Style Command Palette (`Ctrl + K`):** Command palette to navigate to notes, trigger exports, or switch layouts.
- **Universe Analytics Dashboard:** Real-time metrics for total word count, 3D connection density, and completed task progress (`18/24`).
- **Pinned Bookmarks Bar:** Pin favorite notes for single-click camera focus.
- **Multi-Format Exports:** Export raw Markdown bundles with `[[WikiLinks]]`, JSON backups, or standalone single-file HTML presentations.

---

## Keyboard Shortcuts

| Shortcut                                                       | Action                          |
|:-------------------------------------------------------------- |:------------------------------- |
| <kbd>N</kbd>                                                   | Create New 3D Node              |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> / <kbd>Cmd</kbd> + <kbd>K</kbd> | Open Command Palette / Search   |
| <kbd>O</kbd>                                                   | Auto-Organize 3D Constellation  |
| <kbd>?</kbd>                                                   | Toggle Keyboard Shortcuts Modal |
| <kbd>Esc</kbd>                                                 | Close Modals / Clear Selection  |

---

## Tech Stack

- **Core:** HTML5, JavaScript (ES Modules)
- **3D Graphics:** [Three.js](https://threejs.org/) (WebGLRenderer, CSS3DRenderer, OrbitControls)
- **Styling:** Modern Vanilla CSS3 (Custom Glassmorphism Design System, CSS Grid, Flexbox, Mobile Bottom Sheets)
- **Build Tool & Server:** [Vite](https://vitejs.dev/)

---

## Project Structure

```
New Project/
├── index.html                  # Main Application HTML & UI Modals
├── package.json                # Project Dependencies & Vite Scripts
├── README.md                   # Project Documentation
└── src/
    ├── js/
    │   ├── app.js              # Application Entry Point & Controller Setup
    │   ├── audioManager.js     # Web Audio API Synthesizer & Ambient Soundscapes
    │   ├── commandPalette.js   # Command Palette Overlay & Search Filtering
    │   ├── constellationManager.js # 3D Connection Tubes & Neural Energy Pulses
    │   ├── exportImportManager.js  # JSON, Markdown Bundle & HTML Exporters
    │   ├── markdownEditor.js   # Markdown Editor, Voice Dictation & Preview
    │   ├── nodeManager.js      # 3D Node Lifecycle, WebGL Meshes & LOD
    │   └── scene3d.js          # Three.js WebGL Scene, Camera & Starfield
    └── styles/
        └── main.css            # Core Glassmorphic CSS Design Tokens & Layouts
```

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher)
- [pnpm](https://pnpm.io/) (or npm / yarn)

### Installation

```bash
# Clone repository or navigate to project directory
cd "/home/abra/Desktop/New Project"

# Install dependencies
pnpm install
```

### Running Locally

```bash
# Start Vite development server
pnpm run dev
```

Open your browser at `http://localhost:3000/`

### Building for Production

```bash
# Build production bundle
pnpm build
```

---

## License

Distributed under the MIT License. See `LICENSE` for more information.
