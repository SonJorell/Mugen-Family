// ============================================================
// Fighter — Base class for all fighters (player and AI)
// ============================================================

import Phaser from 'phaser';
import type { FighterVoice } from '../systems/FighterVoice';
import { attackVoiceEvent } from '../config/voices';
import type { Platform, PlatformWorld } from '../systems/PlatformWorld';
import { GAME_CONFIG } from '../config/gameConfig';
import { AnimationRegistry } from '../animation/AnimationRegistry';
import { AnimationDefinition } from '../animation/AnimationDefinition';
import { SpriteSheetLoader } from '../animation/SpriteSheetLoader';
import { CombatState } from '../combat/CombatState';
import { Hitbox, Hurtbox, DEFAULT_HURTBOX } from '../combat/Hitbox';
import { AttackDefinition, ATTACK_DEFINITIONS, COMMAND_MOVES, CONTACT_SUPERS, GuardHeight, STAGE_THROW } from '../combat/AttackDefinition';
import { SonicWave } from '../combat/SonicWave';
import { DEFAULT_STATS, FighterStats } from '../config/roster';

export interface FighterOptions {
  scene: Phaser.Scene;
  registry: AnimationRegistry;
  loader: SpriteSheetLoader;
  characterId: string;
  x: number;
  y: number;
  maxHealth?: number;
  scale?: number;
  stats?: FighterStats;
}

export class Fighter {
  protected scene: Phaser.Scene;
  protected registry: AnimationRegistry;
  protected loader: SpriteSheetLoader;

  readonly characterId: string;
  /** This fighter's voice lines, set by the scene; null for fighters without a voice (AUD-02). */
  voice: FighterVoice | null = null;
  /**
   * «Caída Libre» (FUN-10): the platforms this fighter stands on. Null in classic fights, where
   * the floor is FLOOR_Y and the stage edges are walls.
   */
  world: PlatformWorld | null = null;
  /** Damage taken in «Caída Libre», as a percentage; knockback grows with it. */
  percent = 0;
  /** Time left of the invulnerability after reappearing (ms). */
  invulnerableMs = 0;
  /** The rising recovery was used since the last landing. */
  recoveryUsed = false;
  /** Time left falling through one-way platforms after ↓ (ms). */
  private dropThroughMs = 0;
  /** Moving/static platform currently supporting this fighter while grounded. */
  private standingPlatform: Platform | null = null;
  /** Ledge grab state in «Caída Libre»: clinging to a solid island lip before climbing or dropping. */
  private ledgeHoldMs = 0;
  private ledgeCooldownMs = 0;
  ledgeSide: -1 | 1 = 1;
  /** True while clinging to a solid island ledge. */
  get onLedge(): boolean { return this.ledgeHoldMs > 0; }
  /** Temporary speed & damage boost from the «Energética» pickup (ms left). */
  private boostMs = 0;
  /** True while Energética boost is active. */
  get boosted(): boolean { return this.boostMs > 0; }
  sprite!: Phaser.GameObjects.Image;

  // Physics state
  x: number;
  y: number;
  velocityX: number = 0;
  velocityY: number = 0;
  isGrounded: boolean = true;
  private jumpsUsed = 0;
  private jumpPeakY: number = GAME_CONFIG.FLOOR_Y;
  /** Number of jumps taken since leaving the floor (read-only for presentation effects). */
  get jumpCount(): number { return this.jumpsUsed; }

  // Combat state machine
  combatState: CombatState = new CombatState();

  // Health
  maxHealth: number;
  currentHealth: number;

  // Facing
  facingRight: boolean = true;

  // Scale
  scale: number;

  // Boxes
  hurtbox: Hurtbox;
  hitbox: Hitbox | null = null;

  protected currentAttackDef: AttackDefinition | null = null;
  /** True while holding block from a crouch (blocks mids and lows, beaten by overheads). */
  crouchGuarding = false;
  /** Remaining time (ms) during which a fresh Block press counts as a Just Guard / Parry. */
  parryWindowMs = 0;
  /** Remaining ms hovering on the floating Respawn Platform after losing a stock in «Caída Libre». */
  respawnPlatMs = 0;
  private stunDuration = 0;
  private knockdownDuration = 0;
  sonicWaves: SonicWave[] = [];
  private sonicReleased = false;
  private energyValue = 0;
  get energy(): number { return this.energyValue; }
  get superReady(): boolean { return this.energyValue >= 100; }
  get inSuper(): boolean { return this.combatState.state === 'SPECIAL' || this.combatState.state === 'SUPER_CAUGHT'; }
  /** Who holds this fighter in a throw, while GRABBED. */
  grabbedBy: Fighter | null = null;
  /** Optional presentation callback when this fighter breaks a throw. */
  onThrowTech?: (breaker: Fighter, thrower: Fighter) => void;
  tryStageProp?: () => boolean;

  /** Can a throw take this fighter now? Not in the air, nor while stunned, guarding a hit or down. */
  get throwable(): boolean {
    return this.isGrounded && this.canReceiveHit
      && !['HIT', 'STUNNED', 'BLOCKSTUN', 'JUGGLED', 'KNOCKED_DOWN', 'GETTING_UP'].includes(this.combatState.state);
  }

  /** A throw connected: held in front of the thrower until it lands or is broken. */
  grabbedFrom(thrower: Fighter): void {
    this.cancelAttack(); this.clearSonicWaves();
    this.velocityX = 0; this.velocityY = 0;
    this.hurtbox.rect = this.standingHurtbox;
    this.grabbedBy = thrower;
    this.combatState.setState('GRABBED');
    this.playAnimation('HIT_REACTION', true);
  }

  /** Breaks the throw if still inside the window: both fighters are pushed apart, no damage. */
  techThrow(): boolean {
    const thrower = this.grabbedBy;
    if (this.combatState.state !== 'GRABBED' || !thrower || this.combatState.stateTimer > GAME_CONFIG.GRAB.TECH_WINDOW_MS) return false;
    this.grabbedBy = null;
    const away = this.x >= thrower.x ? 1 : -1;
    this.combatState.setState('IDLE'); this.playAnimation('IDLE', true);
    this.velocityX = away * GAME_CONFIG.GRAB.TECH_PUSH;
    thrower.endAttack();
    thrower.velocityX = -away * GAME_CONFIG.GRAB.TECH_PUSH;
    this.playImpactSound('hit-block');
    this.onThrowTech?.(this, thrower);
    return true;
  }

  private updateGrab(): void {
    const thrower = this.grabbedBy;
    if (this.combatState.state !== 'GRABBED' || !thrower) return;
    const side = thrower.facingRight ? 1 : -1;
    this.x = thrower.x + side * GAME_CONFIG.GRAB.HOLD_DISTANCE * Math.max(thrower.stats.size, this.stats.size);
    if (this.combatState.stateTimer < GAME_CONFIG.GRAB.TECH_WINDOW_MS) return;
    // Not broken in time: the throw lands.
    const def = thrower.getActiveAttackDef();
    const damage = def?.throw ? def.damage : Math.round(13 * thrower.stats.damage);
    this.grabbedBy = null;
    this.combatState.setState('IDLE');
    if (this.receiveHit(damage, 0, def?.knockback ?? 420, true, thrower.x > this.x) === 'hit') thrower.gainEnergy(damage * 2 + 6);
  }

