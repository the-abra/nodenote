import { test, expect } from '@playwright/test';
import { inspectMedia } from './media-helpers.js';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await page.waitForFunction(() => window.nodeManager?.sceneManager.zoom);
  await page.click('[data-id=atlas]');
});

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

const removed = { idb: false, local: false };
const stored = { idb: true, local: false };
const area = '#markdown-textarea';

async function upload(page) {
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1]);
  await page.setInputFiles('#media-file-input', {
    name: 'Photo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')
  });
  await expect(page.locator('#markdown-preview-output img')).toHaveCount(1);
  const key = (await page.inputValue(area)).match(/media_img_[\w-]+/)[0];
  expect(await inspectMedia(page, key)).toEqual(stored);
  return key;
}

test('the last content reference owns the file across both workspaces and legacy syntax', async ({ page }) => {
  const photo = await upload(page);
  await page.click('#note-preview-view .preview-hint', { button: 'right' });
  const canvas = await page.locator('#sketch-canvas').boundingBox();
  await page.mouse.move(canvas.x + 60, canvas.y + 80);
  await page.mouse.down();
  await page.mouse.move(canvas.x + 200, canvas.y + 150, { steps: 6 });
  await page.mouse.up();
  await page.click('#sketch-btn-save');
  await expect(page.locator('#markdown-preview-output img')).toHaveCount(2);
  const sketch = (await page.inputValue(area)).match(/media_sketch_[\w-]+/)[0];
  expect(await inspectMedia(page, sketch)).toEqual(stored);
  await page.click('#btn-close-modal');
  await page.evaluate(async ({ photo, sketch }) => {
    const w = window.syncEngine.workspace;
    const n = window.nodeManager;
    n.createNode({ id: 'other', content: '![copy](media://' + photo + ')' });
    w.open('personal');
    await w.loading;
    n.createNode({ id: 'another', content: '![copy](localmedia:' + sketch + ')' });
    await w.saved;
    w.open('sample');
    await w.loading;
    n.updateNodeProperties('atlas', { content: 'Retain ordinary text.' });
    await w.saved;
    await w.store.clean();
  }, { photo, sketch });
  expect(await inspectMedia(page, photo)).toEqual(stored);
  expect(await inspectMedia(page, sketch)).toEqual(stored);
  await page.evaluate(() => window.nodeManager.deleteNode('other'));
  await expect.poll(() => inspectMedia(page, photo)).toEqual(removed);
  expect(await inspectMedia(page, sketch)).toEqual(stored);
  await page.evaluate(async () => {
    const w = window.syncEngine.workspace;
    w.open('personal');
    await w.loading;
    window.nodeManager.updateNodeProperties('another', { content: '' });
  });
  await expect.poll(() => inspectMedia(page, sketch)).toEqual(removed);
});

test('undo before debounce and a failed save preserve the original attachment', async ({ page }) => {
  const key = await upload(page);
  await page.click('#btn-toggle-edit');
  await page.evaluate(async () => {
    const field = document.querySelector('#markdown-textarea');
    const original = field.value;
    for (const value of ['temporary', original]) {
      field.value = value;
      field.dispatchEvent(new Event('input'));
    }
  });
  await page.waitForFunction(() => !window.syncEngine.workspace.pending);
  expect(await inspectMedia(page, key)).toEqual(stored);
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    const put = IDBObjectStore.prototype.put;
    const quota = () => { throw new DOMException('quota', 'QuotaExceededError'); };
    Storage.prototype.setItem = function (key, value) {
      return key === 'nodenote.example.v1' ? quota() : set.call(this, key, value);
    };
    IDBObjectStore.prototype.put = function (...args) {
      return this.name === 'spaces' ? quota() : put.apply(this, args);
    };
    window.retry = () => {
      Storage.prototype.setItem = set;
      IDBObjectStore.prototype.put = put;
      window.syncEngine.workspace.flush();
    };
  });
  await page.fill(area, 'new text');
  await expect(page.locator('.storage-warning')).toBeVisible();
  expect(await inspectMedia(page, key)).toEqual(stored);
  await page.evaluate(() => window.retry());
  await expect(page.locator('.storage-warning')).toBeHidden();
  await expect.poll(() => inspectMedia(page, key)).toEqual(removed);
});

test('a committed IDB-only deletion survives reload and replays interrupted cleanup', async ({ page }) => {
  const key = await upload(page);
  await page.evaluate(async key => {
    const w = window.syncEngine.workspace;
    await w.saved;
    localStorage.setItem(key, document.createElement('canvas').toDataURL());
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'nodenote.example.v1') throw new DOMException('quota', 'QuotaExceededError');
      return set.call(this, key, value);
    };
    w.store.clean = async () => {}; // tab closed between the graph transaction and cleanup
    window.nodeManager.updateNodeProperties('atlas', { content: 'saved to IDB' });
    await w.saved;
    localStorage.removeItem('nodenote.media.removed'); // only the IDB journal survived
  }, key);
  expect(await inspectMedia(page, key)).toEqual({ idb: true, local: true });
  await page.reload();
  await page.waitForFunction(() => window.nodeManager?.nodes.get('atlas')?.content === 'saved to IDB');
  await expect.poll(() => inspectMedia(page, key)).toEqual(removed);
});
