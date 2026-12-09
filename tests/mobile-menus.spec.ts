import { test, expect, Page } from '@playwright/test';
import { bootGame } from './fight-helper';

/** Pixel 7 in landscape: 72 canvas units ≈ 41 CSS px; on a 430 px tall phone ≈ 44 px. */
test.use({ hasTouch: true, isMobile: true, viewport: { width: 915, height: 412 } });

const MIN = 72;
const game = (page: Page, fn: string) => page.evaluate(fn);
const active = (page: Page, key: string) => page.evaluate(k => (window as any).__game.scene.isActive(k), key);

/** Taps a point given in canvas units (1280×720). */
async function tap(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas').boundingBox())!;
  await page.touchscreen.tap(box.x + x * box.width / 1280, box.y + y * box.height / 720);
}

/** Taps the centre of a named object of a scene. */
async function tapNamed(page: Page, scene: string, name: string) {
  const c = await page.evaluate(({ scene, name }) => {
    // Search the tappable objects, which may sit inside containers.
    const shown = (o: any) => { for (let p = o; p; p = p.parentContainer) if (!p.visible) return false; return true; };
    const target = (window as any).__game.scene.getScene(scene).input._list.find((o: any) => o.name === name && shown(o));
    const b = target.getBounds();
    return { x: b.centerX, y: b.centerY };
  }, { scene, name });
  await tap(page, c.x, c.y);
}

/** Smallest side, in canvas units, of every visible tappable object of a scene. */
function smallTargets(page: Page, scene: string) {
  return page.evaluate(({ scene, min }) => {
    const s = (window as any).__game.scene.getScene(scene);
    const shown = (o: any) => { for (let p = o; p; p = p.parentContainer) if (!p.visible) return false; return true; };
    return s.input._list
      .filter((o: any) => o.input?.enabled && shown(o) && o.alpha !== 0 && o.name !== 'controls-key-row')
      .map((o: any) => { const b = o.getBounds(); return { name: o.name || o.text || o.type, w: Math.round(b.width), h: Math.round(b.height) }; })
      // A fully transparent catch-all area (like a selection side) counts as large.
      .filter((t: any) => Math.min(t.w, t.h) < min);
  }, { scene, min: MIN - 1 });
}

async function waitMenu(page: Page) {
  await page.waitForFunction(() => (window as any).__game.scene.getScene('MenuScene').introDone === true, null, { timeout: 30000 });
}

test('menu → selection → fight → pause → rematch using only taps', async ({ page }) => {
  await bootGame(page);
  await waitMenu(page);
  // The first touch unlocks the audio (iOS needs it inside a touch).
  await tapNamed(page, 'MenuScene', 'menu-row-0');                   // Elegir modo → abre desplegable
  await page.waitForFunction(() => (window as any).__game.scene.getScene('MenuScene').modeOpen === true);
  await page.waitForTimeout(300);
  await tapNamed(page, 'MenuScene', 'menu-mode-classic');            // CLÁSICO → Selección unificada
  await page.waitForFunction(() => (window as any).__game.scene.isActive('SelectionScene'));
  expect(await game(page, `(window.__game.sound.context?.state ?? 'running')`)).toBe('running');
  expect(await game(page, 'window.__game.sound.locked')).toBe(false);
  await page.waitForTimeout(900);                                    // the entrance animation
  await tapNamed(page, 'SelectionScene', 'selection-fight');         // ¡A PELEAR! directo
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
  await tapNamed(page, 'FightScene', 'fight-pause');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('PauseScene'));
  await tap(page, 640, 250 + 80);                                    // REINICIAR
  await page.waitForFunction(() => !(window as any).__game.scene.isActive('PauseScene')
    && (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'INTRO', null, { timeout: 30000 });
  expect(await active(page, 'FightScene')).toBe(true);
});

