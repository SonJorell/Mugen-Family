import { test, expect, Page } from '@playwright/test';
import { bootGame, startFight } from './fight-helper';

const RULES = { kind: 'caidaLibre', stocks: 3, timeLimit: null, fighters: 2, map: 0 };

test('la cinemática de victoria muestra al ganador de Smash antes de la revancha', async ({ page }) => {
  await startCaida(page, { rules: { ...RULES, stocks: 1 } }, false);
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    s.fighters[0].y = s.world.blast.bottom + 500;
  });
  await page.waitForFunction(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    const shot = s.children.getByName('victory-cinematic');
    return shot?.getByName('winner-name')?.text === 'CÉSAR'
      && shot?.getByName('victory-vehicle')?.texture.key === 'cesar-drive-car'
      && !s.children.getByName('rematch-bar');
  }, null, { timeout: 6000 });
  await page.waitForFunction(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    return !s.children.getByName('victory-cinematic') && !!s.children.getByName('rematch-bar');
  }, null, { timeout: 6000 });
});

/** Starts «Caída Libre» straight from the menu and stops the loop, like startFight does for a classic fight. */
async function startCaida(page: Page, extra: Record<string, unknown> = {}, stop = true) {
  await bootGame(page);
  await page.evaluate(extra => {
    const g = (window as any).__game;
    g.scene.stop('MenuScene');
    g.scene.start('CaidaLibreScene', { mode: 'cpu', rules: { kind: 'caidaLibre', stocks: 3, fighters: 2, map: 0 },
      playerChoice: { characterId: 'tilin', paletteId: 'original' }, opponentChoice: { characterId: 'cesar', paletteId: 'amethyst' }, ...extra });
  }, extra);
  await page.waitForFunction(() => (window as any).__game.scene.getScene('CaidaLibreScene').phase === 'fight', null, { timeout: test.info().timeout });
  if (stop) await page.evaluate(() => { (window as any).__game.loop.stop(); });
}

/** Runs the fight by hand, frame by frame. */
const step = (page: Page, frames: number) => page.evaluate(n => {
  const s = (window as any).__game.scene.getScene('CaidaLibreScene');
  for (let i = 0; i < n; i++) s.update(0, 1000 / 60);
}, frames);

test('mascotas en Smash: los retratos invocan una embestida dirigida o un ladrido en zona', async ({ page }) => {
  await startCaida(page, { rules: { ...RULES, fighters: 4, teams: true, items: 'all' },
    slots: [0, 1, 0, 1].map(team => ({ characterId: 'tilin', control: 'cpu', team })) });
  const results = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    return ['polar', 'toffe', 'paton'].map(kind => {
      const fighters = s.fighters, owner = fighters[0];
      fighters.forEach((f: any, i: number) => {
        f.finishRound('IDLE'); f.percent = 0; f.invulnerableMs = 0;
        f.x = [600, 755, 715, 800][i]; f.y = s.world.main.top;
      });
      s.pickups.spawnNow(kind, owner.x, owner.y - 95);
      s.pickups.update(1, fighters);
      const pet = s.netSnapshot().pets[0]?.pet;
      const frames = new Set<number>();
      const texture = s.textures.get('assist-' + kind);
      for (let i = 0; i < 65; i++) {
        s.pets.update(16);
        const pose = s.pets.snapshot()[0];
        if (pose && pose.alpha > .1 && texture.has(pose.frame)) frames.add(pose.frame);
      }
      return { pet, damage: fighters.map((f: any) => f.percent), active: s.pets.snapshot().length,
        credited: s.lastAttacker[1]?.slot, poses: frames.size };
    });
  });
  expect(results).toEqual([
    { pet: 'polar', damage: [0, 14, 0, 0], active: 0, credited: 0, poses: 12 },
    { pet: 'toffe', damage: [0, 11, 0, 11], active: 0, credited: 0, poses: 12 },
    { pet: 'paton', damage: [0, 13, 0, 13], active: 0, credited: 0, poses: 12 },
  ]);
});

test('mascotas en Smash: Patón mantiene la altura del suelo y el alcance al saltarse fotogramas', async ({ page }) => {
  await startCaida(page, { slots: ['p1', 'dummy'].map(control => ({ characterId: 'tilin', control })) });
  const cases = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    const [owner, rival] = s.fighters;
    function charge(dir: number, height: number, shift: number, ticks: number[]) {
      s.pets.clear();
      rival.finishRound('IDLE');
      rival.percent = rival.invulnerableMs = 0;
      owner.x = 850; owner.y = s.world.main.top; owner.isGrounded = true;
      rival.x = owner.x + dir * 200; rival.y = owner.y - height;
      s.pets.summon('paton', owner);
      rival.x += dir * shift;
      for (const dt of ticks) s.pets.update(dt);
      return rival.percent;
    }
    return [1, -1].flatMap(dir => [
      charge(dir, 125, 0, Array(64).fill(16)),
      charge(dir, 0, 0, [410, 580]),
      charge(dir, 0, 180, [460, 390]),
    ]);
  });
  expect(cases).toEqual([0, 13, 0, 0, 13, 0]);
});

const state = (page: Page) => page.evaluate(() => {
  const s = (window as any).__game.scene.getScene('CaidaLibreScene');
  const f = (x: any) => ({ x: x.x, y: x.y, vx: x.velocityX, vy: x.velocityY, percent: x.percent, grounded: x.isGrounded,
    invulnerable: x.invulnerableMs, health: x.currentHealth, state: x.combatState.state });
  return { fighters: s.fighters.map(f), stocks: [...s.match.stocks], phase: s.phase, winner: s.winner };
});

