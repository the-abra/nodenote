// Pure PCM/WAV helpers and Opus preset selection (zero dependencies).
export const VOICE_PRESETS = [
  { id: 'opus12', bps: 12000, mode: 'opus' },
  { id: 'opus32', bps: 32000, mode: 'opus', label: '32k' },
  { id: 'opus40', bps: 40000, mode: 'opus', label: '40k' },
  { id: 'opus48', bps: 48000, mode: 'opus', label: '48k' },
  { id: 'dual', bps: 40000, mode: 'dual', label: 'HQ+Opus' }
];

const MIME_CANDIDATES = [
  'audio/ogg;codecs=opus',
  'audio/webm;codecs=opus',
  'audio/mp4;codecs=opus',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4'
];

export function pickOpusMime() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  for (const mime of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch { /* ignore */ }
  }
  return '';
}

export function codecName(mime) {
  if (/opus/i.test(mime)) return 'Opus';
  if (/mp4a|aac/i.test(mime)) return 'AAC';
  return mime ? audioExtension(mime).toUpperCase() : '';
}

export function downsampleMono(chunks, srcRate, targetRate = 24000) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const merged = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  const safeSrc = Number(srcRate) || targetRate;
  const outRate = safeSrc > targetRate ? targetRate : safeSrc;
  if (outRate >= safeSrc || total === 0) return { samples: merged, sampleRate: safeSrc };
  const ratio = safeSrc / outRate;
  const outLen = Math.max(1, Math.round(total / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = merged[idx] ?? 0;
    const b = merged[Math.min(total - 1, idx + 1)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return { samples: out, sampleRate: outRate };
}

function writeAscii(view, offset, str) {
  for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
}

export function encodeMonoWav(chunks, srcRate, targetRate = 24000) {
  const { samples, sampleRate } = downsampleMono(chunks, srcRate, targetRate);
  const dataLen = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buf);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataLen, true);
  let pos = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    pos += 2;
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export function formatBytes(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function audioExtension(mimeOrDataUrl) {
  const s = String(mimeOrDataUrl || '').toLowerCase();
  if (s.includes('flac')) return 'flac';
  if (s.includes('aac')) return 'aac';
  if (s.includes('wav')) return 'wav';
  if (s.includes('ogg')) return 'ogg';
  if (s.includes('mp4') || s.includes('m4a')) return 'm4a';
  if (s.includes('mpeg') || s.includes('mp3')) return 'mp3';
  return 'webm';
}
