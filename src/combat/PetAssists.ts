import Phaser from 'phaser';
import type { Fighter } from '../characters/Fighter';

export const PET_KINDS = ['polar', 'toffe', 'paton'] as const;
export type PetKind = typeof PET_KINDS[number];

export function isPetKind(kind: string): kind is PetKind {
  return PET_KINDS.some(pet => pet === kind);
}

export interface PetInfo {
  id: PetKind;
  name: string;
  role: string;
  desc: string;
  cooldownMs: number;
  accent: number;
  iconPath: string;
}

export const PET_ROSTER: readonly PetInfo[] = [
  {
    id: 'polar',
    name: 'Polar',
    role: 'SALTO DIRIGIDO',
    desc: 'Salta directo sobre el rival más cercano',
    cooldownMs: 7500,
    accent: 0xa9dcff,
    iconPath: '/assets/assists/polar-icon.webp',
  },
  {
    id: 'toffe',
    name: 'Toffe',
    role: 'LADRIDO EN ZONA',
    desc: 'Onda expansiva que corta la presión rival',
    cooldownMs: 8500,
    accent: 0xffc578,
    iconPath: '/assets/assists/toffe-icon.webp',
  },
  {
    id: 'paton',
    name: 'Patón',
    role: 'EMBESTIDA LINEAL',
    desc: 'Cruza rápido en línea recta empujando al rival',
    cooldownMs: 8000,
    accent: 0xe6aa69,
    iconPath: '/assets/assists/paton-icon.webp',
  },
];

export function petInfo(kind: PetKind): PetInfo {
  return PET_ROSTER.find(p => p.id === kind) ?? PET_ROSTER[0];
}

export function normalizePet(kind?: string, fallback: PetKind = 'polar'): PetKind {
  return kind && isPetKind(kind) ? kind : fallback;
}

export function petIconKey(pet: PetKind): string {
  return 'assist-icon-' + pet;
}

/** Per-pet framing inside the circular Refuerzo medallion so ears & muzzles are never clipped. */
const PET_CIRCLE_CROP: Record<PetKind, { scale: number; ox: number; oy: number }> = {
  polar: { scale: 0.82, ox: 3, oy: 7 },
  toffe: { scale: 0.72, ox: -3, oy: 12 },
  paton: { scale: 0.78, ox: -5, oy: 10 },
};

