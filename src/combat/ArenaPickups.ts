import Phaser from 'phaser';
import type { Fighter } from '../characters/Fighter';
import { GAME_CONFIG } from '../config/gameConfig';
import type { SnapPickup } from '../net/NetHost';
import type { Platform, PlatformWorld } from '../systems/PlatformWorld';
import { isPetKind } from './PetAssists';

export const MARKET_ITEMS = {
  polar: { name: 'Polar', detail: 'Salta hacia el rival más cercano', color: 0xa9dcff },
  toffe: { name: 'Toffe', detail: 'Ladrido en zona', color: 0xffc578 },
  paton: { name: 'Patón', detail: 'Embestida en línea', color: 0xe6aa69 },
  empanada: { name: 'Empanada de pino', detail: '−25 puntos de daño', color: 0x6ef293 },
  energetica: { name: 'Monster', detail: '+25% de velocidad por 8 s', color: 0x9aef46 },
  merken: { name: 'Merkén', detail: '+25% de daño por 8 s', color: 0xff9259 },
  bolsa: { name: 'Bolsa de la feria', detail: 'Sorpresa', color: 0xd799ff },
  olla: { name: 'Olla de porotos', detail: '¡Sal del círculo antes del vapor!', color: 0xffad56 },
  trompo: { name: 'Trompo chúcaro', detail: '¡Salta cuando vuelva!', color: 0x7accff },
} as const;
export type PickupKind = keyof typeof MARKET_ITEMS;
export interface ActiveHazardInfo {
  kind: 'olla' | 'trompo';
  x: number;
  y: number;
  radius: number;
  dir: number;
  returning: boolean;
}
const kinds = Object.keys(MARKET_ITEMS) as PickupKind[];
const cfg = GAME_CONFIG.PLATFORM.ITEMS;

export function pickupTextureKey(kind: PickupKind): string { return 'item-feria-' + kind; }

export function preloadPickupTextures(scene: Phaser.Scene): void {
  for (const kind of kinds) {
    const key = pickupTextureKey(kind);
    const file = isPetKind(kind) ? '/assets/assists/' + kind + '-icon.webp' : '/assets/items/feria/' + kind + '.webp';
    if (!scene.textures.exists(key)) scene.load.image(key, file);
  }
  for (const sfx of ['sfx-olla-steam', 'sfx-trompo-whir'] as const) {
    if (!scene.cache.audio.exists(sfx)) scene.load.audio(sfx, `/assets/audio/${sfx}.wav`);
  }
}

export function drawPickupGlow(g: Phaser.GameObjects.Graphics, kind: PickupKind, x: number, y: number, t: number, armed = false): void {
  const pulse = .5 + .5 * Math.sin(t * (armed ? 16 : 5.5));
  const color = armed ? 0xff634b : MARKET_ITEMS[kind].color;
  const radius = armed && kind === 'olla' ? cfg.OLLA_RADIUS : 28;
  g.fillStyle(color, .08 + pulse * .08).fillCircle(x, y, radius);
  g.lineStyle(3, color, .6 + pulse * .35).strokeCircle(x, y, radius);
}

export function pickupRotation(kind: PickupKind, armed: boolean, time: number): number {
  if (!armed) return 0;
  return kind === 'olla' ? .13 * Math.sin(time*32) : .32 * Math.sin(time*38);
}

export function showSteam(scene: Phaser.Scene, x: number, y: number): void {
  const cloud = scene.add.graphics().setPosition(x,y).setDepth(16);
  cloud.lineStyle(4, 0xffdea3, .9).strokeCircle(0,0,cfg.OLLA_RADIUS);
  for (let i=0; i<10; i++) {
    const a = i*Math.PI/5;
    cloud.fillStyle(0xfff5dd, .38).fillCircle(119*Math.cos(a),119*Math.sin(a),32+(i%3)*6);
  }
  scene.tweens.add({ targets: cloud, alpha: 0, duration: 360, onComplete: () => cloud.destroy() });
}

interface Activation {
  owner: Fighter;
  dir: number;
  originX: number;
  ms: number;
  struck: Set<Fighter>;
}

interface ActivePickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vy: number;
  support?: Platform;
  activation?: Activation;
  clock: number;
  aliveMs: number;
  sprite: Phaser.GameObjects.Image;
}

export class ArenaPickups {
  private items: ActivePickup[] = [];
  private nextId = 1;
  private spawnTimerMs: number;
  private readonly glow: Phaser.GameObjects.Graphics;
  enabled = true;

  onCollect?: (fighter: Fighter, kind: PickupKind, x: number, y: number, detail: string) => void;
  onHazardHit?: (owner: Fighter, victim: Fighter) => void;
  onSteam?: (x: number, y: number) => void;
  canHit?: (owner: Fighter, victim: Fighter) => boolean;

