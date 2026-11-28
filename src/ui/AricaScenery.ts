import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { SECTOR_PROPS } from '../config/stageRoute';

// Normalised boundaries of exposed water in each painting. The masks stop at the quay or planters.
type Water = readonly [number, number, number, number];
const water: Record<string, Water[]> = {
  arica_morro: [[.015, .655, .29, .049]],
  arica_chinchorro: [[.10, .55, .16, .067], [.36, .56, .30, .058]],
  arica_muelle: [[.27, .56, .15, .12], [.50, .628, .44, .067]],
  arica_sanjose: [[.29, .554, .17, .053], [.51, .60, .24, .08]],
};
const flight = ['gull-up', 'gull-level', 'gull-down', 'gull-level'];
const W = GAME_CONFIG.STAGE_WIDTH, H = GAME_CONFIG.STAGE_HEIGHT;

export class AricaScenery {
  private readonly back: Phaser.GameObjects.Container;
  private readonly middle: Phaser.GameObjects.Container;
  private readonly near: Phaser.GameObjects.Container;
  private readonly ripples: Phaser.GameObjects.Graphics;
  private readonly birds: Phaser.GameObjects.Image[];
  private readonly boat: Phaser.GameObjects.Image;
  private readonly reflection: Phaser.GameObjects.Image;
  private readonly flags: Phaser.GameObjects.Image;
  private readonly leaf: Phaser.GameObjects.Image;
  private readonly rightLeaf: Phaser.GameObjects.Image;
  private id = '';
  /** Still mode: the first update placed everything; later ones do nothing. */
  private settled = false;
  private time = 0;
  private nextWater = 0;
  private strips: Phaser.GameObjects.Image[] = [];
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  /** @param still «Rendimiento»: the scenery is drawn once and stays still, like with reduced motion. */
  constructor(private readonly scene: Phaser.Scene, private readonly still = false) {
    this.back = scene.add.container(0, 0).setDepth(.25).setName('arica-horizon');
    this.middle = scene.add.container(-32, 0).setDepth(.75).setName('arica-midground');
    this.near = scene.add.container(0, 0).setDepth(11).setName('arica-foreground');
    this.ripples = scene.add.graphics();
    this.boat = scene.add.image(0, 0, 'arica-boat').setOrigin(.5, .94);
    this.reflection = scene.add.image(0, 0, 'arica-boat').setOrigin(.5, 0).setFlipY(true).setTint(0x91a8ad).setAlpha(.23);
    this.flags = scene.add.image(0, 0, 'arica-pennants').setOrigin(0, 0);
    this.leaf = scene.add.image(0, 0, 'arica-palm').setOrigin(.02, .025);
    this.rightLeaf = scene.add.image(W - 160, -73, 'arica-palm').setOrigin(.98, .025).setFlipX(true);
    this.birds = Array.from({ length: 5 }, () => scene.add.image(0, 0, 'arica-gull-level').setOrigin(.5, .54));
    this.back.add(this.birds);
    this.middle.add([this.reflection, this.ripples, this.boat, this.flags]);
    this.near.add([this.leaf, this.rightLeaf]);
  }

  setStage(index: number): void {
    const stage = GAME_CONFIG.STAGES[index]; this.id = stage.id; this.settled = false;
    this.time = 0; this.nextWater = 0;
    const active = !!SECTOR_PROPS[this.id];
    for (const layer of [this.back, this.middle, this.near]) layer.setVisible(active);
    this.strips.forEach(strip => strip.destroy()); this.strips = [];
    this.ripples.clear();
    if (!active) return;
    const harbour = this.id === 'arica_muelle', plaza = this.id === 'arica_catedral', station = this.id === 'arica_estacion';
    this.boat.setVisible(harbour || this.id === 'arica_morro' || this.id === 'arica_chinchorro')
      .setTint(this.id === 'arica_morro' ? 0xe3bfab : 0xe9eeea);
    this.boat.setScale(harbour ? .26 : .12);
    this.reflection.setVisible(this.boat.visible).setScale(this.boat.scaleX, this.boat.scaleY * .34);
    this.flags.setVisible(plaza || station).setPosition(plaza ? 80 : 1170, plaza ? 205 : 154).setScale(.68, .43);
    this.leaf.setScale(.76).setPosition(238, -62).setTint(plaza ? 0x727587 : this.id === 'arica_morro' ? 0xb3a079 : 0xe2e0bd);
    this.rightLeaf.setScale(.68).setTint(this.leaf.tintTopLeft);
    const texture = this.scene.textures.get(stage.textureKey).getSourceImage();
    for (const [x, y, w, h] of water[this.id] ?? []) for (let row = 0; row < 6; row++) {
      const strip = this.scene.add.image(W / 2, H / 2, stage.textureKey).setDisplaySize(W, H);
      strip.setCrop(Math.floor(x * texture.width), Math.floor((y + h * row / 6) * texture.height), Math.floor(w * texture.width),
        Math.max(1, Math.ceil(h * texture.height / 6)));
      this.middle.addAt(strip, 0); this.strips.push(strip);
    }
    this.update(0);
    this.drawWater();
  }

