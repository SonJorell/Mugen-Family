// ============================================================
// PlatformMatch — Stocks of «Caída Libre»: blast zones, reappearing and the score (FUN-10)
// ============================================================

import type { Fighter } from '../characters/Fighter';
import { PlatformWorld } from './PlatformWorld';

/**
 * Counts stocks. A fighter past a blast zone loses one and, if any are left, reappears on the
 * island with no damage and a short invulnerability. `score()` turns stocks and damage into a
 * number the round system compares like health: 0 once a fighter has no stocks left (a K.O.),
 * and on a timeout more stocks win, then less damage.
 */
export class PlatformMatch {
  readonly stocks: number[];
  /** A fighter left the stage: its slot, and where it crossed the blast zone. */
  onStockLost?: (slot: number, x: number, y: number) => void;

  constructor(private readonly world: PlatformWorld, private readonly fighters: Fighter[], stocks: number) {
    this.stocks = fighters.map(() => stocks);
  }

  /** Slots still in the match. */
  get alive(): number[] { return this.stocks.flatMap((left, slot) => left > 0 ? [slot] : []); }

  update(): void {
    this.fighters.forEach((fighter, side) => {
      if (this.stocks[side] <= 0 || !this.world.outOfBounds(fighter.x, fighter.y)) return;
      const { x, y } = fighter;
      this.stocks[side]--;
      if (this.stocks[side] > 0) {
        const home = this.world.respawn[side % this.world.respawn.length];
        fighter.respawn(home, this.world.groundAt(home));
      } else {
        // Out of the match: stays off screen, hidden, while the result plays.
        fighter.velocityX = 0; fighter.velocityY = 0;
        fighter.sprite.setVisible(false);
      }
      this.onStockLost?.(side, x, y);
    });
  }

  /**
   * Ranking of a slot for a timeout: more stocks first, then less damage. 0 once out of stocks.
   */
  score(side: number): number {
    const left = this.stocks[side];
    return left > 0 ? left * 1000 + (999 - Math.min(999, this.fighters[side].percent)) : 0;
  }
}
