export class CosmicAudioManager {
  constructor() {
    this.audioCtx = null;
    this.isPlaying = true; // Enabled ON by default
    this.currentPreset = 'drone'; // 'drone', 'rain', 'alpha'
    this.oscillator = null;
    this.gainNode = null;
    this.lfo = null;

    this.initAutoStartListener();
  }

  initAutoStartListener() {
    const startAudio = () => {
      if (this.isPlaying) {
        this.initAudioContext();
        if (this.audioCtx && this.audioCtx.state === 'suspended') {
          this.audioCtx.resume();
        }
        if (!this.oscillator) {
          this.startPreset(this.currentPreset);
        }
      }
    };

    window.addEventListener('click', startAudio, { once: true });
    window.addEventListener('keydown', startAudio, { once: true });
  }

  initAudioContext() {
    if (this.audioCtx) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    this.audioCtx = new AudioContext();
  }

  toggleSound() {
    this.initAudioContext();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    this.isPlaying = !this.isPlaying;

    const label = document.getElementById('sound-toggle-label');
    if (label) label.textContent = this.isPlaying ? 'On' : 'Off';

    if (this.isPlaying) {
      this.startPreset(this.currentPreset);
      this.playGlassChime(528);
    } else {
      this.stopPreset();
    }
    return this.isPlaying;
  }


  setPreset(presetName) {
    this.currentPreset = presetName;
    if (this.isPlaying) {
      this.stopPreset();
      this.startPreset(presetName);
    }
  }

  startPreset(preset) {
    if (!this.audioCtx || this.oscillator) return;

    this.oscillator = this.audioCtx.createOscillator();
    this.gainNode = this.audioCtx.createGain();

    if (preset === 'alpha') {
      // 432Hz Harmonic Focus Soundscape
      this.oscillator.type = 'sine';
      this.oscillator.frequency.setValueAtTime(432, this.audioCtx.currentTime);
      this.gainNode.gain.setValueAtTime(0.012, this.audioCtx.currentTime);
    } else if (preset === 'rain') {
      // Cosmic Soft Ambient Rain Texture
      this.oscillator.type = 'triangle';
      this.oscillator.frequency.setValueAtTime(110, this.audioCtx.currentTime);
      this.gainNode.gain.setValueAtTime(0.01, this.audioCtx.currentTime);
    } else {
      // Deep Space Drone (55Hz A1)
      this.oscillator.type = 'sine';
      this.oscillator.frequency.setValueAtTime(55, this.audioCtx.currentTime);
      this.gainNode.gain.setValueAtTime(0.015, this.audioCtx.currentTime);
    }

    this.oscillator.connect(this.gainNode);
    this.gainNode.connect(this.audioCtx.destination);
    this.oscillator.start();
  }

  stopPreset() {
    if (this.oscillator) {
      this.oscillator.stop();
      this.oscillator.disconnect();
      this.oscillator = null;
    }
  }

  playCreateChime() {
    this.playGlassChime(528);
  }

  playConnectChord() {
    if (!this.audioCtx) this.initAudioContext();
    if (this.audioCtx?.state === 'suspended') this.audioCtx.resume();
    if (!this.audioCtx) return;

    [432, 648].forEach((freq, idx) => {
      setTimeout(() => {
        this.playGlassChime(freq);
      }, idx * 90);
    });
  }

  playTaskDone() {
    this.playGlassChime(880);
  }

  playOrganizeChime() {
    if (!this.audioCtx) this.initAudioContext();
    if (this.audioCtx?.state === 'suspended') this.audioCtx.resume();
    if (!this.audioCtx) return;

    [330, 440, 550, 660].forEach((freq, idx) => {
      setTimeout(() => {
        this.playGlassChime(freq);
      }, idx * 70);
    });
  }

  playDeleteSound() {
    if (!this.audioCtx) this.initAudioContext();
    if (this.audioCtx?.state === 'suspended') this.audioCtx.resume();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, this.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(80, this.audioCtx.currentTime + 0.25);

    gain.gain.setValueAtTime(0.06, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, this.audioCtx.currentTime + 0.25);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.25);
  }

  playGlassChime(freq = 528) {
    if (!this.audioCtx) this.initAudioContext();
    if (this.audioCtx?.state === 'suspended') this.audioCtx.resume();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, this.audioCtx.currentTime);

    gain.gain.setValueAtTime(0.07, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, this.audioCtx.currentTime + 0.5);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.5);
  }
}

