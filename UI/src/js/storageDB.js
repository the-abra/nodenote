// IndexedDB Async Media Storage Engine (Unlimited Local Media Payloads)
const DB_NAME = 'MindUniverseDB';
const DB_VERSION = 1;
const STORE_NAME = 'media_payloads';

class StorageDB {
  constructor() {
    this.db = null;
    this.initPromise = this.init();
  }

  init() {
    return new Promise((resolve) => {
      if (!window.indexedDB) {
        console.warn('IndexedDB not supported, falling back to LocalStorage');
        resolve(false);
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      request.onsuccess = (e) => {
        this.db = e.target.result;
        resolve(true);
      };

      request.onerror = () => {
        console.warn('IndexedDB failed to open, falling back to LocalStorage');
        resolve(false);
      };
    });
  }

  async setItem(key, val) {
    await this.initPromise;
    if (this.db) {
      return new Promise((resolve, reject) => {
        const tx = this.db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(val, key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } else {
      try {
        localStorage.setItem(key, val);
        return true;
      } catch (err) {
        return false;
      }
    }
  }

  async getItem(key) {
    await this.initPromise;
    if (this.db) {
      return new Promise((resolve) => {
        const tx = this.db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result || localStorage.getItem(key) || null);
        req.onerror = () => resolve(localStorage.getItem(key) || null);
      });
    } else {
      return localStorage.getItem(key) || null;
    }
  }

  async removeItem(key) {
    await this.initPromise;
    if (this.db) {
      return new Promise((resolve) => {
        const tx = this.db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(key);
        req.onsuccess = () => {
          localStorage.removeItem(key);
          resolve(true);
        };
        req.onerror = () => {
          localStorage.removeItem(key);
          resolve(false);
        };
      });
    } else {
      localStorage.removeItem(key);
    }
  }
}

export const storageDB = new StorageDB();
