import Phaser from 'phaser';
import { rosterEntry } from '../config/roster';
import { GAME_CONFIG } from '../config/gameConfig';
import { FONT_NAME, FONT_UI } from './fonts';
import { C, CSS } from './theme';
import { ensureGlowTexture } from './menu/MenuEffects';
import { createVictoryPerformance, victoryColors } from './VictoryPerformance';

export const VICTORY_SHOT_MS = 1950;
export const CLASSIC_VERDICT_MS = 1250;

/** A screen-space close-up, so fighters celebrating at the edge of a map stay in frame. */
export function showVictoryCinematic(scene: Phaser.Scene, id: string, source: Phaser.GameObjects.Image,
  backdrop: string, verdict: string, accent: number = C.gold): void {
  const entry = rosterEntry(id);
  const { WIDTH: w, HEIGHT: h } = GAME_CONFIG;
  const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shot = scene.add.container(0, 0).setName('victory-cinematic').setScrollFactor(0).setDepth(410);
  shot.add(scene.add.rectangle(w / 2, h / 2, w, h, 0x181721));
  if (scene.textures.exists(backdrop)) {
    const stage = scene.add.image(w / 2, h / 2, backdrop);
    const cover = Math.max(w / stage.width, h / stage.height);
    stage.setScale(cover * 1.04).setTint(0xc9c3c3);
    shot.add(stage);
    if (motion) scene.tweens.add({ targets: stage, scale: cover * 1.12, duration: VICTORY_SHOT_MS, ease: 'Sine.easeOut' });
  }
  const shade = scene.add.graphics();
  shade.fillGradientStyle(0x100e19, 0x171723, 0x100e19, 0x171723, 1, .25, 1, .52).fillRect(0, 0, w, h);
  shade.fillStyle(0x14101b, .48).fillPoints([{ x: 0, y: 0 }, { x: 745, y: 0 }, { x: 578, y: h }, { x: 0, y: h }], true);
  shot.add(shade);
  const signature = victoryColors[entry.stats.special];
  const light = scene.add.image(927, 346, ensureGlowTexture(scene)).setTint(signature).setDisplaySize(740, 680)
    .setBlendMode(Phaser.BlendModes.ADD).setAlpha(.32);
  const shadow = scene.add.ellipse(928, 624, 235, 23, 0x141019, .56);
  const actor = scene.add.image(928, 626, source.texture.key, source.frame.name)
    .setOrigin(source.originX, source.originY).setFlipX(true).setTint(source.tintTopLeft).setName('winner-pose');
  const scale = Math.min(1.82 * Math.abs(source.scaleY), 580 / actor.height);
  actor.setScale(scale);
  shot.add([light, shadow]);
  const perform = createVictoryPerformance(scene, shot, actor, entry.id, entry.stats.special, motion);
  shot.add(actor);
  let elapsed = 0;
  perform(0);
  const syncPose = (_time: number, delta: number) => {
    elapsed += delta;
    if (!perform(elapsed) && source.active && (actor.texture !== source.texture || actor.frame !== source.frame)) {
      actor.setTexture(source.texture.key, source.frame.name);
    }
  };
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, syncPose);
  shot.once('destroy', () => scene.events.off(Phaser.Scenes.Events.POST_UPDATE, syncPose));

  const bars = scene.add.graphics();
  bars.fillStyle(C.ink).fillRect(0, 0, w, 43).fillRect(0, h - 45, w, 45);
  bars.fillStyle(accent === C.gold ? signature : accent).fillRect(90, 259, 58, 5);
  const label = scene.add.text(90, 211, verdict, { fontFamily: FONT_UI, fontStyle: 'bold', fontSize: '30px', color: CSS.ivory });
  const name = scene.add.text(85, 279, entry.name.toUpperCase(), {
    fontFamily: FONT_NAME, fontSize: '106px', color: CSS.ivory,
    shadow: { offsetX: 4, offsetY: 5, color: '#17131b', fill: true },
  }).setName('winner-name');
  const quote = scene.add.text(92, 425, '«' + entry.victoryQuote + '»', {
    fontFamily: FONT_UI, fontSize: '32px', color: CSS.ivory, wordWrap: { width: 510 },
  });
  shot.add([bars, label, name, quote]);
  if (motion) {
    actor.setScale(scale * .9);
    scene.tweens.add({ targets: actor, scale, duration: 1050, ease: 'Cubic.easeOut' });
    name.x -= 44;
    scene.tweens.add({ targets: name, x: 85, duration: 400, ease: 'Cubic.easeOut' });
  }
  scene.tweens.add({ targets: shot.setAlpha(0), alpha: 1, duration: 160 });
  scene.time.delayedCall(VICTORY_SHOT_MS - 240, () => {
    scene.tweens.add({ targets: shot, alpha: 0, duration: 220, onComplete: () => shot.destroy() });
  });
}
