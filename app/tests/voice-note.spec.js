import { test, expect } from '@playwright/test';
import { expectObjectMedia, inspectMedia } from './media-helpers.js';
import { readFile } from 'node:fs/promises';
import { downsampleMono, encodeMonoWav, formatBytes } from '../src/engines/audio/wav-encoder.js';

const open = async page => {
  await page.goto('./');
  await page.waitForFunction(() => window.nodeManager?.sceneManager.zoom);
};

test.use({ locale: 'tr-TR' });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});
test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

test('encodeMonoWav writes valid mono 16-bit PCM WAV and downsamples 96 kHz to 24 kHz', async () => {
  // 0.1s sine wave at 96 kHz -> should downsample to 2400 samples at 24 kHz.
  const srcRate = 96000;
  const n = 9600;
  const pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) pcm[i] = Math.sin((2 * Math.PI * 440 * i) / srcRate) * 0.5;

  const ds = downsampleMono([pcm], srcRate, 24000);
  expect(ds.sampleRate).toBe(24000);
  expect(ds.samples.length).toBe(2400);

  const blob = encodeMonoWav([pcm], srcRate, 24000);
  expect(blob.type).toBe('audio/wav');
  const buf = new DataView(await blob.arrayBuffer());
  const ascii = (o, len) => String.fromCharCode(...new Uint8Array(buf.buffer, o, len));
  expect(ascii(0, 4)).toBe('RIFF');
  expect(ascii(8, 4)).toBe('WAVE');
  expect(buf.getUint16(20, true)).toBe(1); // PCM
  expect(buf.getUint16(22, true)).toBe(1); // Mono
  expect(buf.getUint32(24, true)).toBe(24000); // Sample rate
  expect(buf.getUint16(34, true)).toBe(16); // Bits per sample
  expect(buf.getUint32(40, true)).toBe(2400 * 2); // Data bytes
  expect(formatBytes(1536)).toBe('1.5 KB');
});

async function fakeMicrophone(page) {
  await page.addInitScript(() => {
    const FakeMediaDevices = {
      async getUserMedia() {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        osc.frequency.value = 440;
        const gain = ctx.createGain();
        gain.gain.value = 0.2;
        const dest = ctx.createMediaStreamDestination();
        osc.connect(gain);
        gain.connect(dest);
        osc.start();
        const stream = dest.stream;
        const origStop = stream.getTracks()[0].stop.bind(stream.getTracks()[0]);
        stream.getTracks()[0].stop = () => {
          try { osc.stop(); ctx.close(); } catch {}
          origStop();
        };
        return stream;
      }
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: FakeMediaDevices, configurable: true });
  });
}

