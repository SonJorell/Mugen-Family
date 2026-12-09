import Phaser from 'phaser';
import type { Fighter } from '../characters/Fighter';
import { STAGE_THROW, type AttackDefinition } from '../combat/AttackDefinition';
import { GAME_CONFIG } from '../config/gameConfig';
import { SECTOR_PROPS, STAGE_INTERACTION as rules, type StageProp } from '../config/stageRoute';
import type { ImpactEvent } from './FighterController';
import { FONT_UI } from '../ui/fonts';
import { activeKeys, loadBindings } from '../input/Bindings';
import { keyLabel } from '../input/InputMapping';

interface Item {
  image: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  state: 'ground' | 'held' | 'flight' | 'spent';
  home: number; slot: string; kind: StageProp;
  owner?: Fighter; target?: Fighter; serial: number; direction: number; vy: number;
  attack: AttackDefinition;
}

export interface SnapProp {
  slot: string;
  k: StageProp;
  state: 'ground' | 'held' | 'flight' | 'spent';
  x: number;
  y: number;
  r: number;
  v: boolean;
  shX: number;
  shS: number;
  home: number;
}

export const PROP_HEIGHTS = { ball: 48, crate: 53, buoy: 57 } as const;
export const PROP_NOUNS = { ball: 'pelota', crate: 'cajón', buoy: 'boya' } as const;

export class StageProps {
  readonly items: Item[] = [];
  private readonly spent = new Set<string>();
  private readonly hints: { label: Phaser.GameObjects.Text; keys: string }[];
  constructor(private readonly scene: Phaser.Scene, private readonly onImpact: (event: ImpactEvent) => void,
    private readonly scale: (a: Fighter, d: Fighter, damage: number) => { damage: number; endCombo: boolean }, versus: boolean) {
    const bindings = loadBindings();
    const players = versus ? ['p1', 'p2'] as const : ['p1'] as const;
    this.hints = players.map(slot => {
      const keys = activeKeys(bindings, slot, versus);
      const label = scene.add.text(0, 0, '', {
        fontFamily: FONT_UI, fontSize: '15px', color: '#fff5d4',
        backgroundColor: '#202d38', padding: { x: 8, y: 4 }
      }).setOrigin(.5, 1).setDepth(12).setVisible(false);
      return { label, keys: keyLabel(keys.LIGHT_PUNCH[0]) + ' + ' + keyLabel(keys.LIGHT_KICK[0]) };
    });
  }

  resetRound(index: number): void { this.spent.clear(); this.setStage(index); }

  setStage(index: number): void {
    for (const item of this.items) { item.image.destroy(); item.shadow.destroy(); }
    this.items.length = 0; this.hints.forEach(hint => hint.label.setVisible(false));
    const id = GAME_CONFIG.STAGES[index].id;
    SECTOR_PROPS[id]?.forEach((kind, i) => {
      const home = rules.slots[i], slot = id + '-' + i, h = PROP_HEIGHTS[kind];
      const image = this.scene.add.image(home, GAME_CONFIG.FLOOR_Y - h / 2, 'arica-' + kind).setDepth(10.2).setName('prop-' + kind);
      image.setScale(h / image.height);
      const shadow = this.scene.add.ellipse(home, GAME_CONFIG.FLOOR_Y + 1, image.displayWidth * .88, 9, 0x18222b, .35).setDepth(1);
      const spent = this.spent.has(slot);
      image.setVisible(!spent); shadow.setVisible(!spent);
      this.items.push({ image, shadow, home, slot, kind, state: spent ? 'spent' : 'ground', serial: 0, direction: 1, vy: 0, attack: STAGE_THROW });
    });
  }

  nearby(fighter: Fighter, rival: Fighter): Item | undefined {
    if (!fighter.isGrounded || fighter.inSuper || fighter.currentHealth <= 0 || Math.abs(rival.x - fighter.x) < rules.grabPriority) return;
    return this.items.find(i => i.state === 'ground' && Math.abs(fighter.x - i.home) <= rules.pickupRadius);
  }

  reserve(fighter: Fighter, rival: Fighter): boolean {
    const item = this.nearby(fighter, rival);
    if (!item) return false;
    item.owner = fighter; item.target = rival; item.state = 'held'; item.serial = fighter.attackSerial + 1;
    item.direction = fighter.facingRight ? 1 : -1;
    this.hints.forEach(hint => hint.label.setVisible(false));
    return true;
  }

  endAction(): void {
    this.hints.forEach(hint => hint.label.setVisible(false));
    for (const item of this.items) {
      if (item.state === 'flight') this.consume(item);
      else if (item.state === 'held') this.putDown(item);
    }
  }

