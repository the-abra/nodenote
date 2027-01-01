import { test, expect } from '@playwright/test';
import { expectObjectMedia } from './media-helpers.js';
import { readFile } from 'node:fs/promises';
import { parseGraph } from '../src/kernel/graph-schema.js';

const key = '3d_mind_universe_markdown_state';
const sample = 'nodenote.example.v1';
const open = async page => {
  await page.goto('./');
  await page.waitForFunction(() => window.nodeManager?.sceneManager.zoom);
};
const stored = (page, k = key) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
const editor = '#markdown-modal';
const text = '#markdown-textarea';
const close = '#btn-close-modal';

test.use({ locale: 'tr-TR' });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});
test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

test('import validation handles older IDs and rejects broken connections', () => {
  const parse = data => parseGraph(JSON.stringify(data));
  expect(parse({ nodes: [{ id: 0 }], connections: null })).toMatchObject({ nodes: [{ id: '0' }], connections: [] });
  expect(() => parse({ nodes: [{ id: 1 }, { id: '1' }] })).toThrow();
  expect(() => parse({ nodes: [{ id: 1 }], connections: [{ fromId: 1, toId: 2 }] })).toThrow();
  expect(() => parse({ nodes: [{ position: { x: 0, y: 'y', z: 0 } }] })).toThrow();
});

test('browser default language and TR/EN switcher update the UI dynamically', async ({ browser }) => {
  const enContext = await browser.newContext({ locale: 'en-US' });
  const enPage = await enContext.newPage();
  await enPage.emulateMedia({ reducedMotion: 'reduce' });
  await open(enPage);
  await expect(enPage.locator('html')).toHaveAttribute('lang', 'en');
  await expect(enPage.locator('#space-name')).toHaveText('Mind Atlas');
  await enPage.click('.menu-btn');
  await enPage.click('button[data-lang="tr"]');
  await expect(enPage.locator('html')).toHaveAttribute('lang', 'tr');
  await expect(enPage.locator('#space-name')).toHaveText('Zihin Atlası');
  await enContext.close();
});

test('personal and example notes remain separate across edits, shortcuts and reloads', async ({ page }) => {
  await open(page);
  await expect(page.locator('#space-name')).toHaveText('Zihin Atlası');
  expect(await stored(page)).toBeNull();
  await page.click('.universe-name');
  await page.click('[data-space=personal]');
  await expect(page.locator('#empty-universe')).toBeVisible();
  await page.keyboard.press('n');
  await expect(page.locator(editor)).toHaveAttribute('data-mode', 'edit');
  await page.fill('#modal-node-title', 'İlk Fikir');
  await page.fill(text, 'İstanbul sokakları #şehir');
  await page.keyboard.press('Control+s');
  await expect(page.locator(editor)).toHaveAttribute('data-mode', 'preview');
  await page.click('#btn-bookmark-node');
  await page.click(close);
  const data = await stored(page);
  expect(data.nodes).toHaveLength(1);
  expect(data.nodes[0]).toMatchObject({ title: 'İlk Fikir', isBookmarked: true, color: 'default' });
  await page.click('.universe-name');
  await page.click('[data-space=sample]');
  await page.click('.node-wrapper[data-id=atlas]', { button: 'right' });
  await expect(page.locator('#context-colors button')).toHaveCount(5);
  await page.click('#context-colors [data-color=purple]');
  expect((await stored(page, sample)).nodes[0].color).toBe('purple');
  await page.click('.universe-name');
  await page.click('[data-space=personal]');
  await page.reload();
  await expect(page.locator('#space-name')).toHaveText('Evrenim');
  await page.keyboard.press('Control+k');
  await page.fill('#universe-search-input', 'ilk fikir');
  await page.keyboard.press('Enter');
  await expect(page.locator(editor)).toHaveAttribute('data-mode', 'preview');
  await expect(page.locator('#markdown-preview-output')).toContainText('İstanbul sokakları');
  await page.click(close);
  expect(await stored(page)).toEqual(data);
});

