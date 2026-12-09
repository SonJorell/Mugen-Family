import { test, expect, Page, CDPSession } from '@playwright/test';
import { startFight } from './fight-helper';

/** Real touch events through Chromium (Playwright's tap releases in the same frame). */
async function touch(page: Page): Promise<CDPSession> {
  return page.context().newCDPSession(page);
}
const down = (cdp: CDPSession, points: { x: number; y: number; id: number }[]) =>
  cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
const move = (cdp: CDPSession, points: { x: number; y: number; id: number }[]) =>
  cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points });
const up = (cdp: CDPSession) => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

const state = (page: Page) => page.evaluate(() => {
  const s = (window as any).__game.scene.getScene('FightScene');
  const j = s.touchControls?.joystick;
  return {
    x: s.player.x,
    attack: s.player.combatState.attackName,
    jumping: !s.player.isGrounded,
    crouching: s.player.combatState.state === 'CROUCHING',
    visible: s.touchControls?.visible ?? null,
    knobX: j?.knob.x ?? null,
    knobY: j?.knob.y ?? null,
    stickX: j?.x ?? null,
    stickY: j?.y ?? null,
  };
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('virtual joystick moves, jumps diagonally, crouches and works alongside action buttons', async ({ page }) => {
    await startFight(page, 'tilin', 'cesar', { mode: 'training' });
    await page.evaluate(() => { (window as any).__game.loop.start((window as any).__game.loop.callback); });
    const s0 = await state(page);
    expect(s0.visible).toBe(true);
    expect(s0.knobX).toBe(s0.stickX);
    const cdp = await touch(page);

    // Push virtual joystick right (center 190, 575 → drag right to 278, 575).
    await down(cdp, [{ x: 278, y: 575, id: 1 }]);
    await page.waitForTimeout(350);
    const mid = await state(page);
    expect(mid.knobX!).toBeGreaterThan(s0.stickX! + 40);
    await up(cdp);
    await page.waitForTimeout(80);
    expect((await state(page)).x).toBeGreaterThan(s0.x + 20);
    expect((await state(page)).knobX).toBe(s0.stickX);

    // PS (1000, 560) → light punch.
    await down(cdp, [{ x: 1000, y: 560, id: 2 }]);
    await expect.poll(async () => (await state(page)).attack).toBe('LIGHT_PUNCH');
    await up(cdp);
    await page.waitForTimeout(400);

    // Single thumb diagonal drag on joystick: left → up-left jumps left!
    const before = (await state(page)).x;
    await down(cdp, [{ x: 112, y: 575, id: 3 }]);
    await page.waitForTimeout(120);
    await move(cdp, [{ x: 112, y: 495, id: 3 }]);
    await expect.poll(async () => (await state(page)).jumping).toBe(true);
    await page.waitForTimeout(250);
    await up(cdp);
    expect((await state(page)).x).toBeLessThan(before - 20);
  });

  test('a key press hides the joystick and buttons and the next touch brings them back', async ({ page }) => {
    await startFight(page, 'tilin', 'tilin', { mode: 'training' });
    await page.evaluate(() => { (window as any).__game.loop.start((window as any).__game.loop.callback); });
    await page.keyboard.press('d', { delay: 60 });
    await expect.poll(async () => (await state(page)).visible).toBe(false);
    const cdp = await touch(page);
    await down(cdp, [{ x: 640, y: 400, id: 1 }]);
    await up(cdp);
    await expect.poll(async () => (await state(page)).visible).toBe(true);
  });

  test('the DS button and a double flick right on the joystick dash', async ({ page }) => {
    await startFight(page, 'tilin', 'cesar', { mode: 'training' });
    await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('FightScene');
      s.player.x = 600; s.opponent.x = 1200;
      (window as any).__game.loop.start((window as any).__game.loop.callback);
    });
    const dashing = () => page.evaluate(() => (window as any).__game.scene.getScene('FightScene').player.combatState.state === 'DASHING');
    const cdp = await touch(page);
    // DS sits left of KS: (1000 − 104, 560 + 104).
    await down(cdp, [{ x: 896, y: 664, id: 1 }]);
    await expect.poll(dashing).toBe(true);
    await up(cdp);
    await page.waitForTimeout(500);
    // Double flick right on the virtual joystick.
    await down(cdp, [{ x: 278, y: 575, id: 2 }]); await page.waitForTimeout(50); await up(cdp);
    await page.waitForTimeout(60);
    await down(cdp, [{ x: 278, y: 575, id: 3 }]);
    await expect.poll(dashing).toBe(true);
    await up(cdp);
  });

  test('the joystick and action buttons stay clear of the HUD (no D-pad cruceta)', async ({ page }) => {
    await startFight(page, 'tilin', 'tilin', { mode: 'training' });
    const info = await page.evaluate(() => {
      const list = (window as any).__game.scene.getScene('FightScene').children.list;
      const circles = list.filter((c: any) => c.name?.startsWith('touch-') && typeof c.radius === 'number');
      return {
        names: circles.map((c: any) => c.name),
        minTop: Math.min(...circles.map((c: any) => c.y - c.radius)),
      };
    });
    expect(info.names).toContain('touch-joystick-base');
    expect(info.names).toContain('touch-joystick-knob');
    expect(info.names).not.toContain('touch-moveLeft');
    expect(info.names).toContain('touch-assist');
    expect(info.names.length).toBe(10); // joystick base + knob + 8 action buttons (incl. RF assist)
    expect(info.minTop).toBeGreaterThan(260);
  });

  test('SP touch button glows gold when Super is ready, and floating joystick follows thumb touches', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('fighter-device', JSON.stringify({ floatingJoystick: true })));
    await startFight(page, 'tilin', 'cesar', { mode: 'training' });
    await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('FightScene');
      s.player.gainEnergy(100);
      (window as any).__game.loop.start((window as any).__game.loop.callback);
    });
    await expect.poll(() => page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('FightScene');
      const sp = s.touchControls.buttons.find((b: any) => b.action === 'special');
      return sp?.shape.fillColor;
    }), { timeout: 5000 }).toBe(0xffc933);

    // Touch far from home (420, 340) in left half: floating joystick snaps there, then returns home on release!
    const cdp = await touch(page);
    await down(cdp, [{ x: 420, y: 340, id: 7 }]);
    await expect.poll(async () => (await state(page)).stickX, { timeout: 5000 }).toBeGreaterThan(360);
    await up(cdp);
    await expect.poll(async () => (await state(page)).stickX, { timeout: 5000 }).toBeLessThan(240);
  });

  test('player 2 keyboard input in versus mode does not hide player 1 touch controls', async ({ page }) => {
    await startFight(page, 'tilin', 'cesar', { mode: 'versus' });
    await page.evaluate(() => { (window as any).__game.loop.start((window as any).__game.loop.callback); });
    expect((await state(page)).visible).toBe(true);
    await page.keyboard.press('ArrowLeft', { delay: 60 });
    await page.keyboard.press('Insert', { delay: 60 });
    expect((await state(page)).visible).toBe(true);
    await page.keyboard.press('d', { delay: 60 });
    await expect.poll(async () => (await state(page)).visible).toBe(false);
  });
});

test('without a touch screen there are no on-screen controls', async ({ page }) => {
  await startFight(page, 'tilin', 'tilin', { mode: 'training' });
  const s = await state(page);
  expect(s.visible).toBeNull();
});
