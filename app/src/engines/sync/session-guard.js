import { $ } from '../../kernel/dom.js';
import { t } from '../../kernel/i18n.js';

const REFRESH_KEY = 'nodenote.sync.lastSessionRefresh';
const REFRESH_COOLDOWN_MS = 60 * 1000;

// Handles expired InfinityFree __test cookies via legitimate first-party navigation reload.
// Never attempts to compute, spoof, or bypass any anti-bot challenge script.
export function canRefreshSession() {
  try {
    const last = Number(sessionStorage.getItem(REFRESH_KEY) || 0);
    return Date.now() - last >= REFRESH_COOLDOWN_MS;
  } catch { return true; }
}

export function triggerSessionRefresh(syncEngine, source = 'manual') {
  if (source === 'auto' && !canRefreshSession()) {
    syncEngine?.debugger?.record('refresh_cooldown', { source });
    return false;
  }
  try { sessionStorage.setItem(REFRESH_KEY, String(Date.now())); } catch { /* ignore */ }
  syncEngine?.debugger?.record('session_refresh', { source });
  // Ensure unsaved edits are flushed locally before reloading for a fresh cookie.
  syncEngine?.workspace?.flush();
  const next = new URL(location.href);
  next.searchParams.set('session_check', String(Date.now()));
  location.assign(next.href);
  return true;
}

export function consumeSessionRefreshFlag(syncEngine) {
  const url = new URL(location.href);
  if (!url.searchParams.has('session_check')) return false;
  url.searchParams.delete('session_check');
  try { history.replaceState(null, '', url.pathname + url.search + url.hash); } catch { /* ignore */ }
  syncEngine?.debugger?.record('session_refreshed', { online: navigator.onLine });
  return true;
}

export function showChallengeBanner(syncEngine) {
  const banner = $('session-banner');
  if (!banner) return;
  const textEl = $('session-banner-text');
  if (textEl) textEl.textContent = t('sync.challengeBanner');
  banner.classList.remove('hidden');

  const btn = $('btn-session-refresh');
  if (btn && !btn.dataset.bound) {
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => triggerSessionRefresh(syncEngine, 'banner'));
  }
  const dismiss = $('btn-session-dismiss');
  if (dismiss && !dismiss.dataset.bound) {
    dismiss.dataset.bound = '1';
    dismiss.addEventListener('click', () => hideChallengeBanner());
  }
}

export function hideChallengeBanner() {
  $('session-banner')?.classList.add('hidden');
}
