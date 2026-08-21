export class SciFiLoadingScreen {
  constructor(onComplete) {
    this.onComplete = onComplete;
    this.overlayEl = null;
    this.barFillEl = null;
    this.subtitleEl = null;

    this.initDOM();
    this.startPreloadSequence();
  }

  initDOM() {
    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'sci-fi-loader-overlay';
    this.overlayEl.innerHTML = `
      <div class="loader-warp-title">EVE MIND UNIVERSE</div>
      <div class="loader-subtitle" id="loader-quote">Hipersayfa zihin haritası başlatılıyor...</div>
      <div class="loader-bar-track">
        <div class="loader-bar-fill" id="loader-bar-fill"></div>
      </div>
    `;

    document.body.appendChild(this.overlayEl);
    this.barFillEl = document.getElementById('loader-bar-fill');
    this.subtitleEl = document.getElementById('loader-quote');
  }

  startPreloadSequence() {
    const quotes = [
      'Initializing 3D Mind Universe...',
      'Setting up spatial node graph...',
      'Preparing constellation connector engine...',
      'Universe ready!'
    ];

    let progress = 0;
    const interval = setInterval(() => {
      progress += Math.floor(Math.random() * 18 + 12);
      if (progress > 100) progress = 100;

      if (this.barFillEl) this.barFillEl.style.width = `${progress}%`;

      const quoteIdx = Math.min(Math.floor((progress / 100) * quotes.length), quotes.length - 1);
      if (this.subtitleEl) this.subtitleEl.textContent = quotes[quoteIdx];

      if (progress >= 100) {
        clearInterval(interval);
        setTimeout(() => {
          if (this.overlayEl) {
            this.overlayEl.style.opacity = '0';
            setTimeout(() => {
              this.overlayEl.remove();
              if (this.onComplete) this.onComplete();
            }, 600);
          }
        }, 400);
      }
    }, 120);
  }
}
