import { uid } from './atlas.js';
import { t } from './i18n.js';

const STORE = 'media_payloads';
const mediaRef = /(?:localmedia:|media:\/\/)(media_(?:img|sketch)_[a-zA-Z0-9_-]+)/g;
export const mediaKeys = text => new Set(Array.from(text.matchAll(mediaRef), match => match[1]));
export const isImage = value => typeof value === 'string' && /^data:image\/[\w.+-]+;base64,/i.test(value);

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
  return new Promise((resolve,reject) => {
    const tx = db.transaction(STORE,mode);
    const request = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request.result ?? null);
    tx.onabort = () => reject(tx.error);
  });
}

export async function saveImage(value, kind = 'img') {
  if (!isImage(value)) throw new Error(t('storage.invalidImage'));
  const key = uid('media_' + kind);
  const stored = await transact(store => store.put(value,key)).catch(() => null);
  if (!stored) localStorage.setItem(key,value);
  return key;
}

export async function readImage(key) {
  const value = await transact(store => store.get(key),'readonly').catch(() => null);
  if (isImage(value)) return value;
  try {
    const legacy = localStorage.getItem(key);
    return isImage(legacy) ? legacy : null;
  } catch { return null; }
}

export async function removeImage(key) {
  await transact(store => store.delete(key)).catch(() => null);
  try { localStorage.removeItem(key); } catch { /* Storage access disabled. */ }
}

export async function collectImages(text) {
  const pairs = await Promise.all([...mediaKeys(text)].map(async key => [key,await readImage(key)]));
  return Object.fromEntries(pairs.filter(([,value]) => value));
}

export async function fileImage(file) {
  if (!file?.type.startsWith('image/')) throw new Error(t('storage.pickImage'));
  const value = await new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return saveImage(value);
}

export function imageMarkup(key, name) {
  return `![${name.replace(/[\[\]\r\n]/g,'')}](localmedia:${key})`;
}

