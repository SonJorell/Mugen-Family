import { test, expect } from '@playwright/test';
import { startFight } from './fight-helper';

test('low attacks, low guard and the backward dodge show their authored poses in combat', async ({ page }) => {
  await startFight(page, 'pai', 'pai', { mode: 'training' });
  const result = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene');
    const p = s.player, q = s.opponent;
    p.resetForRound(600); q.resetForRound(900); p.updateFacing(q.x);
    p.input.getState = () => ({ crouch: true, block: true });
    p.processInput(16);
    const guard = p.sprite.texture.key;
    // Hold through the just-guard window so this hit exercises ordinary blockstun.
    for (let i = 0; i < 20 && p.parryWindowMs > 0; i++) { p.processInput(16); p.update(16); }
    const result = p.receiveHit(5, 10, 40, false, true, false, 6, 20, false, 'low');
    const blockstun = p.sprite.texture.key;
    const kicks = ['CROUCH_LIGHT', 'SWEEP'].map(name => {
      p.resetForRound(600);
      p.executeAttack(name);
      for (let i = 0; i < 30 && !p.hitbox?.active; i++) p.update(1000 / 60);
      return { name, key: p.sprite.texture.key, active: !!p.hitbox?.active };
    });
    q.resetForRound(900); q.updateFacing(600); q.dash(true);
    const dodge = new Set<string>();
    for (let i = 0; i < 28 && q.combatState.state === 'DASHING'; i++) {
      dodge.add(q.sprite.texture.key); q.update(1000 / 60);
    }
    return { guard, blockstun, result, kicks, dodge: [...dodge], facing: q.sprite.flipX };
  });
  expect(result.guard).toContain('_CROUCH_BLOCK_');
  expect(result.result).toBe('blocked');
  expect(result.blockstun).toContain('_CROUCH_BLOCK_');
  for (const hit of result.kicks) {
    expect(hit.active).toBe(true);
    expect(hit.key).toContain(`_${hit.name}_3`);
  }
  expect(result.dodge).toHaveLength(6);
  expect(result.dodge.every(key => key.includes('_BACK_DASH_'))).toBe(true);
  expect(result.facing).toBe(true);
});

test('Pai stays planted through the breathing loop and after a falling air attack', async ({ page }) => {
  await startFight(page, 'pai', 'tata', { mode: 'training' });
  const result = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), p = s.player;
    const centers = p.registry.get('IDLE').frames.map((key: string) => {
      const c = s.textures.get(key).getSourceImage() as HTMLCanvasElement;
      const pixels = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let left = c.width, right = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 64) {
        const x = (i / 4) % c.width;
        left = Math.min(left, x); right = Math.max(right, x);
      }
      return (left + right) / 2;
    });
    p.resetForRound(600); p.jump(); p.update(100); p.jump();
    while (p.velocityY < 0) p.update(1000 / 60);
    p.executeAttack('LIGHT_KICK'); p.update(1000 / 60); p.endAttack(); p.update(1000 / 60);
    return { drift: Math.max(...centers) - Math.min(...centers), falling: p.sprite.texture.key,
      frame: p.animationFrame, length: p.registry.get('DOUBLE_JUMP').frames.length };
  });
  expect(result.drift).toBeLessThanOrEqual(2);
  expect(result.falling).toContain('_DOUBLE_JUMP_');
  expect(result.frame).toBeGreaterThanOrEqual(Math.floor(result.length / 2));
});

test('a held crouch stays low and standing up can be interrupted immediately', async ({ page }) => {
  await startFight(page, 'pai', 'tilin', { mode: 'training' });
  const frames = await page.evaluate(() => {
    const p = (window as any).__game.scene.getScene('FightScene').player;
    const hold = () => {
      p.input.getState = () => ({ crouch: true });
      for (let i = 0; i < 55; i++) { p.processInput(16); p.update(16); }
    };
    hold();
    const held = p.sprite.texture.key;
    p.input.getState = () => ({});
    p.processInput(16); p.update(80);
    const rising = p.sprite.texture.key;
    p.update(80);
    const idle = p.sprite.texture.key;
    hold();
    p.input.getState = () => ({ lightPunch: true });
    p.processInput(16);
    return { held, rising, idle, interrupted: p.sprite.texture.key };
  });
  expect(frames.held).toContain('_CROUCH_3');
  expect(frames.rising).toContain('_CROUCH_4');
  expect(frames.idle).toContain('_IDLE_');
  expect(frames.interrupted).toContain('_LIGHT_PUNCH_');
});
