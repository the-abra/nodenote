// The existing interaction sounds are opt-in. Loading a graph never
// opens an AudioContext, nor queues one chime for every restored note.
export class CosmicAudioManager {
  constructor(preferences) {
    this.preferences = preferences;
  }

  playCreateChime() {
    this.playGlassChime(528);
  }

  playConnectChord() {
    this.playGlassChime(432);
    this.playGlassChime(648,.09);
  }

  playGlassChime(freq, delay = 0) {
    if (!this.preferences.sounds || !window.AudioContext) return;
    this.ctx ??= new AudioContext();
    const ctx = this.ctx;
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + delay;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq,start);
    gain.gain.setValueAtTime(.045,start);
    gain.gain.exponentialRampToValueAtTime(.0001,start+.5);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start+.5);
  }
}

