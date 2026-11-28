import { test, expect, Page } from '@playwright/test';
import { bootGame } from './fight-helper';

/** Asset paths requested so far. */
function recordRequests(page: Page): string[] {
  const paths: string[] = [];
  page.on('request', r => { const p = decodeURIComponent(new URL(r.url()).pathname); if (p.startsWith('/assets/')) paths.push(p); });
  return paths;
}
const startFight = (page: Page, player: string, opponent: string) => page.evaluate(({ player, opponent }) => {
  const g = (window as any).__game;
  g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key));
  g.scene.start('FightScene', { mode: 'cpu', stageIndex: 0,
    playerChoice: { characterId: player, paletteId: 'original' }, opponentChoice: { characterId: opponent, paletteId: 'amethyst' } });
}, { player, opponent });
const fighting = (page: Page) => page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT', null, { timeout: 60000 });

test('the menu needs only the IDLE of each fighter; the rest loads with the fight, behind the loading screen', async ({ page }) => {
  const requests = recordRequests(page);
  await page.addInitScript(() => {
    const w = window as any; w.__loadingSeen = false;
    const tick = () => {
      const f = w.__game?.scene.getScene('FightScene');
      if (f?.children?.getByName('loading-percent')) w.__loadingSeen = true;
      if (!f?.roundSystem) setTimeout(tick, 10);
    };
    tick();
  });
  await bootGame(page);
  const atMenu = [...requests];
  // Each fighter's IDLE arrives for the versus screen; no other animation, super portrait or super sound.
  const raw = await page.evaluate(() => (window as any).__game.textures.getTextureKeys().filter((k: string) => k.includes('_RAW_')));
  expect(raw.length).toBeGreaterThan(0);
  expect(raw.every((k: string) => k.includes('_RAW_IDLE_'))).toBe(true);
  expect(atMenu.filter(p => /super-(canto|drive|build|kame|bike|tank|broom)\.wav$/.test(p))).toEqual([]);
  expect(atMenu.some(p => p.includes('/music-fight.wav'))).toBe(false);
  expect(await page.evaluate(() => (window as any).__game.textures.exists('tilin_super_portrait'))).toBe(false);

  await startFight(page, 'tilin', 'cesar');
  await fighting(page);
  expect(await page.evaluate(() => (window as any).__loadingSeen)).toBe(true);
  const keys: string[] = await page.evaluate(() => (window as any).__game.textures.getTextureKeys());
  expect(keys.some(k => k.startsWith('tilin_RAW_LIGHT_PUNCH'))).toBe(true);
  expect(keys.some(k => k.startsWith('cesar_RAW_HEAVY_KICK'))).toBe(true);
  expect(keys).toEqual(expect.arrayContaining(['tilin_super_portrait', 'cesar_super_portrait', 'cesar-drive-car']));
  // Nobody else was downloaded.
  expect(keys.some(k => /^(joako|jorell|tata|pai|mai)_RAW_(?!IDLE)/.test(k))).toBe(false);
  expect(requests.some(p => p.endsWith('super-drive.wav'))).toBe(true);
  expect(requests.some(p => p.endsWith('super-kame.wav'))).toBe(false);
  // No loading leftovers in the fight.
  expect(await page.evaluate(() => !!(window as any).__game.scene.getScene('FightScene').children.getByName('loading-percent'))).toBe(false);

  // A rematch downloads nothing new.
  const before = requests.length;
  await startFight(page, 'tilin', 'cesar');
  await fighting(page);
  expect(requests.slice(before).filter(p => !p.endsWith('.json'))).toEqual([]);
});

test('every fighter can fight after loading on demand, with its super files', async ({ page }) => {
  test.setTimeout(120000);
  await bootGame(page);
  for (const [player, opponent] of [['joako', 'jorell'], ['tata', 'pai'], ['mai', 'tilin']]) {
    await startFight(page, player, opponent);
    await fighting(page);
    const ok = await page.evaluate(({ player, opponent }) => {
      const s = (window as any).__game.scene.getScene('FightScene');
      const g = (window as any).__game;
      return [s.player, s.opponent].every((f: any) => f.registry.get('LIGHT_PUNCH')?.available)
        && g.textures.exists(`${player}_super_portrait`) && g.textures.exists(`${opponent}_super_portrait`);
    }, { player, opponent });
    expect(ok).toBe(true);
  }
  expect(await page.evaluate(() => (window as any).__game.textures.exists('pai-tank'))).toBe(true);
  expect(await page.evaluate(() => (window as any).__game.cache.audio.exists('super-broom'))).toBe(true);
});
