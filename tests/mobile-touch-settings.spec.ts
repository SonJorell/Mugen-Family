import { test, expect, Page } from '@playwright/test';
import { bootGame, startFight } from './fight-helper';

test.use({ hasTouch: true });

const device = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('fighter-device') ?? 'null'));
const controls = (page: Page) => page.evaluate(() => {
  const s = (window as any).__game.scene.getScene('FightScene');
  const tc = s.touchControls;
  const map = Object.fromEntries(tc.buttons.map((b: any) => [b.action, { x: b.x, y: b.y, r: b.r, alpha: b.shape.fillAlpha }]));
  map.joystick = { x: tc.joystick.x, y: tc.joystick.y, r: tc.joystick.r, alpha: tc.joystick.base.fillAlpha };
  return map;
});

/** Taps a point given in canvas units. */
async function tap(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas').boundingBox())!;
  await page.touchscreen.tap(box.x + x * box.width / 1280, box.y + y * box.height / 720);
}
async function tapNamed(page: Page, name: string) {
  const c = await page.evaluate(name => {
    const s = (window as any).__game.scene.getScene('SettingsScene');
    const shown = (o: any) => { for (let p = o; p; p = p.parentContainer) if (!p.visible) return false; return true; };
    const b = s.input._list.find((o: any) => o.name === name && shown(o)).getBounds();
    return { x: b.centerX, y: b.centerY };
  }, name);
  await tap(page, c.x, c.y);
}
const rowIndex = (page: Page, label: string) => page.evaluate(label =>
  (window as any).__game.scene.getScene('SettingsScene').rows.findIndex((r: any) => r.label.startsWith(label)), label);

test('size, opacity, left-handed mode and vibration are set by touch and survive a reload', async ({ page }) => {
  await bootGame(page);
  const defaults = (await startFightAndRead(page));
  expect(defaults.joystick.x).toBeLessThan(640);
  expect(defaults.lightPunch.x).toBeGreaterThan(640);
  expect(defaults.lightPunch.r).toBeCloseTo(46, 0);

  await page.evaluate(() => { const g = (window as any).__game; g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key)); g.scene.start('SettingsScene'); });
  await page.waitForFunction(() => (window as any).__game.scene.isActive('SettingsScene'));
  await tapNamed(page, 'settings-tab-2');
  await tapNamed(page, `settings-plus-${await rowIndex(page, 'Tamaño')}`);
  for (let i = 0; i < 2; i++) await tapNamed(page, `settings-plus-${await rowIndex(page, 'Opacidad')}`);
  await tapNamed(page, `settings-row-${await rowIndex(page, 'Modo zurdo')}`);
  await tapNamed(page, `settings-row-${await rowIndex(page, 'Vibración')}`);
  expect(await device(page)).toEqual({ touchScale: 1.2, touchAlpha: 0.7, leftHanded: true, vibration: false });

  await page.reload();
  await page.waitForFunction(() => (window as any).__game?.scene.isActive('MenuScene'));
  expect(await device(page)).toEqual({ touchScale: 1.2, touchAlpha: 0.7, leftHanded: true, vibration: false });
  const custom = await startFightAndRead(page);
  // Left-handed: the joystick on the right, the attacks on the left, larger and more opaque, all on screen.
  expect(custom.joystick.x).toBeGreaterThan(640);
  expect(custom.lightPunch.x).toBeLessThan(640);
  expect(custom.lightPunch.r).toBeCloseTo(46 * 1.2, 0);
  expect(custom.lightPunch.alpha).toBeCloseTo(0.7, 2);
  for (const b of Object.values(custom) as any[]) {
    expect(b.x - b.r).toBeGreaterThanOrEqual(0);
    expect(b.x + b.r).toBeLessThanOrEqual(1280);
    expect(b.y + b.r).toBeLessThanOrEqual(720);
  }
  // The Settings screen shows the saved values.
  await page.evaluate(() => { const g = (window as any).__game; g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key)); g.scene.start('SettingsScene'); });
  await page.waitForFunction(() => (window as any).__game?.scene?.isActive('SettingsScene'));
  const values = await page.evaluate(() => (window as any).__game.scene.getScene('SettingsScene').rows.map((r: any) => r.value()));
  expect(values).toEqual(expect.arrayContaining(['120 %', '70 %', 'Sí']));
});

async function startFightAndRead(page: Page) {
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key));
    g.scene.start('FightScene', { mode: 'training', stageIndex: 0,
      playerChoice: { characterId: 'tilin', paletteId: 'original' }, opponentChoice: { characterId: 'cesar', paletteId: 'amethyst' } });
  });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').touchControls?.buttons.length > 0, null, { timeout: 30000 });
  return controls(page);
}

/** Lands a real light punch with player 1 and returns the vibrations requested. */
async function landHit(page: Page) {
  return page.evaluate(() => {
    const w = window as any, s = w.__game.scene.getScene('FightScene');
    w.__buzz = [];
    const p = s.player, o = s.opponent;
    o.think = () => {};
    p.finishRound('IDLE'); o.finishRound('IDLE');
    p.x = 800; o.x = 915; p.updateFacing(o.x); o.updateFacing(p.x);
    const health = o.currentHealth;
    let pending: string | null = 'lightPunch';
    p.input.getState = () => { const k = pending; pending = null; return k ? { [k]: true } : {}; };
    for (let f = 0; f < 60; f++) s.update(0, 1000 / 60);
    return { hit: o.currentHealth < health, buzz: w.__buzz };
  });
}

test('player 1 hits buzz the phone unless vibration is off', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'vibrate', { configurable: true, writable: true, value: (ms: number) => { ((window as any).__buzz ??= []).push(ms); return true; } });
  });
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu' });
  let on = await landHit(page);
  for (let i = 0; i < 3 && !on.hit; i++) on = await landHit(page);
  expect(on.hit).toBe(true);
  expect(on.buzz).toEqual([18]);

  await page.evaluate(() => localStorage.setItem('fighter-device', JSON.stringify({ vibration: false })));
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.getScene('FightScene').scene.restart();
    g.loop.start(g.loop.callback);
  });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
  await page.evaluate(() => { (window as any).__game.loop.stop(); });
  // On a slow machine the first swing after a restart can whiff: try again until one lands.
  let off = await landHit(page);
  for (let i = 0; i < 3 && !off.hit; i++) off = await landHit(page);
  expect(off.hit).toBe(true);
  expect(off.buzz).toEqual([]);
});

test('a broken save falls back to the defaults', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fighter-device', JSON.stringify({ touchScale: 7, touchAlpha: 'x', leftHanded: 3 })));
  await bootGame(page);
  const b = await startFightAndRead(page);
  expect(b.lightPunch.r).toBeCloseTo(46 * 1.2, 0);   // nearest allowed size
  expect(b.lightPunch.alpha).toBeCloseTo(0.42, 2);
  expect(b.joystick.x).toBeLessThan(640);
});
