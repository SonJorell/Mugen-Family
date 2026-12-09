import Phaser from 'phaser';
import type { FighterStats } from '../config/roster';

type Special = FighterStats['special'];
export const victoryColors: Record<Special, number> = {
  sonic: 0x69e9ff, drive: 0xa8fa64, build: 0x6cdfff, kame: 0xffda60,
  bike: 0xffbb5e, tank: 0xd2da89, broom: 0x9ff4d4,
};

/** The first beat uses the fighter's own special poses; the last beat is their victory loop. */
const opening: Partial<Record<Special, readonly (readonly [string, number])[]>> = {
  sonic: [['SPECIAL_ATTACK', 650]],
  kame: [['TRANSFORM', 910], ['POWER_RETURN', 1280]],
  bike: [['CYCLE', 650], ['DRINK', 1320]],
  tank: [['CELEBRATE', 760]],
  broom: [['BROOM_SPIN', 580], ['BROOM_RETURN', 960]],
};

export function createVictoryPerformance(scene: Phaser.Scene, shot: Phaser.GameObjects.Container,
  actor: Phaser.GameObjects.Image, id: string, special: Special, motion: boolean) {
  const color = victoryColors[special];
  const beats = (opening[special] ?? []).map(([action, end]) => ({
    end, frames: scene.anims.get(id + '_anim_' + action)?.frames ?? [],
  }));
  const vehicleKey = special === 'drive' ? 'cesar-drive-car' : special === 'tank' ? 'pai-tank' : undefined;
  let vehicle: Phaser.GameObjects.Image | undefined;
  if (vehicleKey && scene.textures.exists(vehicleKey)) {
    vehicle = scene.add.image(1025, 610, vehicleKey).setOrigin(.5, 1).setName('victory-vehicle');
    vehicle.setScale((special === 'drive' ? 530 : 570) / vehicle.width).setTint(0xd9dde0);
    shot.add(vehicle);
  }
  const fx = scene.add.graphics().setName('victory-' + special);
  shot.add(fx);
  return (elapsed: number) => {
    const t = motion ? elapsed : 720;
    const arrival = Phaser.Math.Easing.Cubic.Out(Math.min(1, t / 700));
    if (vehicle) vehicle.x = 1030 + (motion ? 395 * (1 - arrival) : 0);
    fx.clear();
    switch (special) {
      case 'sonic':
        for (let i = 0; i < 3; i++) {
          const p = (t / 970 + i / 3) % 1;
          fx.lineStyle(4 - 2 * p, color, .72 * (1 - p)).beginPath()
            .arc(862, 294, 38 + p * 183, 2.42, 3.78).strokePath();
        }
        break;
      case 'build': {
        const bounce = Math.abs(Math.sin(t / 248));
        const x = 722 + 25 * Math.sin(t / 290), y = 601 - 148 * bounce;
        fx.fillStyle(0x12131b, .4).fillEllipse(x, 625, 55 - 21 * bounce, 10);
        fx.fillStyle(0xfff2d8).fillCircle(x, y, 24).lineStyle(2, 0x182333).strokeCircle(x, y, 24);
        fx.fillStyle(0x243146).fillCircle(x, y, 7);
        for (let i = 0; i < 5; i++) {
          const a = t / 320 + i * Math.PI * 2 / 5;
          fx.fillCircle(x + Math.cos(a) * 17, y + Math.sin(a) * 17, 4.8);
        }
        break;
      }
      case 'kame':
        for (let i = 0; i < 16; i++) {
          const p = (i * .618 + t / 690) % 1, a = i * 2.4;
          const x = 928 + Math.cos(a) * (95 + p * 85), y = 606 - p * 376;
          fx.lineStyle(2 + i % 3, i % 3 ? color : 0xddfaff, Math.sin(Math.PI * p) * .8)
            .lineBetween(x, y, x + Math.cos(a) * 8, y - 15 - p * 20);
        }
        break;
      case 'broom':
        for (let i = 0; i < 8; i++) {
          const p = (t / 850 + i * .17) % 1, size = 11 * Math.sin(p * Math.PI);
          const x = 704 + i * 62, y = 540 - Math.sin(i * 1.3) * 86 - 32 * p;
          fx.lineStyle(2, color, size / 12).lineBetween(x-size,y,x+size,y).lineBetween(x,y-size*1.4,x,y+size*1.4);
        }
        break;
      case 'drive':
      case 'tank':
      case 'bike':
        for (let i = 0; i < 7; i++) {
          const p = (t / 580 + i * .14) % 1;
          fx.fillStyle(0xffdeab, .25 * (1 - p) * (1 - arrival)).fillEllipse(1015 + i * 36 + 45 * p, 615 - p * 24, 12 + 32*p, 6 + 14*p);
        }
        break;
    }
    if (special === 'bike') actor.x = 928 + (motion ? 175 * (1 - arrival) : 0);
    let start = 0;
    for (const beat of beats) {
      if (elapsed < beat.end) {
        if (!beat.frames.length) return false;
        const index = Math.floor((elapsed - start) / (beat.end - start) * beat.frames.length);
        const key = beat.frames[index].textureKey;
        if (actor.texture.key !== key) actor.setTexture(key);
        return true;
      }
      start = beat.end;
    }
    return false;
  };
}