  /** Air hits taken in the current juggle. */
  juggleHits = 0;
  /** A juggle that reached its hit limit cannot be hit again until the fighter lands. */
  get juggleSpent(): boolean {
    return this.combatState.state === 'JUGGLED' && this.juggleHits >= GAME_CONFIG.JUGGLE.MAX_HITS;
  }
  /** Direction of the current dash in screen terms (1 right, −1 left) and whether it goes back. */
  private dashSign = 0;
  dashBack = false;
  /** The first frames of a back dash cannot be hit. */
  get dashInvulnerable(): boolean {
    return this.combatState.state === 'DASHING' && this.dashBack && this.combatState.stateTimer < GAME_CONFIG.DASH.BACK.INVULN_MS;
  }
  get canReceiveHit(): boolean {
    return this.currentHealth > 0 && this.invulnerableMs <= 0 && !this.inSuper && !this.dashInvulnerable && !this.juggleSpent && this.combatState.state !== 'GRABBED' && !['KNOCKED_DOWN', 'GETTING_UP', 'DEFEAT', 'VICTORY'].includes(this.combatState.state);
  }
  private stunArt!: Phaser.GameObjects.Graphics;

  // Prevent multi-hit per swing
  hasHitThisSwing: boolean = false;
  /** Increases with every attack started, so observers can tell back-to-back attacks apart. */
  attackSerial = 0;

  // Animation
  protected currentAnimKey: string = '';
  protected animationFrame: number = 0;

  // Debug
  protected debugGraphics: Phaser.GameObjects.Graphics | null = null;

  readonly stats: FighterStats;

  /** Standing hurtbox grown with the fighter's size. */
  get standingHurtbox() { return this.sizedBox(DEFAULT_HURTBOX); }
  /** Crouching hurtbox grown with the fighter's size. */
  get crouchHurtbox() { return this.sizedBox({ x: -45, y: -160, width: 90, height: 160 }); }
  get walkSpeed(): number {
    return GAME_CONFIG.WALK_SPEED * this.stats.walkSpeed * (this.boosted ? GAME_CONFIG.PLATFORM.ITEMS.ENERGETICA_SPEED : 1);
  }

  private sizedBox(box: { x: number; y: number; width: number; height: number }) {
    const k = this.stats?.size ?? 1;
    return k === 1 ? box : { x: box.x * k, y: box.y * k, width: box.width * k, height: box.height * k };
  }

  /** Applies the fighter's speed, damage (including Energética boost) and reach to a shared attack definition. */
  private scaleAttack(def: AttackDefinition): AttackDefinition {
    const s = this.stats;
    const dmgMult = s.damage * (this.boosted ? GAME_CONFIG.PLATFORM.ITEMS.ENERGETICA_DAMAGE : 1);
    if (s.attackSpeed === 1 && dmgMult === 1 && s.size === 1) return def;
    const frames = (n: number) => Math.max(1, Math.round(n / s.attackSpeed));
    return {
      ...def,
      startup: frames(def.startup), active: frames(def.active), recovery: frames(def.recovery),
      damage: Math.round(def.damage * dmgMult),
      hitbox: this.sizedBox(def.hitbox),
    };
  }

  constructor(opts: FighterOptions) {
    this.scene = opts.scene;
    this.registry = opts.registry;
    this.loader = opts.loader;
    this.characterId = opts.characterId;
    this.x = opts.x;
    this.y = opts.y;
    this.maxHealth = opts.maxHealth ?? GAME_CONFIG.MAX_HEALTH;
    this.currentHealth = this.maxHealth;
    this.stats = opts.stats ?? DEFAULT_STATS;
    this.scale = (opts.scale ?? GAME_CONFIG.CHAR_SCALE) * this.stats.size;

    this.hurtbox = new Hurtbox(this.characterId, this.standingHurtbox);

    this.createSprite();
    this.setupDebugGraphics();
    this.playAnimation('IDLE');
  }

  private createSprite(): void {
    // Create image using first available frame
    const idleDef = this.registry.get('IDLE');
    const firstFrame = idleDef?.frames?.[0] ?? null;

    if (firstFrame && this.scene.textures.exists(firstFrame)) {
      this.sprite = this.scene.add.image(this.x, this.y, firstFrame);
    } else {
      // Fallback: placeholder rectangle
      const rt = this.scene.add.renderTexture(0, 0, 80, 200);
      rt.fill(0x888888);
      this.sprite = this.scene.add.image(this.x, this.y, rt.texture.key);
      console.warn(`[Fighter] Could not find first frame for ${this.characterId}`);
    }

    this.sprite.setOrigin(GAME_CONFIG.CHAR_ANCHOR_X, GAME_CONFIG.CHAR_ANCHOR_Y);
    this.sprite.setScale(this.scale * this.loader.displayScale);
    this.sprite.setDepth(10);
  }

  private setupDebugGraphics(): void {
    this.debugGraphics = this.scene.add.graphics().setDepth(100);
    this.stunArt = this.scene.add.graphics().setDepth(20);
  }

  // ── Animation ────────────────────────────────────────────

  playAnimation(animName: string, forceRestart: boolean = false): void {
    if (!this.registry.has(animName)) {
      if (GAME_CONFIG.DEBUG_MODE) {
        console.warn(`[Fighter:${this.characterId}] Animation not available: ${animName}`);
      }
      // Fallback to IDLE if available
      if (animName !== 'IDLE' && this.registry.has('IDLE')) {
        this.playAnimation('IDLE', forceRestart);
      }
      return;
    }

    const phaserKey = this.loader.getPhaserAnimKey(animName);

    if (!forceRestart && this.currentAnimKey === phaserKey && this.risingFrom === null) return;

    this.risingFrom = null;
    this.currentAnimKey = phaserKey;
    this.animationFrame = 0;
    this.startAnimationLoop(animName);
  }

  private animTimer: number = 0;
  private animFrameIdx: number = 0;
  private animDef: AnimationDefinition | null = null;
  private animationComplete = false;
  private risingFrom: number | null = null;

  protected standFromCrouch(): void {
    this.combatState.setState('IDLE');
    this.hurtbox.rect = this.standingHurtbox;
    if (this.animDef?.name !== 'CROUCH' || !this.animFrameIdx) { this.playAnimation('IDLE'); return; }
    this.risingFrom = this.animFrameIdx;
    this.animTimer = 0;
    this.animationComplete = false;
  }

  private showPose(frame: number): void {
    this.animFrameIdx = this.animationFrame = frame;
    this.updateSpriteFrame();
  }

