import { test, expect, Page } from '@playwright/test';
import { bootGame } from './fight-helper';

const arcade = (page: Page) => page.evaluate(() => {
  const s = (window as any).__game.scene.getScene('ArcadeScene');
  return { active: (window as any).__game.scene.isActive('ArcadeScene'), view: s.view, run: s.run,
    ladder: s.ladder.map((st: any) => ({ id: st.opponent.characterId, difficulty: st.difficulty, boss: st.boss })) };
});
const fightData = (page: Page) => page.evaluate(() => {
  const s = (window as any).__game.scene.getScene('FightScene');
  return { opponent: s.opponentChoice.characterId, difficulty: s.opponent.difficulty, arcade: s.getMatchData().arcade };
});

async function openArcade(page: Page) {
  await bootGame(page);
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => page.evaluate(() => (window as any).__game.scene.getScene('MenuScene').selectedIndex)).toBe(1);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('ArcadeScene'));
}

/** Ends the running arcade fight as if its deciding round had just finished. */
async function finishFight(page: Page, winner: 'player' | 'opponent') {
  await page.waitForFunction(() => {
    const g = (window as any).__game;
    return g.scene.isActive('FightScene') && g.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT';
  }, null, { timeout: 15000 });
  await page.evaluate(w => (window as any).__game.scene.getScene('FightScene').leaveMatch(w), winner);
  await page.waitForFunction(() => (window as any).__game.scene.isActive('ArcadeScene'));
}

test('arcade: pick a fighter, climb a ladder of rising difficulty, continue after a loss, and reach the ending and credits', async ({ page }) => {
  test.setTimeout(240000); // Every rival, the mirror, the boss and one continue.
  await openArcade(page);
  expect((await arcade(page)).view).toBe('pick');
  await page.keyboard.press('ArrowDown');            // colour: Amatista
  await page.keyboard.press('Enter');
  const ladder = await arcade(page);
  expect(ladder.view).toBe('ladder');
  expect(ladder.run).toEqual({ player: { characterId: 'tilin', paletteId: 'amethyst' }, step: 0, continues: 0 });
  expect(ladder.ladder).toEqual([
    { id: 'cesar', difficulty: 'easy', boss: false },
    { id: 'joako', difficulty: 'easy', boss: false },
    { id: 'jorell', difficulty: 'normal', boss: false },
    { id: 'tata', difficulty: 'normal', boss: false },
    { id: 'pai', difficulty: 'normal', boss: false },
    { id: 'mai', difficulty: 'normal', boss: false },
    { id: 'tilin', difficulty: 'hard', boss: false },
    { id: 'cesar', difficulty: 'hard', boss: true },
  ]);

  // Fight 1 against an easy César, and win.
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('FightScene'));
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
  expect(await fightData(page)).toMatchObject({ opponent: 'cesar', difficulty: 'easy', arcade: { step: 0 } });
  await finishFight(page, 'player');
  expect(await arcade(page)).toMatchObject({ view: 'ladder', run: { step: 1, continues: 0 } });

  // Fight 2 (Joako, easy): lose, continue, and win the rematch.
  await page.keyboard.press('Enter');
  await finishFight(page, 'opponent');
  expect(await arcade(page)).toMatchObject({ view: 'continue', run: { step: 1 } });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('FightScene'));
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
  expect(await fightData(page)).toMatchObject({ opponent: 'joako', difficulty: 'easy', arcade: { step: 1, continues: 1 } });
  await finishFight(page, 'player');

  for (let step = 2; step < ladder.ladder.length - 1; step++) {
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT');
    expect(await fightData(page)).toMatchObject({ opponent: ladder.ladder[step].id, difficulty: ladder.ladder[step].difficulty, arcade: { step } });
    await finishFight(page, 'player');
  }

  // Final boss on hard, then the ending and the credits.
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('FightScene'));
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
  expect(await fightData(page)).toMatchObject({ opponent: 'cesar', difficulty: 'hard' });
  await finishFight(page, 'player');
  expect((await arcade(page)).view).toBe('ending');
  const ending = await page.evaluate(() => (window as any).__game.scene.getScene('ArcadeScene').content.list
    .map((c: any) => c.text).filter(Boolean).join('\n'));
  expect(ending).toContain('¡CAMPEÓN!');
  expect(ending).toContain('canción de Tilin');
  expect(ending).toContain('1 continuación');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('CreditsScene'));
  const credits = await page.evaluate(() => (window as any).__game.scene.getScene('CreditsScene').roll.list.map((c: any) => c.text).join('\n'));
  expect(credits).toContain('ImageGen');
  expect(credits).toContain('scripts/generate-music.mjs');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('MenuScene'));
});

