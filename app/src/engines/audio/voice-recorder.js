import { audioMarkup, saveAudio } from '../../kernel/storage.js';
import { t } from '../../kernel/i18n.js';
import { $ } from '../../kernel/dom.js';
import { VOICE_PRESETS, audioExtension, encodeMonoWav, formatBytes, formatDuration, pickOpusMime } from './wav-encoder.js';

// Standalone voice recording modal: Opus 32–48 kbps VBR Mono at 24 kHz,
// plus optional parallel lossless WAV capture for dual raw + compressed workflows.
export class VoiceRecorderModal {
  constructor() {
    this.dialog = $('voice-modal');
    this.presetId = 'opus40';
    this.editor = null;
    this.recording = false;
    this.stream = null;
    this.audioCtx = null;
    this.analyser = null;
    this.processor = null;
    this.zeroGain = null;
    this.recorder = null;
    this.opusChunks = [];
    this.pcmChunks = [];
    this.opusBlob = null;
    this.rawWavBlob = null;
    this.previewUrl = '';
    this.timerId = 0;
    this.meterRaf = 0;
    this.startedAt = 0;
    this.elapsedMs = 0;
    this.bind();
  }

  get isOpen() { return Boolean(this.dialog?.open); }
  get preset() { return VOICE_PRESETS.find(p => p.id === this.presetId) || VOICE_PRESETS[1]; }

  bind() {
    for (const btn of this.dialog.querySelectorAll('[data-voice-preset]')) {
      btn.addEventListener('click', () => {
        if (this.recording) return;
        this.presetId = btn.dataset.voicePreset;
        this.renderPreset();
      });
    }
    $('voice-btn-toggle').addEventListener('click', () => {
      if (this.recording) this.stopRecording();
      else this.startRecording();
    });
    $('voice-btn-insert-opus').addEventListener('click', () => {
      if (this.opusBlob) this.insertBlob(this.opusBlob, `Opus ${this.preset.bps / 1000}k`);
    });
    $('voice-btn-insert-raw').addEventListener('click', () => {
      if (this.rawWavBlob) this.insertBlob(this.rawWavBlob, 'WAV 24kHz');
    });
    $('voice-btn-download-raw').addEventListener('click', () => this.downloadRaw());
    $('voice-btn-retake').addEventListener('click', () => this.resetView());
    $('voice-btn-close').addEventListener('click', () => this.cancel());
    this.dialog.addEventListener('click', e => { if (e.target === this.dialog) this.cancel(); });
    this.dialog.addEventListener('close', () => this.cleanup());
  }

  open(editor) {
    if (!editor?.node || this.isOpen) return;
    this.editor = editor;
    this.resetView();
    this.dialog.showModal();
  }

  renderPreset() {
    const preset = this.preset;
    for (const btn of this.dialog.querySelectorAll('[data-voice-preset]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.voicePreset === this.presetId));
      btn.disabled = this.recording;
    }
    $('voice-spec').textContent = t(preset.mode === 'dual' ? 'voice.specDual' : 'voice.specOpus', { kbps: preset.bps / 1000 });
  }

  showError(msg) {
    const el = $('voice-error');
    el.textContent = msg;
    el.classList.toggle('hidden', !msg);
  }

  resetView() {
    this.releaseTracks();
    this.revokePreview();
    this.opusChunks = [];
    this.pcmChunks = [];
    this.opusBlob = null;
    this.rawWavBlob = null;
    this.elapsedMs = 0;
    this.recording = false;
    $('voice-timer').textContent = '00:00';
    $('voice-live-size').textContent = '';
    $('voice-meter-fill').style.transform = 'scaleX(0)';
    $('voice-review').classList.add('hidden');
    $('voice-btn-toggle').dataset.recording = 'false';
    $('voice-btn-toggle').disabled = false;
    $('voice-btn-toggle-label').textContent = t('voice.start');
    this.showError('');
    this.renderPreset();
  }

  createAudioContext() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    for (const opts of [{ sampleRate: 24000 }, { sampleRate: 48000 }, undefined]) {
      try { return opts ? new Ctx(opts) : new Ctx(); } catch { /* fallback */ }
    }
    return null;
  }