/** Seat 0 lands a light punch on a still seat 1 at a given damage; returns the launch speed. */
async function punchAt(page: Page, percent: number) {
  return page.evaluate(percent => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), [p, o] = s.fighters;
    o.think = () => {};
    p.finishRound('IDLE'); o.finishRound('IDLE');
    p.x = 900; o.x = 1010; p.y = o.y = s.world.main.top; p.isGrounded = o.isGrounded = true;
    p.updateFacing(o.x); o.updateFacing(p.x);
    o.percent = percent; o.invulnerableMs = 0;
    p.input.getState = () => ({});
    p.executeAttack('LIGHT_PUNCH');
    for (let i = 0; i < 30 && o.percent === percent; i++) s.update(0, 1000 / 60);
    return { speed: Math.abs(o.velocityX), percent: o.percent, health: o.currentHealth, max: o.maxHealth };
  }, percent);
}

test('market items separate speed and attack, roll prizes or penalties, and can hit their owner', async ({ page }) => {
  test.setTimeout(240000);
  await startCaida(page, { slots: [{characterId:'tilin', control:'p1'}, {characterId:'tilin', control:'cpu'}] });
  const result = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), [a,b] = s.fighters;
    const { pickups } = s;
    const reset = () => {
      pickups.clear();
      for (const [i,f] of [a,b].entries()) {
        f.respawn(820+i*80,s.world.main.top); f.respawnPlatMs=0; f.invulnerableMs=0;
        f.y=s.world.main.top; f.percent=40; f.facingRight=true;
      }
    };
    const tick = (n=1) => { for(let i=0;i<n;i++) pickups.update(16,[a,b]); };
    const take = (kind:string) => { pickups.spawnNow(kind,a.x,a.y-28);tick(); };
    const damage = () => { a.executeAttack('HEAVY_PUNCH'); const d=a.getActiveAttackDef().damage; a.finishRound('IDLE'); a.y=s.world.main.top; return d; };
    reset(); const base=a.walkSpeed, punch=damage(); take('energetica');
    const speedOnly=a.walkSpeed>base && damage()===punch;
    reset();take('merken'); const attackOnly=a.walkSpeed===base && damage()>punch;
    const bag = (roll:number) => {
      reset(); pickups.spawnNow('bolsa',a.x,a.y-28);
      const random=Math.random;
      try { Math.random=()=>roll;tick(); } finally { Math.random=random; }
      return a.percent;
    };
    const good=bag(.01), bad=bag(.99);
    reset();take('olla');const warning=pickups.snapshot()[0]?.armed;
    tick(100);const area=[a.percent,b.percent];tick(20);const once=a.percent===area[0];
    reset();take('trompo');tick(130);const returnTrip=[a.percent,b.percent];
    return {speedOnly,attackOnly,good,bad,warning,area,once,returnTrip};
  });
  expect(result.speedOnly).toBe(true);expect(result.attackOnly).toBe(true);
  expect(result.good).toBeLessThan(40);expect(result.bad).toBeGreaterThan(40);
  expect(result.warning).toBe(true);expect(result.once).toBe(true);
  for (const pct of [...result.area,...result.returnTrip]) expect(pct).toBeGreaterThan(40);
});

test('a hit adds percent instead of taking health, and more percent sends the rival further', async ({ page }) => {
  await startCaida(page);
  const fresh = await punchAt(page, 0);
  expect(fresh.percent).toBeGreaterThan(0);
  expect(fresh.health).toBe(fresh.max);
  const hurt = await punchAt(page, 120);
  expect(hurt.percent).toBeGreaterThan(120);
  expect(hurt.speed).toBeGreaterThan(fresh.speed * 2);
  await step(page, 2);
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').children.getByName('caida-percent-1').text)).toMatch(/^\d+%$/);
});

test('leaving by an edge or the void costs a stock; the fighter reappears invulnerable with no damage', async ({ page }) => {
  await startCaida(page);
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), o = s.fighters[1];
    o.think = () => {}; o.percent = 80;
    o.x = s.world.blast.right + 40; o.isGrounded = false;
  });
  await step(page, 2);
  let st = await state(page);
  expect(st.stocks).toEqual([3, 2]);
  expect(st.fighters[1].percent).toBe(0);
  expect(st.fighters[1].invulnerable).toBeGreaterThan(1500);
  expect(st.fighters[1].grounded).toBe(true);
  const result = await page.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').fighters[1].receiveHit(10, 20, 200, false, true));
  expect(result).toBe('ignored');
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), p = s.fighters[0];
    p.input.getState = () => ({});
    p.x = s.world.main.left - 200; p.y = s.world.blast.bottom + 10; p.isGrounded = false;
  });
  await step(page, 2);
  st = await state(page);
  expect(st.stocks).toEqual([2, 2]);
});

test('the last fighter with stocks wins the match', async ({ page }) => {
  await startCaida(page, { rules: { ...RULES, stocks: 1, fighters: 3 } });
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    s.fighters.forEach((f: any) => { f.think = () => {}; if (f.input) f.input.getState = () => ({}); });
    s.fighters[0].y = s.world.blast.top - 30; s.fighters[0].isGrounded = false;
    s.fighters[2].x = s.world.blast.left - 30; s.fighters[2].isGrounded = false;
  });
  await step(page, 3);
  const st = await state(page);
  expect(st.stocks).toEqual([0, 1, 0]);
  expect(st.phase).toBe('end');
  expect(st.winner).toBe(1);
});

