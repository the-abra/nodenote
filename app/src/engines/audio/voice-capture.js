import { t } from '../../kernel/i18n.js';
import { encodeMonoWav, pickOpusMime } from './wav-encoder.js';
import { OGG, OggWriter, supportsOpusEncoder } from './ogg-writer.js';
import workletUrl from './pcm-capture.js?url&no-inline';

function createRecorder(stream, bps) {
  const mime = pickOpusMime();
  const format = mime ? { mimeType: mime } : {};
  for (const options of [
    { ...format, audioBitsPerSecond: bps, audioBitrateMode: 'variable' },
    { ...format, audioBitsPerSecond: bps },
    { audioBitsPerSecond: bps },
    format, {}
  ]) {
    try { return new MediaRecorder(stream, options); } catch { /* Try native encoding. */ }
  }
  throw new Error(t('voice.unsupported'));
}

function stopTracks(stream) {
  stream?.getTracks().forEach(track => track.stop());
}

export class VoiceCapture {
  constructor(preset, events) {
    this.preset = preset;
    this.events = events;
    this.chunks = [];
    this.pcm = [];
    this.bytes = 0;
  }

  async start() {
    // Request audio activation within the user's gesture, before awaiting
    // permissions or an async codec probe.
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      try { this.ctx = new Ctx({ sampleRate: 24000 }); }
      catch { try { this.ctx = new Ctx(); } catch { /* native recorder only */ } }
      this.ctx?.resume().catch(() => {});
    }
    const opus = /opus/i.test(pickOpusMime());
    this.useEncoder = !opus && await supportsOpusEncoder();
    if (this.disposed) return;
    if (!navigator.mediaDevices?.getUserMedia || (!this.useEncoder && typeof MediaRecorder === 'undefined')) {
      throw new Error(t('voice.unsupported'));
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, sampleRate: { ideal: 24000 }, echoCancellation: true,
        noiseSuppression: true, autoGainControl: true }
    }).catch(() => { throw new Error(t('voice.permDenied')); });
    if (this.disposed) return stopTracks(stream);
    this.stream = stream;
    if (!this.useEncoder) this.recorder = createRecorder(stream, this.preset.bps);
    await this.connectMeter();
    if (this.disposed) return;
    const recorder = this.recorder;
    if (recorder) {
      recorder.ondataavailable = ({ data }) => this.append(data);
      recorder.onerror = () => this.events.error(t('voice.failed'));
      recorder.onstop = () => this.finish();
      recorder.start(1000);
    } else {
      stream.getAudioTracks()[0]?.addEventListener('ended', () => this.stop(), { once: true });
    }
    this.started = performance.now();
    this.timer = setInterval(() => this.tick(), 90);
    this.events.start(recorder?.mimeType || OGG);
  }

  append(data) {
    const size = data?.size || data?.byteLength;
    if (!size || this.disposed) return;
    this.chunks.push(data);
    this.bytes += size;
    this.events.size(this.bytes);
  }

  async connectMeter() {
    const dual = this.preset.mode === 'dual';
    try {
      const source = this.ctx.createMediaStreamSource(this.stream);
      this.meter = this.ctx.createAnalyser();
      this.meter.fftSize = 256;
      this.samples = new Uint8Array(this.meter.fftSize);
      source.connect(this.meter);
      this.ctx.resume().catch(() => {});
      if (!dual && !this.useEncoder) return;
      await this.ctx.audioWorklet.addModule(workletUrl);
      if (this.disposed) return;
      this.worklet = new AudioWorkletNode(this.ctx, 'nodenote-mono', {
        channelCount: 1, channelCountMode: 'explicit', numberOfOutputs: 0
      });
      if (this.useEncoder) {
        this.writer = new OggWriter(this.ctx.sampleRate, this.preset.bps,
          data => this.append(data), () => this.events.error(t('voice.failed')));
      }
      this.worklet.port.onmessage = ({ data }) => {
        if (data === null) this.resolveFlush?.();
        else if (data.length && !this.disposed) {
          if (dual) this.pcm.push(data);
          try { this.writer?.write(data); }
          catch { this.events.error(t('voice.failed')); }
        }
      };
      source.connect(this.worklet);
    } catch {
      if (this.useEncoder || dual) throw new Error(t(dual ? 'voice.dualUnavailable' : 'voice.failed'));
      // The compressed recording can proceed without the optional meter.
    }
  }

  tick() {
    if (document.hidden) return;
    let energy = 0;
    if (this.meter && this.samples) {
      this.meter.getByteTimeDomainData(this.samples);
      for (const sample of this.samples) energy += ((sample - 128) / 128) ** 2;
      energy /= this.samples.length;
    }
    this.events.tick(performance.now() - this.started, Math.min(1, Math.sqrt(energy) * 3.2));
  }

  stop() {
    clearInterval(this.timer);
    if (this.recorder?.state === 'recording') this.recorder.stop();
    else if (this.writer) void this.finish();
  }

  async finish() {
    if (this.disposed || this.finishing) return;
    this.finishing = true;
    const ms = performance.now() - this.started;
    clearInterval(this.timer);
    if (this.worklet) {
      await new Promise(resolve => {
        const timeout = setTimeout(resolve, 350);
        this.resolveFlush = () => { clearTimeout(timeout); resolve(); };
        this.worklet.port.postMessage('stop');
      });
    }
    if (this.disposed) return;
    try {
      if (this.writer) await this.writer.finish();
      if (this.disposed) return;
      const dual = this.preset.mode === 'dual';
      if (!this.bytes || (dual && !this.pcm.length)) return this.events.error(t('voice.failed'));
      const type = this.writer ? OGG : this.recorder.mimeType || this.chunks[0].type;
      const blob = new Blob(this.chunks, { type });
      const wav = dual ? encodeMonoWav(this.pcm, this.ctx.sampleRate, 24000) : null;
      this.events.done({ ms, blob, wav });
    } catch { this.events.error(t('voice.failed')); }
    finally { this.dispose(); }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.timer);
    this.resolveFlush?.();
    if (this.recorder) {
      this.recorder.onstop = this.recorder.ondataavailable = this.recorder.onerror = null;
      if (this.recorder.state !== 'inactive') this.recorder.stop();
    }
    stopTracks(this.stream);
    this.worklet?.port.close();
    this.writer?.close();
    this.ctx?.close().catch(() => {});
    this.chunks.length = this.pcm.length = 0;
  }
}