  private startAnimationLoop(animName: string): void {
    const def = this.registry.get(animName);
    if (!def || !def.available || def.frames.length === 0) return;

    this.animDef = def;
    this.animFrameIdx = 0;
    this.animTimer = 0;
    this.animationComplete = false;
    this.updateSpriteFrame();
  }

  private advanceAnimation(delta: number): void {
    if (!this.animDef || this.animDef.frames.length === 0 || this.animationComplete) return;

    const attack = this.currentAttackDef;
    const count = this.animDef.frames.length;
    if (this.risingFrom !== null) {
      this.animTimer += delta;
      const phase = Math.min(1, this.animTimer / 150);
      if (phase === 1) { this.playAnimation('IDLE'); return; }
      const hasRise = this.animDef.holdFrame !== undefined && this.risingFrom >= this.animDef.holdFrame;
      this.showPose(hasRise ? this.risingFrom + Math.floor(phase * (count - this.risingFrom))
        : Math.round(this.risingFrom * (1 - phase)));
      return;
    }
    if (this.combatState.state === 'CROUCHING' && this.animDef.holdFrame !== undefined) {
      this.showPose(Math.min(this.animDef.holdFrame, Math.floor(this.combatState.stateTimer * this.animDef.frameRate / 1000)));
      return;
    }
    if (this.combatState.state === 'JUMPING' && !this.isGrounded &&
        (this.animDef.name === 'JUMP' || this.animDef.name === 'DOUBLE_JUMP')) {
      const takeoff = Math.abs(this.jumpsUsed === 2 ? GAME_CONFIG.DOUBLE_JUMP_VELOCITY : GAME_CONFIG.JUMP_VELOCITY) * this.stats.jumpPower;
      const landing = Math.sqrt(2 * GAME_CONFIG.GRAVITY * Math.max(1, GAME_CONFIG.FLOOR_Y - this.jumpPeakY));
      const phase = 0.5 + 0.5 * this.velocityY / (this.velocityY < 0 ? takeoff : landing);
      this.showPose(Phaser.Math.Clamp(Math.floor(phase * count), 0, count - 1));
      return;
    }
    if (attack && this.animDef.impactStart !== undefined && this.animDef.impactEnd !== undefined) {
      const frameTime = this.combatState.stateTimer * 60 / 1000;
      const start = this.animDef.impactStart, end = this.animDef.impactEnd;
      const position = frameTime < attack.startup
        ? frameTime / attack.startup * start
        : frameTime < attack.startup + attack.active
          ? start + (frameTime - attack.startup) / attack.active * (end - start)
          : end + (frameTime - attack.startup - attack.active) / attack.recovery * (count - end);
      this.showPose(Math.min(count - 1, Math.floor(position + 1e-6)));
      return;
    }
    let frameDuration = 1000 / this.animDef.frameRate;
    if (attack) frameDuration = ((attack.startup + attack.active + attack.recovery) * 1000 / 60) / this.animDef.frames.length;
    if (this.combatState.state === 'DASHING' && (this.animDef.name === 'BACK_DASH' || this.animDef.name === 'DASH')) {
      const dash = this.dashBack ? GAME_CONFIG.DASH.BACK : GAME_CONFIG.DASH.FORWARD;
      frameDuration = (dash.ACTIVE_MS + dash.RECOVERY_MS) / this.animDef.frames.length;
    }
    this.animTimer += delta;

    while (this.animTimer >= frameDuration && !this.animationComplete) {
      this.animTimer -= frameDuration;
      this.animFrameIdx++;

      if (this.animFrameIdx >= this.animDef.frames.length) {
        if (this.animDef.repeat === -1) {
          this.animFrameIdx = 0;
        } else {
          this.animFrameIdx = this.animDef.frames.length - 1;
          this.animationComplete = true;
          this.animationFrame = this.animFrameIdx;
          this.updateSpriteFrame();
          this.onAnimationComplete();
          return;
        }
      }

      this.updateSpriteFrame();
    }

    this.animationFrame = this.animFrameIdx;
  }

  private updateSpriteFrame(): void {
    if (!this.animDef || !this.sprite) return;
    const frameKey = this.animDef.frames[this.animFrameIdx];
    if (frameKey && this.scene.textures.exists(frameKey)) {
      this.sprite.setTexture(frameKey);
    }
  }

  protected onAnimationComplete(): void {
    const state = this.combatState.state;

    // Combat durations are governed by simulation time, never visual callbacks.
    if (state === 'GETTING_UP' || state === 'LANDING') {
      this.combatState.setState('IDLE');
      this.playAnimation('IDLE');
    } else if (state === 'TAUNTING') {
      this.combatState.setState('IDLE');
      this.playAnimation('IDLE');
    }
  }

  // ── Combat ───────────────────────────────────────────────

  /**
   * A grounded attack that already touched the defender may be cancelled into one of the
   * attacks listed in its `cancelsInto`, which is what lets light hits chain into heavy ones.
   */
  canCancelInto(attackName: string): boolean {
    // A light attack still starting may turn into a throw (the second button came a moment late).
    if (attackName === 'THROW' && this.combatState.state === 'ATTACKING' && !this.hasHitThisSwing
      && ['LIGHT_PUNCH', 'LIGHT_KICK'].includes(this.currentAttackDef?.name ?? '')
      && this.combatState.stateTimer <= GAME_CONFIG.GRAB.PRESS_WINDOW_MS) return true;
    // Out of a forward dash, once it has run a little, into a ground attack.
    if (this.combatState.state === 'DASHING' && !this.dashBack && attackName !== 'DASH'
      && this.combatState.stateTimer >= GAME_CONFIG.DASH.FORWARD.ATTACK_CANCEL_MS) return true;
    const current = this.currentAttackDef;
    return this.combatState.state === 'ATTACKING' && this.isGrounded && this.hasHitThisSwing
      && !!current?.cancelsInto?.includes(attackName);
  }

