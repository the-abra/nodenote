import { t } from '../../kernel/i18n.js';
import { read, write } from '../../kernel/workspace.js';
import { normalizeApiUrl } from '../../kernel/dom.js';
import { SyncError, isChallengeResponse } from './sync-debugger.js';

const CUSTOM_API_KEY = 'nodenote.sync.apiUrl';

export class SyncClient {
  constructor(syncDebugger = null) {
    this.configApiUrl = '';
    this.debugger = syncDebugger;
  }

  async loadRuntimeConfig() {
    // Runtime config.json is gitignored; missing config cleanly enables guest/local mode.
    try {
      const res = await fetch('./config.json', { cache: 'no-store' });
      if (!res.ok) return;
      const text = await res.text();
      if (isChallengeResponse(res.headers.get('content-type'), text)) {
        this.debugger?.record('config_challenge', { status: res.status });
        return;
      }
      const cfg = JSON.parse(text);
      if (cfg?.apiUrl) this.configApiUrl = normalizeApiUrl(cfg.apiUrl);
    } catch { /* Offline or missing config.json — local mode works without backend. */ }
  }

  get apiUrl() {
    return normalizeApiUrl(read(CUSTOM_API_KEY)) || this.configApiUrl || '';
  }

  get customApiUrl() {
    return read(CUSTOM_API_KEY) || '';
  }

  setCustomApiUrl(url) {
    const trimmed = String(url ?? '').trim();
    if (!trimmed) {
      try { localStorage.removeItem(CUSTOM_API_KEY); } catch { /* ignore */ }
      return true;
    }
    const normalized = normalizeApiUrl(trimmed);
    if (!normalized) return false;
    write(CUSTOM_API_KEY, normalized);
    return true;
  }

  buildUrl(action) {
    const base = this.apiUrl;
    if (!base) throw new SyncError(t('sync.errBackendMissing'), 'backend_missing');
    return base + (base.includes('?') ? '&' : '?') + 'action=' + encodeURIComponent(action);
  }

  async post(action, body = {}, token = null) {
    const url = this.buildUrl(action);
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['X-Auth-Token'] = token;
    }
    const start = performance.now();
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify(token ? { ...body, token } : body)
      });
    } catch {
      const ms = Math.round(performance.now() - start);
      this.debugger?.record('http_error', { action, code: 'network', ms, online: navigator.onLine });
      throw new SyncError(t('sync.errNetwork'), 'network');
    }

    const ms = Math.round(performance.now() - start);
    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();
    if (this.debugger) {
      this.debugger.lastStatus = res.status;
      this.debugger.lastLatencyMs = ms;
    }

    if (isChallengeResponse(contentType, text)) {
      if (this.debugger) this.debugger.challengeCount += 1;
      this.debugger?.record('session_challenge', { action, status: res.status, ms, bytes: text.length, contentType });
      throw new SyncError(t('sync.errHtmlChallenge'), 'session_challenge', res.status);
    }

    let json;
    try {
      json = JSON.parse(text);
    } catch {
      this.debugger?.record('invalid_json', { action, status: res.status, ms, bytes: text.length, contentType });
      throw new SyncError(t('sync.errNetwork'), 'invalid_json', res.status);
    }

    if (!res.ok || json.ok === false) {
      const code = json.error || 'http_error';
      this.debugger?.record('api_error', { action, status: res.status, ms, code });
      const map = {
        invalid_credentials: 'sync.errInvalidCreds',
        invalid_media: 'storage.invalidMedia',
        payload_too_large: 'sync.tooLarge',
        share_conflict: 'sync.shareConflict',
        username_taken: 'sync.errUserExists',
        user_not_found: 'sync.errUserNotFound',
        unauthorized: 'sync.errInvalidCreds'
      };
      throw new SyncError(map[code] ? t(map[code]) : (json.message || code || t('sync.errNetwork')), code, res.status);
    }

    this.debugger?.record('http_ok', { action, status: res.status, ms, bytes: text.length });
    return json;
  }

  async health() {
    return this.post('health', {});
  }
}
