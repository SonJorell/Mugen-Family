import { test, expect, Page } from '@playwright/test';
import { bootGame, startFight } from './fight-helper';

const music = (page: Page) => page.evaluate(() => {
  const g = (window as any).__game;
  const playing = g.sound.sounds.filter((s: any) => s.key.startsWith('music-') && !s.pendingRemove && (s.isPlaying || s.isPaused));
  const s = playing[playing.length - 1];
  return s ? { key: s.key, playing: s.isPlaying, paused: s.isPaused, mute: s.currentConfig.mute, volume: s.currentConfig.volume,
    marker: s.currentMarker ? { start: s.currentMarker.start, duration: s.currentMarker.duration, loop: s.currentMarker.config.loop } : null,
    count: playing.length } : null;
});

test('the menu plays the original track and never asks for «Cinturão de Elite» (CAL-07)', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', r => { if (r.url().includes('cinturao')) requested.push(r.url()); });
  // An old save that chose the removed song falls back to the original track.
  await page.addInitScript(() => localStorage.setItem('tilin-audio', JSON.stringify({ menuTrack: 'cinturao' })));
  await bootGame(page);
  // Browsers keep audio locked until the first key or click, like a real player's first input.
  await page.keyboard.press('Shift');
  await expect.poll(async () => (await music(page))?.key, { timeout: 30000 }).toBe('music-menu');
  expect((await music(page))!.count).toBe(1);
  expect(requested).toEqual([]);
  // The song is no longer in public/, so it cannot reach the build.
  expect((await page.request.get('/assets/audio/cinturao-de-elite.mp3')).headers()['content-type'] ?? '').not.toContain('audio');
});

test('the menu plays its track and the fight keeps its own music', async ({ page }) => {
  await bootGame(page);
  await page.keyboard.press('Shift');
  await expect.poll(async () => (await music(page))?.key, { timeout: 30000 }).toBe('music-menu');
  // Volume and mute are only changed in Configuración (see settings.spec.ts).
  // Into a fight: «Hardline Beatdown», alone and without its silent ends; pausing the fight pauses it.
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.stop('MenuScene');
    g.scene.start('FightScene', { mode: 'training' });
  });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 20000 });
  await expect.poll(async () => (await music(page))?.key, { timeout: 30000 }).toBe('music-hardline');
  expect((await music(page))!.count).toBe(1);
  expect((await music(page))!.marker).toEqual({ start: 0.08, duration: expect.closeTo(170.62, 2), loop: true });
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await music(page))?.paused).toBe(true);
  // Back to the menu: its track again.
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key));
    g.scene.start('MenuScene');
  });
  await expect.poll(async () => (await music(page))?.key).toBe('music-menu');
});

test('Configuración shows the menu music as «Original» with nothing else to choose', async ({ page }) => {
  await bootGame(page);
  await page.evaluate(() => { const g = (window as any).__game; g.scene.stop('MenuScene'); g.scene.start('SettingsScene'); });
  await page.waitForFunction(() => (window as any).__game.scene.isActive('SettingsScene'));
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown');
  const row = () => page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('SettingsScene'), r = s.rows[s.selectedIndex];
    return { label: r.label, value: r.value(), choice: !!(r.activate || r.adjust) };
  });
  await expect.poll(row).toEqual({ label: 'Música del menú', value: 'Original', choice: false });
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await music(page))?.key).toBe('music-menu');
});

test('the credits name the music and the open font licences', async ({ page }) => {
  await startFight(page, 'tilin', 'tilin', { mode: 'training' });
  const credits = await page.evaluate(async () => (await import('/src/config/arcade.ts')).CREDITS.flatMap((c: any) => c.lines).join('\n'));
  expect(credits).not.toContain('Cinturão de Elite');
  expect(credits).toContain('pista original sintetizada');
  expect(credits).toContain('Hardline Beatdown');
  expect(credits).toContain('Black Ops One');
  expect(credits).toContain('SIL Open Font License');
});

test('the names and titles use Black Ops One; Edo SZ is out of the build', async ({ page }) => {
  await bootGame(page);
  const fonts = await page.evaluate(async () => {
    const f = await import('/src/ui/fonts.ts');
    return { name: f.FONT_NAME, impact: f.FONT_IMPACT, loaded: document.fonts.check("20px 'Black Ops One'") };
  });
  expect(fonts.name.startsWith("'Black Ops One'")).toBe(true);
  expect(fonts.impact.startsWith("'Black Ops One'")).toBe(true);
  expect(fonts.name + fonts.impact).not.toContain('Edo SZ');
  expect(fonts.loaded).toBe(true);
  expect((await page.request.get('/assets/fonts/edosz.ttf')).headers()['content-type'] ?? '').not.toContain('font');
});

test('Configuración switches the fight music to the original track and remembers it', async ({ page }) => {
  await bootGame(page);
  await page.evaluate(() => { const g = (window as any).__game; g.scene.stop('MenuScene'); g.scene.start('SettingsScene'); });
  await page.waitForFunction(() => (window as any).__game.scene.isActive('SettingsScene'));
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(() => page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('SettingsScene'); return s.rows[s.selectedIndex].label;
  })).toBe('Música de combate');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tilin-audio') ?? '{}').fightTrack)).toBe('original');
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key));
    g.scene.start('FightScene', { mode: 'training' });
  });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 20000 });
  await expect.poll(async () => (await music(page))?.key, { timeout: 15000 }).toBe('music-fight');
});

test('if «Hardline Beatdown» cannot load, the fight plays the original track', async ({ page }) => {
  await page.route('**/hardline-beatdown.mp3', route => route.abort());
  await bootGame(page);
  await page.keyboard.press('Shift');
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key));
    g.scene.start('FightScene', { mode: 'training' });
  });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 20000 });
  await expect.poll(async () => (await music(page))?.key, { timeout: 30000 }).toBe('music-fight');
  expect((await music(page))!.count).toBe(1);
});