  executeAttack(attackName: string): void {
    if (attackName === 'SPECIAL_ATTACK' && this.world) {
      // In «Caída Libre», Special is rising recovery unless grounded with Completo Super charge!
      if (!this.superReady || !this.isGrounded) { this.recover(); return; }
    }
    if (!this.combatState.canAct() && !this.canCancelInto(attackName)) return;
    if (attackName === 'SPECIAL_ATTACK' && (!this.superReady || !this.isGrounded)) return;

    const contactSuper = attackName === 'SPECIAL_ATTACK' ? CONTACT_SUPERS[this.stats.special] : undefined;
    const command = attackName === 'COMMAND_SPECIAL';
    if (command && !this.isGrounded) return;
    // Punches and kicks in the air use the jump-attack data.
    const airborne = !this.isGrounded && ['LIGHT_PUNCH', 'HEAVY_PUNCH', 'LIGHT_KICK', 'HEAVY_KICK'].includes(attackName);
    const stageThrow = attackName === 'THROW' && this.isGrounded && this.tryStageProp?.();
    if (stageThrow) attackName = STAGE_THROW.name;
    const baseDef = stageThrow ? STAGE_THROW : contactSuper ?? (command ? COMMAND_MOVES[this.stats.commandMove]
      : airborne ? ATTACK_DEFINITIONS[attackName.includes('KICK') ? 'AIR_KICK' : 'AIR_PUNCH'] : ATTACK_DEFINITIONS[attackName]);
    if (!baseDef) return;
    if (baseDef.crouch && !this.isGrounded) return;
    const attackDef = this.scaleAttack(baseDef);

    this.currentAttackDef = attackDef;
    this.attackSerial++;
    this.hurtbox.rect = baseDef.crouch ? this.crouchHurtbox : this.standingHurtbox;
    if (this.isGrounded) this.velocityX = 0;
    this.hasHitThisSwing = false;
    this.sonicReleased = false;
    if (attackName === 'SPECIAL_ATTACK') this.energyValue = 0;

    this.combatState.setState('ATTACKING', command ? attackDef.name : attackName);
    const shout = attackVoiceEvent(attackName);
    if (shout) this.voice?.say(shout);
    const moveAnimation = baseDef.crouch && this.registry.has(attackName) ? attackName : attackDef.animation ?? (!this.isGrounded && attackName !== 'SPECIAL_ATTACK'
      ? (attackName.includes('KICK') ? 'AIR_KICK' : 'AIR_PUNCH') : attackName);
    this.playAnimation(this.registry.has(moveAnimation) ? moveAnimation : attackName, true);

    if (stageThrow || (attackName === 'SPECIAL_ATTACK' && !contactSuper)) { this.hitbox = null; return; }

    // Create hitbox (Hitbox.getWorldRect handles facing direction cleanly without double inversion)
    this.hitbox = new Hitbox(this.characterId, {
      x: attackDef.hitbox.x,
      y: attackDef.hitbox.y,
      width: attackDef.hitbox.width,
      height: attackDef.hitbox.height,
    });
    this.hitbox.active = false;
  }

  protected updateAttackFrames(_delta: number): void {
    if (!this.currentAttackDef) return;
    const { startup, active, recovery } = this.currentAttackDef;
    const elapsedFrames = this.combatState.stateTimer * 60 / 1000;
    if (this.currentAttackDef.name === 'SPECIAL_ATTACK' && (this.stats.special === 'sonic' || this.stats.special === 'build') && !this.sonicReleased && elapsedFrames + 1e-6 >= startup) {
      this.sonicReleased = true;
      const direction = this.facingRight ? 1 : -1;
      const ball = this.stats.special === 'build';
      this.sonicWaves.push(new SonicWave(this.scene, this.x + direction * 65, this.y - (ball ? 225 : 215), direction, ball ? 'ball' : 'sonic'));
      this.playImpactSound(ball ? 'hit-light' : 'voice-canto');
      this.voice?.say('special');
    }
    if (elapsedFrames + 1e-6 >= startup + active + recovery) {
      this.endAttack();
      return;
    }
    // Travelling attacks push forward until their active frames end.
    const speed = this.currentAttackDef.forwardSpeed;
    if (speed && this.isGrounded && elapsedFrames < startup + active && !this.hasHitThisSwing) {
      this.velocityX = (this.facingRight ? 1 : -1) * speed;
    }
    if (this.hitbox) this.hitbox.active = !this.hasHitThisSwing && elapsedFrames >= startup && elapsedFrames < startup + active;
  }

  private cancelAttack(): void {
    this.currentAttackDef = null;
    if (this.hitbox) {
      this.hitbox.active = false;
      this.hitbox = null;
    }
    this.hasHitThisSwing = false;
  }

  /** Ends the current attack at once (also used when a throw is broken). */
  endAttack(): void {
    this.cancelAttack();
    this.hurtbox.rect = this.standingHurtbox;
    this.resumeNeutralPose();
  }

  private get jumpAnimation(): string {
    return this.jumpsUsed === 2 && this.registry.has('DOUBLE_JUMP') ? 'DOUBLE_JUMP' : 'JUMP';
  }

  private resumeNeutralPose(): void {
    this.combatState.setState(this.isGrounded ? 'IDLE' : 'JUMPING');
    this.playAnimation(this.isGrounded ? 'IDLE' : this.jumpAnimation);
    if (!this.isGrounded) this.advanceAnimation(0);
  }

  protected playGuardPose(): void {
    if (this.crouchGuarding && this.registry.has('CROUCH_BLOCK')) this.playAnimation('CROUCH_BLOCK');
    else this.playAnimation(this.crouchGuarding && this.registry.has('CROUCH') ? 'CROUCH' : 'BLOCK');
  }

  /** True while the fighter guards: holding block or still locked in blockstun. */
  get isGuarding(): boolean {
    return this.combatState.state === 'BLOCKING' || this.combatState.state === 'BLOCKSTUN';
  }

  /** True when the fighter's current guard posture blocks an attack from `fromRight` at `guard` height. */
  blocksAttack(fromRight: boolean, guard: GuardHeight = 'mid'): boolean {
    if (!this.isGuarding || this.facingRight !== fromRight) return false;
    if (guard === 'low') return this.crouchGuarding;
    if (guard === 'overhead') return !this.crouchGuarding;
    return true;
  }

  /** Starts a forward dash or a back dash from the ground. Returns whether it started. */
  dash(back: boolean): boolean {
    // A forward dash may also cancel an attack that lists DASH in its cancels.
    const cancel = !back && this.canCancelInto('DASH');
    if ((!this.combatState.canAct() && !cancel) || !this.isGrounded) return false;
    if (cancel) this.cancelAttack();
    this.dashBack = back;
    this.dashSign = (this.facingRight ? 1 : -1) * (back ? -1 : 1);
    this.hurtbox.rect = this.standingHurtbox;
    this.combatState.setState('DASHING');
    const retreat = this.registry.has('BACK_DASH') ? 'BACK_DASH' : 'WALK_BACKWARD';
    this.playAnimation(back ? retreat : 'DASH', true);
    return true;
  }

  private updateDash(): void {
    if (this.combatState.state !== 'DASHING') return;
    const cfg = this.dashBack ? GAME_CONFIG.DASH.BACK : GAME_CONFIG.DASH.FORWARD, t = this.combatState.stateTimer;
    if (t < cfg.ACTIVE_MS) this.velocityX = this.dashSign * cfg.SPEED;
    else if (t >= cfg.ACTIVE_MS + cfg.RECOVERY_MS) {
      this.combatState.setState('IDLE');
      this.playAnimation('IDLE');
    }
  }

