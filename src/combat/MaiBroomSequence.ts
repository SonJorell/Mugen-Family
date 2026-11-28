import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { superPortraitKey } from '../config/characters';
import { FONT_IMPACT, FONT_UI } from '../ui/fonts';
import type { SuperContext, SuperSequence } from './SuperSequence';

const span = (t: number, a: number, b: number) => Phaser.Math.Clamp((t - a) / (b - a), 0, 1);
const glide = (t: number, a: number, b: number) => Phaser.Math.Easing.Sine.InOut(span(t, a, b));
const floor = 591;

export class MaiBroomSequence implements SuperSequence {
  readonly duration = 4500;
  readonly beats = [{ at: 0, damage: 6 }, { at: 1430, damage: 12 }, { at: 2180, damage: 14 }, { at: 2990, damage: 28 }];
  readonly soundKey = 'super-broom';
  readonly layer: Phaser.GameObjects.Container;
  private readonly world: Phaser.GameObjects.Container;
  private readonly intro: Phaser.GameObjects.Container;
  private readonly caster: Phaser.GameObjects.Image;
  private readonly rival: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Graphics;
  private readonly sparks: Phaser.GameObjects.Graphics;
  private readonly counter: Phaser.GameObjects.Text;

  constructor(private readonly ctx: SuperContext) {
    const { scene, attacker, defender, fromRight } = ctx;
    this.layer = scene.add.container(0, 0).setDepth(45).setScrollFactor(0).setName('super-cinematic');
    this.world = scene.add.container(0, 0).setName('mai-world');
    this.shadow = scene.add.graphics();
    this.sparks = scene.add.graphics();
    this.caster = scene.add.image(0, floor, attacker.sprite.texture.key).setOrigin(.5, .975)
      .setScale(.92 * attacker.stats.size).setFlipX(fromRight).setTint(attacker.sprite.tintTopLeft).setName('mai-caster');
    this.rival = scene.add.image(0, floor, defender.sprite.texture.key).setOrigin(.5, .975)
      .setScale(.92 * defender.stats.size).setFlipX(!fromRight).setTint(defender.sprite.tintTopLeft);
    this.world.add([scene.add.image(640, 360, ctx.stageTexture).setDisplaySize(1440, 810).setTint(0xb0c4bb),
    this.shadow, this.rival, this.caster, this.sparks]);
    const portrait = scene.add.image(this.x(345), 366, superPortraitKey('mai')).setFlipX(fromRight);
    portrait.setScale(Math.min(790 / portrait.width, 525 / portrait.height)).setTint(attacker.sprite.tintTopLeft);
    const title = scene.add.text(this.x(912), 340, 'BARRIDA\nIMPECABLE', {
      fontFamily: FONT_IMPACT, fontSize: '63px', color: '#fff2cf', stroke: '#153a35', strokeThickness: 8, align: 'center',
    }).setOrigin(.5);
    this.intro = scene.add.container(0, 0, [scene.add.rectangle(640, 360, 1280, 720, 0x0b2426, .76), portrait, title]);
    this.counter = scene.add.text(1234, 666, '', { fontFamily: FONT_UI, fontSize: '21px', color: '#e2fbe6' }).setOrigin(1, .5);
    this.layer.add([this.world, this.intro, scene.add.rectangle(640, 48, 1280, 96, 0x0a1c21),
    scene.add.rectangle(640, 679, 1280, 82, 0x0a1c21),
    scene.add.rectangle(640, 639, 1280, 2, 0x94dba6),
    scene.add.text(45, 666, 'MAI  /  BARRIDA IMPECABLE', { fontFamily: FONT_IMPACT, fontSize: '23px', color: '#fff2ce' }).setOrigin(0, .5),
    this.counter]);
  }

  private x(x: number): number { return this.ctx.fromRight ? GAME_CONFIG.WIDTH - x : x; }

  private pose(actor: Phaser.GameObjects.Image, id: string, clip: string, progress: number): void {
    const frames = this.ctx.scene.anims.get(id + '_anim_' + clip)?.frames;
    if (frames?.length) actor.setTexture(frames[Math.min(frames.length - 1, Math.floor(progress * frames.length))].textureKey);
  }

