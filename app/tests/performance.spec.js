import { test, expect } from '@playwright/test';
import { FrameBudget } from '../src/engines/render/frame-budget.js';
import { layoutPositions } from '../src/engines/graph/layout-engine.js';
import { parseMarkdown, escapeHtml } from '../src/engines/markdown/md-parser.js';

test('frame pacing follows elapsed time and only adapts after sustained pressure', () => {
  for (const refresh of [60, 90, 120, 144]) {
    const budget = new FrameBudget(true, false);
    const activeInterval = budget.interval(true, false, 9);
    const ambientInterval = budget.interval(false, false, 9);
    let activeFrames = 0;
    for (let i = 0; i < refresh * 3; i++) {
      const now = 100 + 1000 * i / refresh;
      if (!budget.due(now, activeInterval)) continue;
      budget.last = now;
      activeFrames++;
    }
    expect(activeFrames).toBe(180);

    const ambBudget = new FrameBudget(true, false);
    let ambientFrames = 0;
    for (let i = 0; i < refresh * 3; i++) {
      const now = 100 + 1000 * i / refresh;
      if (!ambBudget.due(now, ambientInterval)) continue;
      ambBudget.last = now;
      ambientFrames++;
    }
    expect(ambientFrames).toBe(90);

    // Single long stall is ignored; sustained slow frames throttle down.
    expect(budget.sample(300, activeInterval)).toBe(false);
    for (let i = 0; i < 9; i++) expect(budget.sample(70, activeInterval)).toBe(false);
    expect(budget.sample(70, activeInterval)).toBe(true);
    expect(budget.constrained).toBe(true);
    expect(budget.interval(true, false, 9)).toBeCloseTo(1000 / 36);
    expect(budget.interval(false, false, 9)).toBeCloseTo(1000 / 24);

    // Sustained fast frames recover back to full speed.
    const slowInterval = budget.interval(true, false, 9);
    for (let i = 0; i < 19; i++) expect(budget.sample(16, slowInterval)).toBe(false);
    expect(budget.sample(16, slowInterval)).toBe(true);
    expect(budget.constrained).toBe(false);
    expect(budget.interval(true, false, 9)).toBeCloseTo(1000 / 60);
  }
});

test.use({ viewport: { width: 1536, height: 864 }, deviceScaleFactor: 1.5 });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 16 });
    Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
    const proto = WebGL2RenderingContext.prototype;
    const get = proto.getParameter;
    proto.getParameter = function (name) {
      if (name === 0x9246) return 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)';
      return get.call(this, name);
    };
    const counts = window.gpu = { clear: 0, bufferData: 0, bufferSubData: 0 };
    for (const op in counts) {
      const original = proto[op];
      proto[op] = function (...args) { counts[op]++; return original.apply(this, args); };
    }
  });
});

const resting = page => page.waitForFunction(() => {
  const scene = window.nodeManager?.sceneManager;
  return scene?.sky.maps.milky?.width && !scene.lost && !scene.frame && scene.zoom;
});

test('Iris profile animates by default, sleeps while editing and supports optional pauseIdle', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => {
    const scene = window.nodeManager?.sceneManager;
    return scene?.sky.maps.milky?.width && !scene.lost && scene.zoom;
  });
  const stats = await page.evaluate(() => {
    const scene = window.nodeManager.sceneManager;
    return {
      lite: scene.lite, pauseIdle: scene.prefs.pauseIdle,
      pixels: scene.canvas.width * scene.canvas.height,
      sky: scene.sky.maps.milky.width, flags: scene.gl.getContextAttributes(), draws: window.gpu.clear
    };
  });
  expect(stats.lite).toBe(true);
  expect(stats.pauseIdle).toBe(false);
  expect(stats.sky).toBe(2048);
  expect(stats.pixels).toBeLessThan(1282000);
  expect(stats.flags).toMatchObject({ antialias: false, depth: false });
  expect(stats.draws).toBeGreaterThan(0);

  // Keeps animating smoothly without freezing while idle.
  await page.waitForFunction(count => window.gpu.clear > count + 2, stats.draws);

  // Opening a note stops the WebGL loop and typing performs zero GL work.
  await page.click('[data-id=atlas]');
  await page.click('#btn-toggle-edit');
  await resting(page);
  const before = await page.evaluate(() => window.gpu);
  expect(before.clear).toBeGreaterThan(stats.draws);
  const area = page.locator('#markdown-textarea');
  await area.press('End');
  await area.pressSequentially('testing a quiet editor', { delay: 20 });
  await page.waitForFunction(() => !window.syncEngine.workspace.pending);
  expect(await page.evaluate(() => window.gpu)).toEqual(before);

  // Optional pauseIdle persists across reload and puts the idle scene to sleep.
  await page.keyboard.press('Escape');
  await page.click('#btn-close-modal');
  await page.evaluate(() => document.querySelector('[data-pref=pauseIdle]').click());
  await page.reload();
  await page.waitForFunction(() => window.nodeManager?.sceneManager.zoom);
  expect(await page.evaluate(() => window.nodeManager.sceneManager.prefs.pauseIdle)).toBe(true);
  await page.evaluate(() => {
    const s = window.nodeManager.sceneManager;
    s.budget.restAt = performance.now() - 1;
  });
  await resting(page);
  const asleepDraws = await page.evaluate(() => window.gpu.clear);
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => window.gpu.clear)).toBe(asleepDraws);
  await page.evaluate(() => window.nodeManager.sceneManager.wake());
  await page.waitForFunction(count => window.gpu.clear > count, asleepDraws);
  expect(await page.pageErrors()).toEqual([]);
});

