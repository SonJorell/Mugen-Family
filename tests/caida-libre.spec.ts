import { test, expect, Page } from '@playwright/test';
import { bootGame, startFight } from './fight-helper';

const RULES = { kind: 'caidaLibre', stocks: 3, timeLimit: null };

/** Runs the fight by hand, frame by frame (startFight stops the loop). */
const step = (page: Page, frames: number) => page.evaluate(n => {
  const s = (window as any).__game.scene.getScene('FightScene');
  for (let i = 0; i < n; i++) s.update(0, 1000 / 60);
}, frames);

const state = (page: Page) => page.evaluate(() => {
  const s = (window as any).__game.scene.getScene('FightScene');
  const f = (x: any) => ({ x: x.x, y: x.y, vx: x.velocityX, vy: x.velocityY, percent: x.percent, grounded: x.isGrounded,
    invulnerable: x.invulnerableMs, health: x.currentHealth, state: x.combatState.state });
  return { player: f(s.player), opponent: f(s.opponent), stocks: [...s.platformMatch.stocks], phase: s.roundSystem.phase };
});

/** Player 1 lands a light punch on a still rival standing at a given damage; returns the launch speed. */
async function punchAt(page: Page, percent: number) {
  return page.evaluate(percent => {
    const s = (window as any).__game.scene.getScene('FightScene'), p = s.player, o = s.opponent;
    o.think = () => {};
    p.finishRound('IDLE'); o.finishRound('IDLE');
    p.x = 900; o.x = 1010; p.y = o.y = s.world.main.top; p.isGrounded = o.isGrounded = true;
    p.updateFacing(o.x); o.updateFacing(p.x);
    o.percent = percent; o.invulnerableMs = 0;
    p.executeAttack('LIGHT_PUNCH');
    for (let i = 0; i < 30 && o.percent === percent; i++) s.update(0, 1000 / 60);
    return { speed: Math.abs(o.velocityX), percent: o.percent, health: o.currentHealth, max: o.maxHealth };
  }, percent);
}

test('a hit adds percent instead of taking health, and more percent sends the rival further', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu', rules: RULES });
  const fresh = await punchAt(page, 0);
  expect(fresh.percent).toBeGreaterThan(0);
  expect(fresh.health).toBe(fresh.max);
  const hurt = await punchAt(page, 120);
  expect(hurt.percent).toBeGreaterThan(120);
  expect(hurt.speed).toBeGreaterThan(fresh.speed * 2);
  // The HUD shows the percentage (pinned to the screen, not zoomed).
  await step(page, 2);
  const hud = await page.evaluate(() => (window as any).__game.scene.getScene('FightScene').children.getByName('caida-percent-1').text);
  expect(hud).toMatch(/^\d+%$/);
});

test('leaving by an edge costs a stock; the fighter reappears invulnerable with no damage', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu', rules: RULES });
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), o = s.opponent;
    o.think = () => {}; o.percent = 80;
    o.x = s.world.blast.right + 40; o.isGrounded = false;
  });
  await step(page, 2);
  let st = await state(page);
  expect(st.stocks).toEqual([3, 2]);
  expect(st.opponent.percent).toBe(0);
  expect(st.opponent.invulnerable).toBeGreaterThan(1500);
  expect(st.opponent.grounded).toBe(true);
  // A hit during the invulnerability does nothing.
  const result = await page.evaluate(() => (window as any).__game.scene.getScene('FightScene').opponent.receiveHit(10, 20, 200, false, true));
  expect(result).toBe('ignored');
  // Falling into the void below works the same.
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), p = s.player;
    p.x = s.world.main.left - 200; p.y = s.world.blast.bottom + 10; p.isGrounded = false;
  });
  await step(page, 2);
  st = await state(page);
  expect(st.stocks).toEqual([2, 2]);
});

test('whoever leaves the rival without stocks wins the match', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu', rules: { ...RULES, stocks: 1 } });
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), o = s.opponent;
    o.think = () => {};
    o.y = s.world.blast.top - 30; o.isGrounded = false;
  });
  await step(page, 3);
  const st = await state(page);
  expect(st.stocks).toEqual([1, 0]);
  expect(st.phase).toBe('END');
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('FightScene').roundSystem.wins)).toEqual({ player: 1, opponent: 0 });
});

test('walking off an edge falls; the special in the air is a rising recovery back to the island', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'training', rules: RULES });
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), p = s.player;
    p.finishRound('IDLE'); p.x = s.world.main.left - 40; p.y = s.world.main.top; p.isGrounded = true;
  });
  await step(page, 10);
  expect((await state(page)).player.grounded).toBe(false);
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), p = s.player;
    p.facingRight = true; p.jumpsUsed = 2;
    let once = true;
    p.input.getState = () => { const k = once; once = false; return k ? { special: true } : {}; };
  });
  await step(page, 1);
  const rising = await state(page);
  expect(rising.player.vy).toBeLessThan(-500);
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('FightScene').player.recoveryUsed)).toBe(true);
  // A second press in the same trip does nothing.
  await page.evaluate(() => {
    const p = (window as any).__game.scene.getScene('FightScene').player;
    let once = true; p.input.getState = () => { const k = once; once = false; return k ? { special: true } : {}; };
  });
  await step(page, 40);
  const later = await state(page);
  expect(later.player.vy).toBeGreaterThan(rising.player.vy);
  // No super: energy never charges in this mode.
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('FightScene').player.energy)).toBe(0);
});

