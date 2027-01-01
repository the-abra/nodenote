import { getLang, t } from '../../kernel/i18n.js';
import { loadSessionKeys } from '../../kernel/crypto.js';
import { read, write } from '../../kernel/workspace.js';
import { syncBatch } from './sync-batch.js';
import { emptyMeta, login, register, unlock, logout } from './account-engine.js';
import { SyncClient } from './sync-client.js';
import { SyncDebugger } from './sync-debugger.js';
import { consumeSessionRefreshFlag, hideChallengeBanner, showChallengeBanner } from './session-guard.js';
import { shareNodeWithUser, unshareNodeUser } from './share-engine.js';

export const SYNC_DEBOUNCE_MS = 3 * 60 * 1000; // 3-minute batch window for free-tier backend
const SESSION_KEY = 'nodenote.sync.session';
const META_KEY = 'nodenote.sync.meta';

const readJson = (k, fallback = null) => { try { const r = read(k); return r ? JSON.parse(r) : fallback; } catch { return fallback; } };

export class SyncEngine {
  constructor(workspace, nodeManager, notify, ask, onStatusChange) {
    this.workspace = workspace;
    this.notes = nodeManager;
    this.notify = notify;
    this.ask = ask;
    this.onStatusChange = onStatusChange;
    this.debugger = new SyncDebugger();
    this.client = new SyncClient(this.debugger);
    this.session = readJson(SESSION_KEY, null);
    this.meta = { ...emptyMeta(), ...readJson(META_KEY, {}) };
    this.masterKey = null;
    this.privateKey = null;
    this.sharedKeys = new Map();
    this.revision = 0;
    this.syncing = false;
    this.lastError = '';
    this.lastErrorCode = '';
    this.ready = this.init();

    window.addEventListener('online', () => {
      this.debugger.record('network_online');
      this.emitStatus();
      if (this.isLoggedIn && this.isUnlocked && this.hasBackend) {
        this.notify(t('sync.autoSyncedOnline'));
        this.syncNow({ silent: true });
      }
    });
    window.addEventListener('offline', () => { this.debugger.record('network_offline'); this.emitStatus(); });
    window.addEventListener('pagehide', () => this.persistMeta());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { clearInterval(this.tickTimer); if (this.meta.dirty) this.persistMeta(); }
      else if (this.isLoggedIn && this.meta.dirty) { this.emitStatus(); this.startTickTimer(); }
    });
  }

  get isLoggedIn() { return Boolean(this.session?.token && this.session?.username); }
  get isUnlocked() { return Boolean(this.masterKey && this.privateKey); }
  get hasBackend() { return Boolean(this.client.apiUrl); }

  async init() {
    const refreshed = consumeSessionRefreshFlag(this);
    await this.client.loadRuntimeConfig();
    if (this.session) {
      const stored = await loadSessionKeys();
      if (stored) { this.masterKey = stored.masterKey; this.privateKey = stored.privateKey; }
    }
    this.emitStatus();
    if (refreshed && this.isLoggedIn && this.isUnlocked && navigator.onLine) {
      await this.syncNow({ silent: true });
    } else if (this.isLoggedIn && this.isUnlocked && navigator.onLine && this.meta.dirty) {
      this.scheduleTimer(Math.max(2500, (this.meta.nextSyncAt || 0) - Date.now()));
    }
  }

  persistMeta() {
    // Drop redundant plaintext copies from pre-media-sync clients.
    const sharedCache = Object.fromEntries(Object.entries(this.meta.sharedCache).map(([id, entry]) => {
      const { version, owner, members, wrappedKey } = entry;
      return [id, { version, owner, members, wrappedKey }];
    }));
    write(META_KEY, JSON.stringify({ ...this.meta, sharedCache }));
  }
  persistSession() {
    if (this.session) write(SESSION_KEY, JSON.stringify(this.session));
    else try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
  }

  formatRemaining() {
    const sec = Math.max(0, Math.ceil(((this.meta.nextSyncAt || 0) - Date.now()) / 1000));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  }

  formatLastSync() {
    if (!this.meta.lastSyncAt) return t('sync.neverSynced');
    try { return new Intl.DateTimeFormat(getLang(), { dateStyle: 'short', timeStyle: 'short' }).format(new Date(this.meta.lastSyncAt)); }
    catch { return new Date(this.meta.lastSyncAt).toLocaleString(); }
  }

  getStatus() {
    if (!this.isLoggedIn) return { mode: this.hasBackend ? 'guest' : 'local', label: t(this.hasBackend ? 'sync.statusGuest' : 'sync.statusNoBackend') };
    if (this.syncing) return { mode: 'syncing', label: t('sync.statusSyncing') };
    if (!navigator.onLine || !this.isUnlocked) return { mode: 'offline', label: t('sync.statusOffline') };
    if (this.lastErrorCode === 'session_challenge') return { mode: 'error', label: t('sync.statusChallenge') };
    if (this.lastError) return { mode: 'error', label: t('sync.statusError') };
    if (this.meta.dirty) return { mode: 'pending', label: t('sync.statusPending', { time: this.formatRemaining() }), remaining: this.formatRemaining() };
    return { mode: 'synced', label: t('sync.statusSynced') };
  }

  emitStatus() { this.onStatusChange?.(this.getStatus()); }

  recordError(err) {
    this.lastError = err?.message || t('sync.errNetwork');
    this.lastErrorCode = err?.code || 'sync_error';
    if (this.lastErrorCode === 'session_challenge') showChallengeBanner(this);
  }

  clearError() {
    this.lastError = '';
    this.lastErrorCode = '';
    hideChallengeBanner();
  }

  startTickTimer() {
    clearInterval(this.tickTimer);
    if (document.hidden || !this.isLoggedIn || !this.meta.dirty) return;
    this.tickTimer = setInterval(() => {
      if (document.hidden || !this.meta.dirty) clearInterval(this.tickTimer);
      this.emitStatus();
    }, 1000);
  }

  scheduleTimer(delayMs = SYNC_DEBOUNCE_MS, retryCount = 0) {
    clearTimeout(this.debounceTimer); clearInterval(this.tickTimer);
    if (!this.isLoggedIn) return;
    this.meta.nextSyncAt = Date.now() + delayMs;
    this.persistMeta(); this.emitStatus();
    this.debounceTimer = setTimeout(() => {
      clearInterval(this.tickTimer);
      if (navigator.onLine && this.isLoggedIn && this.isUnlocked) this.syncNow({ silent: true, retryCount });
      else this.emitStatus();
    }, delayMs);
    this.startTickTimer();
  }

  markDirty(sharedId = null, typing = false) {
    if (!this.isLoggedIn) return;
    this.revision++;
    this.meta.dirty = true;
    this.meta.pullOnly = false;
    this.meta.dirtyAt = Date.now();
    if (sharedId && !this.meta.dirtySharedIds.includes(sharedId)) this.meta.dirtySharedIds.push(sharedId);
    if (this.lastError) this.clearError();
    clearTimeout(this.debounceTimer);
    if (!typing) return this.scheduleTimer();
    // Avoid serializing the media/keys inventory and rebuilding the header
    // for every keypress. Keep the deadline relative to the last edit.
    this.meta.nextSyncAt = this.meta.dirtyAt + SYNC_DEBOUNCE_MS;
    this.debounceTimer = setTimeout(() => this.scheduleTimer(
      Math.max(0, this.meta.nextSyncAt - Date.now())
    ), 260);
  }

  register(username, password) { return register(this, username, password); }
  login(username, password) { return login(this, username, password); }
  unlock(password) { return unlock(this, password); }
  logout() { return logout(this); }

  async syncNow({ silent = false, mergeLocal = null, replaceIfDeclined = false, retryCount = 0 } = {}) {
    if (!this.isLoggedIn || !this.isUnlocked || !this.hasBackend || this.syncing || !navigator.onLine) return false;
    clearTimeout(this.debounceTimer); clearInterval(this.tickTimer);
    this.syncing = true; this.clearError(); this.emitStatus();
    try {
      const batch = await syncBatch(this, { mergeLocal, replaceIfDeclined });
      if (!batch) return false;
      if (batch.conflict && retryCount < 1) this.scheduleTimer(1200, retryCount + 1);
      else if (this.meta.dirty) this.scheduleTimer(SYNC_DEBOUNCE_MS, retryCount);
      if (batch.missing) this.notify(t('sync.missingMedia', { count: batch.missing }));
      else if (!silent || batch.updated > 0) {
        if (batch.updated) this.notify(t('sync.sharedUpdated', { count: batch.updated }));
        else this.notify(t(this.meta.dirty ? 'sync.moreMedia' : 'sync.done'));
      }
      return true;
    } catch (err) {
      this.recordError(err);
      if (this.isLoggedIn) {
        if (!this.meta.dirty) this.meta.pullOnly = true;
        this.meta.dirty = true;
        this.persistMeta();
        if (err.code !== 'session_challenge' && retryCount < 2) this.scheduleTimer(SYNC_DEBOUNCE_MS, retryCount + 1);
      }
      if (!silent) this.notify(this.lastError);
      return false;
    } finally {
      this.syncing = false; this.emitStatus();
    }
  }

  shareNode(nodeId, username) { return shareNodeWithUser(this, nodeId, username); }
  unshareNode(nodeId, username) { return unshareNodeUser(this, nodeId, username); }
}
