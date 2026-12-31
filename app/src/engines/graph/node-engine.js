import { Vec3, Vec4 } from '../../kernel/math3d.js';
import { colors, tagList, uid, placeExample } from '../../kernel/atlas.js';
import { icon } from '../../kernel/icons.js';
import { t } from '../../kernel/i18n.js';
import { layoutPositions } from './layout-engine.js';
import { bindNodeInteractions } from './node-interact.js';

const hit = new Vec3();
const clip = new Vec4();
const cameraRight = new Vec3();
const cameraUp = new Vec3();
const _candidate = new Vec3();
const _pos = new Vec3();

export class NodeEngine {
  constructor(sceneManager, onStateChanged, audioManager, notify) {
    this.sceneManager = sceneManager;
    this.onStateChanged = onStateChanged;
    this.audioManager = audioManager;
    this.notify = notify;
    this.nodes = new Map();
    this.selectedNodeId = null;
    this.activeFilterTag = null;
    this.hoverId = null;
    this.framed = false;
    this.container = document.getElementById('css3d-container');
    this.preview = document.getElementById('hover-preview-card');
    this.visible = [];
    this.growing = new Map();
    bindNodeInteractions(this);
  }

  getAllNodes() { return Array.from(this.nodes.values()); }

  freePosition() {
    const { camera, controls } = this.sceneManager;
    const scale = Math.max(.5, Math.min(1.5, controls.getDistance() / 860));
    cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
    cameraUp.setFromMatrixColumn(camera.matrixWorld, 1);
    const candidate = _candidate;
    const pos = _pos;
    let best = -Infinity;
    for (let i = 0; i < 75; i++) {
      const angle = i * 2.39996;
      const radius = Math.sqrt(i) * 43 * scale;
      candidate.copy(controls.target)
        .addScaledVector(cameraRight, Math.cos(angle) * radius * Math.min(camera.aspect, 1.6))
        .addScaledVector(cameraUp, Math.sin(angle) * radius * .72);
      let distance = Infinity;
      for (const node of this.nodes.values()) {
        const d = hit.subVectors(node.position, candidate);
        distance = Math.min(distance, Math.hypot(d.dot(cameraRight), d.dot(cameraUp)) - node.view.radius);
      }
      if (distance > best) { best = distance; pos.copy(candidate); }
      if (distance > 44 + 58 * scale) break;
    }
    return { x: pos.x, y: pos.y, z: pos.z };
  }

