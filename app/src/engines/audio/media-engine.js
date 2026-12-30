import { icon } from '../../kernel/icons.js';
import { t } from '../../kernel/i18n.js';

export class MediaPlayerController {
  constructor(notify) {
    this.notify = notify;
    this.container = document.getElementById('media-player-wrapper');
    this.videoEl = document.getElementById('media-player-video');
    this.slider = document.getElementById('media-vol-track');
    this.buttons = document.querySelectorAll('.play-button');
    this.level = document.querySelector('#media-time');
    this.videoEl.volume = this.slider.valueAsNumber/100;
    const bars = this.container.querySelector('.waveform');
    for (let i=0;i<38;i++) {
      const bar = document.createElement('i');
      bar.style.height = (3+Math.abs(Math.sin(7.3*i)*Math.cos(2.23*i+.7))*15)+'px';
      bar.style.animationDelay = -i*.12+'s';
      bars.append(bar);
    }
    this.slider.addEventListener('input', () => this.adjustVolume(0));
    document.querySelector('#media-btn-vol-up').addEventListener('click', () => this.adjustVolume(.1));
    document.querySelector('#media-btn-vol-down').addEventListener('click', () => this.adjustVolume(-.1));
    this.buttons.forEach(btn => btn.addEventListener('click', () => this.togglePlay()));
    this.videoEl.addEventListener('click', () => this.togglePlay());
    this.videoEl.addEventListener('play', () => this.update());
    this.videoEl.addEventListener('pause', () => this.update());
    this.videoEl.addEventListener('timeupdate', () => {
      const sec = Math.floor(this.videoEl.currentTime);
      this.level.textContent = Math.floor(sec/60) + ':' + String(sec%60).padStart(2,'0');
    });
    this.update();
    // Lazy-load the 4.9 MB ambient track on first play click to optimize GitHub Pages & mobile bandwidth.
  }

  ensureSource() {
    if (!this.videoEl.src && this.videoEl.dataset.src) {
      this.videoEl.src = this.videoEl.dataset.src;
    }
  }

  adjustVolume(delta) {
    this.slider.value = this.slider.valueAsNumber+delta*100;
    this.videoEl.volume = this.slider.valueAsNumber/100;
  }

  togglePlay() {
    this.videoEl.autoplay = false;
    if (!this.videoEl.paused) return this.videoEl.pause();
    this.ensureSource();
    return this.play(false);
  }

  async play(automatic) {
    try { await this.videoEl.play(); }
    catch (err) {
      if (err.name === 'AbortError') return;
      if (!automatic) this.notify(t('app.mediaPlayError'));
      this.update();
    }
  }

  update() {
    const paused = this.videoEl.paused;
    this.container.classList.toggle('paused', paused);
    this.buttons.forEach(btn => {
      btn.innerHTML = icon(paused ? 'play' : 'pause');
      btn.title = t(paused ? 'app.play' : 'app.pause');
      btn.setAttribute('aria-label', btn.title);
    });
  }
}

