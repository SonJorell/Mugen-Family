// ============================================================
// CompletoItem — Flying Chilean «Completo Italiano» power item for «Caída Libre»
// ============================================================
//
// Spawns at random intervals and glides across the arena with glowing wings. Fighters strike it
// mid-air or from platforms; whoever breaks it gains full Super charge (energy = 100) to unleash
// their character's cinematic Super Move right inside Caída Libre.

import Phaser from 'phaser';
import type { Fighter } from '../characters/Fighter';
import { GAME_CONFIG } from '../config/gameConfig';
import { rectsOverlap } from './CollisionSystem';
import type { ActiveBox } from './Hitbox';
import type { PlatformWorld } from '../systems/PlatformWorld';

export const COMPLETO_TEXTURE_KEY = 'item-completo-italiano';

export interface CompletoSnapshot {
  x: number;
  y: number;
  hp: number;
  max: number;
  t: number;
}

/** Draws a crisp comic-style Chilean Completo Italiano (pan, vienesa, tomate, palta, mayo) once. */
export function ensureCompletoTexture(scene: Phaser.Scene): string {
  if (scene.textures.exists(COMPLETO_TEXTURE_KEY)) return COMPLETO_TEXTURE_KEY;
  const w = 132, h = 82;
  const tex = scene.textures.createCanvas(COMPLETO_TEXTURE_KEY, w, h)!;
  const c = tex.context;
  c.clearRect(0, 0, w, h);

  // Soft golden halo baked behind the bun so it pops over bright or dark backdrops.
  const halo = c.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, 58);
  halo.addColorStop(0, 'rgba(255, 224, 96, 0.55)');
  halo.addColorStop(1, 'rgba(255, 224, 96, 0)');
  c.fillStyle = halo;
  c.fillRect(0, 0, w, h);

  c.save();
  c.translate(w / 2, h / 2 + 2);
  c.rotate(-0.08);

  // Back bun rim
  c.fillStyle = '#c97d32';
  c.strokeStyle = '#121114';
  c.lineWidth = 3.5;
  c.beginPath();
  c.roundRect(-48, -14, 96, 30, 15);
  c.fill();
  c.stroke();

  // Vienesa (hot-dog sausage peeking proudly out both ends!)
  const sausage = c.createLinearGradient(0, -16, 0, 8);
  sausage.addColorStop(0, '#e35c44');
  sausage.addColorStop(0.55, '#b83724');
  sausage.addColorStop(1, '#8c2214');
  c.fillStyle = sausage;
  c.beginPath();
  c.roundRect(-58, -13, 116, 20, 10);
  c.fill();
  c.stroke();
  // Gloss highlight on vienesa
  c.fillStyle = 'rgba(255,220,200,0.45)';
  c.beginPath();
  c.roundRect(-50, -10, 98, 4, 2);
  c.fill();

  // Tomate picado (fresh red tomato chunks)
  c.fillStyle = '#e62e2d';
  c.strokeStyle = '#6b0f12';
  c.lineWidth = 2;
  for (let i = -38; i <= 36; i += 14) {
    c.beginPath();
    c.roundRect(i - 6, -21 + ((Math.abs(i) % 3) * 1.5), 14, 11, 4);
    c.fill();
    c.stroke();
  }

  // Palta (generous bright green Chilean avocado mound!)
  const palta = c.createLinearGradient(0, -32, 0, -10);
  palta.addColorStop(0, '#9be84a');
  palta.addColorStop(0.6, '#69b82a');
  palta.addColorStop(1, '#448519');
  c.fillStyle = palta;
  c.strokeStyle = '#121114';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(-42, -13);
  c.quadraticCurveTo(-24, -31, 0, -32);
  c.quadraticCurveTo(24, -31, 42, -13);
  c.quadraticCurveTo(0, -9, -42, -13);
  c.closePath();
  c.fill();
  c.stroke();

  // Mayonesa (classic thick white zig-zag drizzle on top!)
  c.strokeStyle = '#121114';
  c.lineWidth = 8;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const traceMayo = () => {
    c.beginPath();
    c.moveTo(-36, -18);
    c.lineTo(-24, -27);
    c.lineTo(-12, -17);
    c.lineTo(0, -29);
    c.lineTo(12, -17);
    c.lineTo(24, -27);
    c.lineTo(36, -18);
  };
  traceMayo();
  c.stroke();
  c.strokeStyle = '#fffdf5';
  c.lineWidth = 5;
  traceMayo();
  c.stroke();

  // Front lower bun cheek (toasted golden crust)
  const bun = c.createLinearGradient(0, -2, 0, 22);
  bun.addColorStop(0, '#f5c06b');
  bun.addColorStop(0.55, '#dfa04a');
  bun.addColorStop(1, '#b87128');
  c.fillStyle = bun;
  c.strokeStyle = '#121114';
  c.lineWidth = 3.5;
  c.beginPath();
  c.roundRect(-48, -1, 96, 23, [8, 8, 16, 16]);
  c.fill();
  c.stroke();
  // Specular highlight along bun rim
  c.fillStyle = 'rgba(255, 248, 224, 0.55)';
  c.beginPath();
  c.roundRect(-38, 2, 76, 4, 2);
  c.fill();

  c.restore();
  tex.refresh();
  scene.textures.get(COMPLETO_TEXTURE_KEY).setFilter(Phaser.Textures.FilterMode.LINEAR);
  return COMPLETO_TEXTURE_KEY;
}

