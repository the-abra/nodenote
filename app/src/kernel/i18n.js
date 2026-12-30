import tr from './locales/tr.js';
import en from './locales/en.js';

const SUPPORTED = ['tr', 'en'];
const catalogs = { tr, en };

export function detectBrowserLang() {
  const list = navigator.languages?.length ? navigator.languages : [navigator.language || 'en'];
  for (const tag of list) {
    const code = String(tag).toLowerCase().slice(0, 2);
    if (SUPPORTED.includes(code)) return code;
  }
  return 'en';
}

let currentLang = detectBrowserLang();
const listeners = new Set();

export const getLang = () => currentLang;
export const speechLang = () => (currentLang === 'tr' ? 'tr-TR' : 'en-US');

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(key, params) {
  const value = catalogs[currentLang]?.[key] ?? catalogs.en[key] ?? catalogs.tr[key] ?? key;
  if (!params) return value;
  return value.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? ''));
}

export function setLang(lang, emit = true) {
  currentLang = SUPPORTED.includes(lang) ? lang : detectBrowserLang();
  document.documentElement.lang = currentLang;
  applyI18n();
  if (emit) for (const fn of listeners) fn(currentLang);
  return currentLang;
}

export function applyI18n(root = document) {
  document.title = t('app.title');
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute('content', t('app.metaDescription'));

  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.setAttribute('title', t(el.dataset.i18nTitle));
  for (const el of root.querySelectorAll('[data-i18n-aria-label]')) el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
  for (const btn of root.querySelectorAll('button[data-lang]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === currentLang));
  }
}