test('six CPU fighters brawl, everyone against everyone, with a card each', async ({ page }) => {
  test.setTimeout(120000);
  await startCaida(page, { cpuSeed: 11, rules: { ...RULES, fighters: 6 },
    slots: ['tilin', 'cesar', 'joako', 'jorell', 'tata', 'pai'].map(characterId => ({ characterId, control: 'cpu' })) }, false);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForTimeout(8000);
  const st = await state(page);
  expect(st.fighters).toHaveLength(6);
  expect(st.fighters.filter(f => f.percent > 0).length).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
  const hud = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    return [0, 1, 2, 3, 4, 5].map(i => {
      const b = s.children.getByName(`caida-card-${i}`).getBounds();
      return { left: b.left, right: b.right, bottom: b.bottom, tag: s.children.getByName(`caida-tag-${i}`).text };
    });
  });
  for (const card of hud) { expect(card.left).toBeGreaterThanOrEqual(0); expect(card.right).toBeLessThanOrEqual(1280); expect(card.tag).toBe('CPU'); }
  for (let i = 1; i < hud.length; i++) expect(hud[i].left).toBeGreaterThan(hud[i - 1].right - 1);
});

test('three humans with gamepads and three CPU: extra pads join as J3', async ({ page }) => {
  test.setTimeout(120000);
  await page.addInitScript(() => {
    const makePad = (index: number) => ({
      id: `Test pad ${index}`, index, connected: true, mapping: 'standard', timestamp: 0,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), axes: [0, 0, 0, 0], vibrationActuator: null,
    });
    const pads = [makePad(0), makePad(1), makePad(2)];
    (window as any).__press = (pad: number, button: number, down: boolean) => {
      pads[pad].buttons[button] = { pressed: down, touched: down, value: down ? 1 : 0 }; pads[pad].timestamp = performance.now();
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => pads, configurable: true });
    window.addEventListener('load', () => pads.forEach(pad => {
      const event = new Event('gamepadconnected') as any; event.gamepad = pad; window.dispatchEvent(event);
    }));
  });
  await startCaida(page, { mode: 'versus', cpuSeed: 4, rules: { ...RULES, fighters: 6 } }, false);
  const seats = await page.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').slots.map((s: any) => [s.control, s.tag]));
  expect(seats).toEqual([['p1', 'J1'], ['p2', 'J2'], ['pad', 'J3'], ['cpu', 'CPU'], ['cpu', 'CPU'], ['cpu', 'CPU']]);
  await page.waitForFunction(() => !!(window as any).__game.scene.getScene('CaidaLibreScene').input.gamepad.getPad(2));
  // J3 punches with its own pad (X), and nobody else is driven by it.
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    s.fighters.forEach((f: any) => { f.think = () => {}; });
    s.fighters[2].finishRound('IDLE'); s.fighters[2].invulnerableMs = 0;
  });
  await page.evaluate(() => (window as any).__press(2, 2, true));
  await expect.poll(() => page.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').fighters[2].combatState.attackName)).toBe('LIGHT_PUNCH');
  await page.evaluate(() => (window as any).__press(2, 2, false));
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').fighters[0].combatState.state)).not.toBe('ATTACKING');
});

test('walking off an edge falls; the special in the air is a rising recovery', async ({ page }) => {
  await startCaida(page, { mode: 'training' });
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), p = s.fighters[0];
    p.input.getState = () => ({});
    p.finishRound('IDLE'); p.x = s.world.main.left - 40; p.y = s.world.main.top; p.isGrounded = true;
  });
  await step(page, 10);
  expect((await state(page)).fighters[0].grounded).toBe(false);
  await page.evaluate(() => {
    const p = (window as any).__game.scene.getScene('CaidaLibreScene').fighters[0];
    p.facingRight = true; p.jumpsUsed = 2;
    let once = true;
    p.input.getState = () => { const k = once; once = false; return k ? { special: true } : {}; };
  });
  await step(page, 1);
  expect((await state(page)).fighters[0].vy).toBeLessThan(-500);
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').fighters[0].recoveryUsed)).toBe(true);
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').fighters[0].energy)).toBe(0);
});

test('↓ on a floating platform drops through it, and falling onto it lands on top', async ({ page }) => {
  await startCaida(page, { mode: 'training' });
  const top = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), p = s.fighters[0];
    const plank = s.world.platforms.find((q: any) => q.passThrough);
    p.finishRound('IDLE'); p.x = (plank.left + plank.right) / 2; p.y = plank.top - 30; p.isGrounded = false; p.velocityY = 0;
    p.input.getState = () => ({});
    return plank.top;
  });
  await step(page, 30);
  let st = await state(page);
  expect(st.fighters[0].grounded).toBe(true);
  expect(st.fighters[0].y).toBe(top);
  await page.evaluate(() => {
    const p = (window as any).__game.scene.getScene('CaidaLibreScene').fighters[0];
    let frames = 2; p.input.getState = () => (frames-- > 0 ? { crouch: true } : {});
  });
  await step(page, 30);
  st = await state(page);
  expect(st.fighters[0].y).toBeGreaterThan(top + 20);
});

