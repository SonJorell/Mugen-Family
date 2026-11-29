// ============================================================
// FighterVoice — One fighter's voice: one line at a time, variants taken in turn (AUD-02)
// ============================================================

import Phaser from 'phaser';
import { FIGHTER_VOICES, VoiceEvent, VoiceSet, voiceKey } from '../config/voices';

export class FighterVoice {
  private readonly turn = new Map<VoiceEvent, number>();
  private current?: Phaser.Sound.BaseSound;
  /** Keys played, newest last (tests read it). */
  readonly history: string[] = [];

  private constructor(
    private readonly scene: Phaser.Scene,
    private readonly characterId: string,
    private readonly lines: VoiceSet,
    private readonly onSay?: (key: string) => void,
  ) {}

  /** The voice of a fighter, or null when that fighter has no lines. */
  static for(scene: Phaser.Scene, characterId: string, onSay?: (key: string) => void): FighterVoice | null {
    const lines = FIGHTER_VOICES[characterId];
    return lines ? new FighterVoice(scene, characterId, lines, onSay) : null;
  }

  /**
   * Says the next variant for this event, cutting the line still playing, so one fighter never
   * talks over itself. Effects volume applies (GameAudio). Returns the key, or null if silent.
   */
  say(event: VoiceEvent): string | null {
    const list = this.lines[event];
    if (!list?.length) return null;
    const index = this.turn.get(event) ?? 0;
    this.turn.set(event, (index + 1) % list.length);
    const key = voiceKey(this.characterId, list[index].file);
    if (!this.scene.cache.audio.exists(key)) return null;
    this.stop();
    const sound = this.scene.sound.add(key, { volume: 0.9 });
    sound.once(Phaser.Sound.Events.COMPLETE, () => { sound.destroy(); if (this.current === sound) this.current = undefined; });
    sound.play();
    this.current = sound;
    this.history.push(key);
    this.onSay?.(key);
    return key;
  }

  stop(): void {
    if (this.current && !this.current.pendingRemove) { this.current.stop(); this.current.destroy(); }
    this.current = undefined;
  }
}
