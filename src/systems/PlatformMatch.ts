// ============================================================
// PlatformMatch — Stocks of «Caída Libre»: blast zones, reappearing and the score (FUN-10)
// ============================================================

import type { Fighter } from '../characters/Fighter';
import { GAME_CONFIG } from '../config/gameConfig';
import { PlatformWorld } from './PlatformWorld';

/**
 * Counts stocks. A fighter past a blast zone loses one and, if any are left, reappears on the
 * island with no damage and a short invulnerability. `score()` turns stocks and damage into a
 * number the round system compares like health: 0 once a fighter has no stocks left (a K.O.),
 * and on a timeout more stocks win, then less damage.
 */
export class PlatformMatch {
  readonly stocks: [number, number];
  /** A fighter left the stage: side, and where it crossed the blast zone. */
  onStockLost?: (side: 0 | 1, x: number, y: number) => void;

  constructor(private readonly world: PlatformWorld, private readonly fighters: [Fighter, Fighter], stocks: number) {
    this.stocks = [stocks, stocks];
  }

  update(): void {
    this.fighters.forEach((fighter, i) => {
      const side = i as 0 | 1;
      if (this.stocks[side] <= 0 || !this.world.outOfBounds(fighter.x, fighter.y)) return;
      const { x, y } = fighter;
      this.stocks[side]--;
      if (this.stocks[side] > 0) {
        fighter.respawn(GAME_CONFIG.PLATFORM.STAGE.RESPAWN_X[side], this.world.main.top);
      } else {
        // Out of the match: stays off screen, hidden, while the result plays.
        fighter.velocityX = 0; fighter.velocityY = 0;
        fighter.sprite.setVisible(false);
      }
      this.onStockLost?.(side, x, y);
    });
  }

  score(side: 0 | 1): number {
    const left = this.stocks[side];
    return left > 0 ? left * 1000 + (999 - Math.min(999, this.fighters[side].percent)) : 0;
  }
}