for (const map of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
  test(`map ${map}: the CPU heads back to solid ground instead of falling into the void`, async ({ page }) => {
    await startCaida(page, { cpuSeed: 3, rules: { ...RULES, map } });
    await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('CaidaLibreScene'), [p, o] = s.fighters;
      p.input.getState = () => ({});
      p.x = s.world.main.left + 100;
      o.finishRound('IDLE');
      o.x = s.world.blast.right - 520; o.y = s.world.main.top + 30; o.isGrounded = false; o.velocityY = 0; o.velocityX = 0;
    });
    const landed = await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('CaidaLibreScene'), o = s.fighters[1];
      for (let i = 0; i < 300; i++) {
        s.update(0, 1000 / 60);
        if (o.isGrounded) return true;
      }
      return false;
    });
    expect(landed).toBe(true);
    expect((await state(page)).stocks[1]).toBe(3);
  });
}

test('every map: all platforms are within a double jump of the one below, for every fighter', async ({ page }) => {
  await bootGame(page);
  const report = await page.evaluate(async () => {
    const { GAME_CONFIG } = await import('/src/config/gameConfig.ts');
    const { FIGHTER_ROSTER } = await import('/src/config/roster.ts');
    // Rise of a double jump (second jump at the top of the first) for the weakest jumper.
    const minPower = Math.min(...FIGHTER_ROSTER.map((f: any) => f.stats.jumpPower));
    const rise = (v: number) => (v * minPower) ** 2 / (2 * GAME_CONFIG.GRAVITY);
    const reach = rise(-GAME_CONFIG.JUMP_VELOCITY) + rise(-GAME_CONFIG.DOUBLE_JUMP_VELOCITY);
    return GAME_CONFIG.PLATFORM.MAPS.map((map: any) => {
      const ground = [map.main, ...map.solid];
      const all = [...ground, ...map.floating];
      const unreachable = map.floating.filter((p: any) => !all.some((q: any) => q !== p && q.top > p.top
        && q.top - p.top <= GAME_CONFIG.PLATFORM.PLATFORM_REACH && q.left - 300 <= p.right && q.right + 300 >= p.left));
      const inside = map.respawn.length >= GAME_CONFIG.PLATFORM.MAX_FIGHTERS
        && map.respawn.every((x: number) => ground.some((q: any) => x >= q.left && x <= q.right));
      return { id: map.id, unreachable: unreachable.length, inside, reach: reach >= GAME_CONFIG.PLATFORM.PLATFORM_REACH };
    });
  });
  expect(report.map(m => m.id)).toEqual(expect.arrayContaining(['anzota', 'lluta', 'surire']));
  for (const map of report) expect(map).toEqual({ id: map.id, unreachable: 0, inside: true, reach: true });
});

for (const map of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
  test(`map ${map} loads with its seamless backdrop and platforms without clipping at min zoom`, async ({ page }) => {
    await startCaida(page, { rules: { ...RULES, map, fighters: 4 } });
    const info = await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('CaidaLibreScene');
      const cam = s.cameras.main;
      cam.setZoom(0.38);
      cam.centerOn((s.world.main.left + s.world.main.right) / 2, s.world.main.top - 160);
      cam.preRender();
      const view = cam.worldView;
      const bg = s.children.getByName('caida-libre-backdrop');
      const b = bg.getBounds();
      const ledges = s.children.list.filter((o: any) => o.texture?.key === s.world.map.backdrop + '-ledge');
      const aligned = () => s.world.platforms.filter((p: any) => s.world.map.id !== 'lluta' || !p.passThrough)
        .every((p: any) => ledges.some((o: any) => {
          const bounds = o.getBounds();
          return Math.abs(bounds.left-p.left) < 1 && Math.abs(bounds.right-p.right) < 1 && Math.abs(bounds.top-p.top) < 1;
        }));
      const initialAlignment = aligned();
      s.world.update(800); s.arena.updateMovingPlatforms();
      return {
        platforms: s.world.platforms.length,
        backdrop: !!bg, backdropTexture: bg.texture.key,
        artOnPlatforms: initialAlignment && aligned(),
        drawn: !!s.children.getByName('caida-libre-platforms'),
        onGround: s.fighters.every((f: any) => f.isGrounded),
        coversHorizontal: b.left <= view.left && b.right >= view.right,
      };
    });
    expect(info.platforms).toBeGreaterThanOrEqual(4);
    if (map >= 6) {
      expect(info.backdropTexture).toBe('caida-feathered-smash-' + ['anzota', 'lluta', 'surire'][map - 6]);
      expect(info.artOnPlatforms).toBe(true);
    }
    expect(info).toMatchObject({ backdrop: true, drawn: true, onGround: true, coversHorizontal: true });
  });
}

