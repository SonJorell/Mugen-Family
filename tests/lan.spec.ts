import { test, expect, Browser, Page } from '@playwright/test';
import { ChildProcess, execSync, spawn } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootGame } from './fight-helper';

/**
 * Network play (NET-LAN & serverless WebRTC P2P) with the real room server (scripts/lan-server.mjs)
 * serving a real build, and two browsers: the host simulates, the guest sends buttons and draws
 * what the host sends.
 */
test.describe('on the local network', () => {
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(240000);
  const PORT = 4341, OUT = join('test-results', 'lan-dist');
  let server: ChildProcess | undefined;

  test.beforeAll(async () => {
    test.setTimeout(240000);
    execSync(`npx vite build --outDir ${OUT} --emptyOutDir`, { stdio: 'ignore' });
    // Like fight-helper: expose the game to the test at the bundle, not in the app.
    const bundle = readdirSync(join(OUT, 'assets')).find(f => /^index-.*\.js$/.test(f))!;
    const path = join(OUT, 'assets', bundle), source = readFileSync(path, 'utf8');
    const patched = source.replace(/new (\w+)\.Game\(/, 'window.__game=new $1.Game(');
    expect(patched).not.toBe(source);
    writeFileSync(path, patched);
    server = spawn(process.execPath, ['scripts/lan-server.mjs', String(PORT)], { stdio: 'ignore', env: { ...process.env, LAN_DIST: OUT } });
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) return; } catch { /* starting */ }
      await new Promise(r => setTimeout(r, 250));
    }
    throw new Error('lan-server did not start');
  });
  test.afterAll(() => { server?.kill(); });

  async function open(browser: Browser): Promise<Page> {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForFunction(() => (window as any).__game?.scene.isActive('MenuScene'), null, { timeout: 90000 });
    return page;
  }
  const lobby = (page: Page, setup: object) => page.evaluate(setup => {
    const g = (window as any).__game; g.scene.stop('MenuScene'); g.scene.start('LobbyScene', { setup });
  }, setup);
  const L = (page: Page, code: string) => page.evaluate(code => new Function('s', code)((window as any).__game.scene.getScene('LobbyScene')), code);

  /** Host creates a room, the guest finds it in the list and joins, picks César; returns both pages. */
  async function room(browser: Browser, setup: object) {
    const host = await open(browser), guest = await open(browser);
    await lobby(host, setup); await lobby(guest, setup);
    await host.waitForFunction(() => (window as any).__game.scene.getScene('LobbyScene').view === 'menu');
    await L(host, 's.createRoom()');
    await host.waitForFunction(() => (window as any).__game.scene.getScene('LobbyScene').view === 'room');
    const code = await host.evaluate(() => (window as any).__game.scene.getScene('LobbyScene').client.code) as string;
    expect(code).toMatch(/^[A-Z0-9]{4}$/);
    // The guest sees the room in the list (refreshed every 2 s) and joins it.
    await guest.waitForFunction(code => (window as any).__game.scene.getScene('LobbyScene').rooms.some((r: any) => r.code === code), code, { timeout: 10000 });
    await L(guest, `s.join('${code}')`);
    await guest.waitForFunction(() => (window as any).__game.scene.getScene('LobbyScene').view === 'room');
    await host.waitForFunction(() => (window as any).__game.scene.getScene('LobbyScene').client.players.length === 2);
    await L(guest, "s.pick('cesar')");
    await host.waitForFunction(() => Object.values((window as any).__game.scene.getScene('LobbyScene').picks).includes('cesar'));
    return { host, guest, code };
  }

  test('lan-server supports HTTP Range (206) for mobile video streaming', async () => {
    const res = await fetch(`http://127.0.0.1:${PORT}/index.html`, { headers: { Range: 'bytes=0-63' } });
    expect(res.status).toBe(206);
    expect(res.headers.get('accept-ranges')).toBe('bytes');
    expect((await res.arrayBuffer()).byteLength).toBe(64);
  });

  test('classic for two: guest drives P2, both return to the room for rematch, and leaving ends it with a notice', async ({ browser }) => {
    const { host, guest, code } = await room(browser, { kind: 'classic', where: 'lan', humans: 2, fighters: 2 });
    await L(host, 's.start()');
    await host.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 90000 });
    await guest.waitForFunction(() => (window as any).__game.scene.getScene('NetViewScene')?.last?.phase === 'FIGHT', null, { timeout: 90000 });
    expect(await host.evaluate(() => (window as any).__game.scene.getScene('FightScene').getMatchData().opponentChoice.characterId)).toBe('cesar');
    // The guest's A walks player 2 on the host.
    const x0 = await host.evaluate(() => (window as any).__game.scene.getScene('FightScene').opponent.x);
    await guest.keyboard.down('KeyA'); await guest.waitForTimeout(800); await guest.keyboard.up('KeyA');
    await expect.poll(() => host.evaluate(() => (window as any).__game.scene.getScene('FightScene').opponent.x)).toBeLessThan(x0 - 20);
    // The guest draws both fighters AND the interactive stage props where the host has them.
    const view = await guest.evaluate(() => (window as any).__game.scene.getScene('NetViewScene').last.f.map((f: any) => f.k.split('_')[0]));
    expect(view).toEqual(['tilin', 'cesar']);
    const guestPropsCount = await guest.evaluate(() => (window as any).__game.scene.getScene('NetViewScene').last.props?.length ?? 0);
    expect(guestPropsCount).toBeGreaterThan(0);
    // Live latency ping indicator updates on the guest.
    await expect.poll(() => guest.evaluate(() => (window as any).__game.scene.getScene('NetViewScene').pingMs), { timeout: 5000 }).toBeGreaterThanOrEqual(1);
    // Trigger Tilin's Super on the host: the guest plays BOTH the full cinematic AND character voice/super audio!
    await host.evaluate(() => {
      const s = (window as any).__game.scene.getScene('FightScene');
      s.player.x = 800; s.opponent.x = 1000; s.player.updateFacing(1000); s.opponent.updateFacing(800);
      s.player.gainEnergy(100); s.player.executeAttack('SPECIAL_ATTACK');
    });
    await guest.waitForFunction(() => !!(window as any).__game.scene.getScene('NetViewScene')?.netSuper, null, { timeout: 15000 });
    const guestAudio = await guest.evaluate(() => [...(window as any).__game.scene.getScene('NetViewScene').playedAudio]);
    expect(guestAudio).toContain('super-canto');
    expect(guestAudio.some((k: string) => k.startsWith('voice-tilin-'))).toBe(true);
    // Wait for the super to finish and verify guest cleans up its super layer.
    await guest.waitForFunction(() => !(window as any).__game.scene.getScene('NetViewScene')?.netSuper, null, { timeout: 15000 });
    // Ending the match returns BOTH host and guest to the open room (and re-opens the room on /lan/rooms).
    await host.evaluate(() => (window as any).__game.scene.getScene('FightScene').leaveMatch('player'));
    await host.waitForFunction(() => (window as any).__game.scene.isActive('LobbyScene') && (window as any).__game.scene.getScene('LobbyScene').view === 'room', null, { timeout: 15000 });
    await guest.waitForFunction(() => (window as any).__game.scene.isActive('LobbyScene') && (window as any).__game.scene.getScene('LobbyScene').view === 'room', null, { timeout: 15000 });
    const openRooms = await (await fetch(`http://127.0.0.1:${PORT}/lan/rooms`)).json() as { code: string }[];
    expect(openRooms.some(r => r.code === code)).toBe(true);
    // Start a rematch and verify disconnect notice when guest closes.
    await L(host, 's.start()');
    await host.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 90000 });
    await guest.context().close();
    await host.waitForFunction(() => (window as any).__game.scene.isActive('LobbyScene'), null, { timeout: 15000 });
    await host.context().close();
  });

  test('«Caída Libre» for four: two people on the network and two CPU; a guest who leaves becomes a CPU', async ({ browser }) => {
    const { host, guest } = await room(browser, { kind: 'caidaLibre', where: 'lan', humans: 2, fighters: 4 });
    await L(host, 's.start()');
    await host.waitForFunction(() => (window as any).__game.scene.getScene('CaidaLibreScene')?.phase === 'fight', null, { timeout: 90000 });
    await guest.waitForFunction(() => (window as any).__game.scene.getScene('NetViewScene')?.last?.phase === 'fight', null, { timeout: 90000 });
    const seats = await host.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').slots.map((s: any) => [s.control, s.tag]));
    expect(seats).toEqual([['p1', 'J1'], ['remote', 'J2'], ['cpu', 'CPU'], ['cpu', 'CPU']]);
    const x0 = await host.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').fighters[1].x);
    await guest.keyboard.down('KeyA'); await guest.waitForTimeout(700); await guest.keyboard.up('KeyA');
    await expect.poll(() => host.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').fighters[1].x)).toBeLessThan(x0 - 20);
    expect(await guest.evaluate(() => (window as any).__game.scene.getScene('NetViewScene').last.f.length)).toBe(4);
    await guest.context().close();
    await host.waitForFunction(() => (window as any).__game.scene.getScene('CaidaLibreScene').slots[1].tag === 'CPU', null, { timeout: 15000 });
    expect(await host.evaluate(() => (window as any).__game.scene.isActive('CaidaLibreScene'))).toBe(true);
    await host.context().close();
  });

  test('direct invite link (?room=XXXX) auto-joins the room and syncs palette choice', async ({ browser }) => {
    const host = await open(browser);
    await lobby(host, { kind: 'classic', where: 'lan', humans: 2, fighters: 2 });
    await host.waitForFunction(() => (window as any).__game.scene.getScene('LobbyScene').view === 'menu');
    await L(host, 's.createRoom()');
    await host.waitForFunction(() => (window as any).__game.scene.getScene('LobbyScene').view === 'room');
    const inviteUrl = await host.evaluate(() => (window as any).__game.scene.getScene('LobbyScene').inviteUrl()) as string;
    expect(inviteUrl).toMatch(/\?room=[A-Z0-9]{4}$/);

    const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
    const guest = await guestCtx.newPage();
    await guest.goto(inviteUrl);
    await guest.waitForFunction(() => (window as any).__game?.scene.isActive('LobbyScene') && (window as any).__game.scene.getScene('LobbyScene').view === 'room', null, { timeout: 90000 });
    await L(guest, 's.cyclePalette()');
    await L(guest, "s.setNickname('Koku')");
    await L(guest, 's.toggleReady()');
    await L(host, 's.toggleMode()');
    await host.waitForFunction(() => Object.values((window as any).__game.scene.getScene('LobbyScene').palettes).includes('mint') || Object.values((window as any).__game.scene.getScene('LobbyScene').palettes).includes('amethyst'), null, { timeout: 10000 });
    await host.waitForFunction(() => Object.values((window as any).__game.scene.getScene('LobbyScene').names).includes('Koku'), null, { timeout: 10000 });
    await host.waitForFunction(() => Object.values((window as any).__game.scene.getScene('LobbyScene').ready).includes(true), null, { timeout: 10000 });
    await guest.waitForFunction(() => (window as any).__game.scene.getScene('LobbyScene').setup.kind === 'caidaLibre', null, { timeout: 10000 });
    await L(host, 's.toggleTeams()');
    await guest.waitForFunction(() => (window as any).__game.scene.getScene('LobbyScene').teams === true, null, { timeout: 10000 });
    await guestCtx.close();
    await host.context().close();
  });
});

