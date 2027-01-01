import { expect } from '@playwright/test';

export async function expectObjectMedia(locator, mime) {
  await expect(locator).toHaveAttribute('src', /^blob:/);
  const info = await locator.evaluate(async el => {
    const blob = await (await fetch(el.src)).blob();
    return { type: blob.type, size: blob.size };
  });
  expect(info.type).toMatch(mime);
  expect(info.size).toBeGreaterThan(0);
}

export async function inspectMedia(page, key) {
  return page.evaluate(key => new Promise((resolve, reject) => {
    const open = indexedDB.open('MindUniverseDB', 1);
    open.onsuccess = () => {
      const db = open.result;
      const get = db.transaction('media_payloads').objectStore('media_payloads').get(key);
      get.onsuccess = () => {
        db.close();
        resolve({ idb: Boolean(get.result), local: localStorage.getItem(key) !== null });
      };
      get.onerror = () => reject(get.error);
    };
    open.onerror = () => reject(open.error);
  }), key);
}