  constructor(private readonly scene: Phaser.Scene, private readonly world: PlatformWorld, enabled = true) {
    this.enabled = enabled;
    const cfg = GAME_CONFIG.PLATFORM.ITEMS;
    this.spawnTimerMs = this.randomRange(cfg.FIRST_SPAWN_MS);
    this.glow = scene.add.graphics().setDepth(13).setName('caida-pickups-glow');
  }

  private randomRange([min, max]: readonly [number, number]): number {
    return min + Math.random() * (max - min);
  }

  /** Spawns a pickup directly (helpful for tests or events). */
  spawnNow(kind?: PickupKind, x?: number, y?: number): void {
    if (!this.enabled) return;
    const pickKind = kind ?? kinds[Math.floor(Math.random() * kinds.length)];
    const platforms = this.world.platforms;
    const targetPlat = platforms[Math.floor(Math.random() * platforms.length)] ?? this.world.main;
    const pad = 40;
    const span = Math.max(20, targetPlat.right - targetPlat.left - pad * 2);
    const px = x ?? (targetPlat.left + pad + Math.random() * span);
    const py = y ?? (targetPlat.top - 220);
    const sprite = this.scene.add.image(px, py, pickupTextureKey(pickKind)).setDepth(14).setName(`caida-pickup-${this.nextId}`);
    this.items.push({ id: this.nextId++, kind: pickKind, x: px, y: py, vy: 40, clock: 0, aliveMs: 0, sprite });
  }

  get activeCount(): number { return this.items.length; }

  /** Active armed hazards (for CPU evasion). */
  activeHazards(): ActiveHazardInfo[] {
    return this.items.flatMap(it => {
      if (!it.activation || (it.kind !== 'olla' && it.kind !== 'trompo')) return [];
      return [{
        kind: it.kind,
        x: it.x,
        y: it.y,
        radius: it.kind === 'olla' ? cfg.OLLA_RADIUS : 48,
        dir: it.activation.dir,
        returning: it.activation.ms >= cfg.TROMPO_TRIP_MS * 0.42,
      }];
    });
  }

  /** Highest-value reachable pickup on safe ground for a CPU fighter. */
  bestPickupFor(x: number, y: number, percent: number): { x: number; y: number; kind: PickupKind } | null {
    let best: { x: number; y: number; kind: PickupKind; score: number } | null = null;
    for (const it of this.items) {
      if (it.activation || !it.support || !this.world.overGround(it.x)) continue;
      const dist = Math.hypot(it.x - x, (it.y - (y - 95)) * 1.25);
      if (dist > 520) continue;
      let value = 120;
      if (it.kind === 'empanada') value = percent >= 45 ? 360 : percent >= 15 ? 180 : -200;
      else if (isPetKind(it.kind)) value = 300;
      else if (it.kind === 'merken' || it.kind === 'energetica') value = 240;
      else if (it.kind === 'bolsa') value = percent < 90 ? 150 : 40;
      else if (it.kind === 'trompo' || it.kind === 'olla') value = 110;
      if (value < 0) continue;
      const score = value - dist * 0.55;
      if (!best || score > best.score) best = { x: it.x, y: it.y, kind: it.kind, score };
    }
    return best ? { x: best.x, y: best.y, kind: best.kind } : null;
  }

  snapshot(): SnapPickup[] {
    return this.items.map(it => ({
      id: it.id,
      k: it.kind,
      x: Math.round(it.x),
      y: Math.round(it.sprite.y), ...(it.activation ? { armed: true } : {}),
      t: Number(it.clock.toFixed(2)),
    }));
  }

  private collect(item: ActivePickup, fighter: Fighter): void {
    const kind = item.kind;
    let detail: string = MARKET_ITEMS[kind].detail;
    let reward: PickupKind | 'aji' = kind;
    if (kind === 'bolsa') {
      const roll = Math.random();
      reward = roll < .25 ? 'empanada' : roll < .375 ? 'energetica' : roll < .5 ? 'merken' : 'aji';
      detail = reward === 'aji' ? '¡Ají bravo! +12 puntos de daño' : MARKET_ITEMS[reward].name + ' · ' + MARKET_ITEMS[reward].detail;
    }
    switch (reward) {
      case 'empanada': fighter.healPercent(cfg.EMPANADA_HEAL); break;
      case 'energetica': fighter.applyEnergyBoost(); break;
      case 'merken': fighter.applyAttackBoost(); break;
      case 'aji': fighter.percent = Math.min(999, fighter.percent + 12); break;
      case 'olla':
      case 'trompo':
        item.activation = { owner: fighter, dir: fighter.facingRight ? 1 : -1, originX: item.x, ms: 0, struck: new Set() };
        break;
    }
    this.onCollect?.(fighter, kind, item.x, item.y, detail);
  }

