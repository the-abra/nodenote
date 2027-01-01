import { test, expect } from '@playwright/test';
import { isChallengeResponse } from '../src/engines/sync/sync-debugger.js';
import { encryptJson, decryptJson, b64Encode, b64Decode } from '../src/kernel/crypto.js';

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

test('E2EE encryptJson compresses large payloads and decryptJson stays backward-compatible', async () => {
  const key = await globalThis.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const data = { title: 'Big', content: 'Nodenote E2EE gzip compression test! '.repeat(120) };
  const rawJsonBytes = new TextEncoder().encode(JSON.stringify(data));

  const encGzip = await encryptJson(key, data);
  const decGzip = await decryptJson(key, encGzip);

  // Build a legacy uncompressed AES-GCM payload directly to verify backward compatibility.
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const legacyCt = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, rawJsonBytes);
  const legacyPayload = { iv: b64Encode(iv), ct: b64Encode(new Uint8Array(legacyCt)) };
  const decLegacy = await decryptJson(key, legacyPayload);

  expect(decGzip.content).toBe(data.content);
  expect(decLegacy.content).toBe(data.content);
  expect(b64Decode(encGzip.ct).byteLength).toBeLessThan(rawJsonBytes.byteLength * 0.25);
});

test('sync sends known_shared_versions and keeps cached content for unchanged shared notes', async ({ page }) => {
  let capturedBody = null;
  await page.route('**/api.php?action=sync', async route => {
    capturedBody = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        vault: { version: 2, conflict: false, payload: null },
        shared_notes: [{
          id: 'sn_alpha1',
          version: 4,
          unchanged: true,
          owner_username: 'alice',
          members: ['alice', 'bob'],
          updated_at: Date.now(),
          updated_by: 'alice',
          wrapped_key: null,
          payload: null
        }]
      })
    });
  });

  await open(page);
  const result = await page.evaluate(async () => {
    const se = window.syncEngine;
    se.client.setCustomApiUrl('https://example.infinityfreeapp.com/api.php');
    se.session = { token: 'a'.repeat(64), userId: 1, username: 'alice' };
    se.masterKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    se.privateKey = se.masterKey; // Never used when unchanged: true skips unwrap/decrypt.
    se.meta.vaultVersion = 2;
    se.meta.dirty = false;
    se.meta.sharedCache = {
      sn_alpha1: { version: 4, owner: 'alice', members: ['alice'], title: 'Cached', content: 'Keep me', updatedAt: 1, updatedBy: 'alice' }
    };
    const ok = await se.syncNow({ silent: true });
    return {
      ok,
      cachedContent: se.meta.sharedCache.sn_alpha1.content,
      members: se.meta.sharedCache.sn_alpha1.members
    };
  });
  expect(result.ok).toBe(true);
  expect(capturedBody?.known_shared_versions).toEqual({ sn_alpha1: 4 });
  expect(result.cachedContent).toBe('Keep me');
  expect(result.members).toEqual(['alice', 'bob']);
});

test('narrow desktop viewport without focused input does not falsely toggle keyboard-open', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  await open(page);
  await page.waitForTimeout(150);
  const kbOpen = await page.evaluate(() => document.body.classList.contains('keyboard-open'));
  expect(kbOpen).toBe(false);
});

test('SyncEngine restores stored session keys on reload without ReferenceError and 3-way merge modal cancels cleanly', async ({ page }) => {
  await open(page);
  // Seed a session + WebCrypto keys in IndexedDB, then reload to exercise init() -> loadSessionKeys().
  await page.evaluate(async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    await new Promise(resolve => {
      const req = indexedDB.open('NodenoteKeysDB', 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('keys')) req.result.createObjectStore('keys'); };
      req.onsuccess = () => {
        const tx = req.result.transaction('keys', 'readwrite');
        tx.objectStore('keys').put(key, 'masterKey');
        tx.objectStore('keys').put(pair.privateKey, 'privateKey');
        tx.oncomplete = () => resolve();
      };
    });
    localStorage.setItem('nodenote.sync.session', JSON.stringify({ token: 't'.repeat(64), userId: 1, username: 'alice' }));
  });
  await page.reload();
  await page.waitForFunction(() => window.syncEngine?.ready);
  const unlocked = await page.evaluate(async () => {
    await window.syncEngine.ready;
    return window.syncEngine.isUnlocked;
  });
  expect(unlocked).toBe(true);

  // Verify 3-way confirm dialog returns null on Cancel/Escape without altering local notes.
  const choicePromise = page.evaluate(() => {
    window._mergeChoice = window.syncEngine.ask('Title', 'Body', 'Merge', false, 'Cancel', 'Replace');
    return true;
  });
  await choicePromise;
  await expect(page.locator('#confirm-alternate')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window._mergeChoice)).toBeNull();
});