test('dual HQ+Opus voice recording inserts audio player, survives reload and JSON backup', async ({ page }) => {
  await fakeMicrophone(page);

  await open(page);
  await page.click('[data-id=atlas]');
  await expect(page.locator('#markdown-modal')).toHaveAttribute('data-mode', 'preview');

  await page.click('#btn-voice-record');
  await expect(page.locator('#voice-modal')).toBeVisible();
  await page.click('[data-voice-preset="dual"]');
  await page.click('#voice-btn-toggle');
  await page.waitForTimeout(700);
  await page.click('#voice-btn-toggle');

  await expect(page.locator('#voice-review')).toBeVisible();
  await expect(page.locator('#voice-btn-download-raw')).toBeVisible();
  await expect(page.locator('#voice-size-summary')).toContainText('Opus:');
  await expect(page.locator('#voice-size-summary')).toContainText('WAV:');

  await page.click('#voice-btn-insert-opus');
  await expect(page.locator('#voice-modal')).toBeHidden();
  await expect(page.locator('#markdown-modal')).toHaveAttribute('data-mode', 'preview');

  const card = page.locator('#markdown-preview-output .md-audio-card');
  await expect(card).toBeVisible();
  await expectObjectMedia(card.locator('audio'), /^audio\//);

  // Interacting with audio card must not switch to edit mode.
  await card.dblclick();
  await expect(page.locator('#markdown-modal')).toHaveAttribute('data-mode', 'preview');

  // Verify JSON backup includes audio media and survives restore + reload.
  await page.click('#btn-close-modal');
  await page.click('.menu-btn');
  await page.click('[data-panel=export-panel]');
  const dlPromise = page.waitForEvent('download');
  await page.click('#btn-export-quick');
  const dl = await dlPromise;
  const backup = await readFile(await dl.path());
  const parsed = JSON.parse(backup.toString());
  expect(Object.keys(parsed.media).some(k => k.startsWith('media_audio_'))).toBe(true);

  await page.reload();
  await page.click('[data-id=atlas]');
  await expectObjectMedia(page.locator('#markdown-preview-output .md-audio-card audio'), /^audio\//);

  // Verify zero horizontal overflow on mobile viewport.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#btn-voice-record');
  await expect(page.locator('#voice-modal')).toBeVisible();
  const overflow = await page.evaluate(() => {
    const dlg = document.getElementById('voice-modal');
    return dlg.scrollWidth > dlg.clientWidth + 1;
  });
  expect(overflow).toBe(false);
});
test('compact audio is reset, seekable, released on edit and deleted on autosave', async ({ page }) => {
  await fakeMicrophone(page);
  await open(page);
  await page.click('[data-id=atlas]');
  await page.click('#btn-voice-record');
  const preset = page.locator('[data-voice-preset="opus12"]');
  await expect(preset).toHaveAttribute('aria-pressed', 'true');
  await page.click('[data-voice-preset="dual"]');
  await page.keyboard.press('Escape');
  await page.click('#btn-voice-record');
  await expect(preset).toHaveAttribute('aria-pressed', 'true');
  await page.click('#voice-btn-toggle');
  await expect(page.locator('#voice-btn-toggle')).toHaveAttribute('data-recording', 'true');
  await page.waitForTimeout(2300);
  await page.click('#voice-btn-toggle');
  await expect(page.locator('#voice-review')).toBeVisible();
  await expect(page.locator('#voice-btn-insert-raw')).toBeHidden();
  await page.click('#voice-btn-insert-opus');
  const card = page.locator('.md-audio-card');
  await expectObjectMedia(card.locator('audio'), /^audio\/(webm|ogg|mp4)/);
  const key = await card.getAttribute('data-audio-key');
  const src = await card.locator('audio').getAttribute('src');
  expect((await inspectMedia(page, key)).idb).toBe(true);
  await card.scrollIntoViewIfNeeded();
  await expect(card.locator('input')).toBeEnabled();
  await expect(card.locator('.total')).toHaveText(/00:0[12]/);
  await card.locator('.note-play').click();
  await expect.poll(() => card.locator('audio').evaluate(audio => audio.currentTime)).toBeGreaterThan(.1);
  await card.locator('.note-play').click();
  await card.locator('.note-rate').click();
  expect(await card.locator('audio').evaluate(audio => audio.playbackRate)).toBe(1.25);
  await card.locator('input').press('End');
  await expect.poll(() => card.locator('audio').evaluate(audio => audio.currentTime)).toBeGreaterThan(1.5);
  await card.locator('.note-rewind').click();
  await expect.poll(() => card.locator('audio').evaluate(audio => audio.currentTime)).toBeLessThan(.1);
  await page.click('#btn-toggle-edit');
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(url => fetch(url).then(() => true, () => false), src)).toBe(false);
  await page.fill('#markdown-textarea', 'Metin duruyor.');
  await expect.poll(() => inspectMedia(page, key)).toEqual({ idb: false, local: false });
  await expect(page.locator('#markdown-modal')).toHaveAttribute('data-mode', 'edit');
  await page.reload();
  await page.click('[data-id=atlas]');
  await expect(page.locator('#markdown-preview-output')).toHaveText('Metin duruyor.');
  await expect(card).toHaveCount(0);
});

test('permission resolving after closing the recorder immediately releases the stream', async ({ page }) => {
  await page.addInitScript(() => {
    window.trackStopped = false;
    Object.defineProperty(navigator, 'mediaDevices', { value: {
      getUserMedia: () => new Promise(resolve => {
        window.grant = () => resolve({ getTracks: () => [{ stop: () => { window.trackStopped = true; } }] });
      })
    } });
  });
  await open(page);
  await page.click('[data-id=atlas]');
  await page.click('#btn-voice-record');
  await page.click('#voice-btn-toggle');
  await expect(page.locator('#voice-btn-toggle')).toBeDisabled();
  await page.click('#voice-btn-close');
  await page.evaluate(() => window.grant());
  await expect.poll(() => page.evaluate(() => window.trackStopped)).toBe(true);
  await expect(page.locator('.md-audio-card')).toHaveCount(0);
});

test('WebCodecs records playable mono Ogg Opus when MediaRecorder has no Opus support', async ({ page }) => {
  await fakeMicrophone(page);
  await page.addInitScript(() => Object.defineProperty(window, 'MediaRecorder', { value: undefined }));
  await open(page);
  test.skip(!await page.evaluate(() => Boolean(window.AudioEncoder && window.AudioWorkletNode)), 'WebCodecs unavailable');
  await page.click('[data-id=atlas]');
  await page.click('#btn-voice-record');
  await page.click('#voice-btn-toggle');
  await expect(page.locator('#voice-btn-toggle')).toHaveAttribute('data-recording', 'true');
  await page.waitForTimeout(1350);
  await page.click('#voice-btn-toggle');
  await page.click('#voice-btn-insert-opus');
  const card = page.locator('.md-audio-card');
  await expectObjectMedia(card.locator('audio'), /^audio\/ogg/);
  const info = await card.locator('audio').evaluate(async audio => {
    const bytes = new Uint8Array(await (await fetch(audio.src)).arrayBuffer());
    return { signature: new TextDecoder().decode(bytes.subarray(28, 36)), channels: bytes[37], size: bytes.length };
  });
  expect(info.signature).toBe('OpusHead');
  expect(info.channels).toBe(1);
  expect(info.size).toBeLessThan(10000);
  await card.locator('.note-play').click();
  await expect.poll(() => card.locator('audio').evaluate(audio => audio.currentTime)).toBeGreaterThan(.1);
});