/** Draws glowing flapping wings + aura rings around a Completo at (x, y). Shared by host & NetView. */
export function drawCompletoAura(g: Phaser.GameObjects.Graphics, x: number, y: number, clock: number, hpRatio: number): void {
  g.clear();
  const pulse = 0.5 + 0.5 * Math.sin(clock * 6);
  const flap = Math.sin(clock * 14) * 14;
  // Radiant aura rings
  g.fillStyle(0xffd24d, 0.16 + pulse * 0.12).fillCircle(x, y, 54 + pulse * 10);
  g.lineStyle(3.5, 0xffd24d, 0.78 + pulse * 0.2).strokeCircle(x, y, 48 + pulse * 6);
  g.lineStyle(2, 0x9fe8ff, 0.65).strokeCircle(x, y, 58 - pulse * 5);
  // Flapping little white/gold wings on both sides
  for (const dir of [-1, 1]) {
    const wx = x + dir * 48;
    g.fillStyle(0xfffdf5, 0.94);
    g.lineStyle(2.5, 0x121114, 0.85);
    const wing = [
      new Phaser.Math.Vector2(wx, y - 4),
      new Phaser.Math.Vector2(wx + dir * 32, y - 24 + flap),
      new Phaser.Math.Vector2(wx + dir * 24, y + 2 + flap * 0.6),
      new Phaser.Math.Vector2(wx + dir * 10, y + 10),
    ];
    g.fillPoints(wing, true);
    g.strokePoints(wing, true);
  }
  // Orbiting sparkles
  for (let i = 0; i < 4; i++) {
    const a = clock * 2.8 + (i * Math.PI) / 2;
    const sx = x + Math.cos(a) * 62, sy = y + Math.sin(a) * 34;
    g.fillStyle(i % 2 === 0 ? 0xfff3b0 : 0xffffff, 0.9).fillCircle(sx, sy, 3.5);
  }
  // Small HP bar underneath once it has taken damage
  if (hpRatio < 1) {
    const bw = 72, bh = 7, bx = x - bw / 2, by = y + 46;
    g.fillStyle(0x121114, 0.85).fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    g.fillStyle(hpRatio > 0.4 ? 0xffd24d : 0xff5a1f, 1).fillRect(bx, by, Math.max(2, bw * hpRatio), bh);
  }
}

export class CompletoItem {
  active = false;
  enabled = true;
  x = 0;
  y = 0;
  hp = GAME_CONFIG.PLATFORM.COMPLETO.MAX_HP;
  readonly maxHp = GAME_CONFIG.PLATFORM.COMPLETO.MAX_HP;