test('without the local /lan server (like itch.io), «En red» activates serverless WebRTC P2P automatically', async ({ page }) => {
  await page.routeWebSocket(/\/lan$/, ws => ws.close());
  await bootGame(page);
  await page.evaluate(() => {
    const g = (window as any).__game; g.scene.stop('MenuScene');
    g.scene.start('LobbyScene', { setup: { kind: 'classic', where: 'lan', humans: 2, fighters: 2 } });
  });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('LobbyScene').view === 'menu', null, { timeout: 15000 });
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('LobbyScene').client.mode)).toBe('p2p');
  await page.evaluate(() => (window as any).__game.scene.getScene('LobbyScene').createRoom());
  await page.waitForFunction(() => (window as any).__game.scene.getScene('LobbyScene').view === 'room', null, { timeout: 15000 });
  const code = await page.evaluate(() => (window as any).__game.scene.getScene('LobbyScene').client.code) as string;
  expect(code).toMatch(/^[A-Z0-9]{4}$/);
});

test('when completely offline with no /lan server, «En red» shows the offline notice', async ({ page, context }) => {
  await page.routeWebSocket(/\/lan$/, ws => ws.close());
  await bootGame(page);
  await context.setOffline(true);
  await page.evaluate(() => {
    const g = (window as any).__game; g.scene.stop('MenuScene');
    g.scene.start('LobbyScene', { setup: { kind: 'classic', where: 'lan', humans: 2, fighters: 2 } });
  });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('LobbyScene').view === 'offline', null, { timeout: 15000 });
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('LobbyScene').content.list.some((o: any) => o.name === 'lobby-offline'))).toBe(true);
  await context.setOffline(false);
});