  /** The top travels out and back. The pot warns once, then hits everyone still inside its circle. */
  private advanceHazard(item: ActivePickup, delta: number, fighters: Fighter[]): boolean {
    const active = item.activation!;
    active.ms += delta;
    const prevX = item.x;
    const pot = item.kind === 'olla';
    const p = Math.min(1, active.ms / cfg.TROMPO_TRIP_MS);
    if (pot && active.ms < cfg.OLLA_FUSE_MS) return false;
    if (pot) this.onSteam?.(item.x, item.y);
    else item.x = active.originX + active.dir * cfg.TROMPO_REACH * Math.sin(p * Math.PI);
    for (const f of fighters) {
      if (!f.sprite.visible || f.inSuper || active.struck.has(f)) continue;
      if (!pot && f === active.owner && p < .5) continue;
      if (f !== active.owner && this.canHit && !this.canHit(active.owner, f)) continue;
      const closestX = Phaser.Math.Clamp(f.x, Math.min(prevX,item.x), Math.max(prevX,item.x));
      const near = pot ? Math.hypot(f.x-item.x, f.y-95-item.y) <= cfg.OLLA_RADIUS
        : Math.abs(f.x-closestX) <= 44 && Math.abs(f.y-85-item.y) <= 82;
      if (!near) continue;
      const hit = f.receiveHit(pot ? 22 : 14, 12, 0, false, item.x > f.x);
      if (hit !== 'ignored') active.struck.add(f);
      if (hit === 'hit') this.onHazardHit?.(active.owner, f);
    }
    return pot || p >= 1;
  }

  update(delta: number, fighters: Fighter[]): void {
    this.glow.clear();
    if (!this.enabled) {
      if (this.items.length) this.clear();
      return;
    }
    const cfg = GAME_CONFIG.PLATFORM.ITEMS;
    if (this.items.length < cfg.MAX_ACTIVE) {
      this.spawnTimerMs -= delta;
      if (this.spawnTimerMs <= 0) {
        this.spawnNow();
        this.spawnTimerMs = this.randomRange(cfg.RESPAWN_MS);
      }
    }

    const dt = delta / 1000;
    const kept: ActivePickup[] = [];
    for (const item of this.items) {
      item.clock += dt;
      item.aliveMs += delta;
      if ((!item.activation && item.aliveMs >= cfg.LIFETIME_MS) || this.world.outOfBounds(item.x, item.y)) {
        item.sprite.destroy();
        continue;
      }

      if (item.activation && item.kind === 'trompo') {
        // Once launched, the top follows its own trajectory instead of riding its original platform.
        item.support = undefined;
      } else if (!item.support) {
        const prevY = item.y;
        item.vy += GAME_CONFIG.GRAVITY * 0.45 * dt;
        item.y += item.vy * dt;
        const landed = this.world.landing(item.x, prevY + 26, item.y + 26, false);
        if (landed) {
          item.y = landed.top - 28;
          item.vy = 0;
          item.support = landed;
        }
      } else {
        item.x += item.support.dx ?? 0;
        item.y = item.support.top - 28;
      }

      if (item.activation && this.advanceHazard(item, delta, fighters)) {
        item.sprite.destroy();
        continue;
      }
      const drawY = item.y + (item.support && !item.activation ? Math.sin(item.clock * 4.2) * 5 : 0);
      item.sprite.setPosition(item.x, drawY).setRotation(pickupRotation(item.kind, !!item.activation, item.clock));
      // Blink gently during its last 2.5 s before vanishing
      const fading = !item.activation && cfg.LIFETIME_MS - item.aliveMs < 2500;
      item.sprite.setAlpha(fading && Math.floor(item.aliveMs / 110) % 2 === 0 ? 0.35 : 1);
      drawPickupGlow(this.glow, item.kind, item.x, drawY, item.clock, !!item.activation);
      if (item.activation) { kept.push(item); continue; }

      let collected = false;
      for (const f of fighters) {
        if (f.inSuper || !f.sprite.visible) continue;
        const dx = f.x - item.x;
        const dy = (f.y - 95) - drawY;
        if (dx * dx + dy * dy <= (cfg.RADIUS + 46) ** 2) {
          this.collect(item, f);
          collected = !item.activation;
          if (collected) item.sprite.destroy();
          break;
        }
      }
      if (!collected) kept.push(item);
    }
    this.items = kept;
  }

  clear(): void {
    this.items.forEach(it => it.sprite.destroy());
    this.items = [];
    this.glow.clear();
  }

  destroy(): void {
    this.clear();
    this.glow.destroy();
  }
}
