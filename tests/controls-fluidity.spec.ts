import { test, expect, Page, CDPSession } from '@playwright/test';
import { bootGame, startFight } from './fight-helper';

/**
 * Smoother controls: ← + → keeps the newest press, a jump pressed a moment early is buffered,
 * the joystick reads 8 directions by angle, and phones can pick a cruceta (D-pad) instead.
 */

test('holding ← and → together follows the newest press and never dashes when letting go', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'training' });
  const r = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene');
    const im = s.inputManager, keys = im.keys;
    const hold = (k: string, on: boolean) => { keys.get(k).isDown = on; };
    const read = () => { const st = im.getState(); return `${st.moveLeft ? 'L' : ''}${st.moveRight ? 'R' : ''}`; };
    const seq: string[] = [];
    hold('A', true); seq.push(read());   // ← alone
    hold('D', true); seq.push(read());   // → pressed while ← is held: → wins
    hold('D', false); seq.push(read());  // back to ←
    hold('D', true); seq.push(read());   // → again
    hold('A', false); seq.push(read());  // only →
    hold('A', true); seq.push(read());   // ← newest
    hold('A', false); hold('D', false); seq.push(read());
    return seq;
  });
  expect(r).toEqual(['L', 'R', 'L', 'R', 'R', 'L', '']);

  // Stepping the fighter: rolling ← → ← quickly turns around without stopping and without a dash.
  const walk = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene');
    const f = s.player; f.x = 700; s.opponent.x = 1500; f.updateFacing(s.opponent.x);
    const keys = f.input.keys, hold = (k: string, on: boolean) => { keys.get(k).isDown = on; };
    const out: { vx: number; state: string }[] = [];
    const step = () => { f.update(16); out.push({ vx: f.velocityX, state: f.combatState.state }); };
    hold('A', true); for (let i = 0; i < 4; i++) step();
    hold('D', true); for (let i = 0; i < 4; i++) step();
    hold('D', false); for (let i = 0; i < 4; i++) step();
    hold('A', false); step();
    return out;
  });
  expect(walk.slice(0, 4).every(f => f.vx < 0)).toBe(true);
  expect(walk.slice(4, 8).every(f => f.vx > 0)).toBe(true);
  expect(walk.slice(8, 12).every(f => f.vx < 0)).toBe(true);
  expect(walk.some(f => f.state === 'DASHING')).toBe(false);
});

/** Steps the player after a heavy punch, pressing jump `msBeforeEnd` before it can act again. */
async function jumpDuringRecovery(page: Page, msBeforeEnd: number) {
  return page.evaluate(msBeforeEnd => {
    const s = (window as any).__game.scene.getScene('FightScene');
    const f = s.player;
    f.x = 200; s.opponent.x = 1700;
    f.executeAttack('HEAVY_PUNCH');
    const d = f.currentAttackDef;
    const pressAt = (d.startup + d.active + d.recovery) * 1000 / 60 - msBeforeEnd;
    let t = 0, pressed = false, jumpedAt: number | null = null;
    for (let i = 0; i < 80; i++) {
      const press = !pressed && t >= pressAt;
      if (press) pressed = true;
      f.input.getState = () => ({ jump: press, moveRight: true });
      f.update(16); t += 16;
      if (jumpedAt === null && f.combatState.state === 'JUMPING') jumpedAt = t;
    }
    return { jumpedAt, endMs: Math.round(pressAt + msBeforeEnd), vx: f.velocityX };
  }, msBeforeEnd);
}

test('a jump pressed just before an attack ends comes out as soon as it ends, keeping the held direction', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'training' });
  const r = await jumpDuringRecovery(page, 70);
  expect(r.jumpedAt).not.toBeNull();
  expect(r.jumpedAt!).toBeLessThanOrEqual(r.endMs + 40);
  expect(r.vx).toBeGreaterThan(0);
});

test('a jump pressed long before the attack ends is dropped', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'training' });
  expect((await jumpDuringRecovery(page, 300)).jumpedAt).toBeNull();
});

test('a jump pressed just before landing with no jumps left jumps again on landing', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'training' });
  const r = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene');
    const f = s.player; f.x = 400; s.opponent.x = 1500;
    const floorY = f.y;
    let next: Record<string, boolean> = {};
    f.input.getState = () => { const k = next; next = {}; return k; };
    next = { jump: true }; f.update(16);
    for (let i = 0; i < 12; i++) f.update(16);
    next = { jump: true }; f.update(16); // double jump
    // Fall until about 3 frames before touching down, then press jump once more.
    let frames = 0;
    while ((f.velocityY <= 0 || f.y < floorY - 60) && frames < 200) { f.update(16); frames++; }
    const usedBefore = f.jumpCount;
    let landedAndJumped = false, wasGrounded = false;
    next = { jump: true };
    for (let i = 0; i < 30; i++) {
      f.update(16);
      if (f.isGrounded) wasGrounded = true;
      if (!f.isGrounded && f.jumpCount === 1 && f.velocityY < 0) landedAndJumped = true;
    }
    return { usedBefore, landedAndJumped, wasGrounded };
  });
  expect(r.usedBefore).toBe(2);
  expect(r.landedAndJumped).toBe(true);
});