test('arcade keeps all fighter cards, Arica route map and the ladder start button within the playable screen', async ({ page }) => {
  await openArcade(page);
  const bounds = () => page.evaluate(() => (window as any).__game.scene.getScene('ArcadeScene').content.list
    // Fighter tiles only (the buttons and map are named arcade-…).
    .filter((c: any) => c.input?.enabled && !c.name?.startsWith('arcade-')).map((c: any) => {
      const b = c.getBounds(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    }));
  const cards = await bounds(); expect(cards).toHaveLength(7);
  for (const b of cards) { expect(b.left).toBeGreaterThanOrEqual(24); expect(b.right).toBeLessThanOrEqual(1256); }
  // The illustrated Arica map is visible in the right panel and updates the route dynamically per fighter.
  const routeCheck = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('ArcadeScene');
    const map = s.content.getByName('arcade-map');
    const mb = map ? map.getBounds() : null;
    const tilinRoute = s.getPreviewLadder().map((st: any) => `${st.opponent.characterId}@${st.stageIndex}`);
    return { hasMap: !!mb && mb.width >= 600 && mb.height >= 400, tilinRoute };
  });
  expect(routeCheck.hasMap).toBe(true);
  await page.keyboard.press('ArrowRight'); // César
  const cesarRoute = await page.evaluate(() =>
    (window as any).__game.scene.getScene('ArcadeScene').getPreviewLadder().map((st: any) => `${st.opponent.characterId}@${st.stageIndex}`),
  );
  expect(cesarRoute).not.toEqual(routeCheck.tilinRoute);
  expect(cesarRoute[0]).toMatch(/^tilin@/);
  expect(cesarRoute[cesarRoute.length - 1]).toBe('tilin@0'); // Final boss crowns El Morro (stage 0)
  await page.keyboard.press('ArrowLeft'); // Back to Tilin
  await page.keyboard.press('Enter');
  const fight = await page.evaluate(() => {
    const b = (window as any).__game.scene.getScene('ArcadeScene').content.getByName('arcade-fight').getBounds();
    return { top: b.top, bottom: b.bottom };
  });
  expect(fight.bottom).toBeLessThan(660);
});

test('arcade: losing offers continue or menu, and Esc returns to the main menu', async ({ page }) => {
  await openArcade(page);
  await page.keyboard.press('ArrowRight');           // César
  await page.keyboard.press('Enter');
  expect((await arcade(page)).ladder[0]).toEqual({ id: 'tilin', difficulty: 'easy', boss: false });
  await page.keyboard.press('Enter');
  await finishFight(page, 'opponent');
  expect((await arcade(page)).view).toBe('continue');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('MenuScene'));
});

test('arcade: a real best-of-3 knockout returns to the ladder, and the pause keeps the arcade run', async ({ page }) => {
  await openArcade(page);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
  // Pause → restart keeps the arcade data.
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('PauseScene'));
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
  expect((await fightData(page)).arcade).toMatchObject({ step: 0 });
  for (let round = 0; round < 2; round++) {
    await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
    // Keep the rival at zero until the round closes: a CPU super in progress delays the K.O.
    await page.waitForFunction(() => {
      const s = (window as any).__game.scene.getScene('FightScene');
      if (s.roundSystem.phase === 'FIGHT') { s.opponent.currentHealth = 0; s.player.currentHealth = s.player.maxHealth; }
      return s.roundSystem.phase === 'END';
    }, null, { timeout: 15000 });
  }
  await page.waitForFunction(() => (window as any).__game.scene.isActive('ArcadeScene'), null, { timeout: 15000 });
  expect(await arcade(page)).toMatchObject({ view: 'ladder', run: { step: 1 } });
});

test('survival mode: M switches Arcade into endless streak mode and saves best streak on loss', async ({ page }) => {
  await openArcade(page);
  await page.evaluate(() => localStorage.removeItem('fighter-stats'));
  await page.keyboard.press('KeyM');
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('ArcadeScene').survival)).toBe(true);
  await page.keyboard.press('Enter');
  expect(await arcade(page)).toMatchObject({ view: 'ladder', run: { step: 0, survival: true } });
  await page.keyboard.press('Enter');
  await finishFight(page, 'player');
  expect(await arcade(page)).toMatchObject({ view: 'ladder', run: { step: 1, survival: true } });
  await page.keyboard.press('Enter');
  await finishFight(page, 'opponent');
  expect(await arcade(page)).toMatchObject({ view: 'continue', run: { step: 1, survival: true } });
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem('fighter-stats') ?? '{}').survivalBest);
  expect(best).toEqual({ streak: 1, fighter: 'tilin' });
});
