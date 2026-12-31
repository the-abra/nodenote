// Async IndexedDB persistence for serialized workspace graphs.
// Mirrors localStorage writes so large vaults survive the ~5 MB quota.
const DB_NAME = 'NodenoteSpacesDB';
const DB_VERSION = 1;
const STORE = 'spaces';

let database;
function openDB() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!database) {
    database = new Promise(resolve => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(STORE)) {
            req.result.createObjectStore(STORE);
          }
        };
        req.onsuccess = () => {
          req.result.onclose = () => { database = null; };
          resolve(req.result);
        };
        req.onerror = req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return database;
}

export async function saveSpace(key, raw) {
  if (!key || typeof raw !== 'string') return false;
  const db = await openDB();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(raw, key);
      tx.oncomplete = () => resolve(true);
      tx.onabort = tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadSpace(key) {
  if (!key) return null;
  const db = await openDB();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      let result = null;
      req.onsuccess = () => { result = typeof req.result === 'string' ? req.result : null; };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