test('context loss stops drawing and restoration rebuilds the sky and graph', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await resting(page);
  const enabled = await page.evaluate(() => {
    const s = window.nodeManager.sceneManager;
    window.extension = s.gl.getExtension('WEBGL_lose_context');
    window.extension?.loseContext();
    return Boolean(window.extension);
  });
  test.skip(!enabled, 'Context loss extension not available');
  await page.waitForFunction(() => window.nodeManager.sceneManager.lost);
  expect(await page.evaluate(() => window.nodeManager.sceneManager.frame)).toBe(0);
  await page.evaluate(() => window.extension.restoreContext());
  await resting(page);
  expect(await page.evaluate(() => {
    const s = window.nodeManager.sceneManager;
    return [s.gl.getError(), s.renderer.info.render.calls, s.cores.arcs.geometry.instanceCount];
  })).toEqual([0, 5, 9]);
  await page.click('[data-id=atlas]');
  await expect(page.locator('#markdown-modal')).toBeVisible();
  expect(await page.pageErrors()).toEqual([]);
});

test('force layout computes finite coordinates for 400 nodes and 600 links', () => {
  const nodes = Array.from({ length: 400 }, (_, i) => ({ id: 'n' + i, connectionsCount: 3 }));
  const links = Array.from({ length: 600 }, (_, i) => ({
    fromId: 'n' + (i % 400),
    toId: 'n' + ((i * 7 + 13) % 400)
  })).filter(l => l.fromId !== l.toId);
  const start = performance.now();
  const result = layoutPositions('force', nodes, links, 16 / 9);
  expect(performance.now() - start).toBeLessThan(5000);
  expect(result.size).toBe(400);
  for (const pos of result.values()) {
    expect(Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)).toBe(true);
  }
});

test('dense map picking uses spatial bins with labels off and search cache invalidates on edit', async ({ page }) => {
  await page.addInitScript(() => {
    const nodes = Array.from({ length: 200 }, (_, i) => ({
      id: 'n' + i,
      title: 'Node ' + i,
      content: 'Body ' + i,
      position: { x: (i % 20) * 85, y: Math.floor(i / 20) * 84, z: 0 }
    }));
    const connections = nodes.slice(1).map((n, i) => ({ fromId: nodes[i].id, toId: n.id }));
    localStorage.setItem('3d_mind_universe_markdown_state', JSON.stringify({ nodes, connections }));
    localStorage.setItem('nodenote.preferences', JSON.stringify({ labels: false, sky: 'milky', motion: false }));
  });
  await page.goto('./');
  await resting(page);
  const pickProbe = await page.evaluate(() => {
    const m = window.nodeManager;
    const target = m.getAllNodes().find(n => n.view.visible && !n.view.shown);
    const hit = m.pickLight({ target: m.sceneManager.canvas, clientX: target.view.x, clientY: target.view.y, pointerType: 'mouse' });
    return { binCount: m.labelBins.size, expected: target.id, picked: hit?.dataset.id };
  });
  expect(pickProbe.binCount).toBeGreaterThan(0);
  expect(pickProbe.picked).toBe(pickProbe.expected);

  const search = page.locator('#universe-search-input');
  await search.focus();
  await search.fill('Node 42');
  await expect(page.locator('#search-results-list [role=option]')).toHaveCount(1);
  await page.evaluate(() => {
    window.nodeManager.updateNodeProperties('n42', { title: 'İzmir Haritası', content: 'Özel şifre metni' });
  });
  await search.fill('Node 42');
  await expect(page.locator('#search-results-list [role=option]')).toHaveCount(0);
  await search.fill('izmir');
  await expect(page.locator('#search-results-list [role=option]')).toHaveCount(1);
  await search.fill('ozel sifre');
  await expect(page.locator('#search-results-list [role=option]')).toHaveCount(1);
  expect(await page.pageErrors()).toEqual([]);
});