  receiveHit(damage: number, hitstun: number, knockback: number, causesKnockdown: boolean, fromRight: boolean, sonic = false,
    blockstun = 0, blockPushback = 0, launch = false, guard: GuardHeight = 'mid'): 'hit' | 'blocked' | 'parried' | 'ignored' {
    if (!this.canReceiveHit) return 'ignored';
    const wasJuggled = this.combatState.state === 'JUGGLED';

    if (this.blocksAttack(fromRight, guard)) {
      // Just Guard / Parry: pressing block right on impact negates chip & blockstun and grants extra energy!
      if (this.combatState.state === 'BLOCKING' && this.parryWindowMs > 0 && damage > 0) {
        this.parryWindowMs = 0;
        if (this.scene.cache.audio.exists('hit-block')) this.scene.sound.play('hit-block', { volume: 0.72, detune: 700 });
        if (this.scene.cache.audio.exists('hit-special')) this.scene.sound.play('hit-special', { volume: 0.45, detune: 350 });
        this.onSound?.('hit-special');
        this.gainEnergy(GAME_CONFIG.PARRY.ENERGY_GAIN);
        this.velocityX = (fromRight ? -1 : 1) * (blockPushback * 0.35) / this.stats.weight;
        this.combatState.setState('IDLE');
        this.playAnimation('IDLE');
        return 'parried';
      }
      this.playImpactSound('hit-block');
      this.gainEnergy(8);
      // Chip damage
      this.currentHealth = Math.max(0, this.currentHealth - Math.floor(damage * 0.1));
      if (this.currentHealth === 0) { this.finishRound('DEFEAT'); return 'blocked'; }
      if (blockstun > 0) {
        // The guard holds for the blockstun and the defender slides away from the attacker.
        this.combatState.setState('BLOCKSTUN');
        this.hurtbox.rect = this.crouchGuarding ? this.crouchHurtbox : this.standingHurtbox;
        this.playGuardPose();
        this.stunDuration = blockstun * (1000 / 60);
        this.velocityX = (fromRight ? -1 : 1) * blockPushback / this.stats.weight;
      }
      return 'blocked';
    }

    this.crouchGuarding = false;
    if (this.world) return this.receivePlatformHit(damage, hitstun, fromRight);

    this.cancelAttack();
    this.clearSonicWaves();
    this.gainEnergy(damage + 2);
    this.hurtbox.rect = this.standingHurtbox;
    this.currentHealth = Math.max(0, this.currentHealth - damage);
    this.playImpactSound(damage >= 20 ? 'hit-special' : damage >= 10 ? 'hit-heavy' : 'hit-light');
    if (!causesKnockdown && this.currentHealth > 0) this.voice?.say('hurt');

    const kbDir = fromRight ? -1 : 1;
    knockback /= this.stats.weight;
    this.velocityX = kbDir * knockback;
    if (this.currentHealth <= 0) {
      this.combatState.setState('DEFEAT');
      this.playAnimation('DEFEAT', true);
      this.velocityX = kbDir * (knockback * 0.4);
      return 'hit';
    }

    if (launch || wasJuggled) {
      // Launched, or hit again in the air: up (a smaller pop each time) and still juggled.
      this.juggleHits = launch && !wasJuggled ? 0 : this.juggleHits + 1;
      this.isGrounded = false;
      this.velocityY = -(launch && !wasJuggled ? GAME_CONFIG.JUGGLE.LAUNCH_VELOCITY : GAME_CONFIG.JUGGLE.POP_VELOCITY);
      this.velocityX = kbDir * GAME_CONFIG.JUGGLE.CARRY_SPEED;
      this.combatState.setState('JUGGLED');
      this.playAnimation('HIT_REACTION', true);
    } else if (causesKnockdown) {
      this.knockdown();
    } else {
      this.combatState.setState(sonic ? 'STUNNED' : 'HIT');
      this.playAnimation(sonic ? 'STUN' : 'HIT_REACTION', true);

      this.stunDuration = hitstun * (1000 / 60);
    }
    return 'hit';
  }

  /**
   * A hit in «Caída Libre»: no health is lost; the damage adds to the percentage and the fighter
   * flies away, further the higher the percentage and the lighter the fighter (GAME_CONFIG.PLATFORM).
   */
  private receivePlatformHit(damage: number, hitstun: number, fromRight: boolean): 'hit' {
    const kb = GAME_CONFIG.PLATFORM.KNOCKBACK;
    this.ledgeHoldMs = 0;
    this.standingPlatform = null;
    this.cancelAttack();
    this.clearSonicWaves();
    this.hurtbox.rect = this.standingHurtbox;
    this.percent = Math.min(999, this.percent + damage);
    this.playImpactSound(damage >= 20 ? 'hit-special' : damage >= 10 ? 'hit-heavy' : 'hit-light');
    this.voice?.say('hurt');
    const speed = platformKnockback(this.percent, damage, this.stats.weight);
    this.velocityX = (fromRight ? -1 : 1) * speed;
    this.velocityY = -speed * kb.LIFT;
    this.isGrounded = false;
    this.combatState.setState('HIT');
    this.playAnimation('HIT_REACTION', true);
    this.stunDuration = hitstun * (1000 / 60) + speed * kb.HITSTUN_PER_SPEED;
    return 'hit';
  }

  /**
   * Rising recovery of «Caída Libre» (special button): a strong jump up and toward where the
   * fighter faces, once per trip to the air, with the double-jump drawing.
   */
  recover(): boolean {
    if (!this.world || this.recoveryUsed || this.inSuper) return false;
    if (!this.combatState.canAct() && this.combatState.state !== 'JUMPING') return false;
    const rec = GAME_CONFIG.PLATFORM.RECOVERY;
    this.recoveryUsed = true;
    this.jumpsUsed = GAME_CONFIG.MAX_JUMPS;
    this.isGrounded = false;
    this.velocityY = -rec.VELOCITY;
    this.velocityX = (this.facingRight ? 1 : -1) * rec.DRIFT;
    this.combatState.setState('JUMPING');
    this.playAnimation(this.registry.has('DOUBLE_JUMP') ? 'DOUBLE_JUMP' : this.jumpAnimation, true);
    return true;
  }

  /** ↓ on a one-way platform: fall through it. */
  dropThrough(): boolean {
    if (!this.world || !this.isGrounded || !this.combatState.canAct()) return false;
    if (!this.world.support(this.x, this.y)?.passThrough) return false;
    this.dropThroughMs = GAME_CONFIG.PLATFORM.DROP_THROUGH_MS;
    this.isGrounded = false;
    this.velocityY = 60;
    this.combatState.setState('JUMPING');
    this.playAnimation(this.jumpAnimation, true);
    return true;
  }

  /** Back on stage after losing a stock: no damage, hovering on a safe respawn platform, invulnerable. */
  respawn(x: number, y: number): void {
    this.percent = 0;
    this.energyValue = 0;
    this.boostMs = 0;
    this.ledgeHoldMs = 0;
    this.ledgeCooldownMs = 0;
    this.standingPlatform = null;
    this.resetForRound(x);
    this.y = this.world ? y - 105 : y;
    this.respawnPlatMs = this.world ? 1600 : 0;
    this.isGrounded = true;
    this.sprite.setPosition(this.x, this.y);
    this.invulnerableMs = GAME_CONFIG.PLATFORM.INVULNERABLE_MS;
    this.recoveryUsed = false;
  }

