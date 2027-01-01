import { test, expect } from '@playwright/test';
import { inspectMedia } from './media-helpers.js';

const keys = ['media_img_test', 'media_sketch_test', 'media_audio_test'];

async function prepare(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await page.evaluate(async keys => {
    const engine = window.syncEngine;
    await engine.ready;
    const w = engine.workspace;
    w.open('personal');
    await w.loading;
    engine.session = { token: 'test', username: 'test', userId: 7 };
    engine.masterKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    engine.privateKey = engine.masterKey; // private-vault tests never unwrap a shared key
    engine.client.setCustomApiUrl('./mock.php');
    for (const key of keys) {
      const data = key.includes('audio') ? 'data:audio/webm;base64,' + btoa('test bytes') :
        document.createElement('canvas').toDataURL('image/png');
      localStorage.setItem(key, data);
    }
    const content = keys.map(key => '![secret-filename](localmedia:' + key + ')').join('\n');
    window.nodeManager.createNode({ id: 'first', title: 'secret-note', content });
    window.nodeManager.createNode({ id: 'second', content: '![copy](media://' + keys[0] + ')' });
    await w.saved;
  }, keys);
}

// A local test endpoint records exactly what crossed the network. It stores
// opaque chunks and echoes the last encrypted vault to a fresh client.
async function endpoint(page) {
  const requests = [], files = new Map();
  let version = 0, payload = null;
  await page.route('**/mock.php?action=sync', async route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    const { vault, known_media } = body;
    if (vault.payload) {
      version++;
      payload = vault.payload;
      for (const id of files.keys()) if (!vault.media.keep.includes(id)) files.delete(id);
      for (const part of vault.media.put) files.set(part.id, part);
    }
    const chunks = [...files.values()].filter(part => known_media[part.id] !== -1);
    const state = Object.fromEntries([...files.keys()].map(key => [key, [1, 1]]));
    await route.fulfill({ json: {
      ok: true, vault: { version, payload: !vault.payload && vault.base_version < version ? payload : null },
      shared_notes: [], applied_shared: [], media: { state, chunks }
    } });
  });
  return { requests, files };
}

const sync = page => page.evaluate(() => window.syncEngine.syncNow());
const edit = (page, id, content) => page.evaluate(({ id, content }) => {
  window.nodeManager.updateNodeProperties(id, { content });
}, { id, content });

test('encrypted attachments transfer once, restore and follow the last reference on reconnect', async ({ page, context }) => {
  const { requests, files } = await endpoint(page);
  await prepare(page);
  expect(await sync(page)).toBe(true);
  expect(files.size).toBe(3);
  expect(requests).toHaveLength(1);
  expect(requests[0].vault.media.put).toHaveLength(3);
  expect(JSON.stringify(requests[0])).not.toMatch(/media_(audio|img|sketch)|localmedia:|secret-|data:|test bytes/);
  await page.evaluate(() => window.nodeManager.updateNodeProperties('first', { title: 'rename' }));
  expect(await sync(page)).toBe(true);
  expect(requests[1].vault.media.put).toEqual([]);
  expect(requests[1].vault.media.keep).toHaveLength(3);

  await page.evaluate(async () => {
    const e = window.syncEngine;
    await e.workspace.replacePersonal({ nodes: [] });
    await e.workspace.store.clean();
    e.meta.vaultVersion = 0;
    e.meta.media = {};
  });
  for (const key of keys) await expect.poll(() => inspectMedia(page, key)).toEqual({ idb: false, local: false });
  expect(await sync(page)).toBe(true);
  for (const key of keys) expect(await inspectMedia(page, key)).toEqual({ idb: true, local: false });
  expect(await page.evaluate(() => window.nodeManager.nodes.get('first').title)).toBe('rename');

  await edit(page, 'first', 'new text');
  expect(await sync(page)).toBe(true);
  expect(files.size).toBe(1);
  expect(requests[3].vault.media.put).toEqual([]);
  await context.setOffline(true);
  await edit(page, 'second', '');
  await expect.poll(() => inspectMedia(page, keys[0])).toEqual({ idb: false, local: false });
  expect(await sync(page)).toBe(false);
  expect(files.size).toBe(1);
  await context.setOffline(false);
  await page.waitForFunction(() => !window.syncEngine.meta.dirty && !window.syncEngine.syncing);
  expect(files.size).toBe(0);
  expect(requests).toHaveLength(5);
  expect(requests[4].vault.media).toEqual({ keep: [], put: [] });
  expect(await page.pageErrors()).toEqual([]);
});

test('a late acknowledgement does not clear a newer edit, and a legacy server cannot claim a complete sync', async ({ page }) => {
  await prepare(page);
  const firstRequest = page.waitForRequest('**/mock.php?action=sync');
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  await page.route('**/mock.php?action=sync', async route => {
    await barrier;
    await route.fulfill({ json: { ok: true, vault: { version: 1 }, shared_notes: [] } });
  });
  const syncing = sync(page);
  await firstRequest;
  await edit(page, 'first', 'new edit');
  release();
  expect(await syncing).toBe(false);
  expect(await page.evaluate(() => window.syncEngine.meta.dirty)).toBe(true);
  expect(await sync(page)).toBe(false);
  const result = await page.evaluate(() => ({
    dirty: window.syncEngine.meta.dirty, error: window.syncEngine.lastError,
    text: window.nodeManager.nodes.get('first').content
  }));
  expect(result.dirty).toBe(true);
  expect(result.error).toMatch(/attachments|ekleri/i);
  expect(result.text).toBe('new edit');
});
