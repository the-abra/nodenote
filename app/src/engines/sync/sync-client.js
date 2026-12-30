import { t } from '../../kernel/i18n.js';
import { read, write } from '../../kernel/workspace.js';
import { normalizeApiUrl } from '../../kernel/dom.js';

const CUSTOM_API_KEY = 'nodenote.sync.apiUrl';

export class SyncClient {
  constructor() {
    this.configApiUrl = '';
  }

  async loadRuntimeConfig() {
    // Runtime config.json is gitignored; missing config cleanly enables guest/local mode.
    try {
      const res = await fetch('./config.json', { cache: 'no-store' });
      if (!res.ok) return;
      const cfg = await res.json();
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

  async post(action, body = {}, token = null) {
    const base = this.apiUrl;
    if (!base) throw new Error(t('sync.errBackendMissing'));
    const url = base + (base.includes('?') ? '&' : '?') + 'action=' + encodeURIComponent(action);
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['X-Auth-Token'] = token;
    }
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(token ? { ...body, token } : body)
      });
    } catch {
      throw new Error(t('sync.errNetwork'));
    }
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      if (/<html|<!doctype|__test/i.test(text)) throw new Error(t('sync.errHtmlChallenge'));
      throw new Error(t('sync.errNetwork'));
    }
    if (!res.ok || json.ok === false) {
      const code = json.error || '';
      const map = {
        invalid_credentials: 'sync.errInvalidCreds',
        username_taken: 'sync.errUserExists',
        user_not_found: 'sync.errUserNotFound',
        unauthorized: 'sync.errInvalidCreds'
      };
      throw new Error(map[code] ? t(map[code]) : (json.message || code || t('sync.errNetwork')));
    }
    return json;
  }
}
