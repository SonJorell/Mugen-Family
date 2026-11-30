import { expect, test } from '@playwright/test';
import { startFight } from './fight-helper';

test('Mai and Pai keep their cinematic portraits in proportion and on screen from either side', async ({ page }) => {
  await startFight(page, 'mai', 'pai', { mode: 'training' });
  const shots = await page.evaluate(() => {
    const fight = (window as any).__game.scene.getScene('FightScene');
    const shots = [];
    for (const actor of [fight.player, fight.opponent]) {
      const rival = actor === fight.player ? fight.opponent : fight.player;
      for (const side of [1, -1]) {
        actor.resetForRound(800); rival.resetForRound(800 + side * 118);
        actor.updateFacing(rival.x); rival.updateFacing(actor.x);
        actor.gainEnergy(100); actor.executeAttack('SPECIAL_ATTACK');
        for (let frame = 0; frame < 80 && !fight.superMove.active; frame++) {
          actor.update(1000 / 60); fight.fighterController.checkCollisions(actor, rival);
        }
        const layer = fight.children.getByName('super-cinematic');
        const children = layer.list.flatMap((item: any) => item.list ?? [item]);
        const portrait = children.find((item: any) => item.texture?.key === `${actor.characterId}_super_portrait`);
        const bounds = portrait.getBounds();
        shots.push({ fighter: actor.characterId, side, landscape: portrait.width > portrait.height,
          proportional: Math.abs(portrait.scaleX - portrait.scaleY) < 0.001,
          inside: bounds.left >= 0 && bounds.top >= 0 && bounds.right <= 1280 && bounds.bottom <= 720,
          mirrored: portrait.flipX });
        if (actor.characterId === 'pai') {
          const world = layer.getByName('pai-tank-world');
          const actorAt = (time: number, name: string) => {
            fight.superMove.update(time - fight.superMove.elapsed);
            return world.getByName(name);
          };
          const parkedX = actorAt(2750, 'pai-tank').x;
          const recoilX = actorAt(2890, 'pai-tank').x;
          const first = actorAt(3240, 'pai-fire-0').frame.name;
          const peak = actorAt(3540, 'pai-fire-0').frame.name;
          const smoke = actorAt(4110, 'pai-fire-0').frame.name;
          if ((parkedX - recoilX)*side <= 0 || first !== 'burst-0' || peak !== 'burst-2' || smoke !== 'burst-4')
            throw new Error('Tank recoil or explosion phases are missing on side '+side);
        }
        fight.superMove.cancel();
      }
    }
    return shots;
  });
  for (const shot of shots) {
    expect(shot, `${shot.fighter} facing ${shot.side}`).toMatchObject({
      landscape: true, proportional: true, inside: true, mirrored: shot.side < 0,
    });
  }
});