  /** Grants full Super charge in «Caída Libre» after breaking the flying Completo! */
  grantCompletoPower(): void {
    this.energyValue = 100;
  }

  /** Lowers damage percent in «Caída Libre» (Empanada de pino). */
  healPercent(amount = GAME_CONFIG.PLATFORM.ITEMS.EMPANADA_HEAL): number {
    const before = this.percent;
    this.percent = Math.max(0, this.percent - amount);
    return before - this.percent;
  }

  /** Temporary speed & damage buff in «Caída Libre» (Energética). */
  applyEnergyBoost(ms = GAME_CONFIG.PLATFORM.ITEMS.ENERGETICA_MS): void {
    this.boostMs = Math.max(this.boostMs, ms);
  }

  /** Climbs up onto the island (`hop = true`) or drops from a grabbed ledge (`hop = false`). */
  climbLedge(hop = true): boolean {
    if (!this.onLedge) return false;
    const cfg = GAME_CONFIG.PLATFORM.LEDGE_GRAB;
    this.ledgeHoldMs = 0;
    this.ledgeCooldownMs = cfg.COOLDOWN_MS;
    this.isGrounded = false;
    this.standingPlatform = null;
    if (hop) {
      this.velocityY = -cfg.HOP_VY;
      this.velocityX = -this.ledgeSide * cfg.HOP_VX;
      this.jumpsUsed = 1;
    } else {
      this.velocityY = 60;
      this.velocityX = this.ledgeSide * 40;
    }
    this.combatState.setState('JUMPING');
    this.playAnimation(this.jumpAnimation, true);
    return true;
  }

  gainEnergy(amount: number): void {
    // In «Caída Libre», Super charge comes only from breaking the flying Completo.
    if (this.world) return;
    if (!Number.isFinite(amount) || amount <= 0 || this.inSuper || this.currentHealth <= 0) return;
    this.energyValue = Math.min(100, this.energyValue + amount);
  }

  clearSonicWaves(): void {
    this.sonicWaves.forEach(wave => wave.destroy()); this.sonicWaves = [];
  }

  enterSuper(caster: boolean): void {
    this.cancelAttack(); this.clearSonicWaves(); this.stunArt.clear();
    this.velocityX = 0; this.velocityY = 0;
    this.hurtbox.rect = this.standingHurtbox;
    this.combatState.setState(caster ? 'SPECIAL' : 'SUPER_CAUGHT');
    this.playAnimation(caster ? 'SPECIAL_ATTACK' : 'STUN', true);
  }

  takeSuperDamage(damage: number): number {
    if (this.combatState.state !== 'SUPER_CAUGHT') return 0;
    if (this.world) {
      const added = Math.max(0, damage);
      this.percent = Math.min(999, this.percent + added);
      return added;
    }
    const lost = Math.min(this.currentHealth, Math.max(0, damage));
    this.currentHealth -= lost;
    return lost;
  }

  leaveSuper(caster: boolean, fromRight: boolean): void {
    if (!this.inSuper) return;
    this.sprite.setVisible(true);
    if (caster) {
      this.endAttack();
      if (this.world) this.invulnerableMs = Math.max(this.invulnerableMs, GAME_CONFIG.PLATFORM.COMPLETO.POST_SUPER_INVULN_MS);
      return;
    }
    if (this.world) {
      // Explosive platform launch at the end of a Completo Super!
      const cfg = GAME_CONFIG.PLATFORM.COMPLETO;
      const kb = GAME_CONFIG.PLATFORM.KNOCKBACK;
      const speed = platformKnockback(this.percent, cfg.SUPER_LAUNCH_DAMAGE, this.stats.weight) * cfg.SUPER_LAUNCH_MULT;
      this.velocityX = (fromRight ? -1 : 1) * speed;
      this.velocityY = -Math.max(460, speed * (kb.LIFT + 0.14));
      this.isGrounded = false;
      this.jumpsUsed = Math.max(this.jumpsUsed, 1);
      this.combatState.setState('HIT');
      this.playAnimation('HIT_REACTION', true);
      this.stunDuration = Math.min(1200, Math.max(380, speed * kb.HITSTUN_PER_SPEED));
      return;
    }
    if (this.currentHealth <= 0) { this.finishRound('DEFEAT'); return; }
    this.combatState.setState('STUNNED'); this.stunDuration = 900;
    this.playAnimation('STUN', true);
    this.velocityX = fromRight ? -180 : 180;
  }

  private knockdown(): void {
    this.combatState.setState('KNOCKED_DOWN');
    this.voice?.say('knockdown');
    this.playAnimation('KNOCKDOWN', true);
    const def = this.registry.get('KNOCKDOWN');
    this.knockdownDuration = (def?.available ? def.frames.length * 1000 / def.frameRate : 500) + 800;
  }

  /** Optional callback for mirroring non-hit sounds (e.g. sonic wave) to multiplayer guests. */
  onSound?: (key: string) => void;

  protected playImpactSound(key: string): void {
    if (this.scene.cache.audio.exists(key)) this.scene.sound.play(key, { volume: 0.65 });
    this.onSound?.(key);
  }

  private getUp(): void {
    if (this.currentHealth <= 0) {
      this.combatState.setState('DEFEAT');
      this.playAnimation('DEFEAT', true);
      return;
    }
    const canAnimate = this.registry.has('GET_UP');
    this.combatState.setState(canAnimate ? 'GETTING_UP' : 'IDLE');
    this.playAnimation(canAnimate ? 'GET_UP' : 'IDLE', true);
  }

  /** Restores health and position for the next round; energy carries over between rounds. */
  resetForRound(x: number): void {
    this.currentHealth = this.maxHealth;
    this.stunDuration = 0;
    this.knockdownDuration = 0;
    this.hasHitThisSwing = false;
    this.x = x;
    this.finishRound('IDLE');
  }

  finishRound(state: 'VICTORY' | 'DEFEAT' | 'IDLE'): void {
    this.cancelAttack();
    this.clearSonicWaves();
    this.stunArt.clear();
    this.crouchGuarding = false;
    this.ledgeHoldMs = 0;
    this.respawnPlatMs = 0;
    this.standingPlatform = null;
    this.velocityX = 0;
    this.velocityY = 0;
    this.y = GAME_CONFIG.FLOOR_Y;
    this.isGrounded = true;
    this.jumpsUsed = 0;
    this.hurtbox.rect = this.standingHurtbox;
    this.combatState.setState(state);
    this.playAnimation(state, true);
    this.sprite.setPosition(this.x, this.y);
  }

  // ── Physics ──────────────────────────────────────────────

  applyGravity(delta: number): void {
    if (this.onLedge) return;
    if (!this.isGrounded) {
      // Each air hit of a juggle makes the fall faster, so juggles stay short.
      const juggle = this.combatState.state === 'JUGGLED' ? 1 + this.juggleHits * GAME_CONFIG.JUGGLE.GRAVITY_STEP : 1;
      this.velocityY += GAME_CONFIG.GRAVITY * juggle * (delta / 1000);
    }
  }