  render(t: number, damage: number, reduced: boolean): void {
    const { attackerEntry, defenderId, defender } = this.ctx;
    const introAlpha = 1 - glide(t, 390, 650);
    this.intro.setVisible(introAlpha > 0).setAlpha(introAlpha);
    let clip = 'SPECIAL_ATTACK', progress = .55 + .45 * span(t, 0, 910);
    if (t >= 910 && t < 2400) {
      clip = 'BROOM_SPIN';
      progress = t < 1655 ? span(t, 910, 1655) : span(t, 1655, 2400);
    } else if (t >= 2400 && t < 3350) {
      clip = 'BROOM_FINISH'; progress = span(t, 2400, 3350);
    } else if (t >= 3350) {
      clip = 'BROOM_RETURN'; progress = span(t, 3350, 4430);
    }
    this.pose(this.caster, attackerEntry.id, clip, progress);
    const casterX = 458 + 84 * glide(t, 875, 1430) + 68 * glide(t, 1630, 2180) + 40 * glide(t, 2380, 2990);
    const rivalX = 563 + 70 * glide(t, 0, 660) + 70 * glide(t, 1430, 1640) + 63 * glide(t, 2180, 2400) + 185 * glide(t, 2990, 3630);
    const flight = span(t, 2990, 3630), rise = Math.sin(flight * Math.PI);
    this.caster.setPosition(this.x(casterX), floor);
    this.rival.setPosition(this.x(rivalX), floor - rise * 112);
    const last = this.beats.filter(b => b.at <= t);
    const sinceHit = t - last[last.length - 1].at;
    if (t < 2990) this.pose(this.rival, defenderId, sinceHit < 260 ? 'HIT_REACTION' : 'STUN',
      sinceHit < 260 ? span(sinceHit, 0, 260) : ((sinceHit - 260) % 580) / 580);
    else if (t < 3970) this.pose(this.rival, defenderId, 'KNOCKDOWN', span(t, 2990, 3700));
    else this.pose(this.rival, defenderId, defender.currentHealth <= 0 ? 'DEFEAT' : 'GET_UP', span(t, 3970, 4480));
    this.counter.setText(last.length + (last.length === 1 ? ' impacto' : ' impactos') + '  ·  ' + damage + ' de daño');
    this.shadow.clear().fillStyle(0x0b1f22, .32).fillEllipse(this.x(casterX), floor, 148, 20)
      .fillEllipse(this.x(rivalX), floor, 142 - rise * 50, 18 - rise * 6);
    const g = this.sparks.clear();
    const flare = 1 - span(sinceHit, 0, 275);
    this.world.y = reduced ? 0 : Math.sin(sinceHit / 24) * 3 * flare;
    if (flare > 0) {
      const x = this.x(rivalX - 29), y = floor - (last.length === 1 ? 45 : last.length === 4 ? 160 : 100);
      const distance = (1 - flare) * (last.length === 4 ? 102 : 68);
      for (let i = 0; i < 11; i++) {
        const angle = i * Math.PI * 2 / 11 + .18;
        const dx = Math.cos(angle), dy = Math.sin(angle) * .7;
        g.lineStyle(i % 3 ? 3 : 5, i % 2 ? 0xffebae : 0xb9ffd1, flare)
          .lineBetween(x + dx * (11 + distance), y + dy * (11 + distance), x + dx * (28 + distance), y + dy * (28 + distance));
      }
    }
    if (!reduced && t > 3400 && t < 4120) {
      const p = span(t, 3400, 4120);
      for (let i = 0; i < 7; i++) g.fillStyle(0xf6e8c5, Math.sin(p * Math.PI) * .48)
        .fillCircle(this.x(casterX + 54 + p * 79 + i * 7), floor - 3 - Math.sin(p * Math.PI) * (4 + i * 3), 2 + i % 3);
    }
  }

  commitPosition({ attacker, defender, fromRight }: SuperContext): void {
    defender.x = Phaser.Math.Clamp(defender.x + (fromRight ? -1 : 1) * 140, 45, GAME_CONFIG.STAGE_WIDTH - 45);
    defender.y = GAME_CONFIG.FLOOR_Y; defender.isGrounded = true;
    attacker.velocityX = defender.velocityX = defender.velocityY = 0;
  }
}
