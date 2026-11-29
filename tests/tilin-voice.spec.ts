import { test, expect, Page } from '@playwright/test';
import { bootGame, startFight } from './fight-helper';

/** Voice keys started by the fight, in order (every fighter's voice, newest last). */
const spoken = (page: Page) => page.evaluate(() => {
  const s = (window as any).__game.scene.getScene('FightScene');
  return { player: [...(s.player.voice?.history ?? [])], opponent: [...(s.opponent.voice?.history ?? [])], hasOpponentVoice: !!s.opponent.voice };
});

/** Runs the fight a number of frames by hand (the loop is stopped by startFight). */
const step = (page: Page, frames: number) => page.evaluate(n => {
  const s = (window as any).__game.scene.getScene('FightScene');
  for (let i = 0; i < n; i++) s.update(0, 1000 / 60);
}, frames);

test('the voice lines are not downloaded at start, only with a fight with Tilin', async ({ page }) => {
  const voice: string[] = [];
  page.on('request', r => { if (r.url().includes('/voice/')) voice.push(r.url()); });
  await bootGame(page);
  expect(voice).toEqual([]);
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.stop('MenuScene');
    g.scene.start('FightScene', { mode: 'training', playerChoice: { characterId: 'tilin', paletteId: 'original' }, opponentChoice: { characterId: 'cesar', paletteId: 'amethyst' } });
  });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
  const lines = await page.evaluate(async () => (await import('/src/config/voices.ts')).FIGHTER_VOICES.tilin);
  const files = Object.values(lines).flat().map((l: any) => l.file);
  expect(files.length).toBeGreaterThanOrEqual(20);
  for (const file of files) expect(await page.evaluate(f => (window as any).__game.cache.audio.exists(`voice-tilin-${f}`), file)).toBe(true);
});

test('each moment of a fight plays its Tilin line, variants in turn, one at a time', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu' });
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene');
    s.opponent.think = () => {};
    s.player.finishRound('IDLE'); s.opponent.finishRound('IDLE');
    s.player.x = 600; s.opponent.x = 1100;      // out of reach: the swings miss
    s.player.voice.history.length = 0;          // forget the round call (checked in another test)
  });
  const attack = async (name: string) => {
    await page.evaluate(n => (window as any).__game.scene.getScene('FightScene').player.executeAttack(n), name);
    await step(page, 50);
  };
  await attack('LIGHT_PUNCH'); await attack('LIGHT_PUNCH'); await attack('LIGHT_PUNCH'); await attack('LIGHT_PUNCH');
  await attack('HEAVY_PUNCH'); await attack('HEAVY_PUNCH');
  await attack('LIGHT_KICK'); await attack('HEAVY_KICK');
  expect((await spoken(page)).player).toEqual([
    'voice-tilin-light-1', 'voice-tilin-light-2', 'voice-tilin-light-3', 'voice-tilin-light-1',
    'voice-tilin-heavy-1', 'voice-tilin-heavy-2', 'voice-tilin-kick-1', 'voice-tilin-kick-2',
  ]);
  // One line at a time: a new line cuts the previous one.
  const playing = await page.evaluate(() => (window as any).__game.sound.sounds
    .filter((s: any) => s.key.startsWith('voice-tilin-') && s.isPlaying && !s.pendingRemove).length);
  expect(playing).toBeLessThanOrEqual(1);

  // Taken hits: an ordinary hit, then a knockdown.
  await page.evaluate(() => {
    const p = (window as any).__game.scene.getScene('FightScene').player;
    p.finishRound('IDLE'); p.currentHealth = p.maxHealth;
    p.receiveHit(8, 20, 100, false, true);
  });
  await step(page, 40);
  await page.evaluate(() => {
    const p = (window as any).__game.scene.getScene('FightScene').player;
    p.finishRound('IDLE'); p.receiveHit(8, 20, 100, true, true);
  });
  await step(page, 120);
  const afterHits = (await spoken(page)).player.slice(-2);
  expect(afterHits).toEqual(['voice-tilin-hurt-1', 'voice-tilin-knockdown-1']);

  // Taunt with the player's own input (P).
  await page.evaluate(() => {
    const p = (window as any).__game.scene.getScene('FightScene').player;
    p.finishRound('IDLE');
    let once = true;
    p.input.getState = () => { const t = once; once = false; return t ? { taunt: true } : {}; };
  });
  await step(page, 5);
  expect((await spoken(page)).player.at(-1)).toBe('voice-tilin-taunt-1');

  // César tiene su propia voz (y jamás reproduce líneas de Tilin).
  const s = await spoken(page);
  expect(s.hasOpponentVoice).toBe(true);
  expect(s.opponent.every((k: string) => k.startsWith('voice-cesar-'))).toBe(true);
});