  applyMovement(delta: number): void {
    const dt = delta / 1000;
    if (this.world) { this.applyPlatformMovement(delta); return; }
    this.x += this.velocityX * dt;
    this.y += this.velocityY * dt;

    // Floor collision
    if (this.y >= GAME_CONFIG.FLOOR_Y) {
      this.y = GAME_CONFIG.FLOOR_Y;
      this.velocityY = 0;
      this.land();
    }

    // Stage bounds
    const halfWidth = 40;
    const stageLeft  = halfWidth;
    const stageRight = GAME_CONFIG.STAGE_WIDTH - halfWidth;
    this.x = Phaser.Math.Clamp(this.x, stageLeft, stageRight);

    // Friction when grounded
    if (this.isGrounded) {
      this.velocityX *= Math.pow(0.7, delta / (1000 / 60));
      if (Math.abs(this.velocityX) < 1) this.velocityX = 0;
    }

    this.sprite.setPosition(this.x, this.y);
  }

  /**
   * «Caída Libre»: land on platforms from above (one-way ones can be passed from below or dropped
   * through), ride moving platforms, grab island ledges when falling past a rim, and apply air drag.
   */
  private applyPlatformMovement(delta: number): void {
    const world = this.world!, dt = delta / 1000, frames = delta / (1000 / 60);
    this.dropThroughMs = Math.max(0, this.dropThroughMs - delta);
    if (this.respawnPlatMs > 0) {
      this.respawnPlatMs = Math.max(0, this.respawnPlatMs - delta);
      const acted = Math.abs(this.velocityX) > 25 || !this.isGrounded
        || this.combatState.state === 'ATTACKING' || this.combatState.state === 'CROUCHING' || this.combatState.state === 'DASHING';
      if (!acted && this.respawnPlatMs > 0) {
        this.velocityX = 0;
        this.velocityY = 0;
        this.isGrounded = true;
        this.sprite.setPosition(this.x, this.y);
        return;
      }
      this.respawnPlatMs = 0;
      if (!world.support(this.x, this.y)) {
        this.isGrounded = false;
        this.standingPlatform = null;
      }
    }
    if (this.onLedge) {
      this.velocityX = 0;
      this.velocityY = 0;
      this.sprite.setPosition(this.x, this.y);
      return;
    }
    // Ride a moving platform smoothly while standing on it.
    if (this.isGrounded && this.standingPlatform && (this.standingPlatform.dx || this.standingPlatform.dy)) {
      this.x += this.standingPlatform.dx ?? 0;
      this.y = this.standingPlatform.top;
    }
    const prevY = this.y;
    this.x += this.velocityX * dt;
    this.y += this.velocityY * dt;
    if (this.isGrounded) {
      const sup = world.support(this.x, this.y);
      if (sup) {
        this.standingPlatform = sup;
        this.y = sup.top;
      } else {
        // Walked (or was pushed) off the edge: short ledge cooldown so stepping off never re-snaps immediately.
        this.standingPlatform = null;
        this.isGrounded = false;
        this.ledgeCooldownMs = Math.max(this.ledgeCooldownMs, 360);
        if (this.combatState.canAct()) { this.combatState.setState('JUMPING'); this.playAnimation(this.jumpAnimation, true); }
      }
    } else if (this.velocityY >= 0) {
      const platform = world.landing(this.x, prevY, this.y, this.dropThroughMs > 0);
      if (platform) {
        this.standingPlatform = platform;
        this.y = platform.top;
        this.velocityY = 0;
        this.land();
      } else if (
        this.velocityY > 40 && this.ledgeCooldownMs <= 0 && this.dropThroughMs <= 0
        && (this.combatState.canAct() || this.combatState.state === 'JUMPING')
      ) {
        const ledge = world.ledgeNear(this.x, this.y);
        if (ledge) {
          this.x = ledge.x;
          this.y = ledge.y;
          this.velocityX = 0;
          this.velocityY = 0;
          this.ledgeHoldMs = GAME_CONFIG.PLATFORM.LEDGE_GRAB.MAX_MS;
          this.ledgeSide = ledge.side;
          this.jumpsUsed = 0;
          this.recoveryUsed = false;
          this.facingRight = ledge.side < 0;
          this.sprite.setFlipX(!this.facingRight);
          this.combatState.setState('JUMPING');
          this.playAnimation(this.registry.has('CROUCH') ? 'CROUCH' : 'JUMP', true);
          if (this.scene.cache.audio.exists('menu-whoosh')) this.scene.sound.play('menu-whoosh', { volume: 0.35, detune: 480 });
        }
      }
    }
    if (this.isGrounded) {
      this.velocityX *= Math.pow(0.7, frames);
      if (Math.abs(this.velocityX) < 1) this.velocityX = 0;
    } else if (!this.onLedge) {
      this.velocityX *= Math.pow(GAME_CONFIG.PLATFORM.AIR_DRAG, frames);
    }
    this.sprite.setPosition(this.x, this.y);
  }

  /** Touching the ground after being in the air. */
  private land(): void {
    if (!this.isGrounded) this.recoveryUsed = false;
    if (!this.isGrounded && this.combatState.state === 'JUGGLED') {
      // A juggle always ends on the floor.
      this.isGrounded = true;
      this.jumpsUsed = 0;
      this.velocityX = 0;
      this.juggleHits = 0;
      this.knockdown();
    } else if (!this.isGrounded) {
      this.isGrounded = true;
      this.jumpsUsed = 0;
      if (this.combatState.state === 'JUMPING' || this.combatState.state === 'ATTACKING') {
        this.endAttack();
        if (this.registry.has('LANDING')) {
          this.combatState.setState('LANDING');
          this.playAnimation('LANDING', true);
        }
      }
    }
  }

  jump(): void {
    if (!this.combatState.canAct() || this.jumpsUsed >= GAME_CONFIG.MAX_JUMPS) return;
    this.velocityY = (this.isGrounded ? GAME_CONFIG.JUMP_VELOCITY : GAME_CONFIG.DOUBLE_JUMP_VELOCITY) * this.stats.jumpPower;
    this.jumpPeakY = this.y - this.velocityY * this.velocityY / (2 * GAME_CONFIG.GRAVITY);
    this.jumpsUsed++;
    this.isGrounded = false;
    this.combatState.setState('JUMPING');
    this.playAnimation(this.jumpAnimation, true);
  }

  // ── Facing ───────────────────────────────────────────────

  updateFacing(opponentX: number): void {
    if (this.combatState.isLocked()) return;
    const shouldFaceRight = opponentX > this.x;
    if (shouldFaceRight !== this.facingRight) {
      this.facingRight = shouldFaceRight;
      this.sprite.setFlipX(!this.facingRight);
    }
  }

  // ── Update ───────────────────────────────────────────────

