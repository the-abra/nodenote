// A sleeping scene has no animation callbacks or timers. Keep time in
// seconds, so lowering the frame rate never slows the camera or node arcs.
export class FrameBudget {
  constructor(lite, fallback) {
    this.lite = lite;
    this.fallback = fallback;
    this.restAt = 0;
    this.last = 0;
    this.next = 0;
    this.pressure = 0;
    this.constrained = false;
  }

  wake() {
    this.restAt = performance.now() + (this.lite ? 1800 : 4400);
  }

  ratio(width, height) {
    const pixels = this.constrained ? 780000 : this.lite ? 1280000 : 2073600;
    return Math.min(devicePixelRatio || 1, this.lite ? 1 : 1.5, Math.sqrt(pixels / (width * height)));
  }

  // Downgrade only on sustained pressure during interaction, never on
  // startup, returning to a tab, or a single delayed frame.
  sample(delta, interval) {
    if (this.constrained || this.fallback || delta > 180) return false;
    if (delta > interval * 1.65) this.pressure += 2;
    else this.pressure = Math.max(0, this.pressure - 1);
    this.constrained = this.pressure >= 20;
    return this.constrained;
  }

  interval(active, spin, count) {
    if (this.fallback) return 1000 / 20;
    if (!active) return 1000 / (this.lite || count > 160 ? 15 : 24);
    if (this.constrained) return 1000 / 24;
    return 1000 / (this.lite || spin || count > 160 ? 30 : 60);
  }

  due(now, interval) {
    if (!this.last) this.next = now;
    else if (interval !== this.intervalMs) this.next = this.last + interval;
    this.intervalMs = interval;
    if (now + 1 < this.next) return false;
    this.next = Math.max(this.next + interval, now + interval * .5);
    return true;
  }
}

