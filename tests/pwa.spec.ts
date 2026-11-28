import { test, expect, Page } from '@playwright/test';
import { ChildProcess, execSync, spawn } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootGame } from './fight-helper';

test('the page links a landscape, fullscreen web app manifest with its icons', async ({ page, request }) => {
  await bootGame(page);
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifestUrl = new URL(href!, page.url()).href;
  const manifest = await (await request.get(manifestUrl)).json();
  expect(manifest).toMatchObject({ name: 'Fighter Family', display: 'fullscreen', orientation: 'landscape', start_url: '.', scope: '.' });
  const sizes = manifest.icons.map((i: any) => `${i.sizes}:${i.purpose}`);
  expect(sizes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));
  for (const icon of manifest.icons) {
    const response = await request.get(new URL(icon.src, manifestUrl).href);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('image/png');
  }
  // The development server never registers the service worker.
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});

/**
 * The real build, served under the GitHub Pages path: the service worker caches the shell on the
 * first visit and each fighter the first time it fights; then the game opens and fights offline.
 */
test.describe('installed build', () => {
  test.setTimeout(240000);
  const PORT = 4327, BASE = '/Mugen-Family/', OUT = join('test-results', 'pwa-dist');
  let server: ChildProcess | undefined;

  test.beforeAll(async () => {
    test.setTimeout(240000);
    execSync(`npx vite build --outDir ${OUT} --emptyOutDir`, { env: { ...process.env, BASE_PATH: BASE }, stdio: 'ignore' });
    // Like fight-helper: expose the game to the test at the bundle, not in the app.
    const bundle = readdirSync(join(OUT, 'assets')).find(f => /^index-.*\.js$/.test(f))!;
    const path = join(OUT, 'assets', bundle);
    const source = readFileSync(path, 'utf8');
    const patched = source.replace(/new (\w+)\.Game\(/, 'window.__game=new $1.Game(');
    expect(patched).not.toBe(source);
    writeFileSync(path, patched);
    server = spawn('npx', ['vite', 'preview', '--outDir', OUT, '--base', BASE, '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
      { shell: true, stdio: 'ignore', env: { ...process.env, BASE_PATH: BASE }, detached: process.platform !== 'win32' });
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}${BASE}`)).ok) return; } catch { /* starting */ }
      await new Promise(r => setTimeout(r, 500));
    }
    throw new Error('vite preview did not start');
  });

  test.afterAll(() => {
    if (!server?.pid) return;
    if (process.platform === 'win32') execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore' });
    else process.kill(-server.pid, 'SIGTERM');   // the whole group: the shell and vite preview
  });

  const fight = async (page: Page) => {
    await page.evaluate(() => {
      const g = (window as any).__game;
      g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key));
      g.scene.start('FightScene', { mode: 'cpu', stageIndex: 0,
        playerChoice: { characterId: 'tilin', paletteId: 'original' }, opponentChoice: { characterId: 'cesar', paletteId: 'amethyst' } });
    });
    await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT', null, { timeout: 90000 });
  };

  test('after one online visit and fight, the menu and that fight work offline', async ({ page, context }) => {
    const url = `http://127.0.0.1:${PORT}${BASE}`;
    await page.goto(url);
    await page.waitForFunction(() => (window as any).__game?.scene.isActive('MenuScene'), null, { timeout: 90000 });
    // The worker installs (shell downloaded) and takes control of the page.
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).active, null, { timeout: 90000 });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
    expect(await page.evaluate(() => navigator.serviceWorker.controller!.scriptURL)).toContain(`${BASE}sw.js`);
    await fight(page);
    await page.waitForTimeout(1500);   // let the runtime cache finish its writes

    await context.setOffline(true);
    const failed: string[] = [];
    page.on('requestfailed', r => failed.push(r.url()));
    await page.reload();
    await page.waitForFunction(() => (window as any).__game?.scene.isActive('MenuScene'), null, { timeout: 90000 });
    await fight(page);
    expect(await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('FightScene');
      return s.player.registry.get('LIGHT_PUNCH')?.available && s.opponent.registry.get('LIGHT_PUNCH')?.available;
    })).toBe(true);
    // Only optional streaming music (the MP3 songs and the selection video) may be missing offline.
    expect(failed.filter(u => !/\.(mp3|mp4)$/.test(new URL(u).pathname))).toEqual([]);
    await context.setOffline(false);
  });
});
