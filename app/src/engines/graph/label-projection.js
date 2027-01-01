export const BIN_WIDTH = 104;
const labels = [];

// Only lights within 52 CSS pixels can occlude a label. Reuse a linked
// column index while projecting, instead of scanning all visible lights
// again for every candidate in a dense graph.
function obstructed(label, bins) {
  const start = Math.floor((label.x - 52) / BIN_WIDTH);
  const end = Math.floor((label.x + 52) / BIN_WIDTH);
  for (let col = start; col <= end; col++) {
    for (let other = bins.get(col); other; other = other.nextInColumn) {
      if (other !== label && Math.abs(other.x - label.x) < 52 &&
          Math.abs(other.y - label.baseline) < other.r + 5) return true;
    }
  }
  return false;
}

export function projectLabels(manager, projection, width, height, field) {
  const dense = manager.nodes.size > 35;
  manager.directPick = manager.nodes.size > 120;
  const limit = manager.sceneManager.prefs.labels ? Math.max(9, Math.min(36, width * height / (dense ? 57000 : 21000))) : 0;
  const compact = width <= 745 || width / height < .91;
  const font = height <= 600 ? 11 : width <= 560 ? Math.min(13, Math.max(11, width * .031)) :
    compact ? 12.5 : Math.min(17, Math.max(13, width * .0104));
  const reading = manager.markdownModal?.activeNodeId && width > 850;
  const visible = manager.visible;
  const bins = manager.labelBins;
  const indexBins = (dense && limit > 0) || manager.directPick;
  const e = projection.elements;
  bins.clear();
  visible.length = 0;
  let maxHit = 0;
  for (const n of manager.nodes.values()) {
    const v = n.view, p = n.position;
    const px = p.x, py = p.y, pz = p.z;
    const cx = e[0] * px + e[4] * py + e[8] * pz + e[12];
    const cy = e[1] * px + e[5] * py + e[9] * pz + e[13];
    const cz = e[2] * px + e[6] * py + e[10] * pz + e[14];
    const cw = e[3] * px + e[7] * py + e[11] * pz + e[15];
    v.z = cw;
    v.x = (cx / cw + 1) * width * .5;
    v.y = (1 - cy / cw) * height * .5;
    v.r = Math.min(height * 1.5, v.radius * height / (2 * field * cw));
    const inView = cw > .5 && cz <= cw && v.x > -v.r && v.x < width + v.r && v.y > -v.r && v.y < height + v.r;
    v.visible = inView;
    v.nextInColumn = null;
    if (!inView) { if (v.shown !== false) { v.button.hidden = true; v.shown = false; } continue; }
    v.hitRadius = Math.max(manager.nodes.size < 25 ? 20 : 8, v.r + 2);
    if (v.hitRadius > maxHit) maxHit = v.hitRadius;
    v.priority = (v.active ? 1e5 : 0) + (n.isBookmarked ? 1e3 : 0) + v.r * v.opacity;
    if (indexBins) {
      const column = Math.floor(v.x / BIN_WIDTH);
      v.nextInColumn = bins.get(column);
      bins.set(column, v);
    }
    visible.push(v);
  }
  manager.maxHitRadius = maxHit;
  if (limit) visible.sort((a, b) => b.priority - a.priority);
  labels.length = 0;
  for (const v of visible) {
    let show = labels.length < limit && v.opacity > .2;
    v.baseline = v.y + v.hitRadius + (height <= 600 ? 11 : width <= 560 ? 16 : 21) + (v.hub ? 6 : 0);
    const size = font * (v.hub ? 1.25 : 1);
    v.titleWidth = Math.min(size * .57 * v.letters, width * (compact ? .31 : .2), 232) + size + (compact ? 13 : 18);
    if (reading && (v.x - v.titleWidth * .5 < 4 || v.x + v.titleWidth * .5 > manager.sceneManager.readingWidth - 4)) show = false;
    if (show && !v.active) {
      for (const prior of labels) {
        if (Math.abs(v.x - prior.x) < .5 * (v.titleWidth + prior.titleWidth) + (dense ? 34 : 4) && Math.abs(v.baseline - prior.baseline) < (dense ? 38 : size * 1.8)) {
          show = false; break;
        }
      }
    }
    if (show && dense && !v.active && obstructed(v, bins)) show = false;
    const named = show || v.active;
    const shown = !manager.directPick || named || manager.drag?.button === v.button;
    const btn = v.button;
    if (v.shown !== shown) { v.shown = shown; btn.hidden = !shown; }
    if (!shown) continue;
    const qx = Math.round(v.x * 4);
    const qy = Math.round(v.y * 4);
    if (v.lastQx !== qx || v.lastQy !== qy) {
      v.lastQx = qx;
      v.lastQy = qy;
      btn.style.transform = `translate3d(${qx * .25}px, ${qy * .25}px, 0) translate(-50%,-50%)`;
    }
    const half = Math.round(v.hitRadius * 2) * .5;
    if (v.halfSize !== half) { v.halfSize = half; btn.style.setProperty('--radius', half + 'px'); }
    const nextZ = v.active ? 99999 : Math.max(0, 80000 - Math.round(v.z));
    if (v.lastZ !== nextZ) { v.lastZ = nextZ; btn.style.zIndex = nextZ; }
    if (named !== v.named) { v.label.hidden = !named; v.named = named; }
    if (named) labels.push(v);
  }
}
