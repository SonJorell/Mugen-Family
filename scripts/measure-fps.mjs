// Measures frames per second of a CPU-vs-CPU fight with each graphics quality, in a phone-sized
// landscape window with a slowed-down CPU (Chromium emulation). Usage (dev server or preview running):
//   node scripts/measure-fps.mjs [seconds]
// GAME_URL picks another server; CPU_SLOWDOWN=4 sets the CPU throttling factor (default 4).
// CAIDA=6 measures «Caída Libre» with that many CPU fighters (2–6) instead of the classic fight.
// The numbers compare the two qualities on this machine; a real phone gives different absolutes.
import { chromium } from '@playwright/test';

const URL = process.env.GAME_URL ?? 'http://127.0.0.1:3000';
const SECONDS = Number(process.argv[2] ?? 12);
const SLOWDOWN = Number(process.env.CPU_SLOWDOWN ?? 4);
const CAIDA = Number(process.env.CAIDA ?? 0);
const browser = await chromium.launch();

async function measure(quality) {
  const context = await browser.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.addInitScript(q => localStorage.setItem('fighter-device', JSON.stringify({ quality: q })), quality);
  await page.route(/\/src\/main\.ts(?:\?.*)?$/, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace('new Phaser.Game(config)', '(window.__game = new Phaser.Game(config))') });
  });
  await page.goto(URL);
  await page.waitForFunction(() => window.__game?.scene.isActive('MenuScene'), null, { timeout: 300000 });
  if (CAIDA) {
    await page.evaluate(n => {
      const g = window.__game, ids = ['tilin', 'cesar', 'joako', 'jorell', 'tata', 'pai'];
      g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key));
      g.scene.start('CaidaLibreScene', { mode: 'cpu', difficulty: 'hard', cpuSeed: 7, rules: { kind: 'caidaLibre', stocks: 5, fighters: n, map: 0 },
        slots: ids.slice(0, n).map(characterId => ({ characterId, control: 'cpu' })) });
    }, CAIDA);
    await page.waitForFunction(() => window.__game.scene.getScene('CaidaLibreScene').phase === 'fight', null, { timeout: 300000 });
  } else {
  await page.evaluate(() => {
    const g = window.__game;
    g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key));
    // Arica coast (stage 0) has the animated scenery; the CPU fights itself on «Difícil».
    g.scene.start('FightScene', { mode: 'cpu', difficulty: 'hard', stageIndex: 0, cpuSeed: 7,
      playerChoice: { characterId: 'tilin', paletteId: 'original' }, opponentChoice: { characterId: 'cesar', paletteId: 'amethyst' } });
  });
  await page.waitForFunction(() => window.__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT', null, { timeout: 300000 });
  // Player 1 is driven by a second CPU brain so both sides attack and sparks fly.
  await page.evaluate(() => {
    const s = window.__game.scene.getScene('FightScene');
    const keys = ['lightPunch', 'heavyPunch', 'lightKick', 'heavyKick', 'moveRight', 'moveRight'];
    let i = 0;
    s.player.input.getState = () => ({ [keys[(i++ >> 3) % keys.length]]: true });
  });
  }
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN });
  const fps = await page.evaluate(seconds => new Promise(resolve => {
    const frames = [];
    let last = performance.now();
    const end = last + seconds * 1000;
    const tick = now => {
      frames.push(now - last); last = now;
      if (now < end) requestAnimationFrame(tick); else resolve(frames);
    };
    requestAnimationFrame(tick);
  }), SECONDS);
  await context.close();
  const sorted = [...fps].sort((a, b) => a - b);
  const avg = 1000 / (fps.reduce((a, b) => a + b, 0) / fps.length);
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  return { quality, fighters: CAIDA || 'clásico', avgFps: avg.toFixed(1), worstFrameMs: p95.toFixed(1), frames: fps.length };
}

for (const quality of ['high', 'performance']) console.log(JSON.stringify(await measure(quality)));
await browser.close();
