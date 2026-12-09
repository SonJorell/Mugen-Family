import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';

/**
 * Generates (once per stage texture) a vertically mirrored strip from the top or bottom edge of the
 * stage painting so the camera can pan above y = 0 on jumps or shake in any direction without ever
 * revealing an uncovered border or distorting the main stage artwork.
 */
function ensureEdgeBleed(scene: Phaser.Scene, key: string, edge: 'top' | 'bottom'): string {
  const outKey = `${key}__${edge}bleed`;
  if (scene.textures.exists(outKey)) return outKey;
  const src = scene.textures.get(key).getSourceImage() as HTMLImageElement | HTMLCanvasElement | undefined;
  if (!src || !src.width || !src.height) return key;

  const capW = Math.min(1024, src.width);
  const srcRows = Math.max(16, Math.round(src.height * (edge === 'top' ? 0.16 : 0.1)));
  const capH = edge === 'top' ? 144 : 64;
  const tex = scene.textures.createCanvas(outKey, capW, capH);
  if (!tex) return key;
  const ctx = tex.getContext();
  ctx.save();
  ctx.translate(0, capH);
  ctx.scale(1, -1);
  if (edge === 'top') {
    // Row 0 of the painting lands at y = capH - 1 of the bleed texture, meeting y = 0 seamlessly.
    ctx.drawImage(src, 0, 0, src.width, srcRows, 0, 0, capW, capH);
  } else {
    // Last row of the painting lands at y = 0 of the bleed texture, meeting y = STAGE_HEIGHT seamlessly.
    ctx.drawImage(src, 0, src.height - srcRows, src.width, srcRows, 0, 0, capW, capH);
  }
  ctx.restore();
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  tex.refresh();
  return outKey;
}

/**
 * Full-bleed stage backdrop for Classic fights.
 *
 * The main painting stays anchored pixel-for-pixel at y ∈ [0, STAGE_HEIGHT] so FLOOR_Y and
 * AricaScenery water/boats/flags never drift or stretch. Seamless vertically mirrored bleed bands
 * sit immediately above y = 0 (covering CLASSIC_CAMERA_RISE + camera shake) and below STAGE_HEIGHT.
 */
export class ClassicBackdrop extends Phaser.GameObjects.Image {
  private readonly skyBleed: Phaser.GameObjects.Image;
  private readonly groundBleed: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, key: string) {
    const { STAGE_WIDTH: w, STAGE_HEIGHT: h, WIDTH: viewWidth } = GAME_CONFIG;
    super(scene, w / 2 - (w - viewWidth) * 0.05, h / 2, key);
    scene.add.existing(this);
    this.setDepth(0).setScrollFactor(0.9, 1);
    this.skyBleed = scene.add.image(this.x, 1, key).setOrigin(0.5, 1).setDepth(-0.02).setScrollFactor(0.9, 1);
    this.groundBleed = scene.add.image(this.x, h - 1, key).setOrigin(0.5, 0).setDepth(-0.02).setScrollFactor(0.9, 1);
    this.setStage(key);
  }

  setStage(key: string): void {
    const { STAGE_WIDTH: w, STAGE_HEIGHT: h, CLASSIC_CAMERA_RISE: rise } = GAME_CONFIG;
    this.setTexture(key).setDisplaySize(w, h);
    const topKey = ensureEdgeBleed(this.scene, key, 'top');
    const botKey = ensureEdgeBleed(this.scene, key, 'bottom');
    this.skyBleed.setTexture(topKey).setPosition(this.x, 1).setDisplaySize(w, rise + 56).setVisible(true);
    this.groundBleed.setTexture(botKey).setPosition(this.x, h - 1).setDisplaySize(w, 52).setVisible(true);
  }

  /** Kept for camera update hooks; both mirrored bleed bands stay continuously registered. */
  followCamera(_scrollY: number): void {
    // Seamless mirrored skyBleed covers [-rise - 55, 1] continuously without distorting scenery.
  }

  override destroy(fromScene?: boolean): void {
    this.skyBleed.destroy(fromScene);
    this.groundBleed.destroy(fromScene);
    super.destroy(fromScene);
  }
}
