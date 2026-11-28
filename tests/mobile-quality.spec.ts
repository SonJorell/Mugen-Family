import { test, expect, Page } from '@playwright/test';
import { bootGame } from './fight-helper';

async function fight(page: Page) {
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key));
    g.scene.start('FightScene', { mode: 'training', stageIndex: 0,
      playerChoice: { characterId: 'tilin', paletteId: 'original' }, opponentChoice: { characterId: 'cesar', paletteId: 'amethyst' } });
  });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
  return page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene');
    return { sparks: s.impacts.constructor.name, lite: s.atmosphere.lite, motes: s.atmosphere.particles.visible };
  });
}

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 915, height: 412 } });

  test('«Rendimiento» is the default: simple sparks, no motes, fewer embers, no selection video', async ({ page }) => {
    const videos: string[] = [];
    page.on('request', r => { if (r.url().endsWith('.mp4')) videos.push(r.url()); });
    await bootGame(page);
    expect(await page.evaluate(() => (window as any).__game.scene.getScene('MenuScene').embersBack.embers?.length ?? null)).toBe(0);
    await page.evaluate(() => { const g = (window as any).__game; g.scene.stop('MenuScene'); g.scene.start('SelectionScene'); });
    await page.waitForFunction(() => (window as any).__game.scene.isActive('SelectionScene'));
    await page.waitForTimeout(800);
    expect(await page.locator('#selection-video-bg').isVisible()).toBe(false);
    expect(videos).toEqual([]);
    expect(await fight(page)).toEqual({ sparks: 'ImpactEffects', lite: true, motes: false });
  });

  test('choosing «Alta» in Configuración brings the effects back and is remembered', async ({ page }) => {
    await bootGame(page);
    await page.evaluate(() => { const g = (window as any).__game; g.scene.stop('MenuScene'); g.scene.start('SettingsScene'); });
    await page.waitForFunction(() => (window as any).__game.scene.isActive('SettingsScene'));
    const quality = () => page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('SettingsScene');
      return s.rows.find((r: any) => r.label === 'Calidad gráfica').value();
    });
    expect(await quality()).toBe('Rendimiento');
    await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('SettingsScene');
      s.rows.find((r: any) => r.label === 'Calidad gráfica').activate();
    });
    expect(await quality()).toBe('Alta');
    // Only the choice made is saved; the other options keep their device defaults.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fighter-device')!))).toEqual({ quality: 'high' });
    await page.reload();
    await page.waitForFunction(() => (window as any).__game?.scene.isActive('MenuScene'));
    expect(await fight(page)).toEqual({ sparks: 'HitEffects', lite: false, motes: true });
  });
});

test('a desktop browser keeps «Alta» by default', async ({ page }) => {
  await bootGame(page);
  expect(await fight(page)).toEqual({ sparks: 'HitEffects', lite: false, motes: true });
});
