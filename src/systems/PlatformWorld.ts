// ============================================================
// PlatformWorld — Ledges, one-way platforms and blast zones of «Caída Libre» (FUN-10)
// ============================================================

import { GAME_CONFIG } from '../config/gameConfig';

export interface MovingPlatformDef {
  width: number;
  x0: number;
  y0: number;
  ampX: number;
  ampY: number;
  speed: number;
  phase?: number;
}

export interface Platform {
  left: number;
  right: number;
  top: number;
  /** One-way: land on it from above, jump through it from below, drop with ↓. */
  passThrough: boolean;
  /** Present on moving platforms (gliding piers, skyline elevators). */
  moving?: MovingPlatformDef;
  /** Per-frame displacement so riders standing on a moving platform travel with it. */
  dx?: number;
  dy?: number;
}

export type PlatformMap = typeof GAME_CONFIG.PLATFORM.MAPS[number] & {
  moving?: readonly MovingPlatformDef[];
};

/** A map by index, wrapping around (a stale saved index never breaks the match). */
export function platformMap(index: number): PlatformMap {
  const maps = GAME_CONFIG.PLATFORM.MAPS;
  return maps[((Math.round(index) % maps.length) + maps.length) % maps.length];
}

/**
 * The stage of a platform fight: a main island with open edges, floating one-way platforms,
 * optional moving platforms and the blast zones beyond which a fighter loses a stock.
 * Pure geometry: fighters ask it where the ground is; it draws nothing.
 */
export class PlatformWorld {
  readonly platforms: readonly Platform[];
  readonly moving: readonly Platform[];
  readonly main: Platform;
  readonly blast: PlatformMap['blast'];
  readonly respawn: readonly number[];
  /** Elapsed simulation time in seconds (drives moving platforms deterministically). */
  time = 0;

  constructor(readonly map: PlatformMap = GAME_CONFIG.PLATFORM.MAPS[0]) {
    this.main = { ...map.main, passThrough: false };
    this.blast = map.blast;
    this.respawn = map.respawn;
    this.moving = (map.moving ?? []).map(def => {
      const s = Math.sin(def.phase ?? 0);
      const cx = def.x0 + s * def.ampX;
      const cy = def.y0 + s * def.ampY;
      return { left: cx - def.width / 2, right: cx + def.width / 2, top: cy, passThrough: true, moving: def, dx: 0, dy: 0 };
    });
    this.platforms = [
      this.main,
      ...map.solid.map(p => ({ ...p, passThrough: false })),
      ...map.floating.map(p => ({ ...p, passThrough: true })),
      ...this.moving,
    ];
  }

  /** Steps moving platforms forward by `delta` ms and records each platform's per-frame shift. */
  update(delta: number): void {
    if (!this.moving.length) return;
    this.time += delta / 1000;
    this.syncMoving();
  }

  /** Syncs moving platforms to an explicit timestamp (used on multiplayer guests). */
  setTime(seconds: number): void {
    this.time = seconds;
    this.syncMoving();
  }

  private syncMoving(): void {
    for (const p of this.moving) {
      const def = p.moving!;
      const prevLeft = p.left, prevTop = p.top;
      const wave = Math.sin(this.time * def.speed + (def.phase ?? 0));
      const cx = def.x0 + wave * def.ampX;
      const cy = def.y0 + wave * def.ampY;
      p.left = cx - def.width / 2;
      p.right = cx + def.width / 2;
      p.top = cy;
      p.dx = p.left - prevLeft;
      p.dy = p.top - prevTop;
    }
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
      const prevTop = p.top - (p.dy ?? 0);
      if (!this.over(p, x) || prevY > Math.max(p.top, prevTop) + 2 || y < p.top) continue;
      if (!best || p.top < best.top) best = p;
    }
    return best;
  }

  /** The platform a grounded body at (x, y) stands on, or null when it walked off the edge. */
  support(x: number, y: number): Platform | null {
    return this.platforms.find(p => Math.abs(p.top - y) < 3.5 && this.over(p, x)) ?? null;
  }

  /**
   * Solid island lip reachable by a falling fighter near `(x, y)` for a ledge grab.
   * Returns the hanging anchor point and side (`-1` = left rim of island, `1` = right rim).
   */
  ledgeNear(x: number, y: number): { x: number; y: number; side: -1 | 1 } | null {
    const cfg = GAME_CONFIG.PLATFORM.LEDGE_GRAB;
    for (const p of this.platforms) {
      if (p.passThrough) continue;
      if (y < p.top - cfg.RANGE_Y_UP || y > p.top + cfg.RANGE_Y_DOWN) continue;
      if (Math.abs(x - p.left) <= cfg.RANGE_X && x <= p.left + 12) {
        return { x: p.left - 12, y: p.top + cfg.HANG_OFFSET_Y, side: -1 };
      }
      if (Math.abs(x - p.right) <= cfg.RANGE_X && x >= p.right - 12) {
        return { x: p.right + 12, y: p.top + cfg.HANG_OFFSET_Y, side: 1 };
      }
    }
    return null;
  }

  /** True once a body is past a blast zone: it loses a stock. */
  outOfBounds(x: number, y: number): boolean {
    const b = this.blast;
    return x < b.left || x > b.right || y > b.bottom || y < b.top;
  }

  /** True while a body is above the main island (between its edges). */
  overMain(x: number): boolean { return x >= this.main.left && x <= this.main.right; }
}
