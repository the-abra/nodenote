import { hash, uid } from '../../kernel/atlas.js';
import { t } from '../../kernel/i18n.js';

const EMPTY_MAP = new Map();

export class ConstellationManager {
  constructor(sceneManager, nodeManager, onStateChanged) {
    this.sceneManager = sceneManager;
    this.nodeManager = nodeManager;
    this.onStateChanged = onStateChanged;
    this.connections = new Map();
    this.neighbors = new Map();
    this.isConnectingMode = false;
    this.sourceNodeId = null;
    this.banner = document.getElementById('connection-banner');
    this.linkButton = document.getElementById('btn-connect');
  }

  related(id) {
    return this.neighbors.get(id) ?? EMPTY_MAP;
  }

  addConnection(fromId, toId, id, silent = false) {
    const nodes = this.nodeManager.nodes;
    if (fromId === toId || !nodes.has(fromId) || !nodes.has(toId)) return null;
    const existing = this.neighbors.get(fromId)?.get(toId);
    if (existing) return this.connections.get(existing);
    if (!id || this.connections.has(id)) id = uid('conn');
    const connection = { id, fromId, toId };
    Object.defineProperty(connection, '_phase', { value: hash(id) });
    this.connections.set(id, connection);
    for (const [a,b] of [[fromId,toId],[toId,fromId]]) {
      if (!this.neighbors.has(a)) this.neighbors.set(a,new Map());
      const edges = this.neighbors.get(a);
      edges.set(b,id);
      nodes.get(a).connectionsCount = edges.size;
    }
    if (!silent) this.onStateChanged();
    return connection;
  }

  removeConnection(id, silent = false) {
    const edge = this.connections.get(id);
    if (!edge) return;
    const {fromId,toId} = edge;
    this.connections.delete(id);
    for (const [a,b] of [[fromId,toId],[toId,fromId]]) {
      const edges = this.neighbors.get(a);
      edges.delete(b);
      if (!edges.size) this.neighbors.delete(a);
      const node = this.nodeManager.nodes.get(a);
      if (node) node.connectionsCount = edges.size;
    }
    if (!silent) this.onStateChanged();
  }

  removeConnectionsForNode(id) {
    for (const link of this.related(id).values()) this.removeConnection(link,true);
    if (id === this.sourceNodeId) this.cancelConnecting();
  }

  startConnecting(id = null) {
    const nodes = this.nodeManager.nodes;
    if (nodes.size < 2) {
      this.nodeManager.notify(t('connect.needTwo'));
      return;
    }
    this.isConnectingMode = true;
    this.sourceNodeId = id;
    this.banner.classList.remove('hidden');
    this.linkButton.setAttribute('aria-pressed',true);
    const title = id ? (nodes.get(id)?.title || t('note.untitled')) : '';
    document.getElementById('banner-text').textContent = id
      ? t('connect.pickSecond', { title }) : t('connect.pickFirst');
    this.sceneManager.invalidate();
  }

  pick(id) {
    const source = this.sourceNodeId;
    if (!source) return this.startConnecting(id);
    if (source === id) return this.cancelConnecting();
    if (this.related(source).has(id)) {
      this.nodeManager.notify(t('connect.alreadyLinked'));
    } else {
      this.addConnection(source,id);
      this.nodeManager.audioManager?.playConnectChord();
      this.nodeManager.notify(t('connect.created'));
    }
    this.cancelConnecting();
  }

  cancelConnecting() {
    this.isConnectingMode = false;
    this.sourceNodeId = null;
    this.banner.classList.add('hidden');
    this.linkButton.setAttribute('aria-pressed',false);
    this.sceneManager.invalidate();
  }

  clearAll(silent = false) {
    this.connections.clear();
    this.neighbors.clear();
    for (const n of this.nodeManager.nodes.values()) n.connectionsCount = 0;
    this.cancelConnecting();
    if (!silent) this.onStateChanged();
  }

  getAllConnections() {
    return Array.from(this.connections.values());
  }
}

