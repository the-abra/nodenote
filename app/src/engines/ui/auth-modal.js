import { $ } from '../../kernel/dom.js';
import { t } from '../../kernel/i18n.js';
import { icon } from '../../kernel/icons.js';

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
      btn.addEventListener('click', () => {
        this.mode = btn.dataset.authMode;
        this.render();
      });
    }
    $('auth-form').addEventListener('submit', async e => {
      e.preventDefault();
      const apiInput = $('auth-api-url').value;
      if (!this.sync.client.setCustomApiUrl(apiInput)) {
        return this.showError(t('sync.serverUrlInvalid'));
      }
      const user = $('auth-username').value;
      const pass = $('auth-password').value;
      const submitBtn = $('auth-submit-btn');
      submitBtn.disabled = true;
      this.showError('');
      try {
        if (this.mode === 'register') await this.sync.register(user, pass);
        else await this.sync.login(user, pass);
        $('auth-password').value = '';
        this.render();
        this.dialog.close();
      } catch (err) {
        this.showError(err.message);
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
      } else {
        pendingEl.classList.add('hidden');
      }
      $('btn-sync-now').disabled = !navigator.onLine || this.sync.syncing || !this.sync.hasBackend;
    }
  }

  updateHeaderChip(status) {
    const chip = $('btn-account');
    if (!chip) return;
    const iconName = status.mode === 'offline' ? 'cloudOff' :
      status.mode === 'syncing' ? 'sync' :
      status.mode === 'synced' || status.mode === 'pending' ? 'cloud' : 'user';
    chip.innerHTML = `${icon(iconName)}<span>${status.label}</span>`;
    chip.dataset.status = status.mode;
    const storageCaption = $('storage-status');
    if (storageCaption) {
      storageCaption.innerHTML = `${icon(this.sync.isLoggedIn ? 'lock' : 'disk')}<span>${t(this.sync.isLoggedIn ? 'menu.storageSynced' : 'menu.storageLocal')}</span>`;
    }
    if (this.dialog.open) this.render();
  }
}