test('↓ on a floating platform drops through it, and jumping up through it lands on top', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'training', rules: RULES });
  const top = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), p = s.player;
    const plank = s.world.platforms.find((q: any) => q.passThrough);
    p.finishRound('IDLE'); p.x = (plank.left + plank.right) / 2; p.y = plank.top - 30; p.isGrounded = false; p.velocityY = 0;
    p.input.getState = () => ({});
    return plank.top;
  });
  await step(page, 30);
  let st = await state(page);
  expect(st.player.grounded).toBe(true);
  expect(st.player.y).toBe(top);
  await page.evaluate(() => {
    const p = (window as any).__game.scene.getScene('FightScene').player;
    let frames = 2; p.input.getState = () => (frames-- > 0 ? { crouch: true } : {});
  });
  await step(page, 30);
  st = await state(page);
  expect(st.player.y).toBeGreaterThan(top + 20);
});

test('the CPU heads back to the island instead of falling into the void', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu', difficulty: 'normal', rules: RULES, cpuSeed: 3 });
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), o = s.opponent, p = s.player;
    p.x = s.world.main.left + 100;
    o.finishRound('IDLE');
    o.x = s.world.main.right + 170; o.y = s.world.main.top + 30; o.isGrounded = false; o.velocityY = 0; o.velocityX = 0;
  });
  // It lands back on the stage (island or a platform) and never loses the stock.
  const landed = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), o = s.opponent;
    for (let i = 0; i < 240; i++) {
      s.update(0, 1000 / 60);
      if (o.isGrounded && o.y <= s.world.main.top) return true;
    }
    return false;
  });
  expect(landed).toBe(true);
  expect((await state(page)).stocks[1]).toBe(3);
});

test('the camera zooms out as the fighters move apart, and stays still with reduced motion', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'training', rules: RULES });
  const zoomAt = (gap: number) => page.evaluate(gap => {
    const s = (window as any).__game.scene.getScene('FightScene');
    s.player.x = 960 - gap / 2; s.opponent.x = 960 + gap / 2;
    for (let i = 0; i < 120; i++) s.updateCamera();
    return s.cameras.main.zoom;
  }, gap);
  const near = await zoomAt(200), far = await zoomAt(1100);
  expect(far).toBeLessThan(near);
  // The interface lives on its own camera, never zoomed.
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('FightScene').cameras.getCamera('ui').zoom)).toBe(1);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('the camera does not move or zoom', async ({ page }) => {
    await startFight(page, 'tilin', 'cesar', { mode: 'training', rules: RULES });
    const views = await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('FightScene'), cam = s.cameras.main, out = [];
      for (const gap of [200, 1100]) {
        s.player.x = 960 - gap / 2; s.opponent.x = 960 + gap / 2;
        for (let i = 0; i < 60; i++) s.updateCamera();
        out.push({ zoom: cam.zoom, x: Math.round(cam.midPoint.x) });
      }
      return out;
    });
    expect(views[0]).toEqual(views[1]);
  });
});

test('Selección: C picks «Caída Libre», V changes the stocks, and Enter goes straight to the fight', async ({ page }) => {
  await bootGame(page);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('SelectionScene'));
  await page.keyboard.press('KeyC');
  await page.keyboard.press('KeyV');
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('SelectionScene').rules)).toEqual({ kind: 'caidaLibre', stocks: 4, timeLimit: null });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
  const fight = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene');
    return { world: !!s.player.world, stocks: [...s.platformMatch.stocks], data: s.getMatchData().rules };
  });
  expect(fight).toEqual({ world: true, stocks: [4, 4], data: { kind: 'caidaLibre', stocks: 4, timeLimit: null } });
});

test('a classic fight is unchanged: no platforms, health bars and walls', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu' });
  expect(await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene');
    return { world: s.player.world, match: s.platformMatch, ui: s.cameras.getCamera('ui') };
  })).toEqual({ world: null, match: null, ui: null });
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 915, height: 412 } });

  test('«Caída Libre» is played with the on-screen buttons', async ({ page }) => {
    await bootGame(page);
    await page.evaluate(() => {
      const g = (window as any).__game;
      g.scene.stop('MenuScene');
      g.scene.start('FightScene', { mode: 'training', rules: { kind: 'caidaLibre', stocks: 3 },
        playerChoice: { characterId: 'tilin', paletteId: 'original' }, opponentChoice: { characterId: 'cesar', paletteId: 'amethyst' } });
    });
    await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
    await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('FightScene');
      s.player.x = 900; s.opponent.x = 1010; s.player.updateFacing(1010);
    });
    const tap = async (x: number, y: number) => {
      const box = (await page.locator('canvas').boundingBox())!;
      const cdp = await page.context().newCDPSession(page);
      const point = { x: box.x + x * box.width / 1280, y: box.y + y * box.height / 720, id: 1 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await page.waitForTimeout(120);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    // PS: the touch buttons sit on the screen camera, so their places do not move with the zoom.
    await tap(1000, 560);
    await expect.poll(() => page.evaluate(() => (window as any).__game.scene.getScene('FightScene').opponent.percent), { timeout: 5000 }).toBeGreaterThan(0);
    // The pause button works by touch too.
    const pause = await page.evaluate(() => {
      const b = (window as any).__game.scene.getScene('FightScene').children.getByName('fight-pause').getBounds();
      return { x: b.centerX, y: b.centerY };
    });
    await tap(pause.x, pause.y);
    await page.waitForFunction(() => (window as any).__game.scene.isActive('PauseScene'));
  });
});
