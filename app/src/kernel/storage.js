import { uid } from './atlas.js';
import { t } from './i18n.js';

const STORE = 'media_payloads';
const mediaRef = /(?:localmedia:|media:\/\/)(media_(?:img|sketch|audio)_[a-zA-Z0-9_-]+)/g;
export const mediaKeys = text => new Set(Array.from(text.matchAll(mediaRef), match => match[1]));
export const isImage = value => typeof value === 'string' && /^data:image\/[\w.+-]+;base64,/i.test(value);
export const isAudio = value => typeof value === 'string' && /^data:audio\/[\w.+-]+(?:;\s*codecs=[\w.+-]+)?;base64,/i.test(value);
export const isMedia = value => isImage(value) || isAudio(value);

let database;
function openDB() {
  if (!database) database = new Promise(resolve => {
    try {
      const req = indexedDB.open('MindUniverseDB', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return database;
}

// Wait for the transaction, not just the individual request. A quota error
// can abort a transaction after put() has already signalled success.
async function transact(fn, mode = 'readwrite') {
  const db = await openDB();
  if (!db) return null;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request.result ?? null);
    tx.onabort = () => reject(tx.error);
  });
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function saveMedia(value, kind = 'img') {
  const valid = kind === 'audio' ? isAudio(value) : isImage(value);
  if (!valid) throw new Error(t(kind === 'audio' ? 'storage.invalidMedia' : 'storage.invalidImage'));
  const key = uid('media_' + kind);
  const stored = await transact(store => store.put(value, key)).catch(() => null);
  if (!stored) {
    if (value.length >= 512 * 1024) throw new Error(t('storage.writeError'));
    localStorage.setItem(key, value);
  }
  return key;
}

export const saveImage = (value, kind = 'img') => saveMedia(value, kind);

export async function saveAudio(blobOrDataUrl) {
  const value = typeof blobOrDataUrl === 'string' ? blobOrDataUrl : await blobToDataUrl(blobOrDataUrl);
  return saveMedia(value, 'audio');
}

export async function readImage(key) {
  const value = await transact(store => store.get(key), 'readonly').catch(() => null);
  if (isMedia(value)) return value;
  try {
    const legacy = localStorage.getItem(key);
    return isMedia(legacy) ? legacy : null;
  } catch { return null; }
}

export async function removeImage(key) {
  await transact(store => store.delete(key)).catch(() => null);
  try { localStorage.removeItem(key); } catch { /* Storage access disabled. */ }
}

export async function collectImages(text) {
  const pairs = await Promise.all([...mediaKeys(text)].map(async key => [key, await readImage(key)]));
  return Object.fromEntries(pairs.filter(([, value]) => value));
}

async function compressImageDataUrl(dataUrl, type) {
  if (/^image\/(gif|svg)/i.test(type)) return dataUrl;
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = dataUrl;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    let out = canvas.toDataURL('image/webp', 0.82);
    if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/jpeg', 0.82);
    return out.length < dataUrl.length ? out : dataUrl;
  } catch { return dataUrl; }
}

export async function fileImage(file) {
  if (!file?.type.startsWith('image/')) throw new Error(t('storage.pickImage'));
  const raw = await blobToDataUrl(file);
  const value = file.size > 150 * 1024 ? await compressImageDataUrl(raw, file.type) : raw;
  return saveMedia(value, 'img');
}

export async function fileAudio(file) {
  if (!file?.type.startsWith('audio/')) throw new Error(t('storage.invalidMedia'));
  return saveAudio(file);
}

export function imageMarkup(key, name) {
  return `![${name.replace(/[\[\]\r\n]/g, '')}](localmedia:${key})`;
}

export function audioMarkup(key, label) {
  return `![${label.replace(/[\[\]\r\n]/g, '')}](localmedia:${key})`;
}
