// ============================================================
// voices — Voice lines per fighter (AUD-02). Data only: which line plays on each event.
// ============================================================

import tilin from './voices/tilin.json';
import cesar from './voices/cesar.json';
import joako from './voices/joako.json';
import jorell from './voices/jorell.json';
import tata from './voices/tata.json';
import pai from './voices/pai.json';
import mai from './voices/mai.json';

/** Moments a fighter speaks. */
export type VoiceEvent = 'light' | 'heavy' | 'kick' | 'hurt' | 'knockdown' | 'taunt' | 'special' | 'super'
  | 'roundStart' | 'victory' | 'defeat';

export interface VoiceLine { file: string; text: string }
export type VoiceSet = Partial<Record<VoiceEvent, VoiceLine[]>>;

/**
 * Fighters with voice lines. Each file is public/assets/characters/<id>/voice/<file>.wav.
 * Tilin uses real Voicebox recordings (scripts/generate-tilin-voice.py); the remaining six
 * use synthesized placeholder voices (scripts/generate-fighter-voices.mjs) until real recordings replace them.
 */
export const FIGHTER_VOICES: Record<string, VoiceSet> = {
  tilin: tilin.events as VoiceSet,
  cesar: cesar.events as VoiceSet,
  joako: joako.events as VoiceSet,
  jorell: jorell.events as VoiceSet,
  tata: tata.events as VoiceSet,
  pai: pai.events as VoiceSet,
  mai: mai.events as VoiceSet,
};

/** Delay after the round call before a fighter's round line, so it does not talk over the announcer (ms). */
export const VOICE_ROUND_DELAY_MS = 1000;
/** Delay after the match ends before the winner's and loser's lines, after the announcer's verdict (ms). */
export const VOICE_RESULT_DELAY_MS = 2700;

export const voiceKey = (characterId: string, file: string) => `voice-${characterId}-${file}`;
export const voiceUrl = (characterId: string, file: string) => `/assets/characters/${characterId}/voice/${file}.wav`;

/** Which voice event an attack calls for, or null when it has its own moment (the special). */
export function attackVoiceEvent(attackName: string): VoiceEvent | null {
  if (attackName === 'SPECIAL_ATTACK') return null;
  if (/KICK|SWEEP/.test(attackName)) return 'kick';
  if (/HEAVY|LAUNCH|STOMP|THROW|COMMAND/.test(attackName)) return 'heavy';
  return 'light';
}
