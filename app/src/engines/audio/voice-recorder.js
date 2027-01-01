import { audioMarkup, removeImage, saveAudio } from '../../kernel/storage.js';
import { t } from '../../kernel/i18n.js';
import { $ } from '../../kernel/dom.js';
import { VoiceCapture } from './voice-capture.js';
import { VOICE_PRESETS, codecName, formatBytes, formatDuration, pickOpusMime } from './wav-encoder.js';

export class VoiceRecorderModal {
  constructor() {
    this.dialog = $('voice-modal');
    this.buttons = this.dialog.querySelectorAll('[data-voice-preset]');
    this.toggle = $('voice-btn-toggle');
    this.review = $('voice-review');
    this.audio = $('voice-preview-audio');
    for (const button of this.buttons) {
      button.addEventListener('click', () => {
        if (this.capture || this.result) return;
        this.preset = VOICE_PRESETS.find(p => p.id === button.dataset.voicePreset);
        this.renderPreset();
      });
    }
    this.toggle.addEventListener('click', () => {
      if (!this.capture) this.start();
      else {
        this.toggle.disabled = true;
        this.capture.stop();
      }
    });
    $('voice-btn-insert-opus').addEventListener('click', () => this.insertBlob(this.result?.blob));
    $('voice-btn-insert-raw').addEventListener('click', () => this.insertBlob(this.result?.wav));
    $('voice-btn-download-raw').addEventListener('click', () => this.downloadRaw());
    $('voice-btn-retake').addEventListener('click', () => this.reset());
    $('voice-btn-close').addEventListener('click', () => this.cancel());
    this.dialog.addEventListener('click', e => { if (e.target === this.dialog) this.cancel(); });
    this.dialog.addEventListener('close', () => { if (!this.isOpen) this.cleanup(); });
    window.addEventListener('pagehide', () => { if (this.isOpen) this.cancel(); });
  }

  get isOpen() { return this.dialog.open; }

  open(editor) {
    if (!editor?.node || this.isOpen) return;
    window.mediaPlayer?.suspend(this);
    editor.stopDictation();
    editor.previewOutput.querySelectorAll('audio').forEach(audio => audio.pause());
    this.editor = editor;
    this.target = editor.node;
    this.reset();
    this.dialog.showModal();
  }

  renderPreset(mime = pickOpusMime()) {
    const preset = this.preset;
    for (const button of this.buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.voicePreset === preset.id));
      button.disabled = Boolean(this.capture || this.result);
    }
    const codec = codecName(mime) || t('voice.native');
    const spec = preset.mode === 'dual' ? 'voice.specDual' : 'voice.specOpus';
    $('voice-spec').textContent = t(spec, { codec, kbps: preset.bps / 1000, size: preset.bps * 60 / 8000 });
  }

  showError(message) {
    $('voice-error').textContent = message;
    $('voice-error').classList.toggle('hidden', !message);
  }

  reset() {
    this.release();
    this.preset = VOICE_PRESETS[0];
    $('voice-timer').textContent = '00:00';
    $('voice-live-size').textContent = '';
    $('voice-meter-fill').style.transform = 'scaleX(0)';
    this.review.classList.add('hidden');
    this.toggle.dataset.recording = 'false';
    this.toggle.disabled = this.toggle.hidden = false;
    $('voice-btn-toggle-label').textContent = t('voice.start');
    this.showError('');
    this.renderPreset();
  }

  async start() {
    if (this.capture || this.result) return;
    this.toggle.disabled = true;
    this.showError('');
    const fail = message => {
      if (this.capture !== capture) return;
      this.reset();
      this.showError(message);
    };
    const capture = this.capture = new VoiceCapture(this.preset, {
      start: mime => {
        this.toggle.disabled = false;
        this.toggle.dataset.recording = 'true';
        $('voice-btn-toggle-label').textContent = t('voice.stop');
        this.renderPreset(mime);
      },
      tick: (elapsed, level) => {
        const time = formatDuration(elapsed);
        if ($('voice-timer').textContent !== time) $('voice-timer').textContent = time;
        $('voice-meter-fill').style.transform = `scaleX(${level.toFixed(3)})`;
      },
      size: bytes => { $('voice-live-size').textContent = formatBytes(bytes); },
      done: result => this.finishCapture(result),
      error: fail
    });
    this.renderPreset();
    try { await capture.start(); }
    catch (err) { fail(err instanceof DOMException ? t('voice.failed') : err.message); }
  }

  finishCapture(result) {
    this.capture = null;
    this.result = result;
    const { ms, blob, wav } = result;
    const codec = codecName(blob.type) || t('voice.native');
    this.previewUrl = URL.createObjectURL(blob);
    this.audio.src = this.previewUrl;
    this.toggle.dataset.recording = 'false';
    this.toggle.hidden = true;
    $('voice-timer').textContent = formatDuration(ms);
    $('voice-meter-fill').style.transform = 'scaleX(0)';
    $('voice-live-size').textContent = formatBytes(blob.size);
    this.renderPreset(blob.type);
    $('voice-btn-download-raw').classList.toggle('hidden', !wav);
    $('voice-btn-insert-raw').classList.toggle('hidden', !wav);
    $('voice-size-summary').textContent = wav ? t('voice.sizeDual', {
      codec, opus: formatBytes(blob.size), raw: formatBytes(wav.size),
      saved: Math.max(0, Math.round((1 - blob.size / wav.size) * 100))
    }) : t('voice.sizeSingle', { ext: codec, opus: formatBytes(blob.size) });
    this.review.classList.remove('hidden');
  }

  async insertBlob(blob) {
    const { editor, target, result } = this;
    if (!blob || this.saving || !target || editor?.node !== target) return;
    this.saving = true;
    try {
      const key = await saveAudio(blob);
      if (!this.isOpen || result !== this.result || editor.node !== target) return removeImage(key);
      const name = `${t('voice.defaultName')} · ${formatDuration(result.ms)} (${codecName(blob.type)})`;
      const sep = !target.content ? '' : target.content.endsWith('\n') ? '\n' : '\n\n';
      const content = (target.content ?? '') + sep + audioMarkup(key, name) + '\n';
      editor.nodeManager.updateNodeProperties(target.id, { content });
      editor.updateDocStats();
      editor.workspace.flush();
      editor.notify(t('voice.saved'));
      this.cancel();
      editor.tab('note', false);
      editor.setMode('preview');
    } catch {
      this.showError(t('storage.writeError'));
    } finally { this.saving = false; }
  }

  downloadRaw() {
    if (!this.result?.wav) return;
    const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(this.result.wav);
    a.download = `nodenote-voice-${stamp}.wav`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  release() {
    this.capture?.dispose();
    this.capture = this.result = null;
    if (this.previewUrl) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
      URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = '';
    }
  }

  cancel() {
    if (this.isOpen) this.dialog.close();
    this.cleanup();
  }

  cleanup() {
    this.release();
    this.target = this.editor = null;
    window.mediaPlayer?.resume(this);
  }
}
