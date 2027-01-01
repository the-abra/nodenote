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
    this.restAt = performance.now() + (this.lite ? 4500 : 12000);
  }

  ratio(width, height) {
    const pixels = this.constrained ? 780000 : this.lite ? 1280000 : 2073600;
    return Math.min(devicePixelRatio || 1, this.lite ? 1 : 1.5, Math.sqrt(pixels / (width * height)));
  }

  // Downgrade only on sustained pressure during interaction, never on
  // startup, returning to a tab, or a single delayed frame. Recover when fast.
  sample(delta, interval) {
    if (this.fallback || delta > 180) return false;
    if (!this.constrained) {
      if (delta > interval * 1.65) this.pressure += 2;
      else this.pressure = Math.max(0, this.pressure - 1);
      if (this.pressure >= 20) {
        this.constrained = true;
        return true;
      }
      return false;
    }
    if (delta <= interval * 1.15) this.pressure = Math.max(0, this.pressure - 1);
    else this.pressure = Math.min(20, this.pressure + 1);
    if (this.pressure === 0) {
      this.constrained = false;
      return true;
    }
    return false;
  }

  interval(active, spin, count) {
    if (this.fallback) return 1000 / 24;
    if (this.constrained) return 1000 / (active ? 36 : 24);
    if (!active) return 1000 / (this.lite || count > 200 ? 30 : 60);
    return 1000 / (count > 240 ? 45 : 60);
  }

  due(now, interval) {
    if (!this.last) this.next = now;
    else if (interval !== this.intervalMs) this.next = this.last + interval;
    this.intervalMs = interval;
    const slack = interval <= 18 ? 2 : 1;
    if (now + slack < this.next) return false;
    this.next = Math.max(this.next + interval, now + interval * .5);
    return true;
  }
}

