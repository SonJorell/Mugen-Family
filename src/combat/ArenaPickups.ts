// ============================================================
// ArenaPickups — Extra Chilean arena items for «Caída Libre»: Empanada (-25%) & Energética (+25% vel/daño)
// ============================================================

import Phaser from 'phaser';
import type { Fighter } from '../characters/Fighter';
import { GAME_CONFIG } from '../config/gameConfig';
import type { SnapPickup } from '../net/NetHost';
import type { PlatformWorld } from '../systems/PlatformWorld';

export type PickupKind = 'empanada' | 'energetica';

export const EMPANADA_TEXTURE_KEY = 'item-empanada-pino';
export const ENERGETICA_TEXTURE_KEY = 'item-energetica-can';

export function pickupTextureKey(kind: PickupKind): string {
  return kind === 'empanada' ? EMPANADA_TEXTURE_KEY : ENERGETICA_TEXTURE_KEY;
}

/** Builds procedural comic CanvasTextures for Empanada de pino and Energética once per game. */
export function ensurePickupTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists(EMPANADA_TEXTURE_KEY)) {
    const w = 96, h = 76;
    const tex = scene.textures.createCanvas(EMPANADA_TEXTURE_KEY, w, h)!;
    const c = tex.context;
    c.clearRect(0, 0, w, h);

    // Warm healing green-gold halo
    const halo = c.createRadialGradient(w / 2, h / 2 + 4, 8, w / 2, h / 2 + 4, 42);
    halo.addColorStop(0, 'rgba(130, 245, 145, 0.5)');
    halo.addColorStop(1, 'rgba(130, 245, 145, 0)');
    c.fillStyle = halo;
    c.fillRect(0, 0, w, h);

    c.save();
    c.translate(w / 2, h / 2 + 8);

    // Rising steam curls
    c.strokeStyle = 'rgba(255,253,245,0.85)';
    c.lineWidth = 3;
    c.lineCap = 'round';
    for (const sx of [-14, 0, 14]) {
      c.beginPath();
      c.moveTo(sx, -20);
      c.quadraticCurveTo(sx - 5, -28, sx + 2, -35);
      c.stroke();
    }

    // Baked golden Chilean empanada body (classic rectangular/rounded pinched oven shape)
    const crust = c.createLinearGradient(0, -18, 0, 18);
    crust.addColorStop(0, '#ffd470');
    crust.addColorStop(0.55, '#e6a03c');
    crust.addColorStop(1, '#b5681f');
    c.fillStyle = crust;
    c.strokeStyle = '#121114';
    c.lineWidth = 3.5;
    c.beginPath();
    c.moveTo(-34, 8);
    c.lineTo(-26, -15);
    c.quadraticCurveTo(0, -24, 26, -15);
    c.lineTo(34, 8);
    c.quadraticCurveTo(0, 18, -34, 8);
    c.closePath();
    c.fill();
    c.stroke();

    // Folded/pinched side corners ("cachitos")
    c.fillStyle = '#cc7d28';
    for (const dir of [-1, 1]) {
      c.beginPath();
      c.moveTo(dir * 26, -12);
      c.lineTo(dir * 38, 10);
      c.lineTo(dir * 20, 12);
      c.closePath();
      c.fill();
      c.stroke();
    }

    // Glossy egg-wash highlight + healing green plus badge
    c.fillStyle = 'rgba(255, 250, 224, 0.55)';
    c.beginPath();
    c.ellipse(0, -8, 16, 5, 0, 0, Math.PI * 2);
    c.fill();

    // Small green '+' heal emblem
    c.fillStyle = '#38d96c';
    c.strokeStyle = '#121114';
    c.lineWidth = 2;
    c.fillRect(-4, -3, 8, 16);
    c.fillRect(-8, 1, 16, 8);
    c.strokeRect(-4, -3, 8, 16);

    c.restore();
    tex.refresh();
    scene.textures.get(EMPANADA_TEXTURE_KEY).setFilter(Phaser.Textures.FilterMode.LINEAR);
  }

  if (!scene.textures.exists(ENERGETICA_TEXTURE_KEY)) {
    const w = 72, h = 92;
    const tex = scene.textures.createCanvas(ENERGETICA_TEXTURE_KEY, w, h)!;
    const c = tex.context;
    c.clearRect(0, 0, w, h);

    // Electric cyan aura
    const halo = c.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, 40);
    halo.addColorStop(0, 'rgba(72, 232, 255, 0.58)');
    halo.addColorStop(1, 'rgba(72, 232, 255, 0)');
    c.fillStyle = halo;
    c.fillRect(0, 0, w, h);

    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(0.1);

    // Tall sleek black/cyan energy can
    const body = c.createLinearGradient(-18, 0, 18, 0);
    body.addColorStop(0, '#101826');
    body.addColorStop(0.35, '#1d324d');
    body.addColorStop(0.75, '#0e1724');
    body.addColorStop(1, '#26466b');
    c.fillStyle = body;
    c.strokeStyle = '#121114';
    c.lineWidth = 3.5;
    c.beginPath();
    c.roundRect(-17, -28, 34, 56, 7);
    c.fill();
    c.stroke();

    // Metallic silver rim top & bottom
    c.fillStyle = '#d6e4f0';
    c.fillRect(-15, -28, 30, 6);
    c.fillRect(-14, 22, 28, 5);

    // Neon cyan/lime claw stripe & lightning bolt
    c.fillStyle = '#3ef0ff';
    c.strokeStyle = '#121114';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(3, -18);
    c.lineTo(-9, 2);
    c.lineTo(0, 2);
    c.lineTo(-4, 18);
    c.lineTo(10, -3);
    c.lineTo(1, -3);
    c.closePath();
    c.fill();
    c.stroke();

    c.restore();
    tex.refresh();
    scene.textures.get(ENERGETICA_TEXTURE_KEY).setFilter(Phaser.Textures.FilterMode.LINEAR);
  }
}