  createNode(data = {}, silent = false) {
    const id = data.id && !this.nodes.has(data.id) ? data.id : uid('node');
    const content = data.content ?? '';
    const title = data.title ?? (content.match(/^#+[ \t]+(.+)$/m)?.[1]?.trim() || t('note.newTitle'));
    const color = Object.hasOwn(colors, data.color) ? data.color : 'default';
    const node = {
      id, title, content, color, isBookmarked: Boolean(data.isBookmarked),
      status: data.status || 'in_progress',
      baseRadius: data.baseRadius || 31,
      position: data.position || this.freePosition(),
      mediaFiles: data.mediaFiles || [], connectionsCount: 0,
      glyph: data.glyph || (data.sharedId ? 'users' : 'note'),
      updatedAt: Number(data.updatedAt ?? Date.now()),
      ...(data.sharedId ? {
        sharedId: data.sharedId,
        sharedOwner: data.sharedOwner ?? '',
        sharedMembers: Array.isArray(data.sharedMembers) ? data.sharedMembers : []
      } : {})
    };
    const button = document.createElement('button');
    button.className = 'node-wrapper';
    button.dataset.id = id;
    const label = document.createElement('span');
    label.className = 'node-label';
    label.innerHTML = icon(node.glyph);
    const text = document.createElement('span');
    label.append(text);
    button.append(label);
    this.container.append(button);
    Object.defineProperty(node, 'view', {
      value: { button, label, text, radius: node.baseRadius, tags: tagList(content), r: 0 }
    });
    this.nodes.set(id, node);
    this.updateLabel(node);
    if (!silent) {
      this.framed = false;
      this.audioManager?.playCreateChime();
      this.onStateChanged(false, node.sharedId || null);
    }
    return node;
  }

  updateLabel(node) {
    const { text, button, label } = node.view;
    text.textContent = node.title || t('note.untitled');
    node.view.letters = text.textContent.length;
    button.setAttribute('aria-label', text.textContent);
    button.style.setProperty('--node-color', colors[node.color].light);
    button.classList.toggle('pinned', node.isBookmarked);
    button.classList.toggle('shared', Boolean(node.sharedId));
    if (node.view.glyph !== node.glyph) {
      const svgEl = label.querySelector('svg');
      if (svgEl) svgEl.outerHTML = icon(node.glyph);
      node.view.glyph = node.glyph;
    }
  }

  updateNodeProperties(id, props, debounce = false) {
    const node = this.nodes.get(id);
    if (!node) return;
    Object.assign(node, props);
    node.updatedAt = Date.now();
    if ('content' in props) node.view.tags = tagList(node.content);
    if ('title' in props || 'color' in props || 'isBookmarked' in props || 'glyph' in props || 'sharedId' in props) {
      this.updateLabel(node);
    }
    if (this.markdownModal?.activeNodeId === id) this.markdownModal.sync(node, props);
    const sharedDirty = node.sharedId && ('title' in props || 'content' in props) ? node.sharedId : null;
    this.onStateChanged(debounce, sharedDirty);
  }

  load({ nodes, connections = [], framed = false }) {
    this.clearAll(true);
    this.framed = framed;
    for (const n of nodes) this.createNode(n, true);
    if (framed) placeExample(this.nodes, innerWidth, innerHeight);
    for (const c of connections) this.constellationManager.addConnection(c.fromId, c.toId, c.id, true);
    this.updateAppearance();
    this.sceneManager.home(false);
    this.sceneManager.invalidate();
  }

  deleteNode(id) {
    if (!this.nodes.has(id)) return;
    if (this.markdownModal?.activeNodeId === id) this.markdownModal.close();
    this.setHover(null);
    this.constellationManager.removeConnectionsForNode(id);
    const { view } = this.nodes.get(id);
    this.growing.delete(view);
    view.button.remove();
    this.nodes.delete(id);
    if (this.selectedNodeId === id) this.selectedNodeId = null;
    this.framed = false;
    this.onStateChanged();
  }

  clearAll(silent = false) {
    this.setHover(null);
    clearTimeout(this.longPress);
    this.drag = null;
    this.arrangement = null;
    this.undo = null;
    this.framed = false;
    this.constellationManager.clearAll(true);
    this.clearTagFilter();
    this.nodes.clear();
    this.growing.clear();
    this.visible.length = 0;
    this.container.replaceChildren();
    this.selectedNodeId = null;
    if (!silent) this.onStateChanged();
  }

  selectNode(id) { this.selectedNodeId = id; this.sceneManager.invalidate(); }

  focusNode(id) {
    const node = this.nodes.get(id);
    if (!node) return;
    this.selectNode(id);
    this.sceneManager.focus(node);
  }

  openNode(id) {
    if (this.constellationManager.isConnectingMode) this.constellationManager.pick(id);
    else this.markdownModal.open(id);
  }

  filterByTag(tag) {
    this.activeFilterTag = tag;
    document.querySelector('#tag-filter-label').textContent = tag;
    document.querySelector('#tag-filter-hud').classList.remove('hidden');
    this.sceneManager.invalidate();
  }

  clearTagFilter() {
    this.activeFilterTag = null;
    document.querySelector('#tag-filter-hud').classList.add('hidden');
    this.sceneManager.invalidate();
  }

  updateAppearance(now = performance.now()) {
    const source = this.constellationManager.sourceNodeId;
    const focus = source || this.hoverId || this.selectedNodeId;
    const related = this.constellationManager.related(focus);
    const size = this.nodes.size;
    const density = Math.min(1, Math.pow(18 / Math.max(1, size), .42));
    for (const n of this.nodes.values()) {
      const v = n.view;
      v.active = n.id === focus;
      const hovered = n.id === this.hoverId && !source;
      const radius = n.baseRadius * density * (1 + .085 * Math.log2(1 + n.connectionsCount)) * (hovered ? 1.09 : 1);
      const linked = v.degree !== n.connectionsCount;
      if (v.degree != null && (linked || hovered !== v.hovered) && this.sceneManager.prefs.motion) {
        this.growing.set(v, { from: v.radius, to: radius, start: now, duration: linked ? 420 : 210 });
      } else if (radius !== this.growing.get(v)?.to) {
        this.growing.delete(v);
        v.radius = radius;
      }
      v.degree = n.connectionsCount;
      v.hovered = hovered;
      const muted = this.activeFilterTag && !v.tags.includes(this.activeFilterTag);
      v.opacity = muted ? .15 : focus && !source && !v.active && !related.has(n.id) ? .45 : 1;
      if (v.buttonOpacity !== v.opacity) v.button.style.opacity = v.buttonOpacity = v.opacity;
      v.button.classList.toggle('active', v.active);
      v.hub = n.baseRadius > 45 && size < 20;
      v.button.classList.toggle('hub', v.hub);
      v.button.classList.toggle('source', source === n.id);
    }
  }

  advanceGrowth(now) {
    for (const [v, { from, to, start, duration }] of this.growing) {
      const tNorm = this.sceneManager.prefs.motion ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      v.radius = from + (to - from) * (1 - (1 - tNorm) ** 3);
      if (tNorm === 1) this.growing.delete(v);
    }
  }

  project(projection, width, height, field) {
    const dense = this.nodes.size > 35;
    this.directPick = this.nodes.size > 120;
    const limit = this.sceneManager.prefs.labels ? Math.max(9, Math.min(36, width * height / (dense ? 57000 : 21000))) : 0;
    const compact = width <= 745 || width / height < .91;
    const font = height <= 600 ? 11 : width <= 560 ? Math.min(13, Math.max(11, width * .031)) :
      compact ? 12.5 : Math.min(17, Math.max(13, width * .0104));
    const reading = this.markdownModal?.activeNodeId && width > 850;
    const visible = this.visible;
    visible.length = 0;
    for (const n of this.nodes.values()) {
      const v = n.view, p = n.position;
      clip.set(p.x, p.y, p.z, 1).applyMatrix4(projection);
      v.z = clip.w;
      v.x = (clip.x / v.z + 1) * width * .5;
      v.y = (1 - clip.y / v.z) * height * .5;
      v.r = Math.min(height * 1.5, v.radius * height / (2 * field * v.z));
      const inView = v.z > .5 && clip.z <= v.z && v.x > -v.r && v.x < width + v.r && v.y > -v.r && v.y < height + v.r;
      v.visible = inView;
      if (!inView) { if (v.shown !== false) { v.button.hidden = true; v.shown = false; } continue; }
      v.hitRadius = Math.max(this.nodes.size < 25 ? 20 : 8, v.r + 2);
      v.priority = (v.active ? 1e5 : 0) + (n.isBookmarked ? 1e3 : 0) + v.r * v.opacity;
      visible.push(v);
    }
    visible.sort((a, b) => b.priority - a.priority);
    const labels = [];
    for (const v of visible) {
      let show = labels.length < limit && v.opacity > .2;
      v.baseline = v.y + v.hitRadius + (height <= 600 ? 11 : width <= 560 ? 16 : 21) + (v.hub ? 6 : 0);
      const size = font * (v.hub ? 1.25 : 1);
      v.titleWidth = Math.min(size * .57 * v.letters, width * (compact ? .31 : .2), 232) + size + (compact ? 13 : 18);
      if (reading && (v.x - v.titleWidth * .5 < 4 || v.x + v.titleWidth * .5 > this.sceneManager.readingWidth - 4)) show = false;
      if (show && !v.active) {
        for (const prior of labels) {
          if (Math.abs(v.x - prior.x) < .5 * (v.titleWidth + prior.titleWidth) + (dense ? 34 : 4) && Math.abs(v.baseline - prior.baseline) < (dense ? 38 : size * 1.8)) {
            show = false; break;
          }
        }
      }
      if (show && dense && !v.active) {
        for (const other of visible) {
          if (other !== v && Math.abs(other.x - v.x) < 52 && Math.abs(other.y - v.baseline) < other.r + 5) {
            show = false; break;
          }
        }
      }
      const named = show || v.active;
      const shown = !this.directPick || named || this.drag?.button === v.button;
      const btn = v.button;
      if (v.shown !== shown) { v.shown = shown; btn.hidden = !shown; }
      if (!shown) continue;
      const nextTransform = `translate3d(${v.x.toFixed(2)}px, ${v.y.toFixed(2)}px, 0) translate(-50%,-50%)`;
      if (v.lastTransform !== nextTransform) { v.lastTransform = nextTransform; btn.style.transform = nextTransform; }
      const half = Math.round(v.hitRadius * 2) * .5;
      if (v.halfSize !== half) { v.halfSize = half; btn.style.setProperty('--radius', half + 'px'); }
      const nextZ = v.active ? 99999 : Math.max(0, 80000 - Math.round(v.z));
      if (v.lastZ !== nextZ) { v.lastZ = nextZ; btn.style.zIndex = nextZ; }
      if (named !== v.named) { v.label.hidden = !named; v.named = named; }
      if (named) labels.push(v);
    }
  }

  pickLight(e) {
    if (!this.directPick || e.target !== this.sceneManager.canvas) return null;
    let match = null, best = Infinity;
    const minR = e.pointerType === 'touch' ? 15 : 6;
    for (const v of this.visible) {
      const r = Math.max(v.hitRadius, minR);
      const d = (e.clientX - v.x) ** 2 + (e.clientY - v.y) ** 2;
      if (d <= r * r && d < best) { match = v.button; best = d; }
    }
    return match;
  }

  autoOrganizeConstellation(type = 'sphere') {
    if (!this.nodes.size) return;
    this.undo = { positions: new Map(this.getAllNodes().map(n => [n.id, { ...n.position }])), framed: this.framed };
    this.arrange(layoutPositions(type, this.getAllNodes(), this.constellationManager.getAllConnections(), this.sceneManager.camera.aspect), false);
  }

  undoLayout() {
    if (!this.undo) return;
    const { positions, framed } = this.undo;
    this.undo = null;
    this.arrange(positions, framed);
  }

  arrange(positions, framed) {
    this.framed = framed;
    const tracks = [];
    for (const [id, to] of positions) {
      const n = this.nodes.get(id);
      if (!n) continue;
      tracks.push({ node: n, from: { ...n.position }, to });
      n.position = to;
    }
    this.updateAppearance();
    this.sceneManager.home();
    for (const track of tracks) track.node.position = { ...track.from };
    this.arrangement = { tracks, start: performance.now() };
    this.sceneManager.invalidate();
  }

  advanceLayout(now) {
    const { tracks, start } = this.arrangement;
    const tNorm = this.sceneManager.prefs.motion ? Math.min(1, Math.max((now - start) / 650, 0)) : 1;
    const ease = tNorm * tNorm * (3 - 2 * tNorm);
    for (const { node, from, to } of tracks) {
      node.position.x = from.x + (to.x - from.x) * ease;
      node.position.y = from.y + (to.y - from.y) * ease;
      node.position.z = from.z + (to.z - from.z) * ease;
    }
    this.sceneManager.dirty = true;
    if (tNorm === 1) { this.arrangement = null; this.onStateChanged(); }
  }

  setHover(id) {
    if (id === this.hoverId) return;
    this.hoverId = id;
    clearTimeout(this.previewTimer);
    this.preview.classList.add('hidden');
    this.sceneManager.invalidate();
    if (!id || this.constellationManager.isConnectingMode || this.drag) return;
    this.previewTimer = setTimeout(() => {
      const node = this.nodes.get(id);
      if (!node || this.drag || this.markdownModal.activeNodeId) return;
      const { x, y, r } = node.view;
      document.getElementById('hover-card-title').textContent = node.title || t('note.untitled');
      document.getElementById('hover-card-snippet').textContent = node.content.replace(/!\[.*?\]\(.*?\)/g, '').replace(/[#*`_\[\]]/g, '').slice(0, 155);
      document.getElementById('hover-card-conn').textContent = t('note.hoverLinks', { count: node.connectionsCount }) + (node.sharedId ? ' · ' + t('note.sharedBadge') : '');
      this.preview.style.left = Math.min(innerWidth - 254, Math.max(14, x - 120)) + 'px';
      this.preview.style.top = (y - r > 170 ? y - r - 160 : y + r + 52) + 'px';
      this.preview.classList.remove('hidden');
    }, 750);
  }
}
