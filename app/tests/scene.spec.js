import { test, expect } from '@playwright/test';

const node = id => `.node-wrapper[data-id="${id}"]`;
const radius = (page, id) => page.evaluate(id => window.nodeManager.nodes.get(id).view.r, id);
const settled = page => page.waitForFunction(() => {
  const m = window.nodeManager;
  return m && m.sceneManager.zoom && !m.sceneManager.flight && !m.arrangement && !m.growing.size && !m.sceneManager.dirty;
});
const shaderErrors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const errors = [];
  shaderErrors.set(page, errors);
  page.on('console', message => {
    if (message.type() === 'error' && /WebGL|shader/i.test(message.text())) errors.push(message.text());
  });
});
test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
  expect(shaderErrors.get(page)).toEqual([]);
});

for (const fallback of [false, true]) {
  test(`default Milky Way sky renders and returns on full turn in ${fallback ? 'Canvas' : 'WebGL'}`, async ({ page }) => {
    if (fallback) await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (name, ...options) {
        return name === 'webgl2' ? null : original.call(this, name, ...options);
      };
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await settled(page);
    await page.waitForFunction(() => {
      const sky = window.nodeManager.sceneManager.sky;
      return Boolean(sky.maps.milky?.width || sky.maps.milky?.image?.naturalWidth);
    });
    expect(await page.evaluate(() => window.nodeManager.sceneManager.prefs.sky)).toBe('milky');
    if (!fallback) {
      const info = await page.evaluate(() => {
        const s = window.nodeManager.sceneManager;
        return [s.sky.mesh.geometry.parameters.phiLength, s.sky.mesh.geometry.parameters.thetaLength,
          s.cores.arcs.geometry.instanceCount, s.filaments.mesh.geometry.instanceCount, s.renderer.info.render.calls];
      });
      expect(info).toEqual([Math.PI * 2, Math.PI, 9, 15, 5]);
    }
    const heavy = await page.evaluate(() => performance.getEntriesByType('resource')
      .some(r => /8k_stars|\.(mp4|m4a|webm)$/i.test(r.name)));
    expect(heavy).toBe(false);
    await page.evaluate(() => {
      window.nodeManager.load({ nodes: [] });
      document.body.classList.add('focus-mode');
    });
    async function heading(degrees) {
      await page.evaluate(angle => {
        const s = window.nodeManager.sceneManager;
        s.camera.position.set(-1000 * Math.sin(angle), 0, 1000 * Math.cos(angle));
        s.controls.update();
        s.invalidate();
      }, degrees * Math.PI / 180);
      await settled(page);
      return page.screenshot({ animations: 'disabled' });
    }
    const start = await heading(0);
    expect((await heading(90)).equals(start)).toBe(false);
    expect((await heading(180)).equals(start)).toBe(false);
    expect((await heading(360)).equals(start)).toBe(true);
  });
}

test('adding and removing a connection scales both endpoints without duplicating links', async ({ page }) => {
  await page.goto('./');
  await settled(page);
  const ids = ['garden', 'books'];
  const before = await Promise.all(ids.map(id => radius(page, id)));
  const connect = async () => {
    await page.click('#btn-connect');
    for (const id of ids) await page.click(node(id));
    await settled(page);
    await expect(page.locator('#header-link-count')).toHaveText('16');
  };
  await connect();
  for (const [i, id] of ids.entries()) expect(await radius(page, id)).toBeGreaterThan(before[i]);
  await connect();
  await page.reload();
  await settled(page);
  await expect(page.locator('#header-link-count')).toHaveText('16');
  await page.click(node('garden'));
  await settled(page);
  await page.click('[data-tab=settings]');
  await page.click('.relation:has([data-related=books]) [data-unlink]');
  await page.click('#btn-close-modal');
  await settled(page);
  await expect(page.locator('#header-link-count')).toHaveText('15');
  for (const [i, id] of ids.entries()) expect(await radius(page, id)).toBeCloseTo(before[i], 2);
});

test('drags persist in world space and a layout can be undone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await settled(page);
  const garden = page.locator(node('garden'));
  const box = await garden.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 116, box.y + 47, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('#markdown-modal')).toBeHidden();
  const positions = () => page.evaluate(() => window.nodeManager.getAllNodes().map(n => n.position));
  const moved = await positions();
  await page.keyboard.press('o');
  await page.click('[data-layout=tree]');
  await settled(page);
  expect(await positions()).not.toEqual(moved);
  await page.click('#undo-layout');
  await settled(page);
  await page.reload();
  await settled(page);
  const back = await positions();
  moved.forEach((p, i) => {
    for (const key of ['x', 'y', 'z']) expect(back[i][key]).toBeCloseTo(p[key], 5);
  });
});

test('dense maps keep five draw calls, skip startup saves and pick unlabelled lights', async ({ page }) => {
  await page.addInitScript(() => {
    const nodes = Array.from({ length: 200 }, (_, i) => ({
      id: i, title: 'Note ' + i, position: { x: (i % 20) * 85, y: Math.floor(i / 20) * 84, z: 0 }
    }));
    const connections = nodes.slice(1).map(n => ({ fromId: n.id - 1, toId: n.id }));
    const key = '3d_mind_universe_markdown_state';
    localStorage.setItem(key, JSON.stringify({ nodes, connections }));
    const save = Storage.prototype.setItem;
    window.saves = 0;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) window.saves++;
      return save.call(this, name, value);
    };
  });
  await page.goto('./');
  await settled(page);
  const probe = await page.evaluate(() => {
    const m = window.nodeManager;
    const n = m.getAllNodes().find(n => {
      const { visible, shown, x, y } = n.view;
      return visible && !shown && document.elementFromPoint(x, y) === m.sceneManager.canvas;
    });
    return { x: n.view.x, y: n.view.y, title: n.title, saves: window.saves, draws: m.sceneManager.renderer.info.render.calls };
  });
  expect(probe.saves).toBe(0);
  expect(probe.draws).toBe(5);
  await expect(page.locator('#header-link-count')).toHaveText('199');
  await page.mouse.click(probe.x, probe.y);
  await expect(page.locator('#modal-node-title')).toHaveValue(probe.title);
  await expect(page.locator('#markdown-modal')).toBeVisible();
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('the hub grows into the free space above the drawer', async ({ page }) => {
    await page.goto('./');
    await settled(page);
    const hub = page.locator(node('atlas'));
    const small = await radius(page, 'atlas');
    await expect(page.locator('.node-label:visible')).toHaveCount(9);
    await hub.tap();
    await settled(page);
    const big = await radius(page, 'atlas');
    expect(big).toBeGreaterThan(small);
    const box = await hub.boundingBox();
    const sheet = await page.locator('#markdown-modal').boundingBox();
    expect(box.y).toBeGreaterThan(0);
    expect(box.y + box.height).toBeLessThan(sheet.y);
    await page.tap('#btn-close-modal');
    await settled(page);
    expect(await radius(page, 'atlas')).toBeCloseTo(small, 2);
    await page.tap('#btn-view');
    await page.tap('[data-pref=motion]');
    await page.tap('[data-pref=links]');
    await settled(page);
    expect(await page.evaluate(() => window.nodeManager.sceneManager.filaments.mesh.visible)).toBe(false);
    await page.reload();
    await settled(page);
    expect(await page.evaluate(() => window.nodeManager.sceneManager.prefs.motion)).toBe(false);
  });
});
