import { test, expect, Page } from '@playwright/test';
import { bootGame, startFight } from './fight-helper';

const stats = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('fighter-stats') ?? 'null'));

test('the effects volume scales hits and interface sounds, not the music, and is saved', async ({ page }) => {
  await bootGame(page);
  await page.evaluate(() => { const g = (window as any).__game; g.scene.stop('MenuScene'); g.scene.start('SettingsScene'); });
  await page.waitForFunction(() => (window as any).__game.scene.isActive('SettingsScene'));
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(() => page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('SettingsScene'); return s.rows[s.selectedIndex].label;
  })).toBe('Volumen de efectos');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('tilin-audio') ?? '{}').sfx)).toBeCloseTo(0.5, 2);
  await page.waitForFunction(() => (window as any).__game.sound.getAllPlaying().some((s: any) => s.key.startsWith('music-')), null, { timeout: 15000 });
  const volumes = await page.evaluate(() => {
    const g = (window as any).__game, sound = g.sound;
    sound.play('hit-light', { volume: 0.8 });
    sound.play('menu-move', { volume: 0.4 });
    const playing = sound.getAllPlaying();
    const of = (key: string) => playing.filter((s: any) => s.key === key).pop()?.currentConfig.volume;
    const music = playing.find((s: any) => s.key === 'music-menu' || s.key === 'music-cinturao');
    return { hit: of('hit-light'), ui: of('menu-move'), music: music?.currentConfig.volume };
  });
  expect(volumes.hit).toBeCloseTo(0.4, 2);
  expect(volumes.ui).toBeCloseTo(0.2, 2);
  expect(volumes.music).toBeCloseTo(0.35, 2);
});

test('matches, the best combo and arcade clears are saved and shown in the stats screen', async ({ page }) => {
  // A whole best-of-3, the arcade ending and the stats screen: longer than the default budget.
  test.setTimeout(90000);
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu' });
  await page.evaluate(() => localStorage.removeItem('fighter-stats'));
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene');
    const p = s.player, o = s.opponent;
    // A real 2-hit combo on the CPU, held still.
    o.think = () => {};
    p.finishRound('IDLE'); o.finishRound('IDLE');
    p.x = 800; o.x = 915; p.updateFacing(o.x); o.updateFacing(p.x);
    const queue = ['lightPunch', 'heavyPunch'];
    let pending: string | null = queue.shift()!;
    const used = new Set<number>();
    p.input.getState = () => { const k = pending; pending = null; return k ? { [k]: true } : {}; };
    for (let f = 0; f < 90; f++) {
      s.update(0, 1000 / 60);
      if (p.hasHitThisSwing && !used.has(p.attackSerial) && queue.length) { used.add(p.attackSerial); pending = queue.shift()!; }
    }
  });
  // Two K.O. rounds end the match.
  await page.evaluate(() => { (window as any).__game.loop.start((window as any).__game.loop.callback); });
  for (let round = 0; round < 2; round++) {
    await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem.phase !== 'END', null, { timeout: 20000 });
    await page.waitForFunction(() => {
      const s = (window as any).__game.scene.getScene('FightScene');
      if (s.roundSystem.phase === 'FIGHT') { s.opponent.currentHealth = 0; s.player.currentHealth = s.player.maxHealth; }
      return s.roundSystem.phase === 'END';
    }, null, { timeout: 20000 });
  }
  await expect.poll(async () => (await stats(page))?.vsCpu?.wins).toBe(1);
  const saved = await stats(page);
  expect(saved.byFighter.tilin).toEqual({ wins: 1, losses: 0, draws: 0 });
  expect(saved.bestCombo).toEqual({ hits: 2, damage: 17, fighter: 'tilin' });

  // Win the final fight of the ladder (its length follows the roster) with one continue.
  await page.evaluate(async () => {
    const g = (window as any).__game;
    const { buildLadder } = await import('/src/config/arcade.ts');
    const player = { characterId: 'cesar', paletteId: 'original' };
    g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key));
    g.scene.start('ArcadeScene', { run: { player, step: buildLadder(player).length - 1, continues: 1 }, result: 'player' });
  });
  await page.waitForFunction(() => (window as any).__game.scene.isActive('ArcadeScene'));
  expect((await stats(page)).arcade).toEqual({ cesar: { clears: 1, fewestContinues: 1 } });

  // The stats screen from the main menu (fourth option).
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key));
    g.scene.start('MenuScene');
  });
  await page.waitForFunction(() => (window as any).__game.scene.isActive('MenuScene'));
  await expect.poll(() => page.evaluate(() => (window as any).__game.scene.getScene('MenuScene').introDone), { timeout: 15000 }).toBe(true);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('StatsScene'));
  const statsScreen = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('StatsScene');
    const items = s.content.list;
    const help = items.find((c: any) => c.name === 'stats-help');
    const maxBottom = Math.max(...items.filter((c: any) => c !== help).map((c: any) => c.getBounds().bottom));
    return {
      text: items.map((c: any) => c.text).filter(Boolean).join('\n'),
      maxBottom,
      helpTop: help.getBounds().top,
      helpBottom: help.getBounds().bottom,
    };
  });
  expect(statsScreen.text).toContain('1 combate · 1 victoria · 0 derrotas · 0 empates');
  expect(statsScreen.text).toContain('2 golpes · 17 de daño · con Tilin');
  expect(statsScreen.text).toContain('César: completado 1 vez · mejor: 1 continuación');
  expect(statsScreen.text).toContain('Tilin: sin completar');
  expect(statsScreen.text).toContain('Tata: sin completar');
  expect(statsScreen.maxBottom).toBeLessThan(statsScreen.helpTop);
  expect(statsScreen.helpBottom).toBeLessThanOrEqual(716);

  // Delete asks for confirmation.
  await page.keyboard.press('Delete');
  expect(await stats(page)).not.toBeNull();
  await page.keyboard.press('Delete');
  await expect.poll(() => stats(page)).toBeNull();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('MenuScene'));
});