/** Creates and caches a crisp circular portrait medallion texture for the Refuerzo badge. */
export function ensureCirclePetTexture(scene: Phaser.Scene, pet: PetKind): string {
  const key = 'assist-circle-v2-' + pet;
  if (scene.textures.exists(key)) return key;
  const srcKey = petIconKey(pet);
  if (!scene.textures.exists(srcKey)) return srcKey;
  const src = scene.textures.get(srcKey).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const size = 180;
  const cx = size / 2, cy = size / 2, r = size / 2 - 4;
  const tex = scene.textures.createCanvas(key, size, size)!;
  const ctx = tex.context;
  const info = petInfo(pet);
  const crop = PET_CIRCLE_CROP[pet];

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  // Warm/cool studio backdrop gradient behind the pet so silhouettes pop cleanly
  const accentHex = '#' + info.accent.toString(16).padStart(6, '0');
  const bg = ctx.createRadialGradient(cx, cy * 0.78, 12, cx, cy, r * 1.05);
  bg.addColorStop(0, '#fffaf2');
  bg.addColorStop(0.55, accentHex);
  bg.addColorStop(1, '#1c2130');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle inner vignette rim so shoulders merge gracefully into the circle edge
  const sw = 'naturalWidth' in src ? src.naturalWidth || src.width : src.width;
  const sh = 'naturalHeight' in src ? src.naturalHeight || src.height : src.height;
  const fit = Math.min((r * 2 * crop.scale) / Math.max(1, sw), (r * 2 * crop.scale) / Math.max(1, sh));
  const dw = sw * fit, dh = sh * fit;
  ctx.drawImage(src, cx - dw / 2 + crop.ox, cy - dh / 2 + crop.oy, dw, dh);

  const rimShade = ctx.createRadialGradient(cx, cy, r * 0.76, cx, cy, r);
  rimShade.addColorStop(0, 'rgba(18,17,20,0)');
  rimShade.addColorStop(1, 'rgba(18,17,20,0.42)');
  ctx.fillStyle = rimShade;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();

  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

/**
 * Generates and caches an expressive hand-brushed acrylic/sumi-e circular frame texture
 * with organic pressure modulation, dry-brush bristle hairlines, and dynamic paint splatters.
 */
export function ensureBrushRingTexture(scene: Phaser.Scene, color: number, focused = false): string {
  const hex = color.toString(16).padStart(6, '0');
  const key = `assist-brush-ring-${hex}-${focused ? 'on' : 'off'}`;
  if (scene.textures.exists(key)) return key;

  const size = 240;
  const cx = size / 2, cy = size / 2;
  const baseR = 84;
  const tex = scene.textures.createCanvas(key, size, size)!;
  const ctx = tex.context;
  const mainColor = '#' + hex;

  // Deterministic pseudo-random helper so splatters look hand-crafted and stable across re-renders
  let seed = color ^ (focused ? 0x9e3779 : 0x517cc1);
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  // Helper that paints a variable-pressure circular brushstroke arc using dense overlapping elliptical dabs
  const paintSweep = (
    startDeg: number, endDeg: number, radiusOffset: number,
    minW: number, maxW: number, fillStyle: string, alpha: number, wobbleAmp: number,
  ) => {
    const steps = 210;
    const startRad = (startDeg * Math.PI) / 180;
    const endRad = (endDeg * Math.PI) / 180;
    ctx.save();
    ctx.fillStyle = fillStyle;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = startRad + (endRad - startRad) * t;
      // Taper smoothly on brush touch-down and lift-off
      const endFade = Math.min(1, t / 0.08, (1 - t) / 0.11);
      const pressure = 0.52 + 0.28 * Math.sin(a * 2 + 0.8) + 0.20 * Math.cos(a * 3 - 0.5);
      const liftDrift = t > 0.88 ? ((t - 0.88) / 0.12) * 8 : t < 0.06 ? ((0.06 - t) / 0.06) * 5 : 0;
      const wobble = Math.sin(a * 5 + 1.3) * wobbleAmp + Math.cos(a * 9 - 0.4) * (wobbleAmp * 0.45);
      const r = baseR + radiusOffset + wobble + liftDrift;
      const w = (minW + (maxW - minW) * pressure) * (0.28 + 0.72 * endFade);
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      ctx.globalAlpha = alpha * (0.35 + 0.65 * endFade);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a + Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.92, w * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  };

  // 1) Bold dark sumi-e ink shadow under-stroke for high contrast against bright skies
  paintSweep(-118, 258, 1.5, focused ? 10 : 8.5, focused ? 17.5 : 15, '#121114', 0.92, 2.2);

  // 2) Primary vibrant acrylic brush sweep (overlapping wet entry/exit tail)
  paintSweep(-112, 266, 0, focused ? 7.5 : 6, focused ? 14 : 11.5, mainColor, 0.98, 1.8);

  // 3) Bright wet-paint highlight ridge along the inner lip
  paintSweep(-90, 235, -2.6, 1.8, focused ? 4.4 : 3.2, '#fff8e8', focused ? 0.82 : 0.58, 1.2);

  // 4) Dry-brush separated bristle streaks along the outer & inner edges
  const bristles = [
    { s: -95, e: 45, dr: 6.5, w: 2.1, a: 0.72, c: mainColor },
    { s: 30, e: 175, dr: 8.2, w: 1.7, a: 0.62, c: mainColor },
    { s: 140, e: 278, dr: 5.8, w: 2.0, a: 0.70, c: '#121114' },
    { s: -40, e: 120, dr: -5.5, w: 1.5, a: 0.52, c: '#fff5dd' },
    { s: 185, e: 310, dr: 9.5, w: 1.5, a: 0.58, c: mainColor },
  ];
  for (const b of bristles) {
    paintSweep(b.s, b.e, b.dr, 0.5, b.w, b.c, b.a, 2.6);
  }

  // 5) Tangential flicked paint splatters & ink droplets outside the brushstroke
  const splatCount = focused ? 22 : 16;
  for (let i = 0; i < splatCount; i++) {
    const a = rand() * Math.PI * 2;
    const dist = baseR + 10 + rand() * 19;
    const rx = 1.6 + rand() * (focused ? 4.2 : 3.2);
    const ry = rx * (0.45 + rand() * 0.55);
    const px = cx + Math.cos(a) * dist;
    const py = cy + Math.sin(a) * dist;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(a + Math.PI / 2 + (rand() - 0.5) * 0.5);
    ctx.fillStyle = i % 4 === 0 ? '#121114' : i % 5 === 0 ? '#fff5dd' : mainColor;
    ctx.globalAlpha = 0.65 + rand() * 0.32;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

export const petDamage = {
  polar: { classic: 8, smash: 14 },
  toffe: { classic: 6, smash: 11 },
  paton: { classic: 8, smash: 13 },
} satisfies Record<PetKind, { classic: number; smash: number }>;

const barkRadius = 165;
// Atlas order follows the movement, from the standing pose to the landing.
// The last three drawings are specific to each pet's follow-through.
const brace = [0, 1, 2];
const leap = [3, 4, 5, 6, 7];
const shortLeap = [3, 5, 7];
const polarLanding = [8, 9, 9, 10];
const polarRun = [10, 11, 5, 6, 7, 8];
const toffeBark = [10, 10, 9, 11];
const toffeRun = [11, 3, 4, 5, 6, 7];

function frameAt(frames: readonly number[], progress: number): number {
  return frames[Math.min(frames.length - 1, Math.floor(progress * frames.length))];
}

/** Loads the 3 tiny 5 KB assist portraits (used on selection screens, lobby, and Classic HUD). */
export function preloadPetIcons(scene: Phaser.Scene): void {
  for (const pet of PET_ROSTER) {
    const key = petIconKey(pet.id);
    if (!scene.textures.exists(key)) scene.load.image(key, pet.iconPath);
  }
}

export function preloadPets(scene: Phaser.Scene): void {
  preloadPetIcons(scene);
  for (const pet of PET_KINDS) {
    if (!scene.textures.exists('assist-' + pet)) {
      scene.load.spritesheet('assist-' + pet, '/assets/assists/' + pet + '-motion.webp', { frameWidth: 160, frameHeight: 144 });
    }
  }
  if (!scene.cache.audio.exists('sfx-pet-bark')) {
    scene.load.audio('sfx-pet-bark', '/assets/audio/sfx-pet-bark.wav');
  }
}

/** Burst drawn at the clash point when two opposing assists collide and cancel each other out. */
export function showAssistClash(scene: Phaser.Scene, x: number, y: number): void {
  const g = scene.add.graphics().setPosition(x, y).setDepth(26);
  g.fillStyle(0xffffff, 0.92).fillCircle(0, 0, 26);
  g.lineStyle(6, 0xffd84d, 0.96).strokeCircle(0, 0, 42);
  g.lineStyle(4, 0x7fd4ff, 0.9).strokeCircle(0, 0, 62);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    g.lineStyle(4, i % 2 === 0 ? 0xffd84d : 0x7fd4ff, 0.95)
      .lineBetween(Math.cos(a) * 24, Math.sin(a) * 24, Math.cos(a) * 76, Math.sin(a) * 76);
  }
  scene.tweens.add({
    targets: g,
    scale: 1.55,
    alpha: 0,
    duration: 320,
    ease: 'Cubic.easeOut',
    onComplete: () => g.destroy(),
  });
}

/** Defensive combo-breaker burst shockwave emitted when sacrificing a ready Refuerzo under pressure. */
export function showAssistBurst(scene: Phaser.Scene, x: number, y: number, pet: PetKind): void {
  const accent = petInfo(pet).accent;
  const ring = scene.add.graphics().setPosition(x, y).setDepth(26);
  ring.fillStyle(accent, 0.24).fillCircle(0, 0, 56);
  ring.lineStyle(7, 0xffd84d, 0.96).strokeCircle(0, 0, 68);
  ring.lineStyle(4, accent, 0.92).strokeCircle(0, 0, 94);
  scene.tweens.add({
    targets: ring,
    scale: 2.35,
    alpha: 0,
    duration: 360,
    ease: 'Cubic.easeOut',
    onComplete: () => ring.destroy(),
  });
  const iconKey = petIconKey(pet);
  if (scene.textures.exists(iconKey)) {
    const badge = scene.add.image(x, y - 34, iconKey).setDisplaySize(76, 76).setDepth(27);
    scene.tweens.add({
      targets: badge,
      y: y - 96,
      scaleX: badge.scaleX * 1.25,
      scaleY: badge.scaleY * 1.25,
      alpha: 0,
      duration: 420,
      ease: 'Cubic.easeOut',
      onComplete: () => badge.destroy(),
    });
  }
}

export interface PetPose {
  id: number; pet: PetKind; x: number; y: number; dir: number; frame: number; alpha: number; ring: number;
}

export interface AssistCooldownState {
  pet: PetKind;
  remainingMs: number;
  totalMs: number;
  ready: boolean;
  active: boolean;
}

/** A snapshot is sufficient to draw an assist, including on a guest joining mid-leap. */
export class PetDisplay {
  private sprites = new Map<number, Phaser.GameObjects.Image>();
  private waves: Phaser.GameObjects.Graphics;
  constructor(private scene: Phaser.Scene) {
    this.waves = scene.add.graphics().setDepth(17);
  }
  draw(poses: PetPose[]): void {
    if (!poses.length && !this.sprites.size) return;
    this.waves.clear();
    for (const [id, sprite] of this.sprites) {
      if (!poses.some(p => p.id === id)) { sprite.destroy(); this.sprites.delete(id); }
    }
    for (const p of poses) {
      let sprite = this.sprites.get(p.id);
      if (!sprite) {
        sprite = this.scene.add.image(p.x, p.y, 'assist-' + p.pet).setDepth(18).setOrigin(.5, 1)
          .setScale(p.pet === 'paton' ? 1.32 : .8);
        this.sprites.set(p.id, sprite);
      }
      sprite.setPosition(p.x, p.y).setFrame(p.frame).setFlipX(p.dir < 0).setAlpha(p.alpha);
      if (p.ring > 0) {
        const fade = 1 - p.ring;
        this.waves.lineStyle(5, 0xffce78, fade).strokeCircle(p.x, p.y - 56, barkRadius * p.ring);
        this.waves.lineStyle(2, 0xfff4dc, fade).strokeCircle(p.x, p.y - 56, barkRadius * p.ring * .78);
      }
    }
  }
  destroy(): void {
    this.sprites.forEach(sp => sp.destroy());
    this.sprites.clear();
    this.waves.destroy();
  }
}

interface Visit {
  pose: PetPose; owner: Fighter; target: Fighter; startX: number; startY: number;
  prevX: number; prevY: number;
  aimX: number; aimY: number; elapsed: number; impactMs: number; struck: Set<Fighter>;
}

export class PetAssists {
  private visits: Visit[] = [];
  serial = 0;
  private nextPet = new Map<Fighter, PetKind>();
  private cooldown = new Map<Fighter, number>();
  private cooldownTotal = new Map<Fighter, number>();
  private display: PetDisplay;
  /** Fired when two opposing assists collide and cancel each other out. */
  onClash?: (aOwner: Fighter, bOwner: Fighter, aPet: PetKind, bPet: PetKind, x: number, y: number) => void;

  constructor(private readonly scene: Phaser.Scene,
    private rivals: (owner: Fighter) => Fighter[],
    private strike: (owner: Fighter, victim: Fighter, pet: PetKind, fromRight: boolean) => void) {
    this.display = new PetDisplay(scene);
  }

  /** Manual chosen-assist invocation with per-pet cooldown (Classic mode). */
  call(owner: Fighter, pet: PetKind): boolean {
    if (!owner.sprite.visible || owner.currentHealth <= 0 || owner.inSuper) return false;
    if ((this.cooldown.get(owner) ?? 0) > 0 || this.hasActiveFrom(owner)) return false;
    if (!this.summon(pet, owner, false, 380)) return false;
    const total = petInfo(pet).cooldownMs;
    this.cooldown.set(owner, total);
    this.cooldownTotal.set(owner, total);
    return true;
  }

  /**
   * Defensive combo-breaker («Rompe-combo / Burst»): while trapped in hitstun, stun, juggle or
   * blockstun, a fighter may sacrifice their ready Refuerzo (paying 1.5× cooldown) to emit a
   * shockwave that clears corner pressure and resets neutral with zero damage.
   */
  burst(owner: Fighter, pet: PetKind): boolean {
    if (!owner.sprite.visible || owner.currentHealth <= 0 || owner.inSuper) return false;
    if (!['HIT', 'STUNNED', 'JUGGLED', 'BLOCKSTUN'].includes(owner.combatState.state)) return false;
    if ((this.cooldown.get(owner) ?? 0) > 0 || this.hasActiveFrom(owner)) return false;
    const total = Math.round(petInfo(pet).cooldownMs * 1.5);
    this.cooldown.set(owner, total);
    this.cooldownTotal.set(owner, total);

    // Free the defender cleanly with brief escape invulnerability.
    owner.invulnerableMs = Math.max(owner.invulnerableMs, 380);
    owner.juggleHits = 0;
    owner.crouchGuarding = false;
    owner.velocityX = 0;
    owner.velocityY = owner.isGrounded ? 0 : Math.min(0, owner.velocityY);
    owner.endAttack();

    // Push back nearby rivals (breaks corner traps without dealing lethal damage).
    for (const rival of this.rivals(owner)) {
      if (!rival.sprite.visible || rival.inSuper) continue;
      if (Math.hypot(rival.x - owner.x, rival.y - owner.y) <= 235) {
        const pushDir = rival.x >= owner.x ? 1 : -1;
        rival.endAttack();
        rival.velocityX = pushDir * 560;
        if (rival.isGrounded) rival.velocityY = -220;
        rival.isGrounded = false;
        rival.combatState.setState('JUMPING');
      }
    }

    showAssistBurst(this.scene, owner.x, owner.y - 95, pet);
    if (!this.scene.sound.locked && this.scene.cache.audio.exists('sfx-pet-bark')) {
      this.scene.sound.play('sfx-pet-bark', { volume: 0.72, detune: 160 });
    }
    return true;
  }

  cooldownRemaining(owner: Fighter): number {
    return this.cooldown.get(owner) ?? 0;
  }

  hasActiveFrom(owner: Fighter): boolean {
    return this.visits.some(v => v.owner === owner);
  }

  hasOpposingActive(owner: Fighter): boolean {
    const enemies = this.rivals(owner);
    return this.visits.some(v => v.owner !== owner && enemies.includes(v.owner));
  }

  cooldownState(owner: Fighter, pet: PetKind): AssistCooldownState {
    const remainingMs = Math.max(0, this.cooldown.get(owner) ?? 0);
    const totalMs = this.cooldownTotal.get(owner) ?? petInfo(pet).cooldownMs;
    const active = this.hasActiveFrom(owner);
    return { pet, remainingMs, totalMs, ready: remainingMs <= 0 && !active, active };
  }

  combo(owner: Fighter): boolean {
    if ((this.cooldown.get(owner) ?? 0) > 0) return false;
    const pet = this.nextPet.get(owner) ?? 'polar';
    if (this.summon(pet, owner, true)) {
      this.nextPet.set(owner, PET_KINDS[(PET_KINDS.indexOf(pet) + 1) % PET_KINDS.length]);
      this.cooldown.set(owner, 4500);
      this.cooldownTotal.set(owner, 4500);
      return true;
    }
    return false;
  }

  summon(pet: PetKind, owner: Fighter, combo = false, customImpactMs?: number): boolean {
    const distance = (f: Fighter) => Math.hypot(f.x - owner.x, f.y - owner.y);
    const target = this.rivals(owner).filter(f => f.sprite.visible && f.currentHealth > 0 && !f.inSuper)
      .sort((a, b) => distance(a) - distance(b))[0];
    if (!target) return false;
    const dir = Math.sign(target.x - owner.x) || (owner.facingRight ? 1 : -1);
    const approachOffset: Record<PetKind, number> = { polar: 15, toffe: 66, paton: 38 };
    const aimX = target.x - dir * approachOffset[pet];
    const startX = aimX - dir * Math.min(combo ? 135 : 320, Math.abs(target.x - owner.x) + 90);
    const paton = pet === 'paton';
    const startY = paton ? owner.y : target.y + Phaser.Math.Clamp(owner.y - target.y, -120, 120);
    const aimY = paton ? owner.y : target.y;
    const pose = { id: ++this.serial, pet, x: startX, y: startY, dir, frame: 0, alpha: 0, ring: 0 };
    this.visits.push({
      pose, owner, target, startX, startY, prevX: startX, prevY: startY, aimX, aimY,
      elapsed: 0, impactMs: customImpactMs ?? (combo ? 140 : 470), struck: new Set(),
    });
    if (!this.scene.sound.locked && this.scene.cache.audio.exists('sfx-pet-bark')) {
      this.scene.sound.play('sfx-pet-bark', { volume: 0.62, detune: pet === 'polar' ? 140 : pet === 'paton' ? -180 : 0 });
    }
    return true;
  }

  update(delta: number): void {
    for (const [f, ms] of this.cooldown) this.cooldown.set(f, Math.max(0, ms - delta));

    // Phase 1: advance positions & poses for every live visit (keep Patón if a huge dt skipped over [0, 230]).
    const live: Visit[] = [];
    for (const v of this.visits) {
      v.elapsed += delta;
      const p = v.pose, after = v.elapsed - v.impactMs;
      const skippedPatonCharge = p.pet === 'paton' && after >= 0 && after - delta <= 230;
      if (after >= 490 && !skippedPatonCharge) continue;
      v.prevX = p.x;
      v.prevY = p.y;
      const polar = p.pet === 'polar';
      const progress = v.elapsed / v.impactMs;
      const touchDown = polar ? 1 : .80;
      const flight = Phaser.Math.Clamp((progress - .22) / (touchDown - .22), 0, 1);
      const approach = Phaser.Math.Easing.Sine.InOut(flight);
      const exit = Phaser.Math.Clamp((after - 230) / 260, 0, 1);

      if (p.pet === 'paton') {
        const run = Phaser.Math.Clamp((progress - .22) / .78, 0, 1);
        const charge = Phaser.Math.Clamp(after / 230, 0, 1);
        p.x = Phaser.Math.Linear(v.startX, v.aimX, run) + p.dir * (145 * charge + 115 * exit);
        p.y = Phaser.Math.Linear(v.startY, v.aimY, run) - 12 * Math.sin(run * Math.PI);
        if (progress < .22) p.frame = frameAt(brace, progress / .22);
        else if (after < 0) p.frame = frameAt(leap, run);
        else if (after < 230) p.frame = frameAt([8, 9, 10], charge);
        else p.frame = frameAt([11, 4, 5, 6, 7], exit);
        p.alpha = Math.min(1, v.elapsed / 55, (1 - exit) / .40);
      } else {
        p.x = v.startX + (v.aimX - v.startX) * approach + p.dir * Phaser.Math.Easing.Sine.InOut(exit) * 125;
        p.y = v.startY + (v.aimY - v.startY) * approach - Math.sin(flight * Math.PI) * 47 - Math.sin(exit * Math.PI) * 24;
        if (progress < .22) p.frame = frameAt(brace, progress / .22);
        else if (progress < touchDown) p.frame = frameAt(v.impactMs < 200 ? shortLeap : leap, flight);
        else if (after < 0) p.frame = progress < .90 ? 8 : 9;
        else if (after < 230) p.frame = frameAt(polar ? polarLanding : toffeBark, after / 230);
        else p.frame = frameAt(polar ? polarRun : toffeRun, exit);
        p.alpha = Math.min(1, v.elapsed / 55, (1 - exit) / .40);
        p.ring = p.pet === 'toffe' && after >= 0 && after < 230 ? Math.min(1, (after + 18) / 175) : 0;
      }
      live.push(v);
    }

    // Phase 2: mutual clash cancellation between opposing assists BEFORE any damage lands.
    const cancelled = new Set<Visit>();
    for (let i = 0; i < live.length; i++) {
      const a = live[i];
      if (cancelled.has(a)) continue;
      const aRivals = this.rivals(a.owner);
      for (let j = i + 1; j < live.length; j++) {
        const b = live[j];
        if (cancelled.has(b) || a.owner === b.owner || !aRivals.includes(b.owner)) continue;
        // Skip pets already fading out in exit phase after finishing their attack.
        if (a.elapsed - a.impactMs >= 230 || b.elapsed - b.impactMs >= 230) continue;
        const pa = a.pose, pb = b.pose;
        const dy = Math.abs(pa.y - pb.y);
        const close = Math.hypot(pa.x - pb.x, dy * 0.65) <= 96;
        const crossed = pa.dir !== pb.dir && dy <= 150 && (a.prevX - b.prevX) * (pa.x - pb.x) <= 0;
        const simultaneous = Math.abs(a.elapsed - b.elapsed) <= 220 && Math.abs(pa.x - pb.x) <= 135 && dy <= 150;
        if (close || crossed || simultaneous) {
          cancelled.add(a);
          cancelled.add(b);
          const cx = (pa.x + pb.x) / 2;
          const cy = Math.min(pa.y, pb.y) - 56;
          showAssistClash(this.scene, cx, cy);
          this.onClash?.(a.owner, b.owner, pa.pet, pb.pet, cx, cy);
          break;
        }
      }
    }

    // Phase 3: apply hits for non-cancelled assists.
    const active = live.filter(v => !cancelled.has(v));
    for (const v of active) {
      const p = v.pose, after = v.elapsed - v.impactMs;
      if (p.pet === 'paton') {
        const t0 = Math.max(0, after - delta);
        const t1 = Math.min(230, after);
        if (t1 >= t0) {
          const x0 = v.aimX + p.dir * (145 * (t0 / 230));
          const x1 = v.aimX + p.dir * (145 * (t1 / 230));
          const from = Math.min(x0, x1) - 38, to = Math.max(x0, x1) + 38;
          for (const rival of this.rivals(v.owner)) {
            if (rival.x < from || rival.x > to || Math.abs(rival.y - v.aimY) > 65 ||
              !rival.sprite.visible || !rival.canReceiveHit || v.struck.has(rival)) continue;
            v.struck.add(rival);
            this.strike(v.owner, rival, p.pet, p.dir < 0);
          }
        }
      } else if (after >= 0 && after < 230) {
        for (const f of this.rivals(v.owner)) {
          if (v.struck.has(f) || !f.sprite.visible || !f.canReceiveHit) continue;
          const d = Math.hypot(f.x - v.aimX, f.y - v.aimY);
          const touches = p.pet === 'polar' ? f === v.target && d < 65 && after < 85 : d <= barkRadius * p.ring;
          if (touches) {
            v.struck.add(f);
            this.strike(v.owner, f, p.pet, (p.pet === 'toffe' ? v.aimX : v.startX) > f.x);
          }
        }
      }
    }
    this.visits = active.filter(v => v.elapsed - v.impactMs < 490);

    this.display.draw(this.snapshot());
  }

  snapshot(): PetPose[] { return this.visits.map(v => v.pose); }
  clear(): void { this.visits = []; this.display.draw([]); }
  reset(): void { this.clear(); this.cooldown.clear(); this.cooldownTotal.clear(); }
  destroy(): void { this.visits = []; this.cooldown.clear(); this.cooldownTotal.clear(); this.display.destroy(); }
}