  private vx = 0;
  private vy = 0;
  private baseY = 300;
  private clock = 0;
  private aliveMs = 0;
  private spawnTimerMs: number;
  private hitCooldownMs = 0;
  private flashMs = 0;
  private readonly lastHitSwing = new WeakMap<Fighter, number>();
  private readonly aura: Phaser.GameObjects.Graphics;
  private readonly sprite: Phaser.GameObjects.Image;

  onSpawn?: (x: number, y: number) => void;
  onHit?: (attacker: Fighter, x: number, y: number) => void;
  onBroken?: (attacker: Fighter, x: number, y: number) => void;

  constructor(private readonly scene: Phaser.Scene, private readonly world: PlatformWorld, enabled = true) {
    this.enabled = enabled;
    const cfg = GAME_CONFIG.PLATFORM.COMPLETO;
    this.spawnTimerMs = this.randomRange(cfg.FIRST_SPAWN_MS);
    ensureCompletoTexture(scene);
    this.aura = scene.add.graphics().setDepth(14).setVisible(false).setName('completo-aura');
    this.sprite = scene.add.image(-9999, -9999, COMPLETO_TEXTURE_KEY).setDepth(15).setVisible(false).setName('completo-item');
  }

  private randomRange([min, max]: readonly [number, number]): number {
    return min + Math.random() * (max - min);
  }

  private arenaSpan(): { minX: number; maxX: number; minY: number; maxY: number } {
    const ps = this.world.platforms;
    const minX = Math.min(...ps.map(p => p.left)) + 140;
    const maxX = Math.max(...ps.map(p => p.right)) - 140;
    const topY = Math.min(...ps.map(p => p.top));
    const minY = topY - 120;
    const maxY = this.world.main.top - 140;
    return { minX, maxX: Math.max(minX + 300, maxX), minY, maxY: Math.max(minY + 140, maxY) };
  }

  /** Spawns El Completo immediately (randomly from left/right, or at explicit coordinates). */
  spawnNow(x?: number, y?: number): void {
    const cfg = GAME_CONFIG.PLATFORM.COMPLETO;
    const span = this.arenaSpan();
    const fromLeft = x === undefined ? Math.random() < 0.5 : x < (span.minX + span.maxX) / 2;
    this.x = x ?? (fromLeft ? span.minX : span.maxX);
    this.baseY = y ?? (span.minY + span.maxY) / 2;
    this.y = this.baseY;
    this.vx = (fromLeft ? 1 : -1) * cfg.SPEED_X;
    this.vy = 0;
    this.hp = cfg.MAX_HP;
    this.clock = 0;
    this.aliveMs = 0;
    this.hitCooldownMs = 0;
    this.flashMs = 0;
    this.active = true;
    this.sprite.setPosition(this.x, this.y).setVisible(true).clearTint().setScale(1);
    this.aura.setVisible(true);
    drawCompletoAura(this.aura, this.x, this.y, 0, 1);
    this.onSpawn?.(this.x, this.y);
  }

  /** Clears the active Completo and schedules the next random appearance. */
  hide(): void {
    this.active = false;
    this.sprite.setVisible(false);
    this.aura.clear().setVisible(false);
    this.spawnTimerMs = this.randomRange(GAME_CONFIG.PLATFORM.COMPLETO.RESPAWN_MS);
  }

  get bounds(): ActiveBox {
    const r = GAME_CONFIG.PLATFORM.COMPLETO.RADIUS;
    return { worldX: this.x - r, worldY: this.y - r, width: r * 2, height: r * 2 };
  }

  snapshot(): CompletoSnapshot | null {
    return this.active ? { x: Math.round(this.x), y: Math.round(this.y), hp: this.hp, max: this.maxHp, t: Number(this.clock.toFixed(2)) } : null;
  }

