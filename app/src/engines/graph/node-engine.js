import { Vec3 } from '../../kernel/math3d.js';
import { colors, hash, tagList, uid, placeExample } from '../../kernel/atlas.js';
import { icon } from '../../kernel/icons.js';
import { t } from '../../kernel/i18n.js';
import { layoutPositions } from './layout-engine.js';
import { BIN_WIDTH, projectLabels } from './label-projection.js';
import { bindNodeInteractions } from './node-interact.js';

const hit = new Vec3();

const cameraRight = new Vec3();
const cameraUp = new Vec3();
const _candidate = new Vec3();
const _pos = new Vec3();
const iconTemplates = new Map();

function cloneIcon(glyph) {
  let node = iconTemplates.get(glyph);
  if (!node) {
    const tpl = document.createElement('template');
    tpl.innerHTML = icon(glyph);
    node = tpl.content.firstElementChild;
    if (node) iconTemplates.set(glyph, node);
  }
  return node ? node.cloneNode(true) : null;
}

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
    this.labelBins = new Map();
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
        const rx = d.dot(cameraRight), ry = d.dot(cameraUp);
        distance = Math.min(distance, Math.sqrt(rx * rx + ry * ry) - node.view.radius);
      }
      if (distance > best) { best = distance; pos.copy(candidate); }
      if (distance > 44 + 58 * scale) break;
    }
    return { x: pos.x, y: pos.y, z: pos.z };
  }

  createNode(data = {}, silent = false, target = this.container) {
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
    const svg = cloneIcon(node.glyph);
    if (svg) label.append(svg);
    const text = document.createElement('span');
    label.append(text);
    button.append(label);
    target.append(button);
    Object.defineProperty(node, 'view', {
      value: {
        button, label, text, radius: node.baseRadius, tags: tagList(content), r: 0,
        hash: hash(id), glyph: node.glyph, foldedTitle: null, foldedContent: null,
        lastActive: false, lastHub: false, lastSource: false
      }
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
      const next = cloneIcon(node.glyph);
      if (svgEl && next) svgEl.replaceWith(next);
      node.view.glyph = node.glyph;
    }
  }

  updateNodeProperties(id, props, debounce = false) {
    const node = this.nodes.get(id);
    if (!node) return;
    const wasFiltered = this.activeFilterTag && node.view.tags.includes(this.activeFilterTag);
    Object.assign(node, props);
    node.updatedAt = Date.now();
    if ('title' in props) node.view.foldedTitle = null;
    if ('content' in props) {
      node.view.tags = tagList(node.content);
      node.view.foldedContent = null;
    }
    if ('title' in props || 'color' in props || 'isBookmarked' in props || 'glyph' in props || 'sharedId' in props) {
      this.updateLabel(node);
    }
    if (this.markdownModal?.activeNodeId === id) this.markdownModal.sync(node, props);
    const sharedDirty = node.sharedId && ('title' in props || 'content' in props) ? node.sharedId : null;
    // Text edits update the label DOM directly. Geometry only changes if
    // editing a tag changes the active filter or a visual property changed.
    const textOnly = Object.keys(props).every(k => k === 'content' || k === 'title');
    const filtered = this.activeFilterTag && node.view.tags.includes(this.activeFilterTag);
    this.onStateChanged(debounce, sharedDirty, false, !textOnly || wasFiltered !== filtered);
  }

  load({ nodes, connections = [], framed = false }) {
    this.clearAll(true);
    this.framed = framed;
    const frag = document.createDocumentFragment();
    for (const n of nodes) this.createNode(n, true, frag);
    this.container.append(frag);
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
    this.labelBins.clear();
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
      if (v.lastActive !== v.active) { v.lastActive = v.active; v.button.classList.toggle('active', v.active); }
      v.hub = n.baseRadius > 45 && size < 20;
      if (v.lastHub !== v.hub) { v.lastHub = v.hub; v.button.classList.toggle('hub', v.hub); }
      const isSource = source === n.id;
      if (v.lastSource !== isSource) { v.lastSource = isSource; v.button.classList.toggle('source', isSource); }
    }
  }

  advanceGrowth(now, changes) {
    for (const [v, { from, to, start, duration }] of this.growing) {
      const tNorm = this.sceneManager.prefs.motion ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      changes?.push(v);
      v.radius = from + (to - from) * (1 - (1 - tNorm) ** 3);
      if (tNorm === 1) this.growing.delete(v);
    }
  }

  project(projection, width, height, field) {
    projectLabels(this, projection, width, height, field);
  }

  pickLight(e) {
    if (!this.directPick || e.target !== this.sceneManager.canvas) return null;
    let match = null, best = Infinity;
    const minR = e.pointerType === 'touch' ? 15 : 6;
    const x = e.clientX, y = e.clientY;
    if (this.labelBins.size > 0) {
      const span = Math.max(this.maxHitRadius || 0, minR);
      const start = Math.floor((x - span) / BIN_WIDTH);
      const end = Math.floor((x + span) / BIN_WIDTH);
      for (let col = start; col <= end; col++) {
        for (let v = this.labelBins.get(col); v; v = v.nextInColumn) {
          const r = Math.max(v.hitRadius, minR);
          const dx = x - v.x, dy = y - v.y;
          const d = dx * dx + dy * dy;
          if (d <= r * r && d < best) { match = v.button; best = d; }
        }
      }
      return match;
    }
    for (const v of this.visible) {
      const r = Math.max(v.hitRadius, minR);
      const dx = x - v.x, dy = y - v.y;
      const d = dx * dx + dy * dy;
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