test('every menu target is at least TOUCH.MIN_TARGET on a touch screen', async ({ page }) => {
  await bootGame(page);
  await waitMenu(page);
  expect(await smallTargets(page, 'MenuScene')).toEqual([]);
  await page.evaluate(() => (window as any).__game.scene.getScene('MenuScene').setModeOpen(true));
  await page.waitForTimeout(300);
  expect(await smallTargets(page, 'MenuScene')).toEqual([]);
  // Fullscreen button exists on phones.
  expect(await game(page, `!!window.__game.scene.getScene('MenuScene').children.getByName('menu-fullscreen')`)).toBe(true);

  const open = async (key: string, data: object = {}) => {
    await page.evaluate(({ key, data }) => {
      const g = (window as any).__game;
      g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key));
      g.scene.start(key, data);
    }, { key, data });
    await page.waitForFunction(k => (window as any).__game.scene.isActive(k), key);
    await page.waitForTimeout(1200);
  };
  await open('SelectionScene');
  expect(await smallTargets(page, 'SelectionScene')).toEqual([]);
  await open('SelectionScene', { selectionPhase: 'assist' });
  expect(await smallTargets(page, 'SelectionScene')).toEqual([]);
  await open('SelectionScene', { selectionPhase: 'stage' });
  expect(await smallTargets(page, 'SelectionScene')).toEqual([]);
  await open('SettingsScene');
  const pages = await game(page, `window.__game.scene.getScene('SettingsScene').pages.length`) as number;
  for (let p = 0; p < pages; p++) {
    await tapNamed(page, 'SettingsScene', `settings-tab-${p}`);
    expect(await game(page, `window.__game.scene.getScene('SettingsScene').page`)).toBe(p);
    expect(await smallTargets(page, 'SettingsScene')).toEqual([]);
  }
  await open('ModeSelectScene');
  expect(await smallTargets(page, 'ModeSelectScene')).toEqual([]);
  await page.evaluate(() => (window as any).__game.scene.getScene('ModeSelectScene').confirm());
  expect(await smallTargets(page, 'ModeSelectScene')).toEqual([]);
  await open('CaidaSelectScene');
  expect(await smallTargets(page, 'CaidaSelectScene')).toEqual([]);
  await open('ControlsScene');
  expect(await smallTargets(page, 'ControlsScene')).toEqual([]);
  await open('StatsScene');
  expect(await smallTargets(page, 'StatsScene')).toEqual([]);
  await open('ArcadeScene');
  expect(await smallTargets(page, 'ArcadeScene')).toEqual([]);
  await open('TournamentScene');
  expect(await smallTargets(page, 'TournamentScene')).toEqual([]);
  await page.evaluate(() => (window as any).__game.scene.getScene('TournamentScene').startTournament());
  await page.waitForTimeout(200);
  expect(await smallTargets(page, 'TournamentScene')).toEqual([]);
  await open('ArcadeScene');
  // The arcade can be left with a tap.
  await tapNamed(page, 'ArcadeScene', 'arcade-back');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('MenuScene'));
});

test('the pause menu, its move list and practice tools work by touch', async ({ page }) => {
  await bootGame(page);
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.stop('MenuScene');
    g.scene.start('FightScene', { mode: 'training', stageIndex: 0,
      playerChoice: { characterId: 'tilin', paletteId: 'original' }, opponentChoice: { characterId: 'cesar', paletteId: 'amethyst' } });
  });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
  expect(await smallTargets(page, 'FightScene')).toEqual([]);
  await tapNamed(page, 'FightScene', 'fight-pause');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('PauseScene'));
  await page.waitForTimeout(300);
  expect(await smallTargets(page, 'PauseScene')).toEqual([]);
  // Practice tools sit in the second column: VISOR DE ENTRADAS.
  await tap(page, 640 + 250, 250);
  expect(await game(page, `window.__game.scene.getScene('FightScene').trainingOptions.inputs`)).toBe(true);
  // MOVIMIENTOS (fifth row of the first column), then flip the page and close it.
  await tap(page, 640 - 250, 250 + 4 * 80);
  await expect.poll(() => game(page, `window.__game.scene.getScene('PauseScene').moveListOpen`)).toBe(true);
  expect(await smallTargets(page, 'PauseScene')).toEqual([]);
  await tapNamed(page, 'PauseScene', 'movelist-next');
  expect(await game(page, `window.__game.scene.getScene('PauseScene').movePage`)).toBe(1);
  await tapNamed(page, 'PauseScene', 'movelist-prev');
  expect(await game(page, `window.__game.scene.getScene('PauseScene').movePage`)).toBe(0);
  await tapNamed(page, 'PauseScene', 'movelist-close');
  await expect.poll(() => game(page, `window.__game.scene.getScene('PauseScene').moveListOpen`)).toBe(false);
  // CONTINUAR
  await tap(page, 640 - 250, 250);
  await page.waitForFunction(() => !(window as any).__game.scene.isActive('PauseScene'));
});
