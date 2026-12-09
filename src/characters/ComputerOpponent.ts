import { Fighter, FighterOptions } from './Fighter';
import { CpuDifficulty, CpuProfile, GAME_CONFIG } from '../config/gameConfig';
import { COMMAND_MOVES } from '../combat/AttackDefinition';
import type { ActiveHazardInfo, PickupKind } from '../combat/ArenaPickups';
import type { SonicWave } from '../combat/SonicWave';
import { makeRandom } from '../utils/Random';

export interface CpuArenaContext {
  hazards: ActiveHazardInfo[];
  pickup: { x: number; y: number; kind: PickupKind } | null;
}

const ATTACKS = ['LIGHT_PUNCH', 'LIGHT_KICK', 'HEAVY_PUNCH', 'HEAVY_KICK'] as const;

export interface CpuOptions {
  difficulty?: CpuDifficulty;
  /** Fixes the CPU's random choices (tests); omitted in normal play. */
  seed?: number;
}

/** A sparring partner whose reactions, guard and aggression follow its difficulty profile. */
export class ComputerOpponent extends Fighter {
  readonly difficulty: CpuDifficulty;
  private readonly profile: CpuProfile;
  private readonly random: () => number;
  private decisionTimer = 0;
  private attackCooldown = 600;
  private jumpCooldown = 1800;
  /** Each incoming attack, jump-in and recovery is judged once, so faster thinking adds no free rolls. */
  private judgedAttack = -1;
  private judgedJump = false;
  private judgedRecovery = false;
  private judgedCombo = -1;
  /** A throw on this CPU was already judged (break it or not). */
  private judgedGrab = false;
  /** Incoming projectile already judged once so faster ticks add no extra rolls. */
  private judgedWave: SonicWave | null = null;
  nearStageProp?: () => boolean;
  /** Optional Classic-mode hook to summon this CPU's chosen Refuerzo (returns true when invoked). */
  tryAssist?: () => boolean;
  /** True while an opposing player's Refuerzo is active (so the CPU may counter-clash it). */
  enemyAssistActive?: () => boolean;

  constructor(opts: FighterOptions, cpu: CpuOptions = {}) {
    super(opts);
    this.difficulty = cpu.difficulty ?? GAME_CONFIG.DEFAULT_CPU_DIFFICULTY;
    this.profile = GAME_CONFIG.CPU_DIFFICULTY[this.difficulty];
    this.random = makeRandom(cpu.seed);
  }

  private chance(p: number): boolean { return p > 0 && this.random() < p; }

  private pickAttack(): string {
    const weights = this.profile.attacks, total = weights.reduce((a, b) => a + b, 0);
    let roll = this.random() * total;
    for (let i = 0; i < ATTACKS.length; i++) { roll -= weights[i]; if (roll < 0) return ATTACKS[i]; }
    return ATTACKS[0];
  }

  private nextCooldown(): number {
    const [min, max] = this.profile.attackCooldownMs;
    return min + (max - min) * this.random();
  }

