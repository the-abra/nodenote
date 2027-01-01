// Client-side end-to-end encryption primitives using Web Crypto API (zero deps).
const enc = new TextEncoder();
const dec = new TextDecoder();
const PBKDF2_ITERATIONS = 120000;
const KEY_DB = 'NodenoteKeysDB';
const KEY_STORE = 'keys';

export function b64Encode(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (arr.toBase64) return arr.toBase64();
  let bin = '';
  for (let i = 0; i < arr.length; i += 0x8000) bin += String.fromCharCode(...arr.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function b64Decode(str) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(str);
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomSalt(length = 16) {
  return b64Encode(crypto.getRandomValues(new Uint8Array(length)));
}

export async function deriveAuthSecret(password, username) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: enc.encode('nodenote-auth-v1:' + username.toLowerCase()),
    iterations: 60000,
    hash: 'SHA-256'
  }, base, 256);
  return b64Encode(new Uint8Array(bits));
}

export async function deriveMasterKey(password, saltB64) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({
    name: 'PBKDF2',
    salt: b64Decode(saltB64),
    iterations: PBKDF2_ITERATIONS,
    hash: 'SHA-256'
  }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export function generateNoteKey() {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function exportRawKey(key) {
  return b64Encode(new Uint8Array(await crypto.subtle.exportKey('raw', key)));
}

export function importNoteKey(rawB64) {
  return crypto.subtle.importKey('raw', b64Decode(rawB64), { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

async function maybeCompress(bytes) {
  if (bytes.byteLength <= 512 || typeof CompressionStream !== 'function') return bytes;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    const out = new Uint8Array(await new Response(stream).arrayBuffer());
    return out.byteLength < bytes.byteLength ? out : bytes;
  } catch { return bytes; }
}

async function maybeDecompress(bytes) {
  if (bytes.byteLength < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b || typeof DecompressionStream !== 'function') return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encryptJson(key, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const raw = await maybeCompress(enc.encode(JSON.stringify(data)));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, raw);
  return { iv: b64Encode(iv), ct: b64Encode(new Uint8Array(ct)) };
}

export async function decryptJson(key, payload) {
  if (!payload?.iv || !payload?.ct) return null;
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64Decode(payload.iv) }, key, b64Decode(payload.ct));
  return JSON.parse(dec.decode(await maybeDecompress(new Uint8Array(pt))));
}

export async function generateUserKeyPair() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: pair.publicKey, privateKey: pair.privateKey, publicJwk, privateJwk };
}

export const importPublicJwk = jwk =>
  crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, []);

export const importPrivateJwk = (jwk, extractable = false) =>
  crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, extractable, ['deriveBits']);

async function deriveWrapKey(myPrivateKey, peerPublicKey, info = 'nodenote-share-v1') {
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: peerPublicKey }, myPrivateKey, 256);
  const hkdfBase = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({
    name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(info)
  }, hkdfBase, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function wrapNoteKey(noteKey, myPrivateKey, recipientPublicJwk, senderPublicJwk) {
  const wrapKey = await deriveWrapKey(myPrivateKey, await importPublicJwk(recipientPublicJwk));
  const wrapped = await encryptJson(wrapKey, { k: await exportRawKey(noteKey) });
  return { ...wrapped, senderPub: senderPublicJwk };
}

export async function unwrapNoteKey(wrapped, myPrivateKey) {
  if (!wrapped?.iv || !wrapped?.ct || !wrapped?.senderPub) throw new Error('Invalid wrapped key');
  const wrapKey = await deriveWrapKey(myPrivateKey, await importPublicJwk(wrapped.senderPub));
  const data = await decryptJson(wrapKey, wrapped);
  if (!data?.k) throw new Error('Missing unwrapped key');
  return importNoteKey(data.k);
}

export const encryptPrivateJwk = (masterKey, privateJwk) => encryptJson(masterKey, privateJwk);

export async function decryptPrivateJwk(masterKey, encryptedPrivateKey) {
  return importPrivateJwk(await decryptJson(masterKey, encryptedPrivateKey), false);
}

function openKeyDB() {
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(KEY_DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(KEY_STORE)) req.result.createObjectStore(KEY_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function storeSessionKeys(masterKey, privateKey) {
  const db = await openKeyDB();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(KEY_STORE, 'readwrite');
      const store = tx.objectStore(KEY_STORE);
      store.put(masterKey, 'masterKey');
      store.put(privateKey, 'privateKey');
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => resolve(false);
    } catch { resolve(false); }
  });
}

export async function loadSessionKeys() {
  const db = await openKeyDB();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(KEY_STORE, 'readonly');
      const store = tx.objectStore(KEY_STORE);
      const r1 = store.get('masterKey');
      const r2 = store.get('privateKey');
      tx.oncomplete = () => resolve(r1.result && r2.result ? { masterKey: r1.result, privateKey: r2.result } : null);
      tx.onerror = tx.onabort = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function clearSessionKeys() {
  const db = await openKeyDB();
  if (!db) return;
  await new Promise(resolve => {
    try {
      const tx = db.transaction(KEY_STORE, 'readwrite');
      tx.objectStore(KEY_STORE).clear();
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch { resolve(); }
  });
}
