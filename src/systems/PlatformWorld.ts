// ============================================================
// PlatformWorld — Ledges, one-way platforms and blast zones of «Caída Libre» (FUN-10)
// ============================================================

import { GAME_CONFIG } from '../config/gameConfig';

export interface Platform {
  left: number;
  right: number;
  top: number;
  /** One-way: land on it from above, jump through it from below, drop with ↓. */
  passThrough: boolean;
}

export type PlatformMap = typeof GAME_CONFIG.PLATFORM.MAPS[number];

/** A map by index, wrapping around (a stale saved index never breaks the match). */
export function platformMap(index: number): PlatformMap {
  const maps = GAME_CONFIG.PLATFORM.MAPS;
  return maps[((Math.round(index) % maps.length) + maps.length) % maps.length];
}

/**
 * The stage of a platform fight: a main island with open edges, floating one-way platforms and
 * the blast zones beyond which a fighter loses a stock. Pure geometry: fighters ask it where the
 * ground is; it draws nothing.
 */
export class PlatformWorld {
  readonly platforms: readonly Platform[];
  readonly main: Platform;
  readonly blast: PlatformMap['blast'];
  readonly respawn: readonly number[];

  constructor(readonly map: PlatformMap = GAME_CONFIG.PLATFORM.MAPS[0]) {
    this.main = { ...map.main, passThrough: false };
    this.blast = map.blast;
    this.respawn = map.respawn;
    this.platforms = [this.main, ...map.solid.map(p => ({ ...p, passThrough: false })), ...map.floating.map(p => ({ ...p, passThrough: true }))];
  }

  /** The solid ground right under a reappearing mark (the main island or a side island). */
  groundAt(x: number): number {
    const solid = this.platforms.filter(p => !p.passThrough && x >= p.left && x <= p.right);
    return solid.length ? Math.min(...solid.map(p => p.top)) : this.main.top;
  }

  /** True while a body stands over solid ground (an island). */
  overGround(x: number): boolean {
    return this.platforms.some(p => !p.passThrough && x >= p.left && x <= p.right);
  }

  /** Width of a fighter's feet: standing past the edge by more than this, it falls. */
  static readonly FOOT = 18;

  private over(p: Platform, x: number): boolean {
    return x >= p.left - PlatformWorld.FOOT && x <= p.right + PlatformWorld.FOOT;
  }

  /**
   * The platform a falling body lands on while moving from prevY to y, if any. One-way platforms
   * are skipped while `ignorePassThrough` (dropping through with ↓).
   */
  landing(x: number, prevY: number, y: number, ignorePassThrough: boolean): Platform | null {
    let best: Platform | null = null;
    for (const p of this.platforms) {
      if (ignorePassThrough && p.passThrough) continue;
      if (!this.over(p, x) || prevY > p.top + 0.5 || y < p.top) continue;
      if (!best || p.top < best.top) best = p;
    }
    return best;
  }

  /** The platform a grounded body at (x, y) stands on, or null when it walked off the edge. */
  support(x: number, y: number): Platform | null {
    return this.platforms.find(p => Math.abs(p.top - y) < 1 && this.over(p, x)) ?? null;
  }

  /** True once a body is past a blast zone: it loses a stock. */
  outOfBounds(x: number, y: number): boolean {
    const b = this.blast;
    return x < b.left || x > b.right || y > b.bottom || y < b.top;
  }

  /** True while a body is above the main island (between its edges). */
  overMain(x: number): boolean { return x >= this.main.left && x <= this.main.right; }
}
