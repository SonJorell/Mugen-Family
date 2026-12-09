import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { superPortraitKey } from '../config/characters';
import { FONT_IMPACT, FONT_UI } from '../ui/fonts';
import type { SuperContext, SuperSequence } from './SuperSequence';

export const PAI_TANK_DURATION = 6200;
export const PAI_TANK_BEATS = [
  { at: 0, damage: 5 }, { at: 1180, damage: 8 },
  { at: 3230, damage: 18 }, { at: 3540, damage: 31 },
] as const;

const span = (t: number, a: number, b: number) => Phaser.Math.Clamp((t - a) / (b - a), 0, 1);
const mix = Phaser.Math.Linear;
const smooth = Phaser.Math.Easing.Sine.InOut;

/** Barrida confirmada, llegada del tanque, disparo y explosión sobre un único reloj de combate. */
export class PaiTankSequence implements SuperSequence {
  readonly layer: Phaser.GameObjects.Container;
  readonly duration = PAI_TANK_DURATION;
  readonly beats = PAI_TANK_BEATS;
  readonly soundKey = 'super-tank';
  private world: Phaser.GameObjects.Container;
  private caster: Phaser.GameObjects.Image;
  private victim: Phaser.GameObjects.Image;
  private tank: Phaser.GameObjects.Image;
  private fire: Phaser.GameObjects.Image[];
  private portrait: Phaser.GameObjects.Image;
  private title: Phaser.GameObjects.Text;
  private phase: Phaser.GameObjects.Text;
  private counter: Phaser.GameObjects.Text;
  private progress: Phaser.GameObjects.Rectangle;
  private shadows: Phaser.GameObjects.Graphics;
  private effects: Phaser.GameObjects.Graphics;
  private readonly floor = 590;
  private readonly direction: number;

  constructor(private readonly ctx: SuperContext) {
    const { scene, attacker, defender, stageTexture, fromRight } = ctx;
    this.direction = fromRight ? -1 : 1;
    this.layer = scene.add.container(0, 0).setDepth(45).setScrollFactor(0).setName('super-cinematic');
    this.world = scene.add.container(0, 0).setName('pai-tank-world');
    this.layer.add(this.world);
    this.world.add(scene.add.image(640, 360, stageTexture).setDisplaySize(1500, 844).setTint(0xa6a9b5));
    this.world.add(scene.add.rectangle(640, 360, 1500, 844, 0x07111b, 0.34));
    this.world.add(scene.add.rectangle(640, 602, 1500, 120, 0x101c25, 0.48));
    this.shadows = scene.add.graphics();
    this.caster = scene.add.image(this.x(245), this.floor, attacker.sprite.texture.key)
      .setOrigin(0.5, 0.975).setScale(0.9 * attacker.stats.size).setFlipX(fromRight)
      .setTint(attacker.sprite.tintTopLeft).setName('pai-caster');
    this.victim = scene.add.image(this.x(990), this.floor, defender.sprite.texture.key)
      .setOrigin(0.5, 0.975).setScale(0.9 * defender.stats.size).setFlipX(!fromRight)
      .setTint(defender.sprite.tintTopLeft).setName('pai-victim');
    this.tank = scene.add.image(this.x(-360), this.floor, 'pai-tank')
      .setOrigin(0.5, 0.91).setDisplaySize(650, 350).setFlipX(fromRight).setVisible(false).setName('pai-tank');
    this.effects = scene.add.graphics().setName('pai-tank-effects');
    const atlas = scene.textures.get('pai-blast');
    const source = atlas.getSourceImage(), w = source.width / 3, h = source.height / 2;
    for (let i = 0; i < 6; i++) {
      if (!atlas.has('burst-'+i)) atlas.add('burst-'+i, 0, i%3*w, Math.floor(i/3)*h, w, h);
    }
    this.fire = [0,1].map(i => scene.add.image(0,0,'pai-blast','burst-0')
      .setOrigin(.5,.91).setName('pai-fire-'+i).setVisible(false));
    this.world.add([this.shadows, this.victim, this.caster, this.tank, ...this.fire, this.effects]);

    this.portrait = scene.add.image(this.x(354), 372, superPortraitKey('pai'))
      .setFlipX(fromRight).setTint(attacker.sprite.tintTopLeft);
    this.portrait.setScale(Math.min(672 / this.portrait.width, 484 / this.portrait.height));
    this.title = scene.add.text(this.x(865), 270, 'BARRIDA\nBLINDADA', {
      fontFamily: FONT_IMPACT, fontSize: '58px', color: '#b9e5ff',
      stroke: '#091522', strokeThickness: 7, align: 'center',
    }).setOrigin(0.5);
    this.layer.add([this.portrait, this.title]);
    this.layer.add(scene.add.rectangle(640, 53, 1280, 106, 0x07111b, 0.96));
    this.layer.add(scene.add.rectangle(640, 669, 1280, 102, 0x07111b, 0.96));
    this.layer.add(scene.add.text(640, 169, 'PAI · BARRIDA BLINDADA', {
      fontFamily: FONT_IMPACT, fontSize: '29px', color: '#c3eaff', stroke: '#091522', strokeThickness: 4,
    }).setOrigin(0.5));
    this.phase = scene.add.text(48, 646, '', {
      fontFamily: FONT_IMPACT, fontSize: '27px', color: '#eff7ff', stroke: '#091522', strokeThickness: 4,
    }).setOrigin(0, 0.5).setName('pai-phase');
    this.counter = scene.add.text(1232, 646, '', {
      fontFamily: FONT_UI, fontSize: '21px', color: '#d8edff', stroke: '#091522', strokeThickness: 4,
    }).setOrigin(1, 0.5);
    this.layer.add(scene.add.rectangle(280, 679, 720, 4, 0x304455).setOrigin(0, 0.5));
    this.progress = scene.add.rectangle(280, 679, 1, 4, 0x6ec6ff).setOrigin(0, 0.5);
    this.layer.add([this.phase, this.counter, this.progress]);
    this.layer.add(scene.add.text(640, 699, 'Súper confirmado · Esc para pausar', {
      fontFamily: FONT_UI, fontSize: '14px', color: '#c7d5df',
    }).setOrigin(0.5));
    this.render(0, 0, false);
  }

