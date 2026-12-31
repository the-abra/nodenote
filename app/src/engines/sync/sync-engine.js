import { getLang, t } from '../../kernel/i18n.js';
import { keys, read, write } from '../../kernel/workspace.js';
import { mergeGraphs, sanitizeGraphForSync } from '../../kernel/graph-schema.js';
import {
  clearSessionKeys, decryptJson, decryptPrivateJwk, deriveAuthSecret,
  deriveMasterKey, encryptJson, encryptPrivateJwk, generateUserKeyPair,
  importPrivateJwk, loadSessionKeys, randomSalt, storeSessionKeys
} from '../../kernel/crypto.js';
import { SyncClient } from './sync-client.js';
import { SyncDebugger } from './sync-debugger.js';
import { consumeSessionRefreshFlag, hideChallengeBanner, showChallengeBanner } from './session-guard.js';
import { applyIncomingSharedNotes, buildDirtySharedUpdates, shareNodeWithUser, unshareNodeUser } from './share-engine.js';

export const SYNC_DEBOUNCE_MS = 3 * 60 * 1000; // 3-minute batch window for free-tier backend
const SESSION_KEY = 'nodenote.sync.session';
const META_KEY = 'nodenote.sync.meta';
const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;

const readJson = (k, fallback = null) => { try { const r = read(k); return r ? JSON.parse(r) : fallback; } catch { return fallback; } };
const emptyMeta = () => ({ vaultVersion: 0, lastSyncAt: 0, dirty: false, dirtyAt: 0, nextSyncAt: 0, dirtySharedIds: [], sharedCache: {} });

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
      if (document.hidden) clearInterval(this.tickTimer);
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

  persistMeta() { write(META_KEY, JSON.stringify(this.meta)); }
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

  markDirty(sharedId = null) {
    if (!this.isLoggedIn) return;
    this.meta.dirty = true;
    this.meta.dirtyAt = Date.now();
    if (sharedId && !this.meta.dirtySharedIds.includes(sharedId)) this.meta.dirtySharedIds.push(sharedId);
    this.clearError();
    this.scheduleTimer(SYNC_DEBOUNCE_MS);
  }

  validateCreds(username, password) {
    const clean = String(username ?? '').trim().toLowerCase();
    if (!USERNAME_RE.test(clean)) throw new Error(t('sync.errInvalidUsername'));
    if (String(password ?? '').length < 4) throw new Error(t('sync.errShortPassword'));
    return clean;
  }

  localPersonalGraph() {
    if (this.workspace.space === 'personal') { this.workspace.flush(); return this.workspace.current(); }
    return readJson(keys.personal, { nodes: [], connections: [], framed: false });
  }

  async register(usernameInput, password) {
    const username = this.validateCreds(usernameInput, password);
    const encSalt = randomSalt(16);
    const authSecret = await deriveAuthSecret(password, username);
    const masterKey = await deriveMasterKey(password, encSalt);
    const pair = await generateUserKeyPair();
    const encPriv = await encryptPrivateJwk(masterKey, pair.privateJwk);
    const local = this.localPersonalGraph();
    const syncLocal = local.nodes?.length > 0
      ? await this.ask(t('sync.guestMergeTitle'), t('sync.guestMergeBody', { count: local.nodes.length, user: username }), t('sync.guestMergeYes'), false, t('sync.guestMergeNo'))
      : false;
    const res = await this.client.post('register', {
      username, auth_secret: authSecret, enc_salt: encSalt, public_key: pair.publicJwk, encrypted_private_key: encPriv
    });
    this.session = { token: res.token, userId: res.user.id, username: res.user.username, encSalt, publicKey: pair.publicJwk, encryptedPrivateKey: encPriv };
    this.masterKey = masterKey;
    this.privateKey = await importPrivateJwk(pair.privateJwk, false);
    this.sharedKeys.clear();
    this.meta = { ...emptyMeta(), dirty: syncLocal, dirtyAt: syncLocal ? Date.now() : 0 };
    this.persistSession(); this.persistMeta();
    await storeSessionKeys(this.masterKey, this.privateKey);
    if (!syncLocal && this.workspace.space === 'personal') this.workspace.replace({ nodes: [], connections: [], framed: false }, true);
    this.clearError(); this.notify(t('sync.registered')); this.emitStatus();
    if (syncLocal) await this.syncNow({ silent: true, mergeLocal: local });
  }

  async login(usernameInput, password) {
    const username = this.validateCreds(usernameInput, password);
    const local = this.localPersonalGraph();
    const { enc_salt: encSalt } = await this.client.post('salt', { username });
    const authSecret = await deriveAuthSecret(password, username);
    const masterKey = await deriveMasterKey(password, encSalt);
    const res = await this.client.post('login', { username, auth_secret: authSecret });
    let privateKey;
    try { privateKey = await decryptPrivateJwk(masterKey, res.user.encrypted_private_key); }
    catch { throw new Error(t('sync.errWrongPassword')); }
    const mergeGuest = local.nodes?.length > 0 && !this.session
      ? await this.ask(t('sync.guestMergeTitle'), t('sync.guestMergeBody', { count: local.nodes.length, user: res.user.username }), t('sync.guestMergeYes'), false, t('sync.guestMergeNo'))
      : false;
    this.session = { token: res.token, userId: res.user.id, username: res.user.username, encSalt, publicKey: res.user.public_key, encryptedPrivateKey: res.user.encrypted_private_key };
    this.masterKey = masterKey; this.privateKey = privateKey; this.sharedKeys.clear();
    this.meta = { ...emptyMeta(), dirty: mergeGuest, dirtyAt: mergeGuest ? Date.now() : 0 };
    this.persistSession(); this.persistMeta();
    await storeSessionKeys(this.masterKey, this.privateKey);
    this.clearError(); this.notify(t('sync.loggedIn')); this.emitStatus();
    await this.syncNow({ silent: true, mergeLocal: mergeGuest ? local : null, replaceIfDeclined: local.nodes?.length > 0 && !mergeGuest });
  }

  async unlock(password) {
    if (!this.session) return false;
    const masterKey = await deriveMasterKey(password, this.session.encSalt);
    const privateKey = await decryptPrivateJwk(masterKey, this.session.encryptedPrivateKey).catch(() => { throw new Error(t('sync.errWrongPassword')); });
    this.masterKey = masterKey; this.privateKey = privateKey;
    await storeSessionKeys(masterKey, privateKey);
    this.emitStatus();
    if (navigator.onLine) await this.syncNow({ silent: true });
    return true;
  }

  async logout() {
    clearTimeout(this.debounceTimer); clearInterval(this.tickTimer);
    if (this.hasBackend && this.session?.token && navigator.onLine) {
      try { await this.client.post('logout', {}, this.session.token); } catch { /* ignore */ }
    }
    this.session = this.masterKey = this.privateKey = null;
    this.sharedKeys.clear(); this.clearError();
    this.meta = emptyMeta();
    this.persistSession(); this.persistMeta();
    await clearSessionKeys();
    this.notify(t('sync.loggedOut')); this.emitStatus();
  }

  async syncNow({ silent = false, mergeLocal = null, replaceIfDeclined = false, retryCount = 0 } = {}) {
    if (!this.isLoggedIn || !this.isUnlocked || !this.hasBackend || this.syncing || !navigator.onLine) return false;
    clearTimeout(this.debounceTimer); clearInterval(this.tickTimer);
    this.syncing = true; this.clearError(); this.emitStatus();
    try {
      const current = mergeLocal ?? this.localPersonalGraph();
      const push = this.meta.dirty || Boolean(mergeLocal);
      const vault = push
        ? { base_version: this.meta.vaultVersion || 0, payload: await encryptJson(this.masterKey, sanitizeGraphForSync(current)) }
        : { base_version: this.meta.vaultVersion || 0 };
      const sharedUpdates = await buildDirtySharedUpdates(this, current);
      const knownSharedVersions = Object.fromEntries(
        Object.entries(this.meta.sharedCache || {}).map(([id, v]) => [id, Number(v?.version || 0)])
      );
      const res = await this.client.post('sync', {
        vault,
        shared_updates: sharedUpdates,
        known_vault_version: this.meta.vaultVersion || 0,
        known_shared_versions: knownSharedVersions
      }, this.session.token);

      let merged = null;
      if (res.vault?.payload) {
        const serverData = await decryptJson(this.masterKey, res.vault.payload);
        merged = replaceIfDeclined ? serverData : (res.vault.conflict || push ? mergeGraphs(current, serverData) : serverData);
        this.meta.vaultVersion = Number(res.vault.version ?? this.meta.vaultVersion);
      } else if (typeof res.vault?.version === 'number') this.meta.vaultVersion = res.vault.version;

      const targetGraph = merged ? { ...merged } : sanitizeGraphForSync(current);
      const sharedUpdated = await applyIncomingSharedNotes(this, Array.isArray(res.shared_notes) ? res.shared_notes : [], targetGraph);
      if (merged || sharedUpdated > 0) {
        write(keys.personal, JSON.stringify(targetGraph));
        if (this.workspace.space === 'personal') this.workspace.replace(targetGraph, true);
      }
      const conflict = Boolean(res.vault?.conflict);
      this.meta = { ...this.meta, dirty: conflict, dirtySharedIds: [], nextSyncAt: 0, lastSyncAt: Date.now() };
      this.persistMeta();
      if (conflict) {
        if (retryCount < 1) this.scheduleTimer(1200, retryCount + 1);
        else this.scheduleTimer(SYNC_DEBOUNCE_MS, retryCount);
      }
      if (!silent || sharedUpdated > 0) {
        this.notify(sharedUpdated > 0 ? t('sync.sharedUpdated', { count: sharedUpdated }) : t('sync.done'));
      }
      return true;
    } catch (err) {
      this.recordError(err);
      if (!silent) this.notify(this.lastError);
      return false;
    } finally {
      this.syncing = false; this.emitStatus();
    }
  }

  shareNode(nodeId, username) { return shareNodeWithUser(this, nodeId, username); }
  unshareNode(nodeId, username) { return unshareNodeUser(this, nodeId, username); }
}
