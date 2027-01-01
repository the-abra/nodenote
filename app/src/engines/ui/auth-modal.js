import { $ } from '../../kernel/dom.js';
import { t } from '../../kernel/i18n.js';
import { icon } from '../../kernel/icons.js';
import { showChallengeBanner, triggerSessionRefresh } from '../sync/session-guard.js';

export class AuthModal {
  constructor(syncEngine, notify) {
    this.sync = syncEngine;
    this.notify = notify;
    this.dialog = $('auth-modal');
    this.mode = 'login';
    this.bind();
  }

  bind() {
    for (const btn of this.dialog.querySelectorAll('[data-auth-mode]')) {
      btn.addEventListener('click', () => { this.mode = btn.dataset.authMode; this.render(); });
    }
    $('auth-form').addEventListener('submit', async e => {
      e.preventDefault();
      if (!this.sync.client.setCustomApiUrl($('auth-api-url').value)) {
        return this.showError(t('sync.serverUrlInvalid'));
      }
      const user = $('auth-username').value;
      const pass = $('auth-password').value;
      const submitBtn = $('auth-submit-btn');
      submitBtn.disabled = true;
      this.showError('');
      try {
        const accepted = await this.sync[this.mode === 'register' ? 'register' : 'login'](user, pass);
        if (accepted === false) return;
        $('auth-password').value = '';
        this.render();
        this.dialog.close();
      } catch (err) {
        if (err.code === 'session_challenge') showChallengeBanner(this.sync);
        this.showError(err.message);
        this.renderDebug();
      } finally {
        submitBtn.disabled = false;
      }
    });
    $('unlock-form').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = $('unlock-submit-btn');
      btn.disabled = true;
      this.showError('');
      try {
        await this.sync.unlock($('unlock-password').value);
        $('unlock-password').value = '';
        this.render();
        this.dialog.close();
      } catch (err) {
        this.showError(err.message);
      } finally {
        btn.disabled = false;
      }
    });
    $('btn-sync-now').addEventListener('click', async () => {
      await this.sync.syncNow({ silent: false });
      this.render();
    });
    $('btn-auth-logout').addEventListener('click', async () => {
      await this.sync.logout();
      this.render();
    });
    $('btn-auth-guest').addEventListener('click', () => this.dialog.close());
    this.bindDebugger();
  }

  bindDebugger() {
    $('btn-debug-health')?.addEventListener('click', async () => {
      const btn = $('btn-debug-health');
      const customUrl = $('auth-api-url').value.trim();
      if (customUrl && !this.sync.client.setCustomApiUrl(customUrl)) {
        return this.showError(t('sync.serverUrlInvalid'));
      }
      btn.disabled = true;
      this.showError('');
      try {
        await this.sync.client.health();
        this.notify(t('debug.healthOk', { ms: this.sync.debugger.lastLatencyMs }));
      } catch (err) {
        if (err.code === 'session_challenge') showChallengeBanner(this.sync);
        this.showError(err.message);
      } finally {
        btn.disabled = false;
        this.renderDebug();
      }
    });
    $('btn-debug-refresh')?.addEventListener('click', () => triggerSessionRefresh(this.sync, 'debugger'));
    $('btn-debug-copy')?.addEventListener('click', async () => {
      const report = this.sync.debugger.formatReport(this.sync);
      try {
        await navigator.clipboard.writeText(report);
        this.notify(t('debug.copied'));
      } catch {
        this.notify(t('debug.copyFailed'));
      }
    });
    $('btn-debug-clear')?.addEventListener('click', () => {
      this.sync.debugger.clear();
      this.renderDebug();
      this.notify(t('debug.cleared'));
    });
    $('sync-debugger-panel')?.addEventListener('toggle', e => {
      if (e.target.open) this.renderDebug();
    });
  }

  open() {
    $('auth-api-url').value = this.sync.client.customApiUrl || this.sync.client.configApiUrl || '';
    this.showError('');
    this.render();
    this.dialog.showModal();
  }

  showError(msg) {
    const el = $('auth-error');
    el.textContent = msg;
    el.classList.toggle('hidden', !msg);
  }

  render() {
    const logged = this.sync.isLoggedIn;
    const locked = logged && !this.sync.isUnlocked;
    $('auth-guest-view').classList.toggle('hidden', logged);
    $('auth-unlock-view').classList.toggle('hidden', !locked);
    $('auth-account-view').classList.toggle('hidden', !logged || locked);

    for (const btn of this.dialog.querySelectorAll('[data-auth-mode]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.authMode === this.mode));
    }
    $('auth-submit-btn').textContent = t(this.mode === 'register' ? 'sync.registerBtn' : 'sync.loginBtn');

    if (locked) {
      $('unlock-desc').textContent = t('sync.unlockBody', { user: this.sync.session.username });
    } else if (logged) {
      $('account-username').textContent = t('sync.loggedInAs', { user: this.sync.session.username });
      $('account-last-sync').textContent = t('sync.lastSync', { time: this.sync.formatLastSync() });
      const pendingEl = $('account-pending');
      if (this.sync.meta.dirty) {
        pendingEl.textContent = t('sync.pendingCount', { time: this.sync.formatRemaining() });
        pendingEl.classList.remove('hidden');
      } else pendingEl.classList.add('hidden');
      $('btn-sync-now').disabled = !navigator.onLine || this.sync.syncing || !this.sync.hasBackend;
    }
    if ($('sync-debugger-panel')?.open) this.renderDebug();
  }

  renderDebug() {
    const grid = $('debug-snapshot');
    const logList = $('debug-logs');
    if (!grid || !logList) return;
    const snap = this.sync.debugger.getSnapshot(this.sync);
    const rows = [
      [t('debug.mode'), snap.mode === 'pwa' ? 'PWA' : 'Browser'],
      [t('debug.network'), snap.online ? 'Online' : 'Offline'],
      [t('debug.sw'), snap.sw],
      [t('debug.api'), snap.apiUrl || '—'],
      [t('debug.http'), snap.lastStatus ? `${snap.lastStatus} (${snap.lastLatencyMs}ms)` : '—'],
      [t('debug.challenges'), String(snap.challengeCount)],
      [t('debug.vault'), `v${snap.vaultVersion}${snap.dirty ? ' *' : ''}`]
    ];
    grid.replaceChildren(...rows.map(([k, v]) => {
      const item = document.createElement('div');
      const label = document.createElement('span');
      label.textContent = k;
      const val = document.createElement('b');
      val.textContent = v;
      item.append(label, val);
      return item;
    }));

    const logs = this.sync.debugger.getLogs();
    if (!logs.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = t('debug.empty');
      logList.replaceChildren(empty);
      return;
    }
    logList.replaceChildren(...logs.map(entry => {
      const row = document.createElement('div');
      row.className = 'debug-log-row' + (/error|challenge|invalid/.test(entry.event) ? ' is-warn' : '');
      const time = entry.ts.slice(11, 19);
      const extras = [entry.action, entry.status, entry.ms != null ? entry.ms + 'ms' : '', entry.code].filter(Boolean).join(' · ');
      row.textContent = `${time}  ${entry.event}${extras ? '  [' + extras + ']' : ''}`;
      return row;
    }));
  }

  updateHeaderChip(status) {
    const chip = $('btn-account');
    if (!chip) return;
    const iconName = status.mode === 'offline' ? 'cloudOff' :
      status.mode === 'syncing' ? 'sync' : 'cloud';
    if (this._lastChipIcon !== iconName || !chip.querySelector('span')) {
      chip.innerHTML = `${icon(iconName)}<span></span>`;
      this._lastChipIcon = iconName;
      this._lastChipLabel = '';
    }
    if (this._lastChipLabel !== status.label) {
      chip.querySelector('span').textContent = status.label;
      this._lastChipLabel = status.label;
    }
    if (chip.dataset.status !== status.mode) chip.dataset.status = status.mode;
    const storageCaption = $('storage-status');
    const storageKey = this.sync.isLoggedIn ? 'menu.storageSynced' : 'menu.storageLocal';
    const storageText = t(storageKey);
    if (storageCaption && (this._lastStorageKey !== storageKey || this._lastStorageText !== storageText)) {
      storageCaption.innerHTML = `${icon(this.sync.isLoggedIn ? 'lock' : 'disk')}<span></span>`;
      storageCaption.querySelector('span').textContent = storageText;
      this._lastStorageKey = storageKey;
      this._lastStorageText = storageText;
    }
    if (this.dialog.open) this.render();
  }
}