test('practice matches are not counted and two-player results go to their own line', async ({ page }) => {
  await startFight(page, 'tilin', 'tilin', { mode: 'training' });
  await page.evaluate(async () => {
    localStorage.removeItem('fighter-stats');
    const { recordMatch } = await import('/src/systems/Stats.ts');
    recordMatch('training', 'tilin', 'player');
    recordMatch('versus', 'tilin', 'opponent');
    recordMatch('versus', 'tilin', 'player');
  });
  const saved = await stats(page);
  expect(saved.vsCpu).toEqual({ wins: 0, losses: 0, draws: 0 });
  expect(saved.versus).toEqual({ played: 2, p1: 1, p2: 1 });
});

test('Caída Libre and network stats are recorded and displayed cleanly, and the 5-step tutorial opens from ModeSelect', async ({ page }) => {
  await bootGame(page);
  await page.evaluate(async () => {
    localStorage.removeItem('fighter-stats');
    const { recordCaidaMatch, recordNetMatch, recordAssistEvent } = await import('/src/systems/Stats.ts');
    recordCaidaMatch(true, 4, 2, true);
    recordNetMatch(false);
    recordAssistEvent('called');
    recordAssistEvent('called');
    recordAssistEvent('clashes');
    recordAssistEvent('bursts');
    const g = (window as any).__game;
    g.scene.stop('MenuScene');
    g.scene.start('StatsScene');
  });
  await page.waitForFunction(() => (window as any).__game.scene.isActive('StatsScene'));
  const view = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('StatsScene');
    const items = s.content.list;
    const help = items.find((c: any) => c.name === 'stats-help');
    const maxBottom = Math.max(...items.filter((c: any) => c !== help).map((c: any) => c.getBounds().bottom));
    return {
      caida: items.find((c: any) => c.name === 'stats-caida')?.text ?? '',
      extra: items.find((c: any) => c.name === 'stats-caida-extra')?.text ?? '',
      net: items.find((c: any) => c.name === 'stats-net')?.text ?? '',
      assists: items.find((c: any) => c.name === 'stats-assists')?.text ?? '',
      maxBottom,
      helpTop: help.getBounds().top,
    };
  });
  expect(view.caida).toContain('1 partida · 1 victoria');
  expect(view.extra).toContain('K.O.s: 4 · Completos rotos: 2');
  expect(view.net).toContain('2 partidas · 1 victoria');
  expect(view.assists).toContain('Invocados: 2 · Choques: 1 · Rompe-combo: 1');
  expect(view.maxBottom).toBeLessThan(view.helpTop);

  // Open ModeSelectScene -> press H -> TutorialScene (5 steps) -> Practice
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.stop('StatsScene');
    g.scene.start('ModeSelectScene');
  });
  await page.waitForFunction(() => (window as any).__game.scene.isActive('ModeSelectScene'));
  await page.keyboard.press('KeyH');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('TutorialScene'));
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('TutorialScene').stepIndex)).toBe(4);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('FightScene'), null, { timeout: 60000 });
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('FightScene').trainingOptions.trials)).toBe(true);
});