test('flying Completo item spawns, breaks when struck, grants Super charge and launches the rival with a Super Move', async ({ page }) => {
  await startCaida(page, { mode: 'training' });
  // Spawn El Completo right in front of J1 and break it with punches.
  const afterBreak = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), [p, o] = s.fighters;
    p.input.getState = () => ({});
    o.invulnerableMs = 0;
    p.finishRound('IDLE'); o.finishRound('IDLE');
    p.x = 700; p.y = s.world.main.top; p.isGrounded = true; p.updateFacing(1100);
    o.x = 1150; o.y = s.world.main.top; o.isGrounded = true; o.updateFacing(700);
    s.completo.spawnNow(p.x + 95, p.y - 160);
    const spawned = s.completo.active;
    for (let swing = 0; swing < 6 && s.completo.active; swing++) {
      s.completo.x = p.x + 95; s.completo.y = p.y - 160;
      p.executeAttack('HEAVY_PUNCH');
      for (let f = 0; f < 30 && p.combatState.state === 'ATTACKING'; f++) {
        s.completo.x = p.x + 95; s.completo.y = p.y - 160;
        s.update(0, 1000 / 60);
      }
      for (let f = 0; f < 14; f++) s.update(0, 1000 / 60);
    }
    return { spawned, stillActive: s.completo.active, energy: p.energy, superReady: p.superReady, badge: s.children.getByName('caida-super-0').visible };
  });
  expect(afterBreak).toEqual({ spawned: true, stillActive: false, energy: 100, superReady: true, badge: true });

  // Press Special on ground -> fires Tilin's sonic wave -> triggers SuperMove -> adds % and launches rival!
  const afterSuper = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), [p, o] = s.fighters;
    o.x = p.x + 260; o.y = s.world.main.top; o.isGrounded = true; o.percent = 40; o.invulnerableMs = 0;
    p.executeAttack('SPECIAL_ATTACK');
    let superStarted = false;
    for (let i = 0; i < 420; i++) {
      s.update(0, 1000 / 60);
      if (s.superMove.active) superStarted = true;
      if (superStarted && !s.superMove.active) break;
    }
    return { superStarted, percent: o.percent, vx: o.velocityX, vy: o.velocityY, energyLeft: p.energy };
  });
  expect(afterSuper.superStarted).toBe(true);
  expect(afterSuper.percent).toBeGreaterThanOrEqual(95);
  expect(Math.abs(afterSuper.vx)).toBeGreaterThan(400);
  expect(afterSuper.vy).toBeLessThan(-400);
  expect(afterSuper.energyLeft).toBe(0);
});

test('moving platforms carry grounded fighters, ledge grab saves falling fighters, pickups heal/boost and CPU chases El Completo', async ({ page }) => {
  // 1. Moving platform in Muelle (map 3) moves horizontally and carries a fighter standing on it.
  await startCaida(page, { mode: 'training', rules: { ...RULES, map: 3 } });
  const moved = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), p = s.fighters[0];
    p.input.getState = () => ({});
    const plat = s.world.moving[0];
    p.x = (plat.left + plat.right) / 2; p.y = plat.top; p.isGrounded = true; p.velocityX = 0; p.velocityY = 0;
    const x0 = p.x;
    for (let i = 0; i < 60; i++) s.update(0, 1000 / 60);
    return { dx: Math.abs(p.x - x0), grounded: p.isGrounded, platCount: s.world.moving.length };
  });
  expect(moved.platCount).toBe(1);
  expect(moved.grounded).toBe(true);
  expect(moved.dx).toBeGreaterThan(25);

  // 2. Ledge grab catches a falling fighter near the island edge and climbing hops back up.
  const ledge = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), p = s.fighters[0];
    p.finishRound('IDLE');
    p.x = s.world.main.left - 8; p.y = s.world.main.top + 8; p.isGrounded = false; p.velocityX = 0; p.velocityY = 140;
    for (let i = 0; i < 10 && !p.onLedge; i++) s.update(0, 1000 / 60);
    const grabbed = p.onLedge;
    const climbed = p.climbLedge(true);
    return { grabbed, climbed, vy: p.velocityY, vx: p.velocityX };
  });
  expect(ledge.grabbed).toBe(true);
  expect(ledge.climbed).toBe(true);
  expect(ledge.vy).toBeLessThan(-400);
  expect(ledge.vx).toBeGreaterThan(100);

  // 3. Empanada heals -25% and Energética boosts walkSpeed & active boost flag.
  const items = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), p = s.fighters[0];
    p.finishRound('IDLE');
    p.x = 400; p.y = s.world.main.top; p.isGrounded = true; p.percent = 60;
    const baseSpeed = p.walkSpeed;
    s.pickups.spawnNow('empanada', p.x, p.y - 60);
    for (let i = 0; i < 30; i++) s.update(0, 1000 / 60);
    const afterEmpanada = p.percent;
    s.pickups.spawnNow('energetica', p.x, p.y - 60);
    for (let i = 0; i < 30; i++) s.update(0, 1000 / 60);
    return { afterEmpanada, boosted: p.boosted, boostedSpeed: p.walkSpeed, baseSpeed };
  });
  expect(items.afterEmpanada).toBe(35);
  expect(items.boosted).toBe(true);
  expect(items.boostedSpeed).toBeGreaterThan(items.baseSpeed * 1.15);

  // 4. CPU actively chases El Completo when it hovers over solid ground.
  await startCaida(page, { mode: 'cpu', rules: { ...RULES, map: 0 } });
  const chased = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), [p, cpu] = s.fighters;
    p.input.getState = () => ({});
    p.finishRound('IDLE'); cpu.finishRound('IDLE');
    p.x = 200; p.y = s.world.main.top; p.isGrounded = true;
    cpu.x = 1200; cpu.y = s.world.main.top; cpu.isGrounded = true;
    s.completo.spawnNow(1520, s.world.main.top - 90);
    for (let i = 0; i < 70; i++) {
      s.completo.x = 1520; s.completo.y = s.world.main.top - 90;
      s.update(0, 1000 / 60);
    }
    return cpu.x;
  });
  expect(chased).toBeGreaterThan(1280);
});