/** Real touch events through Chromium. */
const touch = (page: Page): Promise<CDPSession> => page.context().newCDPSession(page);
const down = (cdp: CDPSession, points: { x: number; y: number; id: number }[]) =>
  cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
const move = (cdp: CDPSession, points: { x: number; y: number; id: number }[]) =>
  cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points });
const up = (cdp: CDPSession) => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const fighter = (page: Page) => page.evaluate(() => {
  const s = (window as any).__game.scene.getScene('FightScene');
  return { x: s.player.x, jumping: !s.player.isGrounded, crouching: s.player.combatState.state === 'CROUCHING' };
});
const run = (page: Page) => page.evaluate(() => { const g = (window as any).__game; g.loop.start(g.loop.callback); });

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('the joystick reads 8 directions by angle: walking with the thumb a bit high does not jump', async ({ page }) => {
    await startFight(page, 'tilin', 'cesar', { mode: 'training' });
    await run(page);
    const cdp = await touch(page);
    const x0 = (await fighter(page)).x;
    // Stick centre (190, 575): right and slightly up (27° above horizontal) only walks.
    await down(cdp, [{ x: 278, y: 530, id: 1 }]);
    await page.waitForTimeout(400);
    const walked = await fighter(page);
    expect(walked.jumping).toBe(false);
    expect(walked.x).toBeGreaterThan(x0 + 20);
    // Rolling the same thumb up-right jumps forward.
    await move(cdp, [{ x: 250, y: 495, id: 1 }]);
    await expect.poll(async () => (await fighter(page)).jumping).toBe(true);
    await up(cdp);
  });

  test('Configuración cycles Joystick, Joystick flotante and Cruceta and the fight uses the cruceta', async ({ page }) => {
    await bootGame(page);
    await page.evaluate(() => { const g = (window as any).__game; g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key)); g.scene.start('SettingsScene'); });
    await page.waitForFunction(() => (window as any).__game.scene.isActive('SettingsScene'));
    const values = await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('SettingsScene');
      const row = s.rows.find((r: any) => r.label === 'Control de movimiento');
      const seen = [row.value()];
      for (let i = 0; i < 3; i++) { row.activate(); seen.push(row.value()); }
      row.adjust(-1); seen.push(row.value());
      return { seen, saved: JSON.parse(localStorage.getItem('fighter-device')!) };
    });
    expect(values.seen).toEqual(['Joystick', 'Joystick flotante', 'Cruceta', 'Joystick', 'Cruceta']);
    expect(values.saved).toMatchObject({ movePad: 'dpad', floatingJoystick: false });

    await page.evaluate(() => {
      const g = (window as any).__game;
      g.scene.getScenes(true).forEach((s: any) => g.scene.stop(s.scene.key));
      g.scene.start('FightScene', { mode: 'training', stageIndex: 0,
        playerChoice: { characterId: 'tilin', paletteId: 'original' }, opponentChoice: { characterId: 'cesar', paletteId: 'amethyst' } });
    });
    await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT', null, { timeout: 30000 });
    const pad = await page.evaluate(() => {
      const tc = (window as any).__game.scene.getScene('FightScene').touchControls;
      return { movePad: tc.movePad, cross: tc.joystick.marks.name, knob: tc.joystick.knob.visible };
    });
    expect(pad).toEqual({ movePad: 'dpad', cross: 'touch-dpad', knob: false });

    const cdp = await touch(page);
    const x0 = (await fighter(page)).x;
    // Right arm of the cruceta (centre 190, 575).
    await down(cdp, [{ x: 270, y: 575, id: 1 }]);
    await page.waitForTimeout(350);
    expect((await fighter(page)).x).toBeGreaterThan(x0 + 20);
    // Slide down onto the lower arm: crouch, without lifting the thumb.
    await move(cdp, [{ x: 190, y: 660, id: 1 }]);
    await expect.poll(async () => (await fighter(page)).crouching).toBe(true);
    // Slide to the up-left corner: jump back.
    await move(cdp, [{ x: 130, y: 515, id: 1 }]);
    await expect.poll(async () => (await fighter(page)).jumping).toBe(true);
    await up(cdp);
  });
});
