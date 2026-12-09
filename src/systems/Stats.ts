// ============================================================
// Stats — Results kept in the browser: wins, losses, best combo, arcade clears
// ============================================================

const STORAGE_KEY = 'fighter-stats';

export interface FighterRecord { wins: number; losses: number; draws: number; }

export interface PlayerStats {
  /** Matches against the CPU (free matches and arcade), from player 1's side. */
  vsCpu: FighterRecord;
  /** The same, split by the fighter player 1 used. */
  byFighter: Record<string, FighterRecord>;
  /** Two-player matches played, and how many each side won. */
  versus: { played: number; p1: number; p2: number };
  bestCombo: { hits: number; damage: number; fighter: string } | null;
  /** Arcade clears per fighter and the fewest continues used in a clear. */
  arcade: Record<string, { clears: number; fewestContinues: number }>;
  /** «Caída Libre» platform matches (local or network), from player 1's seat. */
  caidaLibre: { played: number; wins: number; kos: number; completos: number };
  /** Network matches (LAN or P2P), both classic and Caída Libre, from the host seat. */
  net: { played: number; wins: number };
  /** Classic-mode Refuerzo assist activity (calls, mutual clashes, defensive combo-bursts). */
  assists: { called: number; clashes: number; bursts: number };
  /** Best endless Survival streak recorded in ArcadeScene. */
  survivalBest?: { streak: number; fighter: string } | null;
}

export function emptyStats(): PlayerStats {
  return {
    vsCpu: { wins: 0, losses: 0, draws: 0 },
    byFighter: {},
    versus: { played: 0, p1: 0, p2: 0 },
    bestCombo: null,
    arcade: {},
    caidaLibre: { played: 0, wins: 0, kos: 0, completos: 0 },
    net: { played: 0, wins: 0 },
    assists: { called: 0, clashes: 0, bursts: 0 },
  };
}

export function loadStats(): PlayerStats {
  const base = emptyStats();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!saved || typeof saved !== 'object') return base;
    return {
      ...base,
      ...saved,
      vsCpu: { ...base.vsCpu, ...(saved.vsCpu ?? {}) },
      versus: { ...base.versus, ...(saved.versus ?? {}) },
      caidaLibre: { ...base.caidaLibre, ...(saved.caidaLibre ?? {}) },
      net: { ...base.net, ...(saved.net ?? {}) },
      assists: { ...base.assists, ...(saved.assists ?? {}) },
    };
  } catch { return base; }
}

function save(stats: PlayerStats): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(stats)); } catch { /* Stats are optional. */ }
}

export function resetStats(): void {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
}

/** A finished match. Practice matches are not recorded. */
export function recordMatch(mode: string, playerFighter: string, winner: 'player' | 'opponent' | 'draw'): void {
  if (mode === 'training') return;
  const stats = loadStats();
  if (mode === 'versus') {
    stats.versus.played++;
    if (winner === 'player') stats.versus.p1++; else if (winner === 'opponent') stats.versus.p2++;
  } else {
    const field = winner === 'player' ? 'wins' : winner === 'opponent' ? 'losses' : 'draws';
    stats.vsCpu[field]++;
    const record = stats.byFighter[playerFighter] ?? { wins: 0, losses: 0, draws: 0 };
    record[field]++;
    stats.byFighter[playerFighter] = record;
  }
  save(stats);
}

/** A combo landed by a human player; keeps the longest (then the most damaging). */
export function recordCombo(hits: number, damage: number, fighter: string): void {
  if (hits < 2) return;
  const stats = loadStats(), best = stats.bestCombo;
  if (!best || hits > best.hits || (hits === best.hits && damage > best.damage)) {
    stats.bestCombo = { hits, damage, fighter };
    save(stats);
  }
}

export function recordArcadeClear(fighter: string, continues: number): void {
  const stats = loadStats();
  const entry = stats.arcade[fighter] ?? { clears: 0, fewestContinues: continues };
  entry.clears++;
  entry.fewestContinues = Math.min(entry.fewestContinues, continues);
  stats.arcade[fighter] = entry;
  save(stats);
}

/** A finished «Caída Libre» match (excluding practice). Also ticks network totals when played online/LAN. */
export function recordCaidaMatch(won: boolean, kos: number, completos: number, isNet = false): void {
  const stats = loadStats();
  stats.caidaLibre.played++;
  if (won) stats.caidaLibre.wins++;
  stats.caidaLibre.kos += Math.max(0, Math.floor(kos));
  stats.caidaLibre.completos += Math.max(0, Math.floor(completos));
  if (isNet) {
    stats.net.played++;
    if (won) stats.net.wins++;
  }
  save(stats);
}

/** A finished network match in Classic mode. */
export function recordNetMatch(won: boolean): void {
  const stats = loadStats();
  stats.net.played++;
  if (won) stats.net.wins++;
  save(stats);
}

/** Saves the highest endless Survival win streak. */
export function recordSurvivalStreak(streak: number, fighter: string): void {
  if (streak < 1) return;
  const stats = loadStats();
  if (!stats.survivalBest || streak > stats.survivalBest.streak) {
    stats.survivalBest = { streak, fighter };
    save(stats);
  }
}

/** Records Classic Refuerzo milestones (calls, mutual clashes, or defensive combo-bursts). */
export function recordAssistEvent(kind: 'called' | 'clashes' | 'bursts'): void {
  const stats = loadStats();
  stats.assists[kind]++;
  save(stats);
}