  update(delta: number, fighters: Fighter[]): void {
    if (!this.enabled) {
      if (this.active) this.hide();
      return;
    }
    const cfg = GAME_CONFIG.PLATFORM.COMPLETO;
    const someonePowered = fighters.some(f => f.superReady || f.inSuper);

    if (!this.active) {
      if (someonePowered) return;
      this.spawnTimerMs -= delta;
      if (this.spawnTimerMs <= 0) this.spawnNow();
      return;
    }

    const dt = delta / 1000;
    this.clock += dt;
    this.aliveMs += delta;
    this.hitCooldownMs = Math.max(0, this.hitCooldownMs - delta);
    this.flashMs = Math.max(0, this.flashMs - delta);

    const span = this.arenaSpan();
    this.x += this.vx * dt;
    this.baseY = Phaser.Math.Clamp(this.baseY + this.vy * dt, span.minY + 40, span.maxY - 40);
    this.vy *= Math.pow(0.92, delta / (1000 / 60));
    // Smoothly return horizontal speed toward cruise speed after a knockback nudge.
    const dir = this.vx >= 0 ? 1 : -1;
    this.vx = Phaser.Math.Linear(this.vx, dir * cfg.SPEED_X, Math.min(1, dt * 2.5));

    if (this.aliveMs >= cfg.LIFETIME_MS) {
      // Glide away off-screen when lifetime expires.
      if (this.x < this.world.blast.left || this.x > this.world.blast.right) { this.hide(); return; }
    } else {
      if (this.x < span.minX) { this.x = span.minX; this.vx = Math.abs(this.vx); }
      else if (this.x > span.maxX) { this.x = span.maxX; this.vx = -Math.abs(this.vx); }
    }

    this.y = this.baseY + Math.sin(this.clock * cfg.WAVE_FREQ) * cfg.WAVE_AMPLITUDE;
    this.sprite.setPosition(this.x, this.y).setRotation(Math.sin(this.clock * 3.2) * 0.14);
    if (this.flashMs > 0) this.sprite.setTintFill(0xffffff).setScale(1.16);
    else this.sprite.clearTint().setScale(1 + Math.sin(this.clock * 5) * 0.04);
    drawCompletoAura(this.aura, this.x, this.y, this.clock, this.hp / this.maxHp);

    this.checkHits(fighters);
  }

  private checkHits(fighters: Fighter[]): void {
    if (this.hitCooldownMs > 0) return;
    const rect = this.bounds;
    for (const fighter of fighters) {
      if (!this.active || fighter.inSuper) continue;
      // Check active melee hitbox
      if (fighter.hitbox?.active) {
        const hitRect = fighter.hitbox.getWorldRect(fighter.x, fighter.y, fighter.facingRight);
        if (rectsOverlap(hitRect, rect) && this.lastHitSwing.get(fighter) !== fighter.attackSerial) {
          this.lastHitSwing.set(fighter, fighter.attackSerial);
          const damage = Math.max(6, fighter.getActiveAttackDef()?.damage ?? 8);
          this.applyHit(fighter, damage);
          return;
        }
      }
      // Check projectiles (sonic waves / Joako ball)
      for (const wave of fighter.sonicWaves) {
        if (wave.active && rectsOverlap(wave.bounds, rect)) {
          wave.destroy();
          this.applyHit(fighter, 12);
          return;
        }
      }
    }
  }

  private applyHit(attacker: Fighter, damage: number): void {
    const cfg = GAME_CONFIG.PLATFORM.COMPLETO;
    this.hp = Math.max(0, this.hp - damage);
    this.hitCooldownMs = cfg.HIT_COOLDOWN_MS;
    this.flashMs = 140;
    const pushDir = attacker.x <= this.x ? 1 : -1;
    this.vx = pushDir * cfg.SPEED_X * 2.4;
    this.vy = -180;
    const hx = this.x, hy = this.y;
    this.onHit?.(attacker, hx, hy);
    if (this.hp <= 0) {
      this.hide();
      attacker.grantCompletoPower();
      this.onBroken?.(attacker, hx, hy);
    }
  }

  destroy(): void {
    this.sprite.destroy();
    this.aura.destroy();
  }
}