  private x(value: number): number { return this.ctx.fromRight ? 1280 - value : value; }

  private pose(actor: Phaser.GameObjects.Image, id: string, name: string, p: number): void {
    const frames = this.ctx.scene.anims.get(id + '_anim_' + name)?.frames ?? [];
    const frame = frames[Phaser.Math.Clamp(Math.floor(p * frames.length), 0, Math.max(0, frames.length - 1))];
    if (frame?.textureKey && this.ctx.scene.textures.exists(frame.textureKey)) actor.setTexture(frame.textureKey);
  }

  commitPosition({ attacker, defender, fromRight, casterOrigin }: SuperContext): void {
    attacker.x = casterOrigin.x; attacker.y = casterOrigin.y;
    attacker.velocityX = 0; attacker.velocityY = 0;
    const separation = GAME_CONFIG.WIDTH - 220;
    defender.x = fromRight ? Math.max(180, attacker.x - separation)
      : Math.min(GAME_CONFIG.STAGE_WIDTH - 180, attacker.x + separation);
    defender.y = GAME_CONFIG.FLOOR_Y; defender.isGrounded = true;
    defender.velocityX = 0; defender.velocityY = 0;
  }

  render(t: number, damage: number, reduced: boolean): void {
    const slide = span(t, 720, 1280), approach = span(t, 1940, 2630);
    const exit = span(t, 4070, 5030), shell = span(t, 2850, 3230);
    const blast = span(t, 3230, 4030), intro = 1 - span(t, 440, 720);
    const startX = 245, targetX = 990;
    const slideX = mix(startX, targetX - 98, smooth(slide));
    this.progress.setDisplaySize(720 * t / PAI_TANK_DURATION, 4);
    const hits = PAI_TANK_BEATS.filter(b => b.at <= t).length;
    this.counter.setText(hits + (hits === 1 ? ' impacto' : ' impactos') + ' · ' + damage + ' de daño');
    this.phase.setText(t < 1180 ? '¡BARRIDA AL LÍMITE!' : t < 1650 ? 'RIVAL EN EL SUELO'
      : t < 2630 ? '¡LLEGA EL TANQUE!' : t < 3230 ? 'OBJETIVO FIJADO'
        : t < 4070 ? '¡EXPLOSIÓN!' : t < 5300 ? 'FIN DEL ATAQUE' : 'PAI · ¡VICTORIA!');
    this.portrait.setVisible(intro > 0).setAlpha(intro);
    this.title.setVisible(intro > 0).setAlpha(intro);

    const casterVisible = t < 2010 || t >= 4960;
    this.caster.setVisible(casterVisible).setAlpha(1);
    if (t < 1280) {
      this.pose(this.caster, 'pai', t < 650 ? 'CROUCH' : 'SUPER_SLIDE', t < 650 ? span(t,340,650)*.6 : slide);
      this.caster.setPosition(this.x(slideX), this.floor - Math.sin(slide * Math.PI) * 8).setFlipX(this.ctx.fromRight);
    } else if (t < 2010) {
      const retreat = span(t,1480,2010);
      this.pose(this.caster, 'pai', retreat ? 'DASH' : 'LANDING', retreat ? (retreat*2.6)%1 : span(t,1280,1480));
      this.caster.setPosition(this.x(mix(slideX,-130,smooth(retreat))), this.floor-4*Math.sin(retreat*5*Math.PI)**2)
        .setFlipX(retreat ? !this.ctx.fromRight : this.ctx.fromRight);
    } else if (t >= 4960) {
      const entry = span(t,4960,5520);
      this.pose(this.caster, 'pai', entry < 1 ? 'WALK_FORWARD' : 'CELEBRATE', entry < 1 ? (entry*2)%1 : span(t,5520,6120));
      this.caster.setPosition(this.x(mix(-100,startX,smooth(entry))),this.floor).setFlipX(this.ctx.fromRight);
    }

    const brake = span(t,2460,2730);
    const tankX = mix(-360, 608, smooth(approach)) + 9*Math.sin(Math.PI*brake);
    const recoil = span(t,2850,3170), kick = Math.sin(2.2*Math.PI*recoil)*Math.exp(-4*recoil);
    const tankPosition = (t < 4070 ? tankX : mix(608, -370, smooth(exit))) - kick*30;
    const vibration = Math.sin(approach*Math.PI) + Math.sin(exit*Math.PI);
    this.tank.setVisible(t >= 2010 && t < 5030).setAlpha(1)
      .setPosition(this.x(tankPosition), this.floor - (reduced ? 0 : vibration*Math.abs(Math.sin(t/51))*5))
      .setAngle(this.direction*(reduced ? 0 : -3*kick + vibration*Math.sin(t/67)*.8))
      .setFlipX(this.ctx.fromRight);
    const trip = span(t,1180,1530), flight = span(t,3230,3980), bounce = span(t,3980,4280);
    const victimX = targetX + 119*(1-(1-flight)**1.4) + 16*smooth(bounce);
    const victimY = this.floor - Math.sin(trip*Math.PI)*52 - Math.sin(flight*Math.PI)*166 - Math.sin(bounce*Math.PI)*26;
    this.victim.setPosition(this.x(victimX), victimY).setFlipX(!this.ctx.fromRight)
      .setAngle(this.direction*(Math.sin(trip*Math.PI)*14+Math.sin(flight*Math.PI)*24));
    if (t < 1180) this.pose(this.victim, this.ctx.defenderId, 'HIT_REACTION', span(t, 0, 1180));
    else if (t < 3230) this.pose(this.victim, this.ctx.defenderId, 'KNOCKDOWN', trip);
    else if (t < 3490) this.pose(this.victim, this.ctx.defenderId, 'HIT_REACTION', span(t, 3230, 3490));
    else if (t < 5350) this.pose(this.victim, this.ctx.defenderId, 'KNOCKDOWN', span(t,3490,3980));
    else this.pose(this.victim, this.ctx.defenderId,
      this.ctx.defender.currentHealth <= 0 ? 'DEFEAT' : 'GET_UP', span(t, 5350, 6199));

    this.world.setPosition(0, reduced ? 0 : blast > 0 && blast < 1 ? Math.sin(t / 13) * (1 - blast) * 9 : 0);
    this.shadows.clear().fillStyle(0x050b10, 0.32).fillEllipse(this.x(victimX), this.floor, 165, 21);
    if (casterVisible) this.shadows.fillEllipse(this.caster.x, this.floor, 150, 22);
    if (this.tank.visible) this.shadows.fillStyle(0x050b10, 0.32)
      .fillEllipse(this.x(tankPosition), this.floor + 3, 560, 26);

    const g = this.effects.clear();
    // Crossfade the painted ignition, fire and smoke on the same clock as the damage beats.
    const stages = [3230,3310,3540,3760,4060,4520,4800];
    let frame = 0;
    while (frame < 5 && t >= stages[frame+1]) frame++;
    const blend = span(t,stages[frame],stages[frame+1]);
    this.fire.forEach((image,i) => {
      image.setVisible(t >= stages[0] && t < stages[6]).setFrame('burst-'+Math.min(5, frame+i))
        .setAlpha((i ? blend : 1-blend)*(1-span(t,4390,4800)))
        .setPosition(this.x(targetX),this.floor+4).setFlipX(this.ctx.fromRight)
        .setScale((reduced ? .75 : .96)+.12*span(t,3230,4300));
    });
    if (t > 800 && t < 1360) {
      const impact = Math.max(0, 1 - Math.abs(t - 1180) / 180);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, r = 45 + (1 - impact) * 70;
        g.lineStyle(3, i % 2 ? 0xbfe9ff : 0xffffff, impact)
          .lineBetween(this.x(targetX) + Math.cos(a) * 18, this.floor - 65 + Math.sin(a) * 12,
            this.x(targetX) + Math.cos(a) * r, this.floor - 65 + Math.sin(a) * 30);
      }
      for (let i = 0; i < 7; i++) {
        const p = reduced ? i / 7 : (t / 500 + i / 7) % 1;
        g.fillStyle(0xc2cad0, (1 - p) * impact * 0.42)
          .fillCircle(this.x(slideX) - this.direction * p * 115, this.floor - p * 35, 4 + p * 12);
      }
    }