test('WebGL2 delta uploads skip unchanged VBOs on hover/select and drag', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await resting(page);
  await page.evaluate(() => { window.gpu.bufferSubData = 0; });
  await page.evaluate(() => window.nodeManager.selectNode('atlas'));
  await resting(page);
  const onSelect = await page.evaluate(() => window.gpu.bufferSubData);
  // Only state (cores) + style (filaments) should upload; geometry & colors stay untouched.
  expect(onSelect).toBeGreaterThan(0);
  expect(onSelect).toBeLessThanOrEqual(2);

  await page.evaluate(() => { window.gpu.bufferSubData = 0; });
  await page.evaluate(() => {
    const n = window.nodeManager.nodes.get('garden');
    n.position.x += 25;
    window.nodeManager.sceneManager.invalidate();
  });
  await resting(page);
  const onMove = await page.evaluate(() => window.gpu.bufferSubData);
  // Moving 1 node updates centreRadius + start/finish/mid only (4 uploads instead of 9).
  expect(onMove).toBeGreaterThan(0);
  expect(onMove).toBeLessThanOrEqual(4);
  expect(await page.pageErrors()).toEqual([]);
});

test('zero-dependency Markdown parser preserves GFM, wiki/tags, line numbers and XSS safety', () => {
  const hooks = {
    standalone: false,
    renderImage: (alt, src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy">`,
    calloutTitle: kind => ({ NOTE: 'Note', WARNING: 'Warning' }[kind] || kind),
    taskAria: () => 'Task',
    formatText: (text, inLink) => inLink ? text : text.replace(/\[\[([^\[\]\n]+)\]\]|(^|\s)(#[\p{L}\p{M}\d_-]+)/gu, (_, w, g, tag) =>
      w ? `<button class="wiki" data-wiki="${w}">${w}</button>` : `${g}<button class="md-tag-badge" data-tag="${tag}">${tag}</button>`)
  };
  const md = [
    '# Title',
    '',
    'Hello **bold** *italic* ~~old~~ `[[code]] #notag`',
    '',
    '```js',
    'const x = "[[raw]] #tag";',
    '```',
    '',
    '- [ ] First task',
    '- [x] Done task',
    '',
    '> [!NOTE] Remember [[Atlas]]',
    '',
    '> [!WARNING] Watch out',
    '',
    '| A | B |',
    '| :--- | ---: |',
    '| 1 | 2 |',
    '',
    '[Safe](https://example.com) and [Bad](javascript:alert(1)) and [WikiInLink](https://example.com) [[Link]] #etiket',
    '<script>alert(1)</script>',
    'foo_bar_baz'
  ].join('\n');
  const html = parseMarkdown(md, hooks);
  expect(html).toContain('<h1>Title</h1>');
  expect(html).toContain('<strong>bold</strong>');
  expect(html).toContain('<em>italic</em>');
  expect(html).toContain('<del>old</del>');
  expect(html).toContain('<code>[[code]] #notag</code>');
  expect(html).toContain('<pre><code class="language-js">const x = &quot;[[raw]] #tag&quot;;\n</code></pre>');
  expect(html).toContain('data-line="8"');
  expect(html).toContain('class="task done"');
  expect(html).toContain('data-line="9"');
  expect(html).toContain('class="callout note"');
  expect(html).toContain('<strong>Note</strong>');
  expect(html).toContain('<strong>Warning</strong>');
  expect(html).toContain('<th style="text-align:left">A</th><th style="text-align:right">B</th>');
  expect(html).toContain('<a href="https://example.com" target="_blank" rel="noreferrer noopener">Safe</a>');
  expect(html).not.toContain('javascript:');
  expect(html).toContain('<button class="wiki" data-wiki="Link">Link</button>');
  expect(html).toContain('<button class="md-tag-badge" data-tag="#etiket">#etiket</button>');
  expect(html).not.toContain('<script>');
  expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  expect(html).toContain('foo_bar_baz');

  // Inside standalone export, wiki/tags remain plain text and checkboxes are disabled.
  const standaloneHtml = parseMarkdown('- [x] Done [[Atlas]] #tag', { ...hooks, standalone: true, formatText: t => t });
  expect(standaloneHtml).toContain('disabled>');
  expect(standaloneHtml).not.toContain('class="wiki"');
  expect(standaloneHtml).not.toContain('class="md-tag-badge"');
});
