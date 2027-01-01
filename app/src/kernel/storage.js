import { uid } from './atlas.js';
import { b64Decode } from './crypto.js';
import { t } from './i18n.js';

const STORE = 'media_payloads';
const mediaRef = /(?:localmedia:|media:\/\/)(media_(?:img|sketch|audio)_[a-zA-Z0-9_-]+)/g;
export const isMediaKey = key => /^media_(?:img|sketch|audio)_[a-zA-Z0-9_-]+$/.test(key);
export function mediaKeys(text, keys = new Set()) {
  for (const match of text.matchAll(mediaRef)) keys.add(match[1]);
  return keys;
}

export function graphMediaKeys(graph, keys = new Set()) {
  for (const node of graph.nodes) mediaKeys(node.content ?? '', keys);
  return keys;
}

export const replaceMediaKeys = (text, replace) => text.replace(mediaRef, (src, key) => replace(key) ?? src);
export const isImage = value => typeof value === 'string' && /^data:image\/[\w.+-]+;base64,/i.test(value);
export const isAudio = value => typeof value === 'string' && /^data:audio\/[\w.+-]+(?:;\s*codecs=[\w.+-]+)?;base64,/i.test(value);
export const isMedia = value => isImage(value) || isAudio(value);

let database;
function openDB() {
  if (!database) database = new Promise(resolve => {
    try {
      const req = indexedDB.open('MindUniverseDB', 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        req.result.onclose = () => { database = null; };
        req.result.onversionchange = () => { req.result.close(); database = null; };
        resolve(req.result);
      };
      req.onerror = req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return database;
}

// Wait for the entire transaction. A quota error can abort after put succeeds.
async function transact(fn, mode = 'readwrite') {
  const db = await openDB();
  if (!db) return null;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request.result ?? null);
    tx.onerror = event => {
      const reason = event.target.error ?? tx.error;
      // Explicitly abort: WebKit can otherwise leave subsequent writes queued
      // after failing to serialize a Blob in a private store.
      try { tx.abort(); } catch { /* already aborted */ }
      reject(reason);
    };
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

export function validBlob(key, blob) {
  if (!isMediaKey(key) || !(blob instanceof Blob) || !blob.size) return false;
  return key.startsWith('media_audio_')
    ? /^audio\/[\w.+-]+(?:;\s*codecs=[\w.+-]+)?$/i.test(blob.type)
    : /^image\/[\w.+-]+$/i.test(blob.type);
}

function asBlob(value) {
  if (value?.bytes instanceof ArrayBuffer && typeof value.type === 'string') {
    return new Blob([value.bytes], { type: value.type });
  }
  if (value instanceof Blob) return value.slice(0, value.size, value.type);
  if (!isMedia(value)) return null;
  const [header, data] = value.split(',');
  return new Blob([b64Decode(data)], { type: header.slice(5, -7) });
}

// Some WebKit stores cannot serialize a file-backed Blob. Retry the same
// binary data as an ArrayBuffer, but don't allocate it for an actual quota error.
let needsArrayBuffer = false;
async function putBlob(blob, put) {
  if (!needsArrayBuffer) {
    try { return await transact(store => put(store, blob)); }
    catch (error) {
      if (!['UnknownError', 'DataCloneError', 'DataError'].includes(error?.name)) return null;
      needsArrayBuffer = true;
    }
  }
  try {
    const binary = { bytes: await blob.arrayBuffer(), type: blob.type };
    return await transact(store => put(store, binary));
  } catch { return null; }
}

// The live store holds binary Blobs, never a File's name/path or base64 copies.
// The legacy data URL format is still used for portable JSON/HTML/MD backups.
export async function storeMedia(key, value, finishPartial = false) {
  const blob = asBlob(value);
  if (!validBlob(key, blob)) throw new Error(t('storage.invalidMedia'));
  const stored = await putBlob(blob, (store, binary) => {
    const request = store.put(binary, key);
    if (finishPartial) store.delete('partial:' + key);
    return request;
  });
  if (!stored) {
    if (blob.size >= 384 * 1024) throw new Error(t('storage.writeError'));
    localStorage.setItem(key, await blobToDataUrl(blob));
  }
  return key;
}

export const saveMedia = (value, kind = 'img') => storeMedia(uid('media_' + kind), value);
export const saveImage = saveMedia;
export const saveAudio = value => saveMedia(value, 'audio');

export async function readMedia(key) {
  if (!isMediaKey(key)) return null;
  const value = await transact(store => store.get(key), 'readonly').catch(() => null);
  try {
    const blob = asBlob(value ?? localStorage.getItem(key));
    return validBlob(key, blob) ? blob : null;
  } catch { return null; }
}

export async function removeImage(key) {
  if (!isMediaKey(key)) return false;
  try {
    const accessible = typeof indexedDB === 'undefined' || Boolean(await openDB());
    await transact(store => {
      store.delete('partial:' + key);
      return store.delete(key);
    });
    localStorage.removeItem(key);
    return accessible;
  } catch { return false; }
}

// Only enumerate keys for delta sync. Reading/encoding the full media
// library on every edit would defeat both the byte and memory budgets.
export async function mediaInventory() {
  const ids = await transact(store => store.getAllKeys(), 'readonly');
  return new Set(ids ?? []);
}

export function legacyMedia(key) {
  try { return isMediaKey(key) && isMedia(localStorage.getItem(key)); }
  catch { return false; }
}

export async function readPartial(key) {
  const part = await transact(store => store.get('partial:' + key), 'readonly');
  return part && { ...part, blob: asBlob(part.blob) };
}

export async function savePartial(key, data) {
  const save = (store, binary) => store.put({ ...data, blob: binary }, 'partial:' + key);
  if (!validBlob(key, data.blob) || !await putBlob(data.blob, save)) {
    throw new Error(t('storage.writeError'));
  }
}

export async function collectImages(source) {
  const media = {};
  for (const key of typeof source === 'string' ? mediaKeys(source) : source) {
    const blob = await readMedia(key);
    if (blob) media[key] = await blobToDataUrl(blob);
  }
  return media;
}

export const canvasBlob = (canvas, type = 'image/png', quality) =>
  new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error(t('storage.invalidImage'))), type, quality
  ));

async function compressImage(file) {
  if (file.size <= 150 * 1024 || /^image\/(gif|svg)/i.test(file.type)) return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const out = await canvasBlob(canvas, 'image/webp', .82);
    return out.size < file.size ? out : file;
  } catch { return file; }
  finally { bitmap?.close(); }
}

export async function fileImage(file) {
  if (!file?.type.startsWith('image/')) throw new Error(t('storage.pickImage'));
  return saveImage(await compressImage(file));
}

export const fileAudio = saveAudio;

export function imageMarkup(key, name) {
  return `![${name.replace(/[\[\]\\\r\n]/g, '')}](localmedia:${key})`;
}

export const audioMarkup = imageMarkup;