  think(delta: number, target: Fighter, itemTarget?: { x: number; y: number } | null, arena?: CpuArenaContext): void {
    this.decisionTimer -= delta;
    this.attackCooldown -= delta;
    this.jumpCooldown -= delta;
    if (this.onLedge) { this.climbLedge(true); return; }
    const targetAttack = target.getActiveAttackDef();
    if (target.isGrounded) this.judgedJump = false;
    const recovering = !!targetAttack && target.combatState.stateTimer * 60 / 1000 >= targetAttack.startup + targetAttack.active;
    if (!recovering) this.judgedRecovery = false;
    // Combo: a light hit that connected may be cancelled into a heavy one, once per swing.
    if (this.judgedCombo !== this.attackSerial && ['HIT', 'STUNNED'].includes(target.combatState.state)
      && this.canCancelInto('HEAVY_PUNCH')) {
      this.judgedCombo = this.attackSerial;
      if (this.chance(this.profile.comboChance)) { this.executeAttack('HEAVY_PUNCH'); return; }
    }
    // Held by a throw: break it or not, decided once.
    if (this.combatState.state === 'GRABBED') {
      if (!this.judgedGrab) { this.judgedGrab = true; if (this.chance(this.profile.techChance)) this.techThrow(); }
      return;
    }
    this.judgedGrab = false;
    // Heavy that connected → command special, half as often as light → heavy.
    if (this.judgedCombo !== this.attackSerial && ['HIT', 'STUNNED'].includes(target.combatState.state)
      && this.canCancelInto('COMMAND_SPECIAL') && !this.canCancelInto('HEAVY_PUNCH')) {
      this.judgedCombo = this.attackSerial;
      if (this.chance(this.profile.comboChance * 0.5)) { this.executeAttack('COMMAND_SPECIAL'); return; }
    }
    if (this.world && this.combatState.canAct() && this.keepOnStage(target)) return;
    if (this.world && arena && this.combatState.canAct() && this.evadeHazards(arena.hazards)) return;
    if (this.world && itemTarget && !this.superReady && this.combatState.canAct() && this.chaseCompleto(itemTarget)) return;
    if (this.world && arena?.pickup && this.combatState.canAct()
      && (Math.abs(target.x - this.x) > 155 || (arena.pickup.kind === 'empanada' && this.percent >= 55))
      && this.chasePickup(arena.pickup)) return;
    if (!this.combatState.canAct() || this.decisionTimer > 0) return;
    this.decisionTimer = this.profile.reactionMs;
    // Keep the original direction in the air so crossing over does not turn into orbiting.
    if (!this.isGrounded) {
      if (this.velocityY >= -80) this.jump();
      return;
    }
    this.updateFacing(target.x);
    const distance = Math.abs(target.x - this.x);
    const busy = ['KNOCKED_DOWN', 'GETTING_UP'].includes(target.combatState.state);

    // Punish: an attack already in recovery cannot be turned into a block in time.
    if (recovering && !this.judgedRecovery && distance < 150 && !busy) {
      this.judgedRecovery = true;
      if (this.chance(this.profile.punishChance)) { this.strike('LIGHT_PUNCH'); return; }
    }
    // Anti-air: a close jump-in meets a rising heavy punch.
    if (!target.isGrounded && !this.judgedJump && distance < 200) {
      this.judgedJump = true;
      if (this.chance(this.profile.antiAirChance)) { this.strike('HEAVY_PUNCH'); return; }
    }
    // Incoming projectile (Mai's frying pan, Joako's ball, Tilín's sonic wave, or ground quake).
    const incomingWave = target.sonicWaves.find(w => w.active
      && ((w.direction > 0 && w.x < this.x) || (w.direction < 0 && w.x > this.x))
      && Math.abs(w.x - this.x) < 265);
    if (!incomingWave) this.judgedWave = null;
    else if (this.judgedWave !== incomingWave) {
      this.judgedWave = incomingWave;
      if (incomingWave.style === 'quake') {
        if (this.jumpCooldown <= 0 && this.chance(this.profile.blockChance)) {
          this.jump();
          this.jumpCooldown = this.profile.jumpCooldownMs;
          return;
        }
      } else if (this.chance(this.profile.blockChance)) {
        if ((incomingWave.style === 'pan' || incomingWave.style === 'ball') && this.jumpCooldown <= 0 && this.chance(0.45)) {
          this.jump();
          this.jumpCooldown = this.profile.jumpCooldownMs;
          return;
        }
        this.velocityX = 0;
        this.crouchGuarding = false;
        this.hurtbox.rect = this.standingHurtbox;
        this.combatState.setState('BLOCKING');
        this.playGuardPose();
        return;
      }
    } else if (this.combatState.state === 'BLOCKING') return;

    // Guard against an attack that is still coming.
    if (targetAttack && !recovering && distance < 190) {
      if (this.judgedAttack !== target.attackSerial) {
        this.judgedAttack = target.attackSerial;
        if (this.chance(this.profile.blockChance)) {
          this.velocityX = 0;
          this.crouchGuarding = targetAttack.guard === 'low';
          this.hurtbox.rect = this.crouchGuarding ? this.crouchHurtbox : this.standingHurtbox;
          this.combatState.setState('BLOCKING');
          this.playGuardPose();
          return;
        }
        // Otherwise it may slip out with a back dash (invulnerable at the start).
        if (this.chance(this.profile.backdashChance) && this.dash(true)) return;
      } else if (this.combatState.state === 'BLOCKING') return;
    }
    // Counter-clash an incoming rival Refuerzo, or call our own Refuerzo at mid-range.
    if (this.tryAssist && !busy && !this.world) {
      if (this.enemyAssistActive?.() && this.chance(this.profile.blockChance * 0.85)) {
        if (this.tryAssist()) return;
      } else if (this.attackCooldown <= 0 && distance >= 165 && distance <= 560 && this.chance(this.profile.commandChance * 0.4)) {
        if (this.tryAssist()) {
          this.attackCooldown = this.nextCooldown();
          return;
        }
      }
    }

    // Command special when the rival stands in its range.
    if (this.attackCooldown <= 0 && !busy && distance < 620 && this.nearStageProp?.()) {
      this.strike('THROW');
      return;
    }
    const [near, far] = COMMAND_MOVES[this.stats.commandMove].cpuRange ?? [0, 0];
    if (this.attackCooldown <= 0 && !busy && distance >= near && distance <= far && this.chance(this.profile.commandChance)) {
      this.strike('COMMAND_SPECIAL');
      return;
    }
    if (this.jumpCooldown <= 0 && distance > 60 && distance < 230) {
      this.velocityX = (this.facingRight ? 1 : -1) * this.walkSpeed;
      this.jump();
      this.jumpCooldown = this.profile.jumpCooldownMs;
      return;
    }
    // Throw a rival standing close, above all one that keeps guarding.
    if (this.attackCooldown <= 0 && !busy && distance < 115 && target.isGrounded
      && this.chance(target.combatState.state === 'BLOCKING' ? this.profile.throwChance * 2 : this.profile.throwChance)) {
      this.strike('THROW');
      return;
    }
    // A sweep from up close now and then.
    if (this.attackCooldown <= 0 && !busy && distance < 140 && this.chance(this.profile.sweepChance)) {
      this.strike('SWEEP');
      return;
    }
    // Close the gap quickly from far away.
    if (distance > 320 && this.chance(this.profile.dashChance) && this.dash(false)) return;
    if (distance > 125) {
      this.combatState.setState('WALKING_FORWARD');
      this.playAnimation('WALK_FORWARD');
    } else if (this.attackCooldown <= 0 && !busy) {
      this.strike(this.superReady ? 'SPECIAL_ATTACK' : this.pickAttack());
      return;
    } else {
      this.combatState.setState('IDLE');
      this.playAnimation('IDLE');
    }
    this.velocityX = 0;
  }

