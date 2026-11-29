// ============================================================
// RemoteInput — A guest's buttons, received over the network, as a fighter's input (NET-LAN)
// ============================================================

import type { InputState } from '../input/InputManager';
import type { Fighter } from '../characters/Fighter';

/** Buttons that fire once per press (like JustDown); the rest act while held. */
const PRESSES = ['jump', 'lightPunch', 'heavyPunch', 'lightKick', 'heavyKick', 'special', 'dash', 'taunt', 'pause'] as const;
const HELD = ['moveLeft', 'moveRight', 'crouch', 'block'] as const;

export const EMPTY_INPUT: InputState = {
  moveLeft: false, moveRight: false, jump: false, crouch: false, lightPunch: false, heavyPunch: false,
  lightKick: false, heavyKick: false, block: false, dash: false, special: false, taunt: false, pause: false,
};

/**
 * Stands in for an InputManager on the host. The guest sends its state every frame; presses that
 * arrive between two host frames are all kept (none is lost), held buttons follow the latest
 * message. When the guest leaves, a small bot can take over (`bot`).
 */
export class RemoteInput {
  private held: Partial<InputState> = {};
  private pressed = new Set<string>();
  /** Plays for a guest who left («Caída Libre» turns the seat into a CPU). */
  bot: ((delta: number) => Partial<InputState>) | null = null;

  push(state: Partial<InputState>): void {
    for (const key of HELD) this.held[key] = !!state[key];
    for (const key of PRESSES) if (state[key]) this.pressed.add(key);
  }

  getState(): InputState {
    if (this.bot) return { ...EMPTY_INPUT, ...this.bot(1000 / 60), pause: false };
    const state: InputState = { ...EMPTY_INPUT, ...this.held };
    for (const key of PRESSES) state[key] = this.pressed.has(key);
    this.pressed.clear();
    // A guest cannot pause the host's game.
    state.pause = false;
    return state;
  }

  destroy(): void { this.held = {}; this.pressed.clear(); }
}

/**
 * A simple player for a seat whose person left «Caída Libre»: back to the island when off it,
 * otherwise walk to the nearest rival and attack now and then.
 */
export function platformBot(fighter: Fighter, rivals: () => Fighter[]): (delta: number) => Partial<InputState> {
  let clock = 0, nextAttack = 0, wasJump = false;
  const attacks = ['lightPunch', 'heavyPunch', 'lightKick', 'heavyKick'] as const;
  return delta => {
    clock += delta;
    const world = fighter.world, state: Partial<InputState> = {};
    if (!world) return state;
    const main = world.main, center = (main.left + main.right) / 2;
    if (!world.overGround(fighter.x) || (!fighter.isGrounded && fighter.y > main.top + 40)) {
      if (fighter.x < center) state.moveRight = true; else state.moveLeft = true;
      if (!fighter.isGrounded && fighter.velocityY > 0) {
        const jump = fighter.jumpCount < 2;
        if (jump && !wasJump) state.jump = true;
        else if (!jump && !fighter.recoveryUsed) state.special = true;
      }
      wasJump = !!state.jump;
      return state;
    }
    wasJump = false;
    const others = rivals().filter(r => r !== fighter);
    if (!others.length) return state;
    const target = others.reduce((a, b) => Math.abs(b.x - fighter.x) < Math.abs(a.x - fighter.x) ? b : a);
    const gap = target.x - fighter.x;
    if (Math.abs(gap) > 120) {
      const edge = gap > 0 ? fighter.x > main.right - 80 : fighter.x < main.left + 80;
      if (!edge) { if (gap > 0) state.moveRight = true; else state.moveLeft = true; }
    } else if (clock >= nextAttack) {
      state[attacks[Math.floor(clock / 97) % attacks.length]] = true;
      nextAttack = clock + 450;
    }
    return state;
  };
}
