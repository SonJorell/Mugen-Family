import { test, expect } from '@playwright/test';
import { bootGame, startFight, passModeSelect } from './fight-helper';

test.setTimeout(90000);

test('Mai can be selected at 180 cm and the gallery loads her complete painted move set', async ({ page }) => {
  await bootGame(page);
  const entry = await page.evaluate(async () => (await import('/src/config/roster.ts')).FIGHTER_ROSTER.find((r: any) => r.id === 'mai'));
  expect(entry?.heightCm).toBe(180);
  await page.keyboard.press('Enter');
  await passModeSelect(page);
  await page.waitForFunction(() => (window as any).__game.scene.isActive('SelectionScene'));
  for (let i = 0; i < 6; i++) await page.keyboard.press('KeyE');
  const report = await page.evaluate(async () => {
    const s = (window as any).__game.scene.getScene('SelectionScene');
    const { getManifest, createCharacterLoader, queueFightAssets } = await import('/src/config/characters.ts');
    // Fighters download on demand (MOB-01): fetch Mai's sprites the way a fight or the gallery does.
    await new Promise<void>(resolve => {
      if (!queueFightAssets(s, ['mai'], { fightAudio: false })) { resolve(); return; }
      s.load.once('complete', () => resolve());
      s.load.start();
    });
    const { registry } = createCharacterLoader(s, getManifest(s, 'mai'));
    return { choice: s.playerChoice.characterId, label: s.content.getByName('selection-height-player').text,
      clips: registry.getAvailable().map((name: string) => {
        const frames = registry.get(name).frames;
        const brush = ['SPECIAL_ATTACK', 'BROOM_SPIN', 'BROOM_FINISH', 'BROOM_RETURN'].includes(name);
        const valid = frames.every((key: string) => {
          if (!key.startsWith('mai_') || !s.textures.exists(key)) return false;
          const c = s.textures.get(key).getSourceImage() as HTMLCanvasElement;
          const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
          let body = 0, green = 0, edge = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 64) continue;
            body++;
            const x = i / 4 % c.width, y = Math.floor(i / 4 / c.width);
            if (!x || !y || x === c.width - 1 || y === c.height - 1) edge++;
            if (data[i+1] > data[i] * 1.18 && data[i+1] > data[i+2] * 1.15) green++;
          }
          return body > 1200 && edge === 0 && (!brush || green > 35);
        });
        return { name, count: frames.length, valid };
      }) };
  });
  expect(report.choice).toBe('mai');
  expect(report.label).toBe('180 cm');
  expect(report.clips.map((a: any) => a.name)).toEqual(expect.arrayContaining([
    'IDLE', 'DOUBLE_JUMP', 'LANDING', 'CROUCH_BLOCK', 'BACK_DASH', 'SWEEP', 'VICTORY',
    'SPECIAL_ATTACK', 'BROOM_SPIN', 'BROOM_FINISH', 'BROOM_RETURN',
  ]));
  expect(report.clips.length).toBe(30);
  expect(report.clips.reduce((sum: number, a: any) => sum + a.count, 0)).toBe(192);
  expect(report.clips.filter((a: any) => !a.valid)).toEqual([]);
});

test('only a confirmed broom sweep spends full energy on a cinematic, with mirrored art and no late damage', async ({ page }) => {
  await startFight(page, 'mai', 'tilin', { mode: 'training' });
  const report = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene'), mai = s.player, rival = s.opponent;
    const run = (mode: string, left = true) => {
      s.superMove.cancel();
      mai.resetForRound(left ? 600 : 1000);
      rival.resetForRound(mai.x + (left ? 1 : -1) * (mode === 'miss' ? 500 : 130));
      mai.updateFacing(rival.x); rival.updateFacing(mai.x);
      mai.gainEnergy(mode === 'partial' ? 99 : 100);
      if (mode === 'guard') rival.combatState.setState('BLOCKING');
      if (mode === 'jump') { rival.isGrounded = false; rival.y -= 160; }
      if (mode === 'dodge') rival.dash(true);
      mai.executeAttack('SPECIAL_ATTACK');
      if (mode === 'interrupt') mai.receiveHit(4, 4, 0, false, !left);
      const spent = mai.energy;
      for (let i = 0; i < 80 && !s.superMove.active; i++) {
        mai.update(1000/60); s.fighterController.checkCollisions(mai, rival);
      }
      return { mode, spent, active: s.superMove.active, hp: rival.currentHealth };
    };
    const misses = ['partial', 'guard', 'jump', 'miss', 'dodge', 'interrupt'].map(m => run(m));
    const sides = [true, false].map(left => {
      const start = run('hit', left);
      if (!start.active) return { start, frames: [], hp: rival.currentHealth };
      const layer = s.children.getByName('super-cinematic');
      const actor = layer.getByName('mai-world').getByName('mai-caster');
      const frames = [650, 1180, 1660, 2450, 2990, 3800].map(t => {
        s.superMove.update(t - s.superMove.elapsed);
        const spoon = layer.getByName('mai-world').getByName('mai-spoon');
        return { key: actor.texture.key, flipped: actor.flipX, spoonWidth: spoon?.visible ? Math.abs(spoon.displayWidth) : 0 };
      });
      s.superMove.update(10000);
      const hp = rival.currentHealth;
      s.superMove.update(10000);
      return { start, frames, hp, after: rival.currentHealth, clean: !s.superMove.active && !s.children.getByName('super-cinematic') && mai.sprite.visible && rival.sprite.visible };
    });
    run('hit'); s.superMove.update(1050); s.superMove.cancel();
    const cancelHp = rival.currentHealth; s.superMove.update(10000);
    return { misses, sides, cancelHp, afterCancel: rival.currentHealth };
  });
  for (const m of report.misses) {
    expect(m.active, m.mode).toBe(false);
    expect(m.hp, m.mode).toBe(100);
    if (m.mode !== 'interrupt') expect(m.spent, m.mode).toBe(m.mode === 'partial' ? 99 : 0);
  }
  report.sides.forEach((side, i) => {
    expect(side.start).toMatchObject({ active: true, spent: 0, hp: 94 });
    expect(side.frames.map(f => f.key).join(' ')).toMatch(/SPECIAL_ATTACK.*BROOM_SPIN.*HEAVY_PUNCH/);
    expect(side.frames[3].spoonWidth).toBeGreaterThan(20);
    expect(side.frames[4].spoonWidth).toBeGreaterThan(side.frames[3].spoonWidth * 3);
    expect(side.frames.every(f => f.flipped === !!i)).toBe(true);
    expect(side).toMatchObject({ hp: 40, after: 40, clean: true });
  });
  expect(report.afterCancel).toBe(report.cancelHp);
});
