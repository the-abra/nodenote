export const $ = id => document.getElementById(id);

let toastTimer;
export function notify(message) {
  clearTimeout(toastTimer);
  const box = $('toast-container');
  if (!box) return;
  box.textContent = message;
  toastTimer = setTimeout(() => { box.textContent = ''; }, 3100);
}

export function ask(title, text, action, danger = true, cancelLabel = null, alternate = null) {
  const modal = $('confirm-modal');
  modal.querySelector('h3').textContent = title;
  modal.querySelector('p').textContent = text;
  const cancelBtn = modal.querySelector('button[value="cancel"]');
  if (cancelBtn && cancelLabel) cancelBtn.textContent = cancelLabel;
  const other = $('confirm-alternate');
  other.hidden = !alternate;
  other.textContent = alternate || '';
  const okBtn = $('confirm-button');
  okBtn.className = 'btn ' + (danger ? 'destructive' : 'primary');
  okBtn.textContent = action;
  modal.returnValue = '';
  modal.showModal();
  return new Promise(resolve => {
    modal.addEventListener('close', () => {
      if (alternate && !['ok', 'alternate'].includes(modal.returnValue)) return resolve(null);
      resolve(modal.returnValue === 'ok');
    }, { once: true });
  });
}

export function normalizeApiUrl(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  try {
    const u = new URL(value, location.href);
    if (!['http:', 'https:'].includes(u.protocol)) return '';
    return u.href;
  } catch {
    return '';
  }
}
