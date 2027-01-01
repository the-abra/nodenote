// RFC 3533 / RFC 7845. A single mono Opus stream, with a bounded page of
// packets in memory. The encoded audio is produced by the browser.
const utf8 = new TextEncoder();
const checksumTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index << 24;
  for (let i = 0; i < 8; i++) value = (value << 1) ^ (value < 0 ? 0x04c11db7 : 0);
  return value;
});

function page(serial, number, flags, granule, packets) {
  const lacing = [];
  let bytes = 0;
  for (const packet of packets) {
    bytes += packet.length;
    let left = packet.length;
    while (left >= 255) { lacing.push(255); left -= 255; }
    lacing.push(left);
  }
  const data = new Uint8Array(27 + lacing.length + bytes);
  const fields = new DataView(data.buffer);
  data.set(utf8.encode('OggS'));
  data[5] = flags;
  fields.setBigUint64(6, BigInt(granule), true);
  fields.setUint32(14, serial, true);
  fields.setUint32(18, number, true);
  data[26] = lacing.length;
  data.set(lacing, 27);
  let offset = 27 + lacing.length;
  for (const packet of packets) { data.set(packet, offset); offset += packet.length; }
  let crc = 0;
  for (const byte of data) crc = (crc << 8) ^ checksumTable[((crc >>> 24) ^ byte) & 255];
  fields.setUint32(22, crc, true);
  return data;
}

export const OGG = 'audio/ogg;codecs=opus';

export async function supportsOpusEncoder() {
  if (!window.AudioEncoder || !window.AudioData || !window.AudioWorkletNode ||
      !document.createElement('audio').canPlayType(OGG)) return false;
  try {
    const probe = await AudioEncoder.isConfigSupported(config(24000, 12000));
    return probe.supported;
  } catch { return false; }
}

function config(sampleRate, bitrate) {
  return {
    codec: 'opus', sampleRate, numberOfChannels: 1, bitrate, bitrateMode: 'variable',
    opus: { format: 'opus', frameDuration: 20000 }
  };
}

// A fallback for engines exposing WebCodecs and an Ogg decoder but no
// Opus-capable MediaRecorder. Nothing runs while the recorder is closed.
export class OggWriter {
  constructor(rate, bps, onPage, onError) {
    this.serial = crypto.getRandomValues(new Uint32Array(1))[0];
    this.rate = rate;
    this.sequence = this.frames = this.granule = 0;
    this.packets = [];
    this.onPage = onPage;
    this.encoder = new AudioEncoder({
      output: (chunk, metadata) => this.packet(chunk, metadata),
      error: onError
    });
    this.encoder.configure(config(rate, bps));
  }

  write(samples) {
    const frame = new AudioData({
      format: 'f32', numberOfChannels: 1, sampleRate: this.rate, numberOfFrames: samples.length,
      timestamp: Math.round(this.frames * 1e6 / this.rate), data: samples
    });
    try { this.encoder.encode(frame); }
    finally { frame.close(); }
    this.frames += samples.length;
  }

  emit(flags, granule, packets) {
    this.onPage(page(this.serial, this.sequence++, flags, granule, packets));
  }

  headers(description, timestamp) {
    const desc = new Uint8Array(description || 0);
    const head = new Uint8Array(19);
    const fields = new DataView(head.buffer);
    head.set(utf8.encode('OpusHead'));
    head[8] = head[9] = 1;
    this.skip = desc.length >= 19 ? new DataView(desc.buffer).getUint16(10, true) : Math.max(0, Math.round(-timestamp * .048));
    fields.setUint16(10, this.skip, true);
    fields.setUint32(12, this.rate, true);
    this.emit(2, 0, [head]);
    const tags = new Uint8Array(24);
    tags.set(utf8.encode('OpusTags'));
    tags[8] = 8;
    tags.set(utf8.encode('Nodenote'), 12);
    this.emit(0, 0, [tags]);
  }

  packet(chunk, metadata) {
    if (!this.sequence) this.headers(metadata?.decoderConfig?.description, chunk.timestamp);
    if (this.packets.length === 40) {
      this.emit(0, this.granule, this.packets);
      this.packets = [];
    }
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    this.packets.push(data);
    this.granule += 960; // Configured 20 ms packet on the fixed 48 kHz Ogg clock.
  }

  async finish() {
    await this.encoder.flush();
    if (!this.packets.length) return;
    const end = Math.round(this.frames * 48000 / this.rate) + this.skip;
    this.emit(4, Math.min(this.granule, end), this.packets);
    this.packets = [];
  }

  close() {
    if (this.encoder.state !== 'closed') this.encoder.close();
  }
}

// Some media engines report the previous Ogg page as the end of a short
// recording. Read only the identification packet and the last possible page.
export async function opusDuration(blob) {
  if (!blob?.type.startsWith('audio/ogg') || blob.size < 74) return 0;
  const head = new DataView(await blob.slice(0, 47).arrayBuffer());
  if (head.getUint32(0) !== 0x4f676753 || head.getUint32(28) !== 0x4f707573 ||
      head.getUint32(32) !== 0x48656164) return 0;
  const serial = head.getUint32(14, true);
  const skip = head.getUint16(38, true);
  const tail = new DataView(await blob.slice(-65307).arrayBuffer());
  for (let i = tail.byteLength - 27; i >= 0; i--) {
    if (tail.getUint32(i) !== 0x4f676753 || !(tail.getUint8(i + 5) & 4)) continue;
    if (tail.getUint32(i + 14, true) !== serial) continue;
    const end = Number(tail.getBigUint64(i + 6, true));
    if (Number.isSafeInteger(end) && end > skip) return (end - skip) / 48000;
  }
  return 0;
}