test('inline preview defaults on open, double-click edits, and blur auto-saves back to preview', async ({ page }) => {
  await open(page);
  await page.click('[data-id=atlas]');
  // Opens directly in preview mode with wiki links, tags and tasks active immediately.
  await expect(page.locator(editor)).toHaveAttribute('data-mode', 'preview');
  await page.click('#markdown-preview-output [data-wiki="Ses Arşivi"]');
  await expect(page.locator('#modal-node-title')).toHaveValue('Ses Arşivi');
  await expect(page.locator(editor)).toHaveAttribute('data-mode', 'preview');
  await page.click('#markdown-preview-output [data-tag="#şehir"]');
  await expect(page.locator('#tag-filter-hud')).toBeVisible();
  await page.click('#tag-filter-hud');
  await page.click('[data-id=books]', { button: 'right' });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator(editor)).toHaveAttribute('data-mode', 'preview');
  await page.locator('#markdown-preview-output .task input').nth(1).check();
  const data = await stored(page, sample);
  expect(data.nodes.find(n => n.id === 'books').content).toContain('- [x] Mekânın Poetikası');

  // Double-click switches to inline edit; blurring editor flushes and returns to preview.
  await page.dblclick('#note-preview-view .preview-hint');
  await expect(page.locator(editor)).toHaveAttribute('data-mode', 'edit');
  await page.fill(text, (await page.inputValue(text)) + '\n\nYeni eklenen satır');
  await page.click('#auto-save-badge'); // unfocus textarea inside modal
  await expect(page.locator(editor)).toHaveAttribute('data-mode', 'preview');
  await expect(page.locator('#markdown-preview-output')).toContainText('Yeni eklenen satır');
  expect((await stored(page, sample)).nodes.find(n => n.id === 'books').content).toContain('Yeni eklenen satır');
  await page.click(close);

  await page.keyboard.press('Control+k');
  await page.fill('#universe-search-input', 'ruya gunlugu');
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal-node-title')).toHaveValue('Rüya Günlüğü');
});

test('right-click opens sketch modal, auto-saves on unfocus, ignores blank, survives backup/restore', async ({ page }) => {
  await open(page);
  await page.click('[data-id=atlas]');
  await expect(page.locator(editor)).toHaveAttribute('data-mode', 'preview');

  // Opening sketch modal without drawing and closing leaves note unchanged.
  await page.click('#note-preview-view .preview-hint', { button: 'right' });
  await expect(page.locator('#sketch-modal')).toBeVisible();
  await page.click('#sketch-btn-save');
  await expect(page.locator('#sketch-modal')).toBeHidden();
  await expect(page.locator(text)).not.toHaveValue(/localmedia:media_sketch_/);

  // Drawing and clicking the backdrop (unfocus) auto-commits sketch into preview.
  await page.click('#note-preview-view .preview-hint', { button: 'right' });
  await expect(page.locator('#sketch-modal')).toBeVisible();
  const canvas = await page.locator('#sketch-canvas').boundingBox();
  await page.mouse.move(canvas.x + 40, canvas.y + 40);
  await page.mouse.down();
  await page.mouse.move(canvas.x + 180, canvas.y + 120, { steps: 5 });
  await page.mouse.up();
  await page.mouse.click(10, 10); // click dialog backdrop
  await expect(page.locator('#sketch-modal')).toBeHidden();
  await expect(page.locator(editor)).toHaveAttribute('data-mode', 'preview');
  await expectObjectMedia(page.locator('#markdown-preview-output img'), /^image\/png/);
  await page.click(close);

  await page.click('.menu-btn');
  await page.click('[data-panel=export-panel]');
  const downloading = page.waitForEvent('download');
  await page.click('#btn-export-quick');
  const file = await downloading;
  const backup = await readFile(await file.path());
  const saved = JSON.parse(backup.toString());
  expect(Object.values(saved.media)[0]).toMatch(/^data:image\/png/);
  const upload = buffer => page.setInputFiles('#json-file-input', { name: 'notes.json', mimeType: 'application/json', buffer });
  await upload(Buffer.from('{"nodes":[{"id":"x"},{"id":"x"}]}'));
  await expect(page.locator('#toast-container')).toContainText('İçe aktarılamadı');
  await expect(page.locator('#header-node-count')).toHaveText('9');
  await upload(backup);
  await page.click('#confirm-button');
  await expect(page.locator('#toast-container')).toContainText('Evren içe aktarıldı');
  await page.reload();
  await page.click('[data-id=atlas]');
  const drawing = page.locator('#markdown-preview-output img');
  await expectObjectMedia(drawing, /^image\/png/);
  await drawing.click();
  await expect(page.locator('#image-lightbox-overlay')).toBeVisible();
});

test('the app shell, Milky Way sky and deferred Markdown preview open offline below a path prefix', async ({ page, context }) => {
  await open(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const worker = new URL(await page.evaluate(() => navigator.serviceWorker.controller.scriptURL));
  expect(worker.pathname).toBe('/nodenote/sw.js');
  const compact = await page.evaluate(() => nodeManager.sceneManager.lite);
  expect(worker.search).toBe(compact ? '?sky=2k' : '');
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#header-node-count')).toHaveText('9');
  await page.waitForFunction(() => !!window.nodeManager.sceneManager.sky.maps.milky?.image?.naturalWidth);
  await page.click('[data-id=atlas]');
  await expect(page.locator('#markdown-preview-output .wiki')).toHaveCount(3);
});
