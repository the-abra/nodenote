import { icon } from '../../kernel/icons.js';
import { t } from '../../kernel/i18n.js';

export class MediaPlayerController {
  constructor(notify) {
    this.notify = notify;
    this.holds = new Set();
    this.auto = true;
    this.visible = false;
    this.container = document.getElementById('media-player-wrapper');
    this.track = document.getElementById('ambient-audio');
    this.cover = document.getElementById('media-player-cover');
    this.slider = document.getElementById('media-vol-track');
    this.buttons = document.querySelectorAll('.play-button');
    this.level = document.querySelector('#media-time');
    this.track.volume = this.slider.valueAsNumber / 100;
    const bars = this.container.querySelector('.waveform');
    for (let i = 0; i < 38; i++) {
      const bar = document.createElement('i');
      bar.style.height = (3 + Math.abs(Math.sin(7.3 * i) * Math.cos(2.23 * i + .7)) * 15) + 'px';
      bar.style.animationDelay = -i * .12 + 's';
      bars.append(bar);
    }
    this.slider.addEventListener('input', () => this.adjustVolume(0));
    document.querySelector('#media-btn-vol-up').addEventListener('click', () => this.adjustVolume(.1));
    document.querySelector('#media-btn-vol-down').addEventListener('click', () => this.adjustVolume(-.1));
    this.buttons.forEach(btn => btn.addEventListener('click', () => this.togglePlay()));
    this.cover?.addEventListener('click', () => this.togglePlay());
    if (typeof IntersectionObserver === 'function' && this.cover) {
      this.observer = new IntersectionObserver(([entry]) => {
        this.visible = entry.isIntersecting;
        if (this.visible) this.updateTime();
      });
      this.observer.observe(this.cover);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.updateTime(); });
    this.track.addEventListener('play', () => this.update());
    this.track.addEventListener('pause', () => this.update());
    this.track.addEventListener('seeked', () => this.updateTime());
    this.track.addEventListener('timeupdate', () => this.updateTime());
    this.update();
    // Start audio-only ambient loop on the first browser-approved interaction.
    // Never fetch during startup and never override a deliberate pause or Data Saver.
    const start = event => {
      if (!event.isTrusted || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
      window.removeEventListener('click', start);
      window.removeEventListener('keydown', start);
      if (!this.auto || this.holds.size || navigator.connection?.saveData ||
          event.target.closest?.('.play-button, #media-panel, #markdown-modal, dialog')) return;
      this.ensureSource();
      this.play(true);
    };
    window.addEventListener('click', start);
    window.addEventListener('keydown', start);
  }

  updateTime() {
    if (!this.visible || document.hidden) return;
    const sec = Math.floor(this.track.currentTime);
    if (this.second === sec) return;
    this.second = sec;
    this.level.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }

  ensureSource() {
    if (!this.track.src && this.track.dataset.src) {
      this.track.src = this.track.dataset.src;
    }
  }

  adjustVolume(delta) {
    this.slider.value = this.slider.valueAsNumber + delta * 100;
    this.track.volume = this.slider.valueAsNumber / 100;
  }

  suspend(source) {
    if (!this.holds.size) this.wasPlaying = !this.track.paused;
    this.holds.add(source);
    this.track.pause();
  }

  resume(source) {
    if (!this.holds.delete(source) || this.holds.size || !this.wasPlaying) return;
    this.wasPlaying = false;
    this.play(true);
  }

  togglePlay() {
    this.auto = this.wasPlaying = false;
    document.querySelectorAll('.md-audio-card audio').forEach(audio => audio.pause());
    this.track.autoplay = false;
    if (!this.track.paused) return this.track.pause();
    this.ensureSource();
    return this.play(false);
  }

  async play(automatic) {
    try { await this.track.play(); }
    catch (err) {
      if (err.name === 'AbortError') return;
      if (!automatic) this.notify(t('app.mediaPlayError'));
      this.update();
    }
  }

  update() {
    const paused = this.track.paused;
    this.container.classList.toggle('paused', paused);
    this.buttons.forEach(btn => {
      btn.innerHTML = icon(paused ? 'play' : 'pause');
      btn.title = t(paused ? 'app.play' : 'app.pause');
      btn.setAttribute('aria-label', btn.title);
    });
  }
}
