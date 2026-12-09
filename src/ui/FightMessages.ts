// ============================================================
// FightMessages — End-of-round announcements (K.O., time, victory, defeat, draw)
// ============================================================

import Phaser from 'phaser';
import { BANNER_STYLES, showBanner } from './EpicBanner';
import { announce } from '../systems/Announcer';
import { CLASSIC_VERDICT_MS } from './VictoryCinematic';

export class FightMessages {
  /** In a two-player match the verdict names J1 or J2 instead of victory or defeat. */
  constructor(private readonly scene: Phaser.Scene, private readonly versus = false) {}

  /** Let the K.O. or timer announcement finish before cutting to the winner. */
  showResult(winner: 'player' | 'opponent' | 'draw', reason: 'ko' | 'timeout', celebrate: () => void): void {
    this.showReason(reason);
    this.scene.time.delayedCall(CLASSIC_VERDICT_MS, () => {
      if (winner === 'draw') {
        announce(this.scene, 'draw');
        showBanner(this.scene, 'EMPATE', { ...BANNER_STYLES.draw, caption: 'Nadie cede terreno', hold: 2300 });
      } else {
        const won = winner === 'player';
        announce(this.scene, this.versus ? (won ? 'p1-wins' : 'p2-wins') : (won ? 'victory' : 'defeat'));
        celebrate();
      }
    });
  }

  /** A round that does not decide the match: reason, then who takes the round and the score. */
  showRoundResult(winner: 'player' | 'opponent' | 'draw', reason: 'ko' | 'timeout', wins: { player: number; opponent: number }): void {
    this.showReason(reason);
    const caption = `Marcador ${wins.player} – ${wins.opponent}`;
    this.scene.time.delayedCall(1250, () => {
      if (winner === 'draw') showBanner(this.scene, 'EMPATE', { ...BANNER_STYLES.draw, fontSize: 110, caption: 'Nadie suma el round', hold: 1500 });
      else if (this.versus) showBanner(this.scene, winner === 'player' ? 'ROUND J1' : 'ROUND J2', { ...BANNER_STYLES.victory, celebrate: false, fontSize: 110, caption, hold: 1500 });
      else if (winner === 'player') showBanner(this.scene, 'ROUND TUYO', { ...BANNER_STYLES.victory, celebrate: false, fontSize: 110, caption, hold: 1500 });
      else showBanner(this.scene, 'ROUND RIVAL', { ...BANNER_STYLES.defeat, mourn: false, fontSize: 110, caption, hold: 1500 });
    });
  }

  private showReason(reason: 'ko' | 'timeout'): void {
    announce(this.scene, reason === 'timeout' ? 'time' : 'ko');
    showBanner(this.scene, reason === 'timeout' ? 'TIEMPO' : 'K.O.', { ...(reason === 'timeout' ? BANNER_STYLES.time : BANNER_STYLES.ko), hold: 700 });
  }
}
