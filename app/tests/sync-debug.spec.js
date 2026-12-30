import { test, expect } from '@playwright/test';
import { isChallengeResponse } from '../src/engines/sync/sync-debugger.js';

const open = async page => {
  await page.goto('./');
  await page.waitForFunction(() => window.syncEngine && window.nodeManager?.sceneManager.zoom);
};

test.use({ locale: 'tr-TR' });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});
test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

test('challenge detector distinguishes InfinityFree HTML checks from JSON', () => {
  expect(isChallengeResponse('application/json', '{"ok":true}')).toBe(false);
  expect(isChallengeResponse('text/html', '<html><script src="/aes.js"></script><script>document.cookie="__test=abc"</script></html>')).toBe(true);
  expect(isChallengeResponse('text/html; charset=utf-8', '<!doctype html><html><body>Please enable cookies to continue</body></html>')).toBe(true);
  expect(isChallengeResponse('text/plain', '{"ok":false,"error":"invalid_credentials"}')).toBe(false);
});

test('debugger detects __test HTML challenge, shows refresh banner, sanitizes logs and recovers on healthy test', async ({ page }) => {
  let mode = 'challenge';
  await page.route('**/api.php?action=health', async route => {
    if (mode === 'challenge') {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html><script src="/aes.js"></script><body>__test cookie check</body></html>'
      });
    } else {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, service: 'nodenote-sync' })
      });
    }
  });

  await open(page);
  await page.click('#btn-account');
  await expect(page.locator('#auth-modal')).toBeVisible();
  await page.fill('#auth-api-url', 'https://example.infinityfreeapp.com/api.php');
  await page.click('#sync-debugger-panel summary');
  await expect(page.locator('#debug-snapshot')).toBeVisible();

  // Trigger HTML cookie challenge -> non-blocking banner appears, event logged safely.
  await page.click('#btn-debug-health');
  await expect(page.locator('#auth-error')).toContainText('HTML');
  await expect(page.locator('#debug-logs')).toContainText('session_challenge');
  await expect(page.locator('#debug-snapshot')).toContainText('1');

  // Verify stored logs never contain sensitive keys.
  const rawLogs = await page.evaluate(() => localStorage.getItem('nodenote.sync.logs') || '');
  expect(rawLogs).not.toMatch(/token|password|secret/i);

  // Switch mock to healthy JSON and verify recovery + latency display.
  mode = 'ok';
  await page.click('#btn-debug-health');
  await expect(page.locator('#toast-container')).toContainText('Bağlantı sağlıklı');
  await expect(page.locator('#debug-logs')).toContainText('http_ok');

  // Dismiss modal and verify the one-tap refresh banner is visible on top of app.
  await page.click('#auth-modal [data-dismiss]');
  await expect(page.locator('#session-banner')).toBeVisible();
  await page.click('#btn-session-dismiss');
  await expect(page.locator('#session-banner')).toBeHidden();

  // Clear logs works cleanly.
  await page.click('#btn-account');
  await page.click('#btn-debug-clear');
  await expect(page.locator('#debug-logs')).toContainText('Henüz kayıtlı olay yok');
});

test('phone viewport displays diagnostics panel cleanly without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.click('#btn-account');
  await page.click('#sync-debugger-panel summary');
  await expect(page.locator('#btn-debug-health')).toBeVisible();
  const overflow = await page.evaluate(() => {
    const dlg = document.getElementById('auth-modal');
    return dlg.scrollWidth > dlg.clientWidth + 1;
  });
  expect(overflow).toBe(false);
});
