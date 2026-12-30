import { read, write } from '../../kernel/workspace.js';

const LOG_KEY = 'nodenote.sync.logs';
const MAX_LOGS = 40;
const SENSITIVE_KEY_RE = /(token|pass|secret|key|payload|content|cipher|^ct$|^iv$)/i;

export class SyncError extends Error {
  constructor(message, code = 'sync_error', status = 0) {
    super(message);
    this.name = 'SyncError';
    this.code = code;
    this.status = status;
    this.isChallenge = code === 'session_challenge';
  }
}

export function isChallengeResponse(contentType, bodyText) {
  const ct = String(contentType || '').toLowerCase();
  const sample = String(bodyText || '').slice(0, 2000);
  if (/(__test|slowaes|\/aes\.js|cookies to continue|javascript.*enabled)/i.test(sample)) return true;
  if (ct.includes('text/html') && /<!doctype|<html/i.test(sample)) return true;
  if (/^\s*(<!doctype\s+html|<html)/i.test(sample)) return true;
  return false;
}

function sanitizeDetail(detail) {
  if (!detail || typeof detail !== 'object') return {};
  const clean = {};
  for (const [k, v] of Object.entries(detail)) {
    if (SENSITIVE_KEY_RE.test(k)) continue;
    if (typeof v === 'string') clean[k] = v.slice(0, 140);
    else if (typeof v === 'number' || typeof v === 'boolean' || v == null) clean[k] = v;
  }
  return clean;
}

export class SyncDebugger {
  constructor() {
    this.logs = this.load();
    this.lastStatus = 0;
    this.lastLatencyMs = 0;
    this.challengeCount = 0;
  }

  load() {
    try {
      const parsed = JSON.parse(read(LOG_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.slice(-MAX_LOGS) : [];
    } catch { return []; }
  }

  persist() {
    write(LOG_KEY, JSON.stringify(this.logs.slice(-MAX_LOGS)));
  }

  record(event, detail = {}) {
    const entry = { ts: new Date().toISOString(), event: String(event), ...sanitizeDetail(detail) };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOGS) this.logs.splice(0, this.logs.length - MAX_LOGS);
    this.persist();
    return entry;
  }

  clear() {
    this.logs = [];
    this.challengeCount = 0;
    this.lastStatus = 0;
    this.lastLatencyMs = 0;
    try { localStorage.removeItem(LOG_KEY); } catch { /* ignore */ }
  }

  getLogs() {
    return [...this.logs].reverse();
  }

  isStandalonePwa() {
    return Boolean(
      matchMedia?.('(display-mode: standalone)').matches ||
      navigator.standalone === true
    );
  }

  getSwState() {
    if (!('serviceWorker' in navigator)) return 'unsupported';
    const ctrl = navigator.serviceWorker.controller;
    return ctrl ? ctrl.state || 'active' : 'none';
  }

  getSnapshot(syncEngine) {
    return {
      origin: location.origin,
      apiUrl: syncEngine.client.apiUrl || '',
      mode: this.isStandalonePwa() ? 'pwa' : 'browser',
      online: navigator.onLine,
      sw: this.getSwState(),
      loggedIn: syncEngine.isLoggedIn,
      unlocked: syncEngine.isUnlocked,
      vaultVersion: syncEngine.meta.vaultVersion || 0,
      dirty: Boolean(syncEngine.meta.dirty),
      dirtyShared: syncEngine.meta.dirtySharedIds?.length || 0,
      lastStatus: this.lastStatus,
      lastLatencyMs: this.lastLatencyMs,
      challengeCount: this.challengeCount,
      lastErrorCode: syncEngine.lastErrorCode || '',
      lastSync: syncEngine.meta.lastSyncAt ? new Date(syncEngine.meta.lastSyncAt).toISOString() : ''
    };
  }

  formatReport(syncEngine) {
    return JSON.stringify({
      snapshot: this.getSnapshot(syncEngine),
      userAgent: navigator.userAgent,
      events: this.getLogs()
    }, null, 2);
  }
}
