import Phaser from 'phaser';
import type { Fighter } from '../characters/Fighter';
import { GAME_CONFIG } from '../config/gameConfig';
import { neighbouringStage, STAGE_INTERACTION as rules } from '../config/stageRoute';
import { FONT_IMPACT } from '../ui/fonts';
import type { ImpactEvent } from './FighterController';

interface Crossing {
  attacker: Fighter; defender: Fighter; direction: 1 | -1; next: number;
  ax: number; dx: number; ay: number; dy: number; elapsed: number; entered: boolean;
}

/** Move the same two live fighters across a seam; neither their bars nor the round are restarted. */
export class StageTravel {
  private crossing?: Crossing;
  private readonly curtain: Phaser.GameObjects.Rectangle;
  private readonly label: Phaser.GameObjects.Text;
  private readonly motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  get active(): boolean { return !!this.crossing; }

  constructor(private readonly scene: Phaser.Scene, private readonly enter: (index: number) => void) {
    this.curtain = scene.add.rectangle(0, 0, GAME_CONFIG.WIDTH, GAME_CONFIG.HEIGHT, 0x112936)
      .setOrigin(0).setDepth(28).setScrollFactor(0).setVisible(false);
    this.label = scene.add.text(640, 180, '', { fontFamily: FONT_IMPACT, fontSize: '34px', color: '#fff2d1', stroke: '#192936', strokeThickness: 6 })
      .setOrigin(.5).setDepth(29).setScrollFactor(0).setVisible(false);
  }

  begin(index: number, event: ImpactEvent): boolean {
    const { attacker, defender, attack } = event;
    if (this.active || event.result !== 'hit' || !defender.currentHealth || !attacker.currentHealth
      || !(attack.name.startsWith('HEAVY_') || attack.feel === 'heavy' || attack.causesKnockdown)) return false;
    const direction = defender.x >= attacker.x ? 1 : -1;
    const edgeDistance = direction === 1 ? GAME_CONFIG.STAGE_WIDTH - defender.x : defender.x;
    const next = neighbouringStage(index, direction);
    if (next === undefined || edgeDistance > rules.edge) return false;
    this.crossing = { attacker, defender, direction, next, ax: attacker.x, dx: defender.x, ay: attacker.y, dy: defender.y, elapsed: 0, entered: false };
    attacker.clearSonicWaves(); defender.clearSonicWaves();
    this.label.setText((direction < 0 ? '←  ' : '') + GAME_CONFIG.STAGES[next].name + (direction > 0 ? '  →' : '')).setVisible(true);
    this.curtain.setAlpha(0).setVisible(true);
    return true;
  }

  update(delta: number): void {
    const c = this.crossing;
    if (!c) return;
    c.elapsed = Math.min(rules.travelMs, c.elapsed + delta);
    const reduced = this.motion.matches, { WIDTH, STAGE_WIDTH, FLOOR_Y } = GAME_CONFIG;
    const d = c.direction;
    c.attacker.updatePresentation(delta);
    c.defender.updatePresentation(delta);
    if (c.elapsed < rules.crossingMs) {
      const p = c.elapsed / rules.crossingMs, slide = reduced ? 0 : p * p;
      c.attacker.sprite.setPosition(c.ax + d * slide * 100, c.ay);
      c.defender.sprite.setPosition(c.dx + d * slide * 220, c.dy - Math.sin(p * Math.PI) * 42 * (reduced ? 0 : 1));
      this.curtain.setAlpha(p * p); this.label.setAlpha(p);
      return;
    }
    if (!c.entered) {
      c.entered = true; this.enter(c.next);
      this.scene.cameras.main.setScroll(d > 0 ? 0 : STAGE_WIDTH - WIDTH, 0);
      c.attacker.x = d > 0 ? 235 : STAGE_WIDTH - 235; c.defender.x = d > 0 ? 475 : STAGE_WIDTH - 475;
    }
    const p = (c.elapsed - rules.crossingMs) / (rules.travelMs - rules.crossingMs), approach = (1 - Phaser.Math.Easing.Cubic.Out(p)) * (reduced ? 0 : 1);
    c.attacker.sprite.setPosition(c.attacker.x - d * approach * 155, c.ay);
    c.defender.sprite.setPosition(c.defender.x - d * approach * 230, c.dy - approach * 62);
    this.curtain.setAlpha(Math.max(0, 1 - p * 3)); this.label.setAlpha(Math.min(1, (1 - p) * 3));
    if (c.elapsed === rules.travelMs) {
      // A jumping or launched fighter resumes its existing vertical motion.
      for (const fighter of [c.attacker, c.defender]) {
        fighter.velocityX = 0;
        if (fighter.isGrounded) fighter.y = FLOOR_Y;
        fighter.sprite.setPosition(fighter.x, fighter.y);
      }
      this.curtain.setVisible(false); this.label.setVisible(false); this.crossing = undefined;
    }
  }
}