/** Draws subtle bobbing aura ring beneath/around a pickup (shared by host & NetViewScene). */
export function drawPickupGlow(g: Phaser.GameObjects.Graphics, kind: PickupKind, x: number, y: number, t: number): void {
  const pulse = 0.5 + 0.5 * Math.sin(t * 5.5);
  const color = kind === 'empanada' ? 0x6ef293 : 0x45e8ff;
  g.fillStyle(color, 0.14 + pulse * 0.1).fillCircle(x, y, 30 + pulse * 6);
  g.lineStyle(2.5, color, 0.72 + pulse * 0.25).strokeCircle(x, y, 27 + pulse * 4);
}

interface ActivePickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vy: number;
  grounded: boolean;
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

  onCollect?: (fighter: Fighter, kind: PickupKind, x: number, y: number) => void;

  constructor(private readonly scene: Phaser.Scene, private readonly world: PlatformWorld, enabled = true) {
    this.enabled = enabled;
    const cfg = GAME_CONFIG.PLATFORM.ITEMS;
    this.spawnTimerMs = this.randomRange(cfg.FIRST_SPAWN_MS);
    ensurePickupTextures(scene);
    this.glow = scene.add.graphics().setDepth(13).setName('caida-pickups-glow');
  }

  private randomRange([min, max]: readonly [number, number]): number {
    return min + Math.random() * (max - min);
  }

  /** Spawns a pickup directly (helpful for tests or events). */
  spawnNow(kind?: PickupKind, x?: number, y?: number): void {
    const pickKind: PickupKind = kind ?? (Math.random() < 0.52 ? 'empanada' : 'energetica');
    const platforms = this.world.platforms;
    const targetPlat = platforms[Math.floor(Math.random() * platforms.length)] ?? this.world.main;
    const pad = 40;
    const span = Math.max(20, targetPlat.right - targetPlat.left - pad * 2);
    const px = x ?? (targetPlat.left + pad + Math.random() * span);
    const py = y ?? (targetPlat.top - 220);
    const sprite = this.scene.add.image(px, py, pickupTextureKey(pickKind)).setDepth(14).setName(`caida-pickup-${this.nextId}`);
    this.items.push({ id: this.nextId++, kind: pickKind, x: px, y: py, vy: 40, grounded: false, clock: 0, aliveMs: 0, sprite });
  }

  get activeCount(): number { return this.items.length; }

  snapshot(): SnapPickup[] {
    return this.items.map(it => ({
      id: it.id,
      k: it.kind,
      x: Math.round(it.x),
      y: Math.round(it.y + (it.grounded ? Math.sin(it.clock * 4.2) * 5 : 0)),
      t: Number(it.clock.toFixed(2)),
    }));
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
      if (item.aliveMs >= cfg.LIFETIME_MS || this.world.outOfBounds(item.x, item.y)) {
        item.sprite.destroy();
        continue;
      }

      if (!item.grounded) {
        const prevY = item.y;
        item.vy += GAME_CONFIG.GRAVITY * 0.45 * dt;
        item.y += item.vy * dt;
        const landed = this.world.landing(item.x, prevY + 26, item.y + 26, false);
        if (landed) {
          item.y = landed.top - 28;
          item.vy = 0;
          item.grounded = true;
        }
      } else {
        const sup = this.world.support(item.x, item.y + 28);
        if (sup) {
          item.x += sup.dx ?? 0;
          item.y = sup.top - 28;
        } else {
          item.grounded = false;
        }
      }

      const drawY = item.y + (item.grounded ? Math.sin(item.clock * 4.2) * 5 : 0);
      item.sprite.setPosition(item.x, drawY);
      // Blink gently during its last 2.5 s before vanishing
      const fading = cfg.LIFETIME_MS - item.aliveMs < 2500;
      item.sprite.setAlpha(fading && Math.floor(item.aliveMs / 110) % 2 === 0 ? 0.35 : 1);
      drawPickupGlow(this.glow, item.kind, item.x, drawY, item.clock);

      let collected = false;
      for (const f of fighters) {
        if (f.inSuper || !f.sprite.visible) continue;
        const dx = f.x - item.x;
        const dy = (f.y - 95) - drawY;
        if (dx * dx + dy * dy <= (cfg.RADIUS + 46) ** 2) {
          if (item.kind === 'empanada') f.healPercent(cfg.EMPANADA_HEAL);
          else f.applyEnergyBoost(cfg.ENERGETICA_MS);
          this.onCollect?.(f, item.kind, item.x, drawY);
          item.sprite.destroy();
          collected = true;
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
