export class CosmicAudioManager {
  constructor() {
    this.audioCtx = null;
    this.isPlaying = false;
    this.currentPreset = 'drone'; // 'drone', 'rain', 'alpha'
    this.oscillator = null;
    this.gainNode = null;
    this.lfo = null;
  }

  initAudioContext() {
    if (this.audioCtx) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    this.audioCtx = new AudioContext();
  }

  toggleSound() {
    this.initAudioContext();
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

  playGlassChime(freq = 528) {
    if (!this.isPlaying || !this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, this.audioCtx.currentTime);

    gain.gain.setValueAtTime(0.08, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, this.audioCtx.currentTime + 0.6);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.6);
  }
}
