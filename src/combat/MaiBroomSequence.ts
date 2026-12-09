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
  readonly beats = [{ at: 0, damage: 6 }, { at: 1720, damage: 20 }, { at: 2990, damage: 34 }];
  readonly soundKey = 'super-broom';
  readonly layer: Phaser.GameObjects.Container;
  private readonly world: Phaser.GameObjects.Container;
  private readonly intro: Phaser.GameObjects.Container;
  private readonly caster: Phaser.GameObjects.Image;
  private readonly pan: Phaser.GameObjects.Image;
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
    this.pan = scene.add.image(0, 0, 'mai-pan').setDisplaySize(102, 51).setVisible(false).setName('mai-pan');
    this.caster = scene.add.image(0, floor, attacker.sprite.texture.key).setOrigin(.5, .975)
      .setScale(.92 * attacker.stats.size).setFlipX(fromRight).setTint(attacker.sprite.tintTopLeft).setName('mai-caster');
    this.rival = scene.add.image(0, floor, defender.sprite.texture.key).setOrigin(.5, .975)
      .setScale(.92 * defender.stats.size).setFlipX(!fromRight).setTint(defender.sprite.tintTopLeft).setName('mai-rival');
    this.world.add([scene.add.image(640, 360, ctx.stageTexture).setDisplaySize(1440, 810).setTint(0xb0c4bb),
    this.shadow, this.rival, this.caster, this.pan, this.sparks]);
    const portrait = scene.add.image(this.x(354), 366, superPortraitKey('mai')).setFlipX(fromRight);
    portrait.setScale(Math.min(672 / portrait.width, 484 / portrait.height)).setTint(attacker.sprite.tintTopLeft);
    const title = scene.add.text(this.x(912), 340, '¡CUCHARÓN\nGIGANTE!', {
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
    const sweep = span(t,1120,2080);
    const slamFrame = t < 2280 ? 0 : t < 2470 ? 1 : t < 2620 ? 2 : t < 2855 ? 3 :
      t < 2990 ? 4 : t < 3150 ? 5 : t < 3450 ? 6 : 7;
    if (t < 1120) {
      this.pose(this.caster, attackerEntry.id, 'SPECIAL_ATTACK', span(t,360,940));
    } else if (t < 2120) {
      this.pose(this.caster, attackerEntry.id, 'BROOM_SWEEP', sweep);
    } else if (t < 3710) {
      this.pose(this.caster, attackerEntry.id, 'SPOON_SLAM', (slamFrame + .5)/8);
    } else {
      this.pose(this.caster, attackerEntry.id, 'IDLE', span(t,3710,4500));
    }
    const dir = this.ctx.fromRight ? -1 : 1;
    const casterX = 390 + 132*glide(t,950,1720) + 39*glide(t,1900,2610);
    const rivalX = 703 + 42*glide(t,815,1030) + 121*glide(t,1720,2110);
    this.caster.setPosition(this.x(casterX),floor);
    // After confirmation the close-up replays the throw, then follows the two physical contacts.
    const flight = span(t,650,825), ricochet = span(t,825,1100);
    this.pan.setVisible(t >= 650 && t < 1100).setAlpha(1-ricochet)
      .setPosition(this.x(486+217*flight-90*ricochet),floor-230-35*Math.sin(Math.PI*flight)+115*ricochet**2)
      .setRotation(dir*(flight*5+ricochet*3)).setFlipX(dir<0);

    const fall = span(t,1720,2110), lift = Math.sin(Math.PI*fall);
    const crush = glide(t,2960,2990)*(1-glide(t,3100,3380));
    const bodyScale = .92*defender.stats.size;
    this.rival.setPosition(this.x(rivalX), floor-30*lift)
      .setAngle(dir*(18*lift+5*Math.sin(Math.PI*span(t,825,1050))))
      .setScale(bodyScale*(1+.08*crush),bodyScale*(1-.26*crush));
    const last = this.beats.filter(b => b.at <= t);
    const sinceHit = t - last[last.length - 1].at;
    if (t < 825) this.pose(this.rival, defenderId, 'IDLE', span(t,0,825));
    else if (t < 1720) this.pose(this.rival, defenderId, t < 1100 ? 'HIT_REACTION' : 'STUN', t < 1100 ? span(t,825,1100) : span(t,1100,1720));
    else if (t < 3970) this.pose(this.rival, defenderId, 'KNOCKDOWN', fall);
    else this.pose(this.rival, defenderId, defender.currentHealth <= 0 ? 'DEFEAT' : 'GET_UP', span(t, 3970, 4480));
    this.counter.setText(last.length + (last.length === 1 ? ' impacto' : ' impactos') + '  ·  ' + damage + ' de daño');
    this.shadow.clear().fillStyle(0x0b1f22, .32).fillEllipse(this.x(casterX), floor, 148, 20)
      .fillEllipse(this.x(rivalX), floor, 142 - lift * 50, 18 - lift * 6);
    const g = this.sparks.clear();
    if (!reduced && t >= 2800 && t < 2990) {
      const swing = span(t,2800,2990);
      const tip = -2.72 + 3.64*swing*swing;
      // A short tapered trail joins the painted overhead and contact poses.
      for (let i=0; i<8; i++) {
        const a = tip - .085*i;
        g.lineStyle(5-i*.45,0xffdb96,(1-i/8)*.52*Math.sin(Math.PI*swing))
          .lineBetween(this.x(casterX+24+171*Math.cos(a)),floor-160+156*Math.sin(a),
            this.x(casterX+24+171*Math.cos(a-.085)),floor-160+156*Math.sin(a-.085));
      }
    }
    if (t >= 2990 && t < 3540) {
      const p = span(t,2990,3540);
      const x = this.x(rivalX);
      g.lineStyle(6*(1-p)+1,0xffcb76,.8*(1-p)).strokeEllipse(x,floor-4,30+330*p,9+36*p);
      for (let i=0; i<(reduced ? 6 : 16); i++) {
        const drift = (i%2 ? 1 : -1) * (60+(i*37)%140);
        g.fillStyle(i%3 ? 0xe7c59c : 0xffe8b4, .7*(1-p)).fillCircle(x+drift*p,
          floor-6-Math.sin(Math.PI*p)*(12+(i*17)%52), 3+(i%4)*2+p*4);
      }
    }
    const flare = t < 825 ? 0 : 1 - span(t < 1720 ? t-825 : sinceHit, 0, 275);
    this.world.y = reduced ? 0 : Math.sin(sinceHit / 24) * 3 * flare;
    if (flare > 0) {
      const x = this.x(rivalX - 29), y = floor - (last.length === 1 ? 230 : 33);
      const distance = (1 - flare) * (last.length === 3 ? 102 : 68);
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
