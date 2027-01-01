// Async IndexedDB persistence for serialized workspace graphs.
// Mirrors localStorage writes so large vaults survive the ~5 MB quota.
const DB_NAME = 'NodenoteSpacesDB';
const DB_VERSION = 1;
const STORE = 'spaces';
const REMOVED = 'removed:';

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
          req.result.onversionchange = () => { req.result.close(); database = null; };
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

export async function saveSpace(key, raw, removed = []) {
  if (!key || typeof raw !== 'string') return false;
  const db = await openDB();
  if (!db) return false;
  return new Promise(resolve => {
    let tx;
    try {
      tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      store.put(raw, key);
      for (const id of removed) store.put(true, REMOVED + id);
      tx.oncomplete = () => resolve(true);
      tx.onabort = tx.onerror = () => resolve(false);
    } catch {
      try { tx?.abort(); } catch { /* already closed */ }
      resolve(false);
    }
  });
}

export async function loadSpace(key, strict = false) {
  if (!key) return null;
  const db = await openDB();
  if (!db) {
    if (strict && typeof indexedDB !== 'undefined') throw new Error('workspace_unavailable');
    return null;
  }
  return new Promise((resolve, reject) => {
    const fail = () => strict ? reject(new Error('workspace_unavailable')) : resolve(null);
    try {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      let result = null;
      req.onsuccess = () => { result = typeof req.result === 'string' ? req.result : null; };
      req.onerror = fail;
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = fail;
    } catch {
      fail();
    }
  });
}

// Keep the cleanup journal and committed workspace in the same transaction.
// A closed tab can be recovered without enumerating unrelated media blobs.
export async function mediaJournal(acknowledge) {
  const db = await openDB();
  if (!db) return [];
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE, acknowledge ? 'readwrite' : 'readonly');
      const store = tx.objectStore(STORE);
      const req = acknowledge ? null : store.getAllKeys(IDBKeyRange.bound(REMOVED, REMOVED + '\uffff'));
      if (acknowledge) for (const key of acknowledge) store.delete(REMOVED + key);
      tx.oncomplete = () => resolve(req ? req.result.map(key => key.slice(REMOVED.length)) : []);
      tx.onabort = tx.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
}