  private putDown(item: Item): void {
    item.state = 'ground';
    item.image.setPosition(item.home, GAME_CONFIG.FLOOR_Y - PROP_HEIGHTS[item.kind] / 2).setRotation(0);
    item.shadow.setX(item.home).setScale(1);
  }

  update(delta: number, player: Fighter, opponent: Fighter): void {
    for (const item of this.items) {
      if (item.state === 'held') {
        const owner = item.owner!, attack = owner.getActiveAttackDef();
        if (!attack || attack.name !== STAGE_THROW.name || owner.attackSerial !== item.serial) {
          this.putDown(item);
          continue;
        }
        const t = Phaser.Math.Clamp(owner.combatState.stateTimer / (attack.startup * 1000 / 60), 0, 1);
        const lift = Phaser.Math.Easing.Sine.Out(t);
        item.image.setPosition(Phaser.Math.Linear(item.home, owner.x + item.direction * 55 * owner.stats.size, lift),
          owner.y - PROP_HEIGHTS[item.kind] / 2 - (152 * owner.stats.size) * lift).setRotation(item.direction * t * .24);
        if (t >= 1) { item.state = 'flight'; item.vy = rules.throwLift; item.attack = attack; }
      } else if (item.state === 'flight') this.fly(item, delta / 1000);
      if (item.state === 'flight' || item.state === 'held') item.shadow.setX(item.image.x)
        .setScale(.7 + Math.max(0, item.image.y - (GAME_CONFIG.FLOOR_Y - 230)) / 650);
      else if (item.state === 'ground') item.shadow.setX(item.home).setScale(1);
    }
    this.hints.forEach(({ label, keys }, i) => {
      const fighter = i === 0 ? player : opponent;
      const item = this.nearby(fighter, i === 0 ? opponent : player);
      label.setVisible(!!item && fighter.combatState.canAct());
      if (item) {
        const alternateInput = this.scene.input.gamepad?.gamepads[i]?.connected || (i === 0 && this.scene.game.device.input.touch);
        const buttons = alternateInput ? 'Puño + patada suaves' : keys;
        label.setText(buttons + ' · Lanzar ' + PROP_NOUNS[item.kind]).setPosition(item.home, GAME_CONFIG.FLOOR_Y - PROP_HEIGHTS[item.kind] - 8);
      }
    });
  }

  private fly(item: Item, dt: number): void {
    const { image, target, owner, direction, attack } = item;
    if (!target || !owner) return;
    image.x += direction * rules.throwSpeed * dt;
    image.y += item.vy * dt + rules.gravity * dt * dt / 2;
    item.vy += rules.gravity * dt; image.rotation += direction * dt * 6;
    const box = target.hurtbox.getWorldRect(target.x, target.y, target.facingRight), r = rules.radius;
    if (image.x + r > box.worldX && image.x - r < box.worldX + box.width && image.y + r > box.worldY && image.y - r < box.worldY + box.height && target.canReceiveHit) {
      const scaled = this.scale(owner, target, attack.damage), fromRight = direction < 0;
      const result = target.receiveHit(target.blocksAttack(fromRight, 'mid') ? attack.damage : scaled.damage, attack.hitstun, attack.knockback,
        scaled.endCombo, fromRight, false, attack.blockstun, attack.blockPushback);
      if (result !== 'ignored') {
        this.consume(item);
        owner.gainEnergy(result === 'hit' ? 10 : 4);
        this.onImpact({ attacker: owner, defender: target, attack, result, damage: result === 'hit' ? scaled.damage : 0, x: image.x, y: image.y });
        return;
      }
    }
    if (image.y + r >= GAME_CONFIG.FLOOR_Y || image.x < -r || image.x > GAME_CONFIG.STAGE_WIDTH + r) this.consume(item);
  }

  private consume(item: Item): void {
    item.state = 'spent'; this.spent.add(item.slot); item.image.setVisible(false); item.shadow.setVisible(false);
  }

  snapshot(): SnapProp[] {
    return this.items.map(i => ({
      slot: i.slot, k: i.kind, state: i.state,
      x: Math.round(i.image.x), y: Math.round(i.image.y), r: Number(i.image.rotation.toFixed(3)),
      v: i.image.visible, shX: Math.round(i.shadow.x), shS: Number(i.shadow.scaleX.toFixed(3)), home: i.home,
    }));
  }

  destroy(): void {
    for (const item of this.items) { item.image.destroy(); item.shadow.destroy(); }
    this.items.length = 0;
    this.hints.forEach(h => h.label.destroy());
    this.hints.length = 0;
  }
}