test('the camera frames everyone and zooms out as they spread; the interface is never zoomed', async ({ page }) => {
  await startCaida(page, { mode: 'training', rules: { ...RULES, fighters: 4 } });
  const zoomAt = (gap: number) => page.evaluate(gap => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    s.fighters.forEach((f: any, i: number) => { f.x = 960 + (i % 2 ? 1 : -1) * gap / 2; });
    for (let i = 0; i < 120; i++) s.arena.updateCamera(s.fighters);
    return s.cameras.main.zoom;
  }, gap);
  const near = await zoomAt(200), far = await zoomAt(1400);
  expect(far).toBeLessThan(near);
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').cameras.getCamera('ui').zoom)).toBe(1);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('the camera does not move or zoom', async ({ page }) => {
    await startCaida(page, { mode: 'training' });
    const views = await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('CaidaLibreScene'), cam = s.cameras.main, out = [];
      for (const gap of [200, 1100]) {
        s.fighters[0].x = 960 - gap / 2; s.fighters[1].x = 960 + gap / 2;
        for (let i = 0; i < 60; i++) s.arena.updateCamera(s.fighters);
        out.push({ zoom: cam.zoom, x: Math.round(cam.midPoint.x) });
      }
      return out;
    });
    expect(views[0]).toEqual(views[1]);
  });
});

test('Elegir modo → LOCURA (Caída Libre) → 6 luchadores, 2 personas → its own selection → the fight', async ({ page }) => {
  await bootGame(page);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('MenuScene').modeOpen === true);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('CaidaSelectScene'));
  // Grow from 4 to 6 fighters (+ twice) and toggle seat 2 to Human (X)
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaSelectScene');
    s.addSeat(); s.addSeat(); s.toggleHuman(1);
  });
  // Seat 3 becomes Mai; map → Playa Chinchorro; stocks → 4.
  await page.evaluate(() => { (window as any).__game.scene.getScene('CaidaSelectScene').active = 2; });
  for (let i = 0; i < 6; i++) await page.keyboard.press('KeyE');
  await page.keyboard.press('KeyB'); await page.keyboard.press('KeyV');
  const pick = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaSelectScene');
    return { seats: s.seats.map((x: any) => x.human), third: s.seats[2].characterId, data: s.matchData() };
  });
  expect(pick.seats).toEqual([true, true, false, false, false, false]);
  expect(pick.data.slots.map((x: any) => x.control)).toEqual(['p1', 'p2', 'cpu', 'cpu', 'cpu', 'cpu']);
  expect(pick.data.rules).toEqual({ kind: 'caidaLibre', stocks: 4, timeLimit: null, fighters: 6, map: 1 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('CaidaLibreScene')?.phase === 'fight', null, { timeout: 90000 });
  expect(await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    return { fighters: s.fighters.length, stocks: [...s.match.stocks], map: s.world.map.id, tags: s.slots.map((x: any) => x.tag), third: s.slots[2].characterId };
  })).toEqual({ fighters: 6, stocks: [4, 4, 4, 4, 4, 4], map: 'chinchorro', tags: ['J1', 'J2', 'CPU', 'CPU', 'CPU', 'CPU'], third: pick.third });
});

test.describe('selection on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 915, height: 412 } });
  test('the Caída Libre selection is used with taps: a face for a seat, Person/CPU, then fight', async ({ page }) => {
    await bootGame(page);
    await page.evaluate(() => {
      const g = (window as any).__game; g.scene.stop('MenuScene');
      g.scene.start('CaidaSelectScene', { setup: { kind: 'caidaLibre', where: 'local', humans: 1, fighters: 3 } });
    });
    await page.waitForFunction(() => (window as any).__game.scene.isActive('CaidaSelectScene'));
    const tapNamed = async (name: string) => {
      const c = await page.evaluate(name => {
        const s = (window as any).__game.scene.getScene('CaidaSelectScene');
        const b = s.input._list.find((o: any) => o.name === name).getBounds();
        return { x: b.centerX, y: b.centerY };
      }, name);
      const box = (await page.locator('canvas').boundingBox())!;
      await page.touchscreen.tap(box.x + c.x * box.width / 1280, box.y + c.y * box.height / 720);
    };
    await tapNamed('caida-seat-1'); await tapNamed('caida-pick-pai'); await tapNamed('caida-control-2');
    expect(await page.evaluate(() => (window as any).__game.scene.getScene('CaidaSelectScene').seats))
      .toEqual([{ characterId: 'tilin', human: true }, { characterId: 'pai', human: false }, { characterId: 'joako', human: true }]);
    await tapNamed('caida-start');
    await page.waitForFunction(() => (window as any).__game.scene.getScene('CaidaLibreScene')?.phase === 'fight', null, { timeout: 90000 });
  });
});

test('the pause works in «Caída Libre» and «Reiniciar» starts the same match again', async ({ page }) => {
  await startCaida(page, { rules: { ...RULES, fighters: 3 } }, false);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('PauseScene'));
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('CaidaLibreScene').phase === 'fight', null, { timeout: 60000 });
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').fighters.length)).toBe(3);
});

test('a classic fight is unchanged: no platforms, no second camera', async ({ page }) => {
  await startFight(page, 'tilin', 'cesar', { mode: 'cpu' });
  expect(await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene');
    return { world: s.player.world, ui: s.cameras.getCamera('ui') };
  })).toEqual({ world: null, ui: null });
});

