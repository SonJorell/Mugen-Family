import { test, expect } from '@playwright/test';
import { bootGame } from './fight-helper';

test('Local Tournament mode runs a 4-player bracket through FightScene to a crowned champion', async ({ page }) => {
  test.setTimeout(90000);
  await bootGame(page);

  // Open ModeSelectScene and jump into TournamentScene via T shortcut
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.stop('MenuScene');
    g.scene.start('ModeSelectScene');
  });
  await page.waitForFunction(() => (window as any).__game.scene.isActive('ModeSelectScene'));
  await page.keyboard.press('KeyT');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('TournamentScene'));

  // Toggle 4 -> 8 -> 4, customize seed #1 assist & music
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('TournamentScene').bracketSize)).toBe(4);
  await page.keyboard.press('KeyT');
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('TournamentScene').bracketSize)).toBe(8);
  await page.keyboard.press('KeyT');
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('TournamentScene').bracketSize)).toBe(4);
  await page.keyboard.press('KeyR');
  await page.keyboard.press('KeyM');

  // Start the 4-player bracket -> view='bracket'
  await page.keyboard.press('Enter');
  const bracketInfo = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('TournamentScene');
    return { view: s.view, rounds: s.tournament?.rounds.map((r: any[]) => r.length) };
  });
  expect(bracketInfo.view).toBe('bracket');
  expect(bracketInfo.rounds).toEqual([2, 1]);

  // Launch Semifinal 1 (Human vs CPU) into FightScene and win 2 rounds
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('FightScene'), null, { timeout: 60000 });
  for (let round = 0; round < 2; round++) {
    await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase !== 'END', null, { timeout: 25000 });
    await page.waitForFunction(() => {
      const s = (window as any).__game.scene.getScene('FightScene');
      if (s?.roundSystem?.phase === 'FIGHT') {
        s.opponent.currentHealth = 0;
        s.player.currentHealth = s.player.maxHealth;
      }
      return s?.roundSystem?.phase === 'END';
    }, null, { timeout: 25000 });
  }

  // FightScene automatically returns to TournamentScene with Semifinal 1 winner in the Final!
  await page.waitForFunction(() => (window as any).__game.scene.isActive('TournamentScene'), null, { timeout: 25000 });
  const afterSf1 = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('TournamentScene');
    return {
      view: s.view,
      sf1Winner: s.tournament.rounds[0][0].winner,
      finalHasA: !!s.tournament.rounds[1][0].a,
      finalHasB: !!s.tournament.rounds[1][0].b,
    };
  });
  expect(afterSf1.view).toBe('bracket');
  expect(afterSf1.sf1Winner).toBe('a');
  expect(afterSf1.finalHasA).toBe(true);
  expect(afterSf1.finalHasB).toBe(false);

  // Semifinal 2 is CPU vs CPU: pressing Enter simulates it immediately and populates Final slot B!
  await page.keyboard.press('Enter');
  const afterSf2 = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('TournamentScene');
    return {
      sf2Winner: s.tournament.rounds[0][1].winner,
      finalHasB: !!s.tournament.rounds[1][0].b,
    };
  });
  expect(['a', 'b']).toContain(afterSf2.sf2Winner);
  expect(afterSf2.finalHasB).toBe(true);

  // Resolve the Final via TournamentScene result handoff -> Champion screen!
  await page.evaluate(() => {
    const g = (window as any).__game;
    const s = g.scene.getScene('TournamentScene');
    s.tournament.activeMatch = { round: 1, index: 0 };
    g.scene.start('TournamentScene', { tournament: s.tournament, result: 'player' });
  });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('TournamentScene')?.view === 'champion');
  const champ = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('TournamentScene');
    return {
      hasChamp: !!s.tournament?.champion,
      bannerText: s.content.list.find((o: any) => o.name === 'tourney-champion-name')?.text ?? '',
    };
  });
  expect(champ.hasChamp).toBe(true);
  expect(champ.bannerText.length).toBeGreaterThan(0);
});