  /**
   * «Caída Libre»: off the island, head back (double jump, then the rising recovery when falling);
   * on it, never walk off an edge chasing the rival. Returns true when it took over this frame.
   */
  private keepOnStage(target: Fighter): boolean {
    const world = this.world!, main = world.main, margin = 70;
    // Over the void (no island under it): head back to the main island.
    if (!world.overGround(this.x) || (!this.isGrounded && this.y > main.top + 40)) {
      const toward = this.x < (main.left + main.right) / 2 ? 1 : -1;
      if (this.facingRight !== (toward > 0)) { this.facingRight = toward > 0; this.sprite.setFlipX(!this.facingRight); }
      this.velocityX = toward * Math.max(this.walkSpeed, GAME_CONFIG.PLATFORM.RECOVERY.DRIFT);
      if (!this.isGrounded && this.velocityY > 0) {
        if (this.jumpCount < GAME_CONFIG.MAX_JUMPS) this.jump();
        else if (!this.recoveryUsed) this.recover();
      }
      return true;
    }
    // At the edge of an island, do not follow the rival into the void.
    const ground = this.isGrounded ? world.support(this.x, this.y) : null;
    if (ground && !ground.passThrough && this.combatState.state === 'WALKING_FORWARD') {
      const ahead = this.facingRight ? 1 : -1;
      const nearEdge = ahead > 0 ? this.x > ground.right - margin : this.x < ground.left + margin;
      const targetBeyond = ahead > 0 ? target.x > ground.right : target.x < ground.left;
      if (nearEdge && targetBeyond) {
        this.combatState.setState('IDLE');
        this.playAnimation('IDLE');
        this.velocityX = 0;
      }
    }
    return false;
  }

  /**
   * «Caída Libre»: actively pursues and strikes the flying Completo when it passes over safe ground.
   * Returns true while taking control of movement/attacks toward the item.
   */
  private chaseCompleto(item: { x: number; y: number }): boolean {
    const world = this.world!;
    if (!world.overGround(item.x)) return false;
    const dx = item.x - this.x;
    const absDx = Math.abs(dx);
    if (absDx > 560) return false;
    const dy = item.y - (this.y - 115);

    this.updateFacing(item.x);
    // In range to strike El Completo!
    if (absDx < 120 && Math.abs(dy) < 110 && this.attackCooldown <= 0) {
      this.strike(this.isGrounded ? 'HEAVY_PUNCH' : 'LIGHT_PUNCH');
      return true;
    }
    if (!this.isGrounded) {
      this.velocityX = Math.sign(dx) * this.walkSpeed;
      if (dy < -40 && this.velocityY > -40 && this.jumpCount < GAME_CONFIG.MAX_JUMPS) this.jump();
      return true;
    }
    // Check we won't walk off our current island chasing El Completo.
    const ground = world.support(this.x, this.y);
    const margin = 75;
    if (ground && !ground.passThrough) {
      const ahead = dx >= 0 ? 1 : -1;
      const nearEdge = ahead > 0 ? this.x > ground.right - margin : this.x < ground.left + margin;
      if (nearEdge && ((ahead > 0 && item.x > ground.right) || (ahead < 0 && item.x < ground.left))) {
        return false;
      }
    }
    if (dy < -85 && absDx < 220 && this.jumpCooldown <= 0) {
      this.velocityX = Math.sign(dx) * this.walkSpeed;
      this.jump();
      this.jumpCooldown = 650;
      return true;
    }
    if (absDx > 65) {
      this.combatState.setState('WALKING_FORWARD');
      this.playAnimation('WALK_FORWARD');
    } else {
      this.combatState.setState('IDLE');
      this.playAnimation('IDLE');
      this.velocityX = 0;
    }
    return true;
  }