test('frameless bottom HUD shows critical % color progression and compact non-blocking top toast', async ({ page }) => {
  await startCaida(page, { mode: 'training', rules: { ...RULES, fighters: 4 } });
  const hud = await page.evaluate(async () => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    const { showArenaToast } = await import('/src/ui/PlatformArena.ts');
    const card0 = s.children.getByName('caida-card-0');
    const cardBounds = card0.getBounds();
    const pct = s.children.getByName('caida-percent-0');
    const sample = (val: number) => {
      s.fighters[0].percent = val;
      s.arena.updateHud(s.match.stocks, s.kos);
      return pct.style.color;
    };
    const colors = { zero: sample(0), mid: sample(70), crit: sample(150) };
    showArenaToast(s, '¡EL COMPLETO!', 'Rómpelo para ganar tu Súper');
    const toastBounds = s.children.getByName('caida-toast').getBounds();
    return {
      fillAlpha: card0.fillAlpha,
      cardTop: cardBounds.top,
      cardBottom: cardBounds.bottom,
      colors,
      toastTop: toastBounds.top,
      toastBottom: toastBounds.bottom,
      toastHeight: toastBounds.height,
    };
  });
  // Frameless at the bottom edge
  expect(hud.fillAlpha).toBe(0);
  expect(hud.cardTop).toBeGreaterThan(560);
  expect(hud.cardBottom).toBeLessThanOrEqual(720);
  // Critical color ramp changes visibly from white -> amber/orange -> crimson
  expect(hud.colors.zero).toBe('#ffffff');
  expect(hud.colors.mid).not.toBe(hud.colors.zero);
  expect(hud.colors.crit).not.toBe(hud.colors.mid);
  expect(hud.colors.crit).toBe('#d90024');
  // Compact non-blocking toast near the top edge (never covers center arena)
  expect(hud.toastHeight).toBeLessThanOrEqual(48);
  expect(hud.toastBottom).toBeLessThan(90);
});

test('2-team mode prevents friendly fire and awards victory to the surviving team', async ({ page }) => {
  await startCaida(page, { mode: 'training', rules: { ...RULES, fighters: 4, stocks: 1, teams: true } });
  const result = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    const [f0, f1, f2, f3] = s.fighters; // teams alternate: 0 -> team 0, 1 -> team 1, 2 -> team 0, 3 -> team 1
    // Park others far away and test friendly fire: f0 attacks f2 (same team 0) through real scene update
    f0.x = 900; f0.y = s.world.main.top; f2.x = 975; f2.y = s.world.main.top;
    f1.x = 400; f1.y = s.world.main.top; f3.x = 450; f3.y = s.world.main.top;
    f0.updateFacing(f2.x); f0.invulnTimer = 0; f2.invulnTimer = 0;
    f0.input.getState = () => ({});
    f0.executeAttack('HEAVY_PUNCH');
    for (let i = 0; i < 16; i++) s.update(0, 1000 / 60);
    const friendlyPct = f2.percent;
    // Test enemy hit: f0 attacks f1 (team 1)
    f0.finishRound('IDLE'); f0.x = 900; f0.y = s.world.main.top; f1.x = 975; f1.y = s.world.main.top;
    f2.x = 400; f0.updateFacing(f1.x); f1.invulnTimer = 0;
    f0.executeAttack('HEAVY_PUNCH');
    for (let i = 0; i < 16; i++) s.update(0, 1000 / 60);
    const enemyPct = f1.percent;
    // KO both members of team 1 -> team 0 wins
    f1.x = s.world.blast.right + 100;
    f3.x = s.world.blast.right + 100;
    s.update(0, 1000 / 60);
    return { friendlyPct, enemyPct, phase: s.phase, winnerTeam: s.winnerTeam };
  });
  expect(result.friendlyPct).toBe(0);
  expect(result.enemyPct).toBeGreaterThan(0);
  expect(result.phase).toBe('end');
  expect(result.winnerTeam).toBe(0);
});

test('CaidaSelectScene adjusts fighter count live (+ / −) and respawn holds fighters briefly on a safe hover platform', async ({ page }) => {
  await bootGame(page);
  await page.evaluate(() => {
    const g = (window as any).__game; g.scene.stop('MenuScene');
    g.scene.start('CaidaSelectScene', { setup: { kind: 'caidaLibre', where: 'local', humans: 1, fighters: 3 } });
  });
  await page.waitForFunction(() => (window as any).__game.scene.isActive('CaidaSelectScene'));
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaSelectScene');
    s.addSeat(); s.addSeat();
  });
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('CaidaSelectScene').seats.length)).toBe(5);
  await page.evaluate(() => (window as any).__game.scene.getScene('CaidaSelectScene').removeSeat());
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('CaidaSelectScene').seats.length)).toBe(4);

  // Verify respawn platform holds fighter briefly until acting
  await startCaida(page);
  const resp = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene'), f = s.fighters[1];
    f.think = () => {};
    f.x = s.world.blast.right + 50; f.isGrounded = false;
    s.update(0, 1000 / 60);
    const platAfterSpawn = f.respawnPlatMs;
    const y0 = f.y;
    for (let i = 0; i < 15; i++) s.update(0, 1000 / 60);
    return { platAfterSpawn, heldSteady: Math.abs(f.y - y0) < 1, grounded: f.isGrounded };
  });
  expect(resp.platAfterSpawn).toBeGreaterThan(1000);
  expect(resp.heldSteady).toBe(true);
  expect(resp.grounded).toBe(true);
});