    if (t >= 2630 && t < 3350) {
      const muzzleX = this.x(tankPosition + 268), muzzleY = this.floor - 166;
      const flash = 1-span(t,2850,2990);
      if (t >= 2850 && flash > 0) {
        g.fillStyle(0xffc471,flash).fillTriangle(muzzleX,muzzleY-10,muzzleX+this.direction*78*flash,muzzleY,muzzleX,muzzleY+12);
      }
      const sx = mix(tankX + 268, targetX, shell);
      const sy = mix(muzzleY, this.floor - 55, shell) - Math.sin(shell * Math.PI) * 38;
      if (t >= 2850 && t < 3230) {
        g.fillStyle(0xbde8ff).fillCircle(this.x(sx), sy, 12);
        g.fillStyle(0xffffff).fillCircle(this.x(sx - 8), sy, 6);
        g.fillStyle(0xffb95a, 0.48).fillTriangle(this.x(sx-58),sy-4,this.x(sx),sy-7,this.x(sx),sy+7);
      }
    }

    if (blast > 0 && blast < 1) {
      const x = this.x(targetX), y = this.floor - 55, fade = 1 - blast;
      const r = (34 + blast * 250) * (reduced ? 0.72 : 1);
      g.lineStyle(reduced ? 3 : 5, 0xffdc96, fade*.75).strokeEllipse(x, this.floor, r*2, r*.28);
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6 + (reduced ? 0 : t * 0.0006);
        g.lineStyle(3, i % 2 ? 0xffd991 : 0xfff7d9, fade)
          .lineBetween(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45,
            x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7);
      }
    }
    // Green victory can appears in Pai's hand at the end of the sequence.
    if (t >= 5740) {
      const x = this.x(startX + this.direction * 50), y = this.floor - 180;
      g.fillStyle(0x78d844).fillRoundedRect(x - 9, y - 19, 19, 35, 4);
      g.fillStyle(0x192c20).fillRect(x - 9, y - 12, 19, 6);
      g.lineStyle(2, 0xc5ff9d, 0.9).strokeRoundedRect(x - 9, y - 19, 19, 35, 4);
      g.fillStyle(0xd9ffc4).fillCircle(x, y + 4, 3);
    }
  }
}
