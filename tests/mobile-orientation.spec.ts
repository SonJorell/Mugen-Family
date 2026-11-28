import { test, expect, Page } from '@playwright/test';
import { bootGame } from './fight-helper';

const PORTRAIT = { width: 412, height: 915 };
const LANDSCAPE = { width: 915, height: 412 };

const overlayVisible = (page: Page) => page.locator('#rotate-overlay').isVisible();

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: PORTRAIT });

  test('upright shows «Gira el teléfono»; turned sideways the game is playable', async ({ page }) => {
    await bootGame(page);
    await expect(page.locator('#rotate-overlay')).toBeVisible();
    await expect(page.locator('#rotate-overlay h1')).toHaveText('Gira el teléfono');
    await expect(page.locator('#rotate-fullscreen')).toBeVisible();
    await page.setViewportSize(LANDSCAPE);
    await expect.poll(() => overlayVisible(page)).toBe(false);
    // The canvas fills the height of the phone in landscape (16:9 inside 915×412).
    // Phaser resizes the canvas on its next frame: wait for it.
    await expect.poll(async () => (await page.locator('canvas').boundingBox())!.height).toBeGreaterThan(400);
  });

  test('turning the phone upright during a fight pauses it', async ({ page }) => {
    await page.setViewportSize(LANDSCAPE);
    await bootGame(page);
    await page.evaluate(() => {
      const game = (window as any).__game;
      game.scene.stop('MenuScene');
      game.scene.start('FightScene', { mode: 'cpu', stageIndex: 0,
        playerChoice: { characterId: 'tilin', paletteId: 'original' }, opponentChoice: { characterId: 'cesar', paletteId: 'amethyst' } });
    });
    await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
    expect(await page.evaluate(() => (window as any).__game.scene.isActive('PauseScene'))).toBe(false);
    await page.setViewportSize(PORTRAIT);
    await expect.poll(() => overlayVisible(page)).toBe(true);
    await page.waitForFunction(() => (window as any).__game.scene.isActive('PauseScene'));
    expect(await page.evaluate(() => (window as any).__game.scene.isPaused('FightScene'))).toBe(true);
    await page.setViewportSize(LANDSCAPE);
    await expect.poll(() => overlayVisible(page)).toBe(false);
    // Still paused until the player chooses to continue.
    expect(await page.evaluate(() => (window as any).__game.scene.isActive('PauseScene'))).toBe(true);
  });

  test('the page cannot zoom or scroll and keeps clear of notches', async ({ page }) => {
    await page.setViewportSize(LANDSCAPE);
    await bootGame(page);
    const viewport = await page.locator('meta[name=viewport]').getAttribute('content');
    expect(viewport).toContain('viewport-fit=cover');
    expect(viewport).toContain('user-scalable=no');
    const css = await page.evaluate(() => ({
      body: getComputedStyle(document.body).touchAction,
      canvas: getComputedStyle(document.querySelector('canvas')!).touchAction,
      overscroll: getComputedStyle(document.body).overscrollBehaviorY,
      padding: [...document.styleSheets].flatMap(s => [...s.cssRules]).map(r => r.cssText).join(' '),
    }));
    expect(css.body).toBe('none');
    expect(css.canvas).toBe('none');
    expect(css.overscroll).toBe('none');
    expect(css.padding).toContain('safe-area-inset-left');
  });

  test('entering fullscreen asks Android for landscape, and a refusal (iOS) is harmless', async ({ page }) => {
    await page.setViewportSize(LANDSCAPE);
    await page.addInitScript(() => {
      (window as any).__locks = [];
      Object.defineProperty(screen.orientation, 'lock', { configurable: true, value: (o: string) => { (window as any).__locks.push(o); return Promise.reject(new Error('not supported')); } });
    });
    await bootGame(page);
    await page.evaluate(() => (window as any).__game.scale.emit('enterfullscreen'));
    expect(await page.evaluate(() => (window as any).__locks)).toEqual(['landscape']);
    expect(await page.evaluate(() => (window as any).__game.scene.isActive('MenuScene'))).toBe(true);
  });
});

test('a desktop window taller than wide never shows the rotate notice', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 900 });
  await bootGame(page);
  expect(await overlayVisible(page)).toBe(false);
});