  createRecorder(stream, preset) {
    const mimeType = pickOpusMime();
    const attempts = [
      { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: preset.bps, audioBitrateMode: 'variable' },
      { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: preset.bps },
      { ...(mimeType ? { mimeType } : {}) },
      undefined
    ];
    for (const opts of attempts) {
      try { return opts ? new MediaRecorder(stream, opts) : new MediaRecorder(stream); } catch { /* retry */ }
    }
    throw new Error(t('voice.unsupported'));
  }

  async startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return this.showError(t('voice.unsupported'));
    }
    this.showError('');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: { ideal: 24000, max: 48000 },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
    } catch {
      return this.showError(t('voice.permDenied'));
    }

    const preset = this.preset;
    this.stream = stream;
    this.opusChunks = [];
    this.pcmChunks = [];
    this.opusBlob = null;
    this.rawWavBlob = null;

    try {
      this.recorder = this.createRecorder(stream, preset);
    } catch (err) {
      this.releaseTracks();
      return this.showError(err.message);
    }

    const ctx = this.audioCtx = this.createAudioContext();
    if (ctx) {
      const source = ctx.createMediaStreamSource(stream);
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 256;
      source.connect(this.analyser);
      if (preset.mode === 'dual' && typeof ctx.createScriptProcessor === 'function') {
        this.processor = ctx.createScriptProcessor(4096, 1, 1);
        this.zeroGain = ctx.createGain();
        this.zeroGain.gain.value = 0;
        this.processor.onaudioprocess = e => {
          if (this.recording) this.pcmChunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
        };
        source.connect(this.processor);
        this.processor.connect(this.zeroGain);
        this.zeroGain.connect(ctx.destination);
      }
      ctx.resume?.().catch(() => {});
    }

    let bytes = 0;
    this.recorder.ondataavailable = e => {
      if (e.data && e.data.size > 0) {
        this.opusChunks.push(e.data);
        bytes += e.data.size;
        $('voice-live-size').textContent = formatBytes(bytes);
      }
    };
    this.recorder.onstop = () => this.finishCapture();
    this.recorder.start(1000);
    this.recording = true;
    this.startedAt = performance.now();
    $('voice-btn-toggle').dataset.recording = 'true';
    $('voice-btn-toggle-label').textContent = t('voice.stop');
    this.renderPreset();
    this.timerId = setInterval(() => {
      this.elapsedMs = performance.now() - this.startedAt;
      $('voice-timer').textContent = formatDuration(this.elapsedMs);
    }, 250);
    this.pumpMeter();
  }

  pumpMeter() {
    if (!this.recording || !this.analyser) return;
    const data = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128;
      sum += v * v;
    }
    const level = Math.min(1, Math.sqrt(sum / data.length) * 3.2);
    $('voice-meter-fill').style.transform = `scaleX(${level.toFixed(3)})`;
    this.meterRaf = requestAnimationFrame(() => this.pumpMeter());
  }

  stopRecording() {
    if (!this.recording) return;
    this.recording = false;
    this.elapsedMs = performance.now() - this.startedAt;
    clearInterval(this.timerId);
    cancelAnimationFrame(this.meterRaf);
    $('voice-meter-fill').style.transform = 'scaleX(0)';
    $('voice-btn-toggle').disabled = true;
    $('voice-btn-toggle-label').textContent = t('voice.start');
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    else this.finishCapture();
  }

  finishCapture() {
    const mime = this.recorder?.mimeType || this.opusChunks[0]?.type || 'audio/webm';
    this.opusBlob = new Blob(this.opusChunks, { type: mime });
    if (this.preset.mode === 'dual' && this.pcmChunks.length) {
      this.rawWavBlob = encodeMonoWav(this.pcmChunks, this.audioCtx?.sampleRate || 24000, 24000);
    }
    this.releaseTracks();
    this.revokePreview();
    this.previewUrl = URL.createObjectURL(this.opusBlob);
    $('voice-preview-audio').src = this.previewUrl;
    $('voice-timer').textContent = formatDuration(this.elapsedMs);
    $('voice-btn-toggle').dataset.recording = 'false';
    $('voice-btn-toggle').disabled = false;
    this.renderPreset();

    const dual = Boolean(this.rawWavBlob);
    $('voice-btn-download-raw').classList.toggle('hidden', !dual);
    $('voice-btn-insert-raw').classList.toggle('hidden', !dual);
    if (dual) {
      const saved = this.rawWavBlob.size > 0
        ? Math.max(0, Math.round((1 - this.opusBlob.size / this.rawWavBlob.size) * 100))
        : 0;
      $('voice-size-summary').textContent = t('voice.sizeDual', {
        opus: formatBytes(this.opusBlob.size),
        raw: formatBytes(this.rawWavBlob.size),
        saved
      });
    } else {
      $('voice-size-summary').textContent = t('voice.sizeSingle', {
        opus: formatBytes(this.opusBlob.size),
        ext: audioExtension(mime).toUpperCase()
      });
    }
    $('voice-review').classList.remove('hidden');
  }

  async insertBlob(blob, codecLabel) {
    const editor = this.editor;
    const nodeId = editor?.activeNodeId;
    if (!editor || !nodeId) return;
    try {
      const key = await saveAudio(blob);
      const node = editor.nodeManager.nodes.get(nodeId);
      if (!node) return;
      const base = node.content ?? '';
      const sep = base && !base.endsWith('\n') ? '\n\n' : base ? '\n' : '';
      const label = `${t('voice.defaultName')} · ${formatDuration(this.elapsedMs)} (${codecLabel})`;
      const content = base + sep + audioMarkup(key, label) + '\n';
      editor.nodeManager.updateNodeProperties(nodeId, { content });
      if (editor.activeNodeId === nodeId) {
        editor.textarea.value = content;
        editor.updateDocStats();
      }
      editor.workspace.flush();
      editor.notify(t('voice.saved'));
      this.dialog.close();
      if (editor.activeNodeId === nodeId) {
        editor.tab('note');
        editor.setMode('preview');
      }
    } catch {
      this.showError(t('storage.writeError'));
    }
  }

  downloadRaw() {
    if (!this.rawWavBlob) return;
    const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
    const url = URL.createObjectURL(this.rawWavBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nodenote-voice-${stamp}.wav`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  releaseTracks() {
    clearInterval(this.timerId);
    cancelAnimationFrame(this.meterRaf);
    this.processor?.disconnect();
    this.zeroGain?.disconnect();
    this.processor = this.zeroGain = this.analyser = null;
    this.stream?.getTracks().forEach(tr => tr.stop());
    this.stream = null;
    this.audioCtx?.close?.().catch(() => {});
    this.audioCtx = null;
    this.recorder = null;
  }

  revokePreview() {
    const audio = $('voice-preview-audio');
    if (audio) audio.removeAttribute('src');
    if (this.previewUrl) { URL.revokeObjectURL(this.previewUrl); this.previewUrl = ''; }
  }

  cancel() {
    this.recording = false;
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.onstop = null;
      try { this.recorder.stop(); } catch { /* ignore */ }
    }
    this.releaseTracks();
    if (this.isOpen) this.dialog.close();
  }

  cleanup() {
    this.recording = false;
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.onstop = null;
      try { this.recorder.stop(); } catch { /* ignore */ }
    }
    this.releaseTracks();
    this.revokePreview();
    this.opusBlob = this.rawWavBlob = null;
    this.editor = null;
  }
}
