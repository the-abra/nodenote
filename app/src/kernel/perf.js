// Shared hardware/viewport heuristic for mobile & low-power devices (e.g. entry-level Android GPUs).
let cachedLite = null;

export function isLowPower() {
  if (cachedLite !== null) return cachedLite;
  const coarse = Boolean(matchMedia?.('(pointer: coarse)').matches);
  const small = Math.min(innerWidth || 1024, innerHeight || 768) <= 745;
  const lowMemTouch = coarse && (navigator.deviceMemory || 8) <= 4;
  cachedLite = Boolean(small || lowMemTouch);
  return cachedLite;
}

export function applyPerfClass() {
  document.body.classList.toggle('lite', isLowPower());
}

// Keep CSS variables synced with visualViewport so the fullscreen mobile editor
// sits snugly right above the soft keyboard with zero wasted gap.
export function bindVisualViewport() {
  const root = document.documentElement;
  const baseHeight = () => Math.max(window.innerHeight || 0, window.visualViewport?.height || 0);
  let maxSeen = baseHeight();
  let lastWidth = window.innerWidth;

  const isEditableFocused = () => {
    const el = document.activeElement;
    return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable));
  };

  const update = () => {
    const vv = window.visualViewport;
    const w = window.innerWidth;
    const h = vv ? Math.round(vv.height) : window.innerHeight;
    const top = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
    if (w !== lastWidth) {
      lastWidth = w;
      maxSeen = Math.max(h, window.innerHeight || 0);
    } else if (h > maxSeen) {
      maxSeen = h;
    }
    root.style.setProperty('--vvh', h + 'px');
    root.style.setProperty('--vvt', top + 'px');
    const vvShrunk = Boolean(vv && vv.height < (window.innerHeight || 0) * 0.85);
    const kbOpen = w <= 745 && h < maxSeen * 0.78 && (isEditableFocused() || vvShrunk);
    document.body.classList.toggle('keyboard-open', kbOpen);
  };

  update();
  window.visualViewport?.addEventListener('resize', update);
  window.visualViewport?.addEventListener('scroll', update);
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', () => {
    maxSeen = baseHeight();
    setTimeout(update, 120);
  });
}