  update(delta: number): void {
    if (this.inSuper) { this.updatePresentation(delta); return; }
    this.sonicWaves.forEach(wave => wave.update(delta));
    this.sonicWaves = this.sonicWaves.filter(wave => wave.active);
    this.combatState.tick(delta);
    if (['HIT', 'STUNNED', 'BLOCKSTUN'].includes(this.combatState.state) && this.combatState.stateTimer >= this.stunDuration) {
      this.crouchGuarding = false;
      this.hurtbox.rect = this.standingHurtbox;
      this.resumeNeutralPose();
    } else if (this.combatState.state === 'KNOCKED_DOWN' && this.combatState.stateTimer >= this.knockdownDuration) {
      this.getUp();
    }
    if (this.invulnerableMs > 0) {
      this.invulnerableMs = Math.max(0, this.invulnerableMs - delta);
      // Blinks while it cannot be hit.
      this.sprite.setAlpha(this.invulnerableMs > 0 && Math.floor(this.invulnerableMs / 90) % 2 === 0 ? 0.45 : 1);
    }
    if (this.boostMs > 0) this.boostMs = Math.max(0, this.boostMs - delta);
    if (this.parryWindowMs > 0) this.parryWindowMs = Math.max(0, this.parryWindowMs - delta);
    if (this.ledgeCooldownMs > 0) this.ledgeCooldownMs = Math.max(0, this.ledgeCooldownMs - delta);
    if (this.ledgeHoldMs > 0) {
      this.ledgeHoldMs = Math.max(0, this.ledgeHoldMs - delta);
      if (this.ledgeHoldMs === 0) this.climbLedge(false);
    }
    this.advanceAnimation(delta);
    this.applyGravity(delta);
    this.updateDash();
    this.updateGrab();
    this.updateAttackFrames(delta);
    this.applyMovement(delta);
    this.stunArt.clear();
    if (this.respawnPlatMs > 0) {
      const pulse = 0.72 + 0.25 * Math.sin(this.respawnPlatMs * 0.015);
      this.stunArt.fillStyle(0x00e5ff, 0.28 * pulse).fillRoundedRect(this.x - 58, this.y + 2, 116, 14, 6);
      this.stunArt.fillStyle(0xffb800, 0.92).fillRect(this.x - 48, this.y, 96, 5);
      this.stunArt.lineStyle(2, 0xfdfbf7, 0.9).strokeRect(this.x - 48, this.y, 96, 5);
    }
    if (this.onLedge) {
      const gx = this.x - this.ledgeSide * 14, gy = this.y - GAME_CONFIG.PLATFORM.LEDGE_GRAB.HANG_OFFSET_Y;
      this.stunArt.lineStyle(3, 0x7fd4ff, 0.9).strokeCircle(gx, gy, 13);
      this.stunArt.fillStyle(0xffd24d, 0.9).fillCircle(gx, gy, 5);
    }
    if (this.currentAttackDef?.name === 'SPECIAL_ATTACK' && !this.sonicReleased) {
      const charge = Math.min(1, this.combatState.stateTimer / 350);
      this.stunArt.lineStyle(3, 0xf5bd75, 0.8).strokeCircle(this.x, this.y - 140, 40 + charge * 55);
      this.stunArt.lineStyle(2, 0x9fe8e1, 0.8).strokeCircle(this.x, this.y - 140, 28 + charge * 42);
    }
    if (this.combatState.state === 'STUNNED') {
      for (let i = 0; i < 3; i++) {
        const angle = this.combatState.stateTimer * 0.006 + i * Math.PI * 2 / 3;
        this.stunArt.fillStyle(0xffe49a, 1);
        this.stunArt.fillCircle(this.x + Math.cos(angle) * 32, this.y - 265 + Math.sin(angle) * 9, 4);
      }
    }
    this.drawDebug();
  }

  updatePresentation(delta: number): void {
    // Sustain the open-mouth singing drawings instead of replaying wind-up and recovery.
    if (this.combatState.state === 'SPECIAL' && this.stats.special === 'sonic' && this.animDef?.impactStart !== undefined && this.animDef.impactEnd !== undefined) {
      this.animTimer += delta;
      const start = this.animDef.impactStart, count = this.animDef.impactEnd - start;
      this.animFrameIdx = start + Math.floor(this.animTimer / 85) % Math.max(1, count);
      this.animationFrame = this.animFrameIdx; this.updateSpriteFrame();
    } else this.advanceAnimation(delta);
    if (this.inSuper && this.animationComplete) this.playAnimation(this.combatState.getAnimationName(), true);
    this.drawDebug();
  }

  // ── Debug ────────────────────────────────────────────────

  private drawDebug(): void {
    this.debugGraphics?.clear();
    if (!GAME_CONFIG.DEBUG_MODE || !this.debugGraphics) return;

    // Draw hurtbox
    if (GAME_CONFIG.SHOW_HURTBOXES) {
      const hr = this.hurtbox.getWorldRect(this.x, this.y, this.facingRight);
      this.debugGraphics.lineStyle(2, 0x00ff00, 0.8);
      this.debugGraphics.strokeRect(hr.worldX, hr.worldY, hr.width, hr.height);
    }

    // Draw hitbox
    if (GAME_CONFIG.SHOW_HITBOXES && this.hitbox?.active) {
      const hb = this.hitbox.getWorldRect(this.x, this.y, this.facingRight);
      this.debugGraphics.lineStyle(2, 0xff0000, 0.9);
      this.debugGraphics.strokeRect(hb.worldX, hb.worldY, hb.width, hb.height);
    }

    // Draw anchor
    if (GAME_CONFIG.SHOW_ANCHOR) {
      this.debugGraphics.fillStyle(0xffff00, 1);
      this.debugGraphics.fillCircle(this.x, this.y, 4);
    }
  }

  getActiveAttackDef(): AttackDefinition | null {
    return this.currentAttackDef;
  }

  getDebugInfo(): Record<string, string> {
    return {
      'Animation': this.combatState.getAnimationName(),
      'Frame': `${this.animationFrame}/${(this.animDef?.frames.length ?? 0) - 1}`,
      'State': this.combatState.state,
      'Position': `${Math.round(this.x)}, ${Math.round(this.y)}`,
      'Facing': this.facingRight ? 'RIGHT' : 'LEFT',
      'Health': `${this.currentHealth}/${this.maxHealth}`,
      'Energy': `${this.energy}/100`,
      'Grounded': this.isGrounded ? 'YES' : 'NO',
    };
  }

  destroy(): void {
    this.sonicWaves.forEach(wave => wave.destroy());
    this.stunArt?.destroy();
    this.sprite?.destroy();
    this.debugGraphics?.destroy();
  }
}

/** Launch speed of a hit in «Caída Libre» (GAME_CONFIG.PLATFORM.KNOCKBACK). */
export function platformKnockback(percent: number, damage: number, weight: number): number {
  const kb = GAME_CONFIG.PLATFORM.KNOCKBACK;
  return (kb.BASE + kb.PER_PERCENT * percent) * (1 + kb.PER_DAMAGE * damage) / Math.max(0.3, weight);
}
