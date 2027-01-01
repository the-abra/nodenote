import { test, expect } from '@playwright/test';

test('ambient loop uses Opus WebM audio with 244p cover, zero video elements, yields to recording and respects manual pause', async ({ page }) => {
  const assets = [];
  page.on('request', request => {
    if (/\.(mp4|m4a|webm)$/.test(request.url())) assets.push(request.url().split('.').at(-1));
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await page.waitForFunction(() => window.nodeManager?.sceneManager.zoom);
  const track = page.locator('#ambient-audio');
  await expect(page.locator('#media-player-video')).toHaveCount(0);
  expect(assets).toEqual([]);

  await page.click('[data-id=atlas]');
  await expect.poll(() => track.evaluate(el => el.currentTime)).toBeGreaterThan(.1);
  expect(await track.evaluate(el => el.loop)).toBe(true);
  expect(assets).toContain('webm');
  expect(assets).not.toContain('mp4');
  expect(assets).not.toContain('m4a');

  await page.click('#btn-voice-record');
  await expect(track).toHaveJSProperty('paused', true);
  await page.click('#voice-btn-close');
  await expect(track).toHaveJSProperty('paused', false);

  await page.click('#btn-close-modal');
  await page.click('.track[data-panel=media-panel]');
  const cover = page.locator('#media-player-cover');
  await expect(cover).toBeVisible();
  await expect.poll(() => cover.evaluate(img => img.naturalHeight)).toBe(244);

  // Clicking the cover toggles pause/play cleanly.
  await cover.click();
  await expect(track).toHaveJSProperty('paused', true);
  await cover.click();
  await expect(track).toHaveJSProperty('paused', false);

  // Manual pause stays paused even after opening/closing voice recorder.
  await page.click('#media-player-wrapper .play-button');
  await expect(track).toHaveJSProperty('paused', true);
  await page.click('[data-id=atlas]');
  await page.click('#btn-voice-record');
  await page.click('#voice-btn-close');
  await expect(track).toHaveJSProperty('paused', true);
  expect(await page.pageErrors()).toEqual([]);
});

test('data saver keeps the ambient stream opt-in', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
  await page.goto('./');
  await page.click('.menu-btn');
  await page.keyboard.press('Escape');
  await page.click('[data-id=atlas]');
  await expect(page.locator('#ambient-audio')).not.toHaveAttribute('src', /.+/);
});

test('ambient audio and cover persist offline in SW media cache with Range support', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await page.waitForFunction(() => window.nodeManager?.sceneManager.zoom);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);

  await page.click('[data-id=atlas]');
  const track = page.locator('#ambient-audio');
  await expect.poll(() => track.evaluate(el => el.currentTime)).toBeGreaterThan(.1);
  await page.click('#btn-close-modal');
  await page.click('.track[data-panel=media-panel]');
  const cover = page.locator('#media-player-cover');
  await expect.poll(() => cover.evaluate(img => img.naturalHeight)).toBe(244);

  // Confirm both assets landed in the persistent media cache before going offline.
  await page.waitForFunction(async () => {
    const names = await caches.keys();
    const mediaName = names.find(n => n.endsWith(':media-v1'));
    if (!mediaName) return false;
    const cache = await caches.open(mediaName);
    const keys = (await cache.keys()).map(r => r.url);
    return keys.some(u => u.endsWith('/ambient.webm')) && keys.some(u => u.endsWith('/ambient-cover.webp'));
  });

  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.nodeManager?.sceneManager.zoom);
  await page.click('[data-id=atlas]');
  await expect.poll(() => page.locator('#ambient-audio').evaluate(el => el.currentTime)).toBeGreaterThan(.1);
  await page.click('#btn-close-modal');
  await page.click('.track[data-panel=media-panel]');
  await expect.poll(() => page.locator('#media-player-cover').evaluate(img => img.naturalHeight)).toBe(244);
  expect(await page.pageErrors()).toEqual([]);
});
