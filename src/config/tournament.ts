// ============================================================
// tournament.ts — Pure data & bracket logic for local 4 / 8 player Tournaments
// ============================================================

import { CpuDifficulty, GAME_CONFIG } from './gameConfig';
import { FIGHTER_ROSTER, FighterChoice, normalizeChoice, rosterEntry } from './roster';
import { PET_KINDS, PetKind } from '../combat/PetAssists';
import { JukeboxTrack } from '../systems/GameAudio';

export type BracketSize = 4 | 8;

export interface TournamentParticipant {
  seed: number;
  choice: FighterChoice;
  assist: PetKind;
  human: boolean;
}

export interface TournamentMatch {
  round: number;
  index: number;
  a: TournamentParticipant | null;
  b: TournamentParticipant | null;
  winner?: 'a' | 'b';
  stageIndex: number;
}

export interface TournamentState {
  size: BracketSize;
  difficulty: CpuDifficulty;
  musicTrack: JukeboxTrack;
  participants: TournamentParticipant[];
  rounds: TournamentMatch[][];
  activeMatch?: { round: number; index: number };
  champion?: TournamentParticipant;
}

/** Builds a varied default lineup for a 4- or 8-fighter tournament (Seed #1 is human, rest CPU). */
export function defaultParticipants(size: BracketSize): TournamentParticipant[] {
  const list: TournamentParticipant[] = [];
  for (let i = 0; i < size; i++) {
    const entry = FIGHTER_ROSTER[i % FIGHTER_ROSTER.length];
    const paletteId = i >= FIGHTER_ROSTER.length ? 'amethyst' : 'original';
    list.push({
      seed: i,
      choice: normalizeChoice({ characterId: entry.id, paletteId }),
      assist: PET_KINDS[i % PET_KINDS.length],
      human: i === 0,
    });
  }
  return list;
}

/** Shuffles participant order in place (Fisher-Yates) and reassigns seeds 0..n-1. */
export function shuffleParticipants(list: TournamentParticipant[]): TournamentParticipant[] {
  const copy = list.map(p => ({ ...p, choice: { ...p.choice } }));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  copy.forEach((p, idx) => { p.seed = idx; });
  return copy;
}

/** Creates a fresh single-elimination tournament bracket from the configured participants. */
export function createTournament(
  participants: TournamentParticipant[],
  difficulty: CpuDifficulty = GAME_CONFIG.DEFAULT_CPU_DIFFICULTY,
  musicTrack: JukeboxTrack = 'auto',
): TournamentState {
  const size: BracketSize = participants.length >= 8 ? 8 : 4;
  const trimmed = participants.slice(0, size).map((p, idx) => ({
    ...p,
    seed: idx,
    choice: normalizeChoice(p.choice),
  }));
  const stageCount = GAME_CONFIG.STAGES.length;
  const totalRounds = size === 8 ? 3 : 2;
  const rounds: TournamentMatch[][] = [];
  let stageCursor = 0;

  for (let r = 0; r < totalRounds; r++) {
    const count = size / (2 ** (r + 1));
    const matches: TournamentMatch[] = [];
    for (let m = 0; m < count; m++) {
      // Save iconic Morro/Catedral stages for the Final.
      const isFinal = r === totalRounds - 1;
      const stageIndex = isFinal ? 0 : (stageCursor++ % stageCount);
      matches.push({
        round: r,
        index: m,
        a: r === 0 ? trimmed[m * 2] : null,
        b: r === 0 ? trimmed[m * 2 + 1] : null,
        stageIndex,
      });
    }
    rounds.push(matches);
  }

  return { size, difficulty, musicTrack, participants: trimmed, rounds };
}

/** Returns the first ready-to-play match (both fighters known and no winner yet). */
export function nextPendingMatch(state: TournamentState): { round: number; index: number; match: TournamentMatch } | null {
  for (let r = 0; r < state.rounds.length; r++) {
    for (let i = 0; i < state.rounds[r].length; i++) {
      const match = state.rounds[r][i];
      if (match.a && match.b && !match.winner) return { round: r, index: i, match };
    }
  }
  return null;
}

/** Records a match winner and advances them into the next round (or crowns the Champion). */
export function recordTournamentWinner(
  state: TournamentState,
  round: number,
  index: number,
  side: 'a' | 'b',
): TournamentState {
  const match = state.rounds[round]?.[index];
  if (!match || !match.a || !match.b) return state;
  match.winner = side;
  const victor = side === 'a' ? match.a : match.b;
  const nextRound = state.rounds[round + 1];
  if (nextRound) {
    const target = nextRound[Math.floor(index / 2)];
    if (target) {
      if (index % 2 === 0) target.a = victor;
      else target.b = victor;
    }
  } else {
    state.champion = victor;
  }
  state.activeMatch = undefined;
  return state;
}

/** Quick stat-weighted simulation for CPU vs CPU bracket matchups. */
export function simulateCpuWinner(match: TournamentMatch): 'a' | 'b' {
  if (!match.a || !match.b) return 'a';
  const power = (p: TournamentParticipant) => {
    const s = rosterEntry(p.choice.characterId).stats;
    return s.maxHealth * 0.01 * s.damage * (0.65 + s.attackSpeed * 0.35);
  };
  const pa = power(match.a);
  const pb = power(match.b);
  const probA = Math.min(0.68, Math.max(0.32, pa / (pa + pb)));
  return Math.random() < probA ? 'a' : 'b';
}

export function roundTitle(size: BracketSize, round: number): string {
  if (size === 8) return ['CUARTOS', 'SEMIFINALES', 'GRAN FINAL'][round] ?? 'FINAL';
  return ['SEMIFINALES', 'GRAN FINAL'][round] ?? 'FINAL';
}

export function participantTag(p: TournamentParticipant): string {
  return `${rosterEntry(p.choice.characterId).name} (${p.human ? `J${p.seed + 1}` : 'CPU'})`;
}
