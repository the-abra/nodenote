export class MediaPlayerController {
  constructor() {
    this.container = document.getElementById('media-player-wrapper');
    this.videoEl = document.getElementById('media-player-video');
    this.playBtn = document.getElementById('media-btn-play');
    this.volUpBtn = document.getElementById('media-btn-vol-up');
    this.volDownBtn = document.getElementById('media-btn-vol-down');
    this.volText = document.getElementById('media-vol-text');
    this.volFill = document.getElementById('media-vol-fill');
    this.playIcon = document.getElementById('media-icon-play');
    this.pauseIcon = document.getElementById('media-icon-pause');

    this.isPlaying = false;
    this.volume = 0.5; // 50% default

    this.init();
  }

  init() {
    if (!this.videoEl) return;

    this.videoEl.volume = this.volume;
    this.updateVolumeDisplay();

    this.playBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.togglePlay();
    });

    this.volUpBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.adjustVolume(0.1);
    });

    this.volDownBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.adjustVolume(-0.1);
    });

    // 1. Attempt immediate audio playback on load
    const tryAutoplay = () => {
      if (!this.videoEl) return;
      this.videoEl.muted = false;
      this.videoEl.volume = this.volume;
      const playPromise = this.videoEl.play();
      if (playPromise !== undefined) {
        playPromise.then(() => {
          this.isPlaying = true;
          this.updatePlayStateUI();
        }).catch(() => {
          // If browser policy requires initial mute, play immediately and unmute on first gesture
          this.videoEl.muted = true;
          this.videoEl.play().then(() => {
            this.isPlaying = true;
            this.updatePlayStateUI();
          }).catch(err => console.warn('Autoplay fallback:', err));
        });
      }
    };

    tryAutoplay();

    // 2. Unmute and resume audio seamlessly on any user interaction
    const unlockAudio = () => {
      if (!this.videoEl) return;
      this.videoEl.muted = false;
      this.videoEl.volume = this.volume;
      if (this.videoEl.paused) {
        this.videoEl.play().catch(() => {});
      }
      this.isPlaying = true;
      this.updatePlayStateUI();
    };

    ['pointerdown', 'click', 'keydown', 'touchstart', 'wheel'].forEach(evt => {
      window.addEventListener(evt, unlockAudio, { once: true, capture: true });
    });

    this.volTrack = document.getElementById('media-vol-track');
    this.volTrack?.addEventListener('click', (e) => {
      e.stopPropagation();
      const rect = this.volTrack.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const pct = Math.max(0, Math.min(1, clickX / rect.width));
      this.volume = Math.round(pct * 10) / 10;
      this.videoEl.volume = this.volume;
      if (this.volume > 0 && this.videoEl.muted) {
        this.videoEl.muted = false;
      }
      this.updateVolumeDisplay();
    });

    this.videoEl.addEventListener('play', () => {
      this.isPlaying = true;
      this.updatePlayStateUI();
    });

    this.videoEl.addEventListener('pause', () => {
      this.isPlaying = false;
      this.updatePlayStateUI();
    });
  }

  togglePlay() {
    if (!this.videoEl) return;

    if (this.videoEl.paused) {
      this.videoEl.play().then(() => {
        this.isPlaying = true;
        this.updatePlayStateUI();
      }).catch(err => console.error('Media play error:', err));
    } else {
      this.videoEl.pause();
      this.isPlaying = false;
      this.updatePlayStateUI();
    }
  }

  adjustVolume(delta) {
    if (!this.videoEl) return;

    this.volume = Math.max(0, Math.min(1, Math.round((this.volume + delta) * 10) / 10));
    this.videoEl.volume = this.volume;
    if (this.volume > 0 && this.videoEl.muted) {
      this.videoEl.muted = false;
    }
    this.updateVolumeDisplay();
  }

  updateVolumeDisplay() {
    const pct = Math.round(this.volume * 100);
    if (this.volText) this.volText.textContent = `${pct}%`;
    if (this.volFill) this.volFill.style.width = `${pct}%`;
  }

  updatePlayStateUI() {
    if (this.container) {
      this.container.classList.toggle('paused', !this.isPlaying);
    }

    if (this.playIcon && this.pauseIcon) {
      if (this.isPlaying) {
        this.playIcon.classList.add('hidden');
        this.pauseIcon.classList.remove('hidden');
      } else {
        this.playIcon.classList.remove('hidden');
        this.pauseIcon.classList.add('hidden');
      }
    }
  }
}