test('the sonic wave and the super announce themselves, and the round and result lines play', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu' });
  // The round intro: Tilin calls it after the announcer (its timer may still be pending).
  await page.evaluate(() => { (window as any).__game.loop.start((window as any).__game.loop.callback); });
  await expect.poll(async () => (await spoken(page)).player, { timeout: 5000 }).toContain('voice-tilin-round-1');
  await page.evaluate(() => { (window as any).__game.loop.stop(); });
  const result = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), p = s.player, o = s.opponent;
    o.think = () => {};
    p.finishRound('IDLE'); o.finishRound('IDLE');
    p.x = 800; o.x = 1000; p.updateFacing(o.x); o.updateFacing(p.x);
    p.gainEnergy(100); p.executeAttack('SPECIAL_ATTACK');
    for (let i = 0; i < 120 && !s.superMove.active; i++) s.update(0, 1000 / 60);
    return { superActive: s.superMove.active, said: [...p.voice.history] };
  });
  expect(result.said).toContain('voice-tilin-special-1');
  expect(result.superActive).toBe(true);
  expect(result.said.at(-1)).toBe('voice-tilin-super-1');
});

test('Tilin says the victory line when winning and César says his own defeat line', async ({ page }) => {
  test.setTimeout(90000);
  await startFight(page, 'cesar', 'tilin', { mode: 'cpu' });
  expect((await spoken(page)).hasOpponentVoice).toBe(true);
  await page.evaluate(() => { (window as any).__game.loop.start((window as any).__game.loop.callback); });
  // Tilin (the CPU here) wins two rounds.
  for (let round = 0; round < 2; round++) {
    await page.waitForFunction(() => {
      const s = (window as any).__game.scene.getScene('FightScene');
      if (s.roundSystem.phase === 'FIGHT') { s.player.currentHealth = 0; s.opponent.currentHealth = s.opponent.maxHealth; }
      return s.roundSystem.phase === 'END';
    }, null, { timeout: 30000 });
    if (round === 0) await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem.phase !== 'END', null, { timeout: 30000 });
  }
  await expect.poll(async () => (await spoken(page)).opponent.at(-1), { timeout: 10000 }).toBe('voice-tilin-victory-1');
  await expect.poll(async () => (await spoken(page)).player.at(-1), { timeout: 10000 }).toBe('voice-cesar-defeat-1');
});

test('Tilin says the defeat line when losing the match', async ({ page }) => {
  test.setTimeout(90000);
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu' });
  await page.evaluate(() => { (window as any).__game.loop.start((window as any).__game.loop.callback); });
  for (let round = 0; round < 2; round++) {
    await page.waitForFunction(() => {
      const s = (window as any).__game.scene.getScene('FightScene');
      if (s.roundSystem.phase === 'FIGHT') { s.player.currentHealth = 0; s.opponent.currentHealth = s.opponent.maxHealth; }
      return s.roundSystem.phase === 'END';
    }, null, { timeout: 30000 });
    if (round === 0) await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem.phase !== 'END', null, { timeout: 30000 });
  }
  await expect.poll(async () => (await spoken(page)).player.at(-1), { timeout: 10000 }).toBe('voice-tilin-defeat-1');
});
