import { expect, test } from '@playwright/test';
import { startFight } from './fight-helper';

test('Arica has a reversible six-sector route, with a confirmed outward hit at either edge', async ({ page }) => {
  await startFight(page, 'mai', 'tilin', { mode: 'training' });
  const report = await page.evaluate(async () => {
    const g = (window as any).__game, s = g.scene.getScene('FightScene'), a = s.player, d = s.opponent;
    const { GAME_CONFIG: cfg } = await import('/src/config/gameConfig.ts');
    const { neighbouringStage } = await import('/src/config/stageRoute.ts');
    const chain = [0];
    for (let i = 0; i < 6; i++) chain.push(neighbouringStage(chain[i], 1));
    const reversible = chain.slice(0, 6).every(n => neighbouringStage(neighbouringStage(n, 1), -1) === n);
    function strike(side: number, move: string, guard = false, middle = false, hp = 100) {
      d.resetForRound(middle ? 940 : side > 0 ? cfg.STAGE_WIDTH - 66 : 66);
      a.resetForRound(d.x - side * 110); d.currentHealth = hp; a.gainEnergy(28);
      a.updateFacing(d.x); d.updateFacing(a.x);
      if (guard) d.combatState.setState('BLOCKING');
      a.executeAttack(move);
      for (let i = 0; i < 20 && !a.hasHitThisSwing; i++) { a.update(1000 / 60); s.fighterController.checkCollisions(a, d); }
      const active = s.travel.active, afterHit = d.currentHealth, bar = a.energy, clock = s.roundSystem.timeLeft;
      let restoredTint = false;
      if (active) for (let i = 0; i < 48; i++) {
        if (s.travel.active) s.update(0, 1000 / 60);
        if (i === 11) restoredTint = !d.sprite.tintFill;
      }
      return {
        active, stage: s.stageIndex, hp: d.currentHealth, afterHit, energy: a.energy, bar, clockKept: s.roundSystem.timeLeft === clock,
        restoredTint, ordered: (d.x - a.x) * side > 0, inside: Math.min(a.x, d.x) > 40 && Math.max(a.x, d.x) < cfg.STAGE_WIDTH - 40, left: d.x < 640
      };
    }
    return {
      chain, reversible, weak: strike(1, 'LIGHT_PUNCH'), guarded: strike(-1, 'HEAVY_PUNCH', true),
      middle: strike(1, 'HEAVY_PUNCH', false, true), right: strike(1, 'HEAVY_PUNCH'), left: strike(-1, 'HEAVY_KICK'), lethal: strike(1, 'HEAVY_PUNCH', false, false, 1)
    };
  });
  expect(new Set(report.chain).size).toBe(6); expect(report.chain.at(-1)).toBe(0); expect(report.reversible).toBe(true);
  for (const miss of [report.weak, report.guarded, report.middle, report.lethal]) expect(miss.active).toBe(false);
  for (const hit of [report.right, report.left]) {
    expect(hit).toMatchObject({ active: true, ordered: true, inside: true, clockKept: true, restoredTint: true });
    expect(hit.hp).toBe(hit.afterHit); expect(hit.energy).toBe(hit.bar);
  }
  expect(report.right.stage).toBe(report.chain[1]); expect(report.right.left).toBe(true);
  expect(report.left.stage).toBe(0); expect(report.left.left).toBe(false);
});

test('the grab buttons throw a nearby prop once, respect guard, interruption and round reset', async ({ page }) => {
  await startFight(page, 'mai', 'tilin', { mode: 'training', stageIndex: 1 });
  const report = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), a = s.player, d = s.opponent;
    const run = (mode: string, fromRight = false) => {
      s.props.resetRound(s.stageIndex);
      const slot = s.props.items[fromRight ? 1 : 0], sign = fromRight ? -1 : 1;
      a.resetForRound(slot.image.x); d.resetForRound(a.x + sign * (mode === 'grab' ? 90 : 365));
      a.updateFacing(d.x); d.updateFacing(a.x);
      if (mode === 'guard') d.combatState.setState('BLOCKING');
      const before = a.attackSerial;
      a.input.getState = () => ({ lightPunch: true, lightKick: true });
      a.update(16); a.input.getState = () => ({});
      const move = a.getActiveAttackDef()?.name;
      if (mode === 'interrupt') a.receiveHit(4, 8, 0, false, fromRight);
      if (mode === 'jump') { d.y -= 290; d.isGrounded = false; }
      for (let i = 0; i < 100; i++) { a.update(1000 / 60); s.props.update(1000 / 60, a, d); }
      return { move, single: a.attackSerial === before + 1, hp: d.currentHealth, state: slot.state };
    };
    return { hit: run('hit'), other: run('hit', true), guard: run('guard'), dodge: run('jump'), interrupted: run('interrupt'), grab: run('grab') };
  });
  for (const hit of [report.hit, report.other]) expect(hit).toMatchObject({ move: 'STAGE_THROW', single: true, hp: 92, state: 'spent' });
  expect(report.guard.hp).toBe(100); expect(report.dodge.hp).toBe(100);
  expect(report.interrupted).toMatchObject({ hp: 100, state: 'ground' }); expect(report.grab.move).toBe('THROW');
});

test('all six districts animate separate layers, honour reduced motion and let the CPU throw', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu' });
  const districts = await page.evaluate(async () => {
    const { ARICA_ROUTE } = await import('/src/config/stageRoute.ts');
    const s = (window as any).__game.scene.getScene('FightScene');
    return ARICA_ROUTE.map((index: number) => {
      s.enterStage(index);
      const scenery = s.atmosphere.scenery;
      const bird = scenery.birds[0], before = bird.x;
      s.atmosphere.update(250);
      return {
        moving: bird.x !== before, depths: [scenery.back.depth, scenery.middle.depth, scenery.near.depth],
        outdoors: scenery.back.visible && scenery.near.visible, count: s.props.items.length,
        loaded: s.props.items.every((item: any) => item.image.texture.key !== '__MISSING')
      };
    });
  });
  expect(districts.length).toBe(6);
  for (const area of districts) {
    expect(area).toMatchObject({ moving: true, outdoors: true, count: 2, loaded: true });
    expect(new Set(area.depths).size).toBe(3);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const result = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), cpu = s.opponent;
    s.enterStage(1);
    const bird = s.atmosphere.scenery.birds[0], before = bird.x;
    s.atmosphere.update(800);
    cpu.resetForRound(s.props.items[1].home); s.player.resetForRound(cpu.x - 365);
    cpu.think(2000, s.player);
    for (let i = 0; i < 90; i++) { cpu.update(1000 / 60); s.props.update(1000 / 60, s.player, cpu); }
    return { quiet: bird.x === before, spent: s.props.items[1].state, hp: s.player.currentHealth };
  });
  expect(result).toEqual({ quiet: true, spent: 'spent', hp: 90 });
});
