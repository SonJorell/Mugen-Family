import { Fighter, FighterOptions } from './Fighter';
import { CpuDifficulty, CpuProfile, GAME_CONFIG } from '../config/gameConfig';
import { COMMAND_MOVES } from '../combat/AttackDefinition';
import { makeRandom } from '../utils/Random';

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
  nearStageProp?: () => boolean;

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

  think(delta: number, target: Fighter, itemTarget?: { x: number; y: number } | null): void {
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
    if (this.world && itemTarget && !this.superReady && this.combatState.canAct() && this.chaseCompleto(itemTarget)) return;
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