  update(delta: number): void {
    if (!this.back.visible || (this.still && this.settled)) return;
    this.settled = this.still;
    const reduced = this.reduced.matches || this.still;
    this.back.setScrollFactor(reduced ? 1 : .67, 1);
    this.middle.setScrollFactor(.90, 1);
    this.near.setScrollFactor(reduced ? 1 : 1.19, 1);
    if (!reduced) this.time += delta / 1000;
    const t = this.time;
    this.birds.forEach((bird, i) => {
      const x = (200 + i * 325 + t * (19 + i * 3)) % (W + 220) - 100;
      const key = 'arica-' + flight[Math.floor(t * 4.5 + i * 1.4) % flight.length];
      if (bird.texture.key !== key) bird.setTexture(key);
      bird.setScale(.066 + (i % 3) * .021).setTint(this.id === 'arica_catedral' ? 0x9690a1 : 0xe2d9c8)
        .setPosition(x, 145 + (i % 3) * 27 + Math.sin(t * .78 + i) * 12);
    });
    const harbour = this.id === 'arica_muelle', beach = this.id === 'arica_chinchorro';
    this.boat.setPosition((harbour ? .35 : beach ? .47 : .17) * W + Math.sin(t * .13) * 22,
      (harbour ? .628 : beach ? .582 : .671) * H + Math.sin(t * 1.65) * 2.2).setRotation(Math.sin(t * 1.35) * .026);
    this.reflection.setPosition(this.boat.x, this.boat.y + 1).setRotation(-this.boat.rotation * .6);
    this.flags.setScale(.68, .43 + Math.sin(t * 2.2) * .035).setRotation(Math.sin(t * .91) * .01);
    this.leaf.setRotation(.035 + Math.sin(t * .72) * .035 + Math.sin(t * 1.6) * .009);
    this.rightLeaf.setRotation(-.045 + Math.sin(t * .64 + .9) * .042);
    if (t >= this.nextWater) {
      this.nextWater = t + 1 / 25;
      this.strips.forEach((strip, i) => strip.setX(W / 2 + Math.sin(t * (1 + i % 3 * .2) + i * 1.4) * 2.9));
      this.drawWater();
    }
  }

  private drawWater(): void {
    const g = this.ripples.clear(), t = this.time;
    if (this.boat.visible) {
      const { x, y, displayWidth: w } = this.boat;
      g.lineStyle(1.3, 0xf5edd3, .44).lineBetween(x - w * .42, y + 1, x + w * .38, y + 2);
    }
    for (const [left, top, width, height] of water[this.id] ?? []) for (let i = 0; i < 15; i++) {
      const p = (t * .23 + i * .367) % 1, x = (left + width * ((i * .618 + .03 * Math.sin(t + i)) % 1)) * W;
      const y = (top + height * ((i * .429 + .18) % 1)) * H, len = (5 + 18 * p) * width * 3;
      g.lineStyle(1.5, 0xfff1cb, Math.sin(p * Math.PI) * .44).lineBetween(x, y, x + len, y + Math.sin(t + i));
    }
    if (this.id === 'arica_catedral') {
      for (const x of [.123, .891]) for (let j = 0; j < 3; j++)
        g.fillStyle(0xffcd68, (.047 + .012 * Math.sin(t * 1.4 + x * 8)) * (3 - j)).fillCircle(x * W, .518 * H, 5 + j * 6);
    }
  }

  destroy(): void { this.back.destroy(); this.middle.destroy(); this.near.destroy(); }
}