  /**
   * «Caída Libre»: steps out of an armed Olla de porotos steam circle and hops over an incoming Trompo chúcaro.
   */
  private evadeHazards(hazards: ActiveHazardInfo[]): boolean {
    if (!hazards.length || this.difficulty === 'easy') return false;
    const world = this.world!;
    for (const h of hazards) {
      if (h.kind === 'olla') {
        const dist = Math.hypot(this.x - h.x, (this.y - 95) - h.y);
        if (dist <= h.radius + 26) {
          let escapeDir = this.x >= h.x ? 1 : -1;
          const ground = this.isGrounded ? world.support(this.x, this.y) : null;
          let roomAhead = 999;
          if (ground && !ground.passThrough) {
            if (escapeDir > 0 && this.x > ground.right - 90) escapeDir = -1;
            else if (escapeDir < 0 && this.x < ground.left + 90) escapeDir = 1;
            roomAhead = escapeDir > 0 ? ground.right - this.x : this.x - ground.left;
          }
          if (this.facingRight !== (escapeDir > 0)) {
            this.facingRight = escapeDir > 0;
            this.sprite.setFlipX(!this.facingRight);
          }
          if (this.isGrounded && roomAhead > 210 && this.dash(false)) return true;
          this.combatState.setState('WALKING_FORWARD');
          this.playAnimation('WALK_FORWARD');
          this.velocityX = escapeDir * this.walkSpeed;
          return true;
        }
      } else if (h.kind === 'trompo') {
        const headingToward = (h.returning ? -h.dir : h.dir) * (this.x - h.x) > 0;
        if (headingToward && Math.abs(this.x - h.x) < 145 && Math.abs((this.y - 85) - h.y) < 84) {
          if (this.isGrounded && this.jumpCooldown <= 0) {
            this.jump();
            this.jumpCooldown = 520;
            return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * «Caída Libre»: walks or hops onto safe platforms to grab beneficial Feria pickups (Empanada, pets, Merkén, Monster).
   */
  private chasePickup(pickup: { x: number; y: number; kind: PickupKind }): boolean {
    if (this.difficulty === 'easy') return false;
    const world = this.world!;
    if (!world.overGround(pickup.x)) return false;
    const dx = pickup.x - this.x;
    const absDx = Math.abs(dx);
    const dy = pickup.y - (this.y - 95);
    if (!this.isGrounded) {
      this.velocityX = Math.sign(dx) * this.walkSpeed;
      return true;
    }
    const ground = world.support(this.x, this.y);
    if (ground && !ground.passThrough) {
      const ahead = dx >= 0 ? 1 : -1;
      const nearEdge = ahead > 0 ? this.x > ground.right - 75 : this.x < ground.left + 75;
      if (nearEdge && ((ahead > 0 && pickup.x > ground.right) || (ahead < 0 && pickup.x < ground.left))) {
        return false;
      }
    }
    this.updateFacing(pickup.x);
    if (dy < -75 && absDx < 200 && this.jumpCooldown <= 0) {
      this.velocityX = Math.sign(dx) * this.walkSpeed;
      this.jump();
      this.jumpCooldown = 650;
      return true;
    }
    if (absDx > 24) {
      this.combatState.setState('WALKING_FORWARD');
      this.playAnimation('WALK_FORWARD');
      return true;
    }
    return false;
  }

  private strike(attack: string): void {
    this.combatState.setState('IDLE');
    this.velocityX = 0;
    this.executeAttack(attack);
    this.attackCooldown = this.nextCooldown();
  }

  override update(delta: number): void {
    if (this.combatState.state === 'WALKING_FORWARD') {
      this.velocityX = (this.facingRight ? 1 : -1) * this.walkSpeed * 0.8;
    }
    super.update(delta);
  }
}