test('Olla spares teammates in 2-Team mode, CPU flees armed Olla, and Spectator (CPU vs CPU) can be toggled on Seat 0', async ({ page }) => {
  // 1. Seat 0 toggle in CaidaSelectScene enables full CPU-vs-CPU Spectator mode
  await bootGame(page);
  await page.evaluate(() => {
    const g = (window as any).__game; g.scene.stop('MenuScene');
    g.scene.start('CaidaSelectScene', { setup: { kind: 'caidaLibre', where: 'local', humans: 1, fighters: 2 } });
  });
  await page.waitForFunction(() => (window as any).__game.scene.isActive('CaidaSelectScene'));
  const spectator = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaSelectScene');
    s.toggleHuman(0);
    return { humans: s.seats.map((x: any) => x.human), controls: s.matchData().slots.map((x: any) => x.control) };
  });
  expect(spectator).toEqual({ humans: [false, false], controls: ['cpu', 'cpu'] });

  // 2. Olla de porotos spares teammates (team 0) while still hurting rivals (team 1) and the careless owner
  await startCaida(page, {
    rules: { ...RULES, fighters: 3, teams: true, items: 'all', map: 6 }, // map 6 = anzota
    slots: [
      { characterId: 'tilin', control: 'p1', team: 0 },
      { characterId: 'cesar', control: 'cpu', team: 1 },
      { characterId: 'joako', control: 'cpu', team: 0 },
    ],
  });
  const outcome = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    const [owner, enemy, ally] = s.fighters;
    enemy.think = () => {};
    ally.think = () => {};
    for (const f of s.fighters) {
      f.finishRound('IDLE'); f.respawnPlatMs = 0; f.invulnerableMs = 0;
      f.x = s.world.main.left + 200; f.y = s.world.main.top; f.percent = 0;
    }
    s.pickups.spawnNow('olla', owner.x, owner.y - 28);
    s.pickups.update(16, s.fighters); // owner activates Olla
    for (let i = 0; i < 110; i++) s.pickups.update(16, s.fighters);
    return { mapId: s.world.map.id, ownerPct: owner.percent, enemyPct: enemy.percent, allyPct: ally.percent };
  });
  expect(outcome.mapId).toBe('anzota');
  expect(outcome.ownerPct).toBeGreaterThan(0);
  expect(outcome.enemyPct).toBeGreaterThan(0);
  expect(outcome.allyPct).toBe(0);

  // 3. Normal/Hard CPU flees an armed Olla circle automatically
  const fled = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('CaidaLibreScene');
    const [owner, cpu] = s.fighters;
    delete cpu.think; // restore prototype think()
    owner.finishRound('IDLE'); cpu.finishRound('IDLE');
    const mid = (s.world.main.left + s.world.main.right) / 2;
    owner.x = mid - 260; owner.y = s.world.main.top;
    cpu.x = mid + 10; cpu.y = s.world.main.top;
    s.pickups.clear();
    s.pickups.spawnNow('olla', mid, s.world.main.top - 28);
    s.pickups.update(16, [cpu]); // arm the pot at mid
    for (let i = 0; i < 45; i++) {
      cpu.think(16, owner, null, { hazards: s.pickups.activeHazards(), pickup: null });
      cpu.update(16);
    }
    return Math.abs(cpu.x - mid);
  });
  expect(fled).toBeGreaterThan(150);
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 915, height: 412 } });

  test('six frameless bottom counters fit cleanly between joystick and touch buttons, and the fight is played with taps', async ({ page }) => {
    await startCaida(page, { mode: 'training', rules: { ...RULES, fighters: 6 } }, false);
    const layout = await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('CaidaLibreScene');
      const cards = [0, 1, 2, 3, 4, 5].map(i => {
        const obj = s.children.getByName(`caida-card-${i}`);
        const b = obj.getBounds();
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, fillAlpha: obj.fillAlpha };
      });
      const stickRight = s.touchControls.joystick.x + s.touchControls.joystick.r;
      const buttonsLeft = Math.min(...s.touchControls.buttons.map((b: any) => b.x - b.r));
      return {
        cards,
        minLeft: Math.min(...cards.map(c => c.left)),
        maxRight: Math.max(...cards.map(c => c.right)),
        minTop: Math.min(...cards.map(c => c.top)),
        maxBottom: Math.max(...cards.map(c => c.bottom)),
        allFrameless: cards.every(c => c.fillAlpha === 0),
        stickRight,
        buttonsLeft,
      };
    });
    expect(layout.allFrameless).toBe(true);
    expect(layout.minTop).toBeGreaterThan(560);
    expect(layout.maxBottom).toBeLessThanOrEqual(720);
    expect(layout.minLeft).toBeGreaterThanOrEqual(layout.stickRight);
    expect(layout.maxRight).toBeLessThanOrEqual(layout.buttonsLeft);
    await page.evaluate(() => {
      const s = (window as any).__game.scene.getScene('CaidaLibreScene');
      s.fighters[0].x = 900; s.fighters[1].x = 1010; s.fighters[0].updateFacing(1010);
      s.fighters.slice(2).forEach((f: any, i: number) => { f.x = 300 + i * 60; });
    });
    const tap = async (x: number, y: number) => {
      const box = (await page.locator('canvas').boundingBox())!;
      const cdp = await page.context().newCDPSession(page);
      const point = { x: box.x + x * box.width / 1280, y: box.y + y * box.height / 720, id: 1 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await page.waitForTimeout(120);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await tap(1000, 560);   // PS
    await expect.poll(() => page.evaluate(() => (window as any).__game.scene.getScene('CaidaLibreScene').fighters[1].percent), { timeout: 5000 }).toBeGreaterThan(0);
    const pause = await page.evaluate(() => {
      const b = (window as any).__game.scene.getScene('CaidaLibreScene').children.getByName('fight-pause').getBounds();
      return { x: b.centerX, y: b.centerY };
    });
    await tap(pause.x, pause.y);
    await page.waitForFunction(() => (window as any).__game.scene.isActive('PauseScene'));
  });
});
