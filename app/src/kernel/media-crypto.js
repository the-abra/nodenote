import { b64Decode, b64Encode } from './crypto.js';
import { t } from './i18n.js';

const enc = new TextEncoder();
const dec = new TextDecoder();
export const PART_BYTES = 256 * 1024;

// Opaque, scope-specific handles for randomly identified media. The server
// doesn't need the original Markdown ID, filename or content type.
export async function mediaHandle(scope, key) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`nodenote-media/1/${scope}/${key}`));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function params(iv, { id, index, count }) {
  const additionalData = enc.encode(`nodenote-media/1/${id}/${index}/${count}`);
  return { name: 'AES-GCM', iv, additionalData };
}

export async function sealPart(key, id, blob, index, count) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = blob.slice(index * PART_BYTES, (index + 1) * PART_BYTES);
  const plain = await new Blob([blob.type, '\n', bytes]).arrayBuffer();
  const cipher = await crypto.subtle.encrypt(params(iv, { id, index, count }), key, plain);
  return { id, index, count, iv: b64Encode(iv), ct: b64Encode(cipher) };
}

export async function openPart(key, part) {
  const { index, count } = part;
  if (!Number.isInteger(count) || !Number.isInteger(index) || count > 65535 || index < 0 || index >= count ||
    typeof part.ct !== 'string' || part.ct.length > 350000) throw new Error(t('storage.invalidMedia'));
  const paramsWithIv = params(b64Decode(part.iv), part);
  const bytes = new Uint8Array(await crypto.subtle.decrypt(paramsWithIv, key, b64Decode(part.ct)));
  const end = bytes.indexOf(10);
  const size = bytes.length - end - 1;
  if (end <= 0 || end > 220 || size <= 0 || size > PART_BYTES || (index < count - 1 && size !== PART_BYTES)) {
    throw new Error(t('storage.invalidMedia'));
  }
  return new Blob([bytes.subarray(end + 1)], { type: dec.decode(bytes.subarray(0, end)) });
}

