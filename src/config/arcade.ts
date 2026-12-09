// ============================================================
// Arcade — Ladder of rivals, run state and credits (data only)
// ============================================================

import { CPU_DIFFICULTIES, CpuDifficulty, GAME_CONFIG } from './gameConfig';
import { FIGHTER_PALETTES, FIGHTER_ROSTER, FighterChoice, normalizeChoice } from './roster';

/** One fight of the ladder. */
export interface ArcadeStep {
  opponent: FighterChoice;
  difficulty: CpuDifficulty;
  stageIndex: number;
  /** The last fight is announced as the final boss. */
  boss: boolean;
}

/** What survives between fights: who plays, which fight is next and how often they continued. */
export interface ArcadeRun {
  player: FighterChoice;
  step: number;
  continues: number;
  /** Endless survival streak mode (1-loss elimination, rising difficulty). */
  survival?: boolean;
}

/** Preloaded texture key for the illustrated Arica tournament map. */
export const ARICA_MAP_KEY = 'menu_arica_arcade_map';

/**
 * Signature Arica landmark stage index for each fighter on the Arcade tournament map.
 * Every fighter defends their own spot in Arica; the final boss always crowns El Morro (stage 0).
 */
export const FIGHTER_HOME_STAGE: Record<string, number> = {
  tilin: 2,   // Catedral San Marcos
  cesar: 1,   // Playa Chinchorro
  joako: 6,   // Muelle de pescadores
  jorell: 7,  // Estación Arica–La Paz
  tata: 8,    // Desembocadura del San José
  pai: 3,     // Arena Urbana Nocturna
  mai: 4,     // Templo Antiguo
};

/**
 * Calibrated normalized map coordinates (0–1 within the Arica illustration) and concise labels
 * for each stage node so the route pins align accurately with the real landmarks of Arica.
 */
export interface AricaMapNode {
  nx: number;
  ny: number;
  label: string;
}

export const ARICA_MAP_NODES: Record<number, AricaMapNode> = {
  0: { nx: 0.69, ny: 0.25, label: 'El Morro de Arica' },
  1: { nx: 0.17, ny: 0.48, label: 'Playa Chinchorro' },
  2: { nx: 0.55, ny: 0.45, label: 'Catedral San Marcos' },
  3: { nx: 0.54, ny: 0.74, label: 'Arena Urbana' },
  4: { nx: 0.825, ny: 0.57, label: 'Templo Antiguo' },
  5: { nx: 0.64, ny: 0.58, label: 'Azotea de Rascacielos' },
  6: { nx: 0.28, ny: 0.66, label: 'Muelle de Pescadores' },
  7: { nx: 0.36, ny: 0.34, label: 'Estación Arica–La Paz' },
  8: { nx: 0.20, ny: 0.26, label: 'Desembocadura San José' },
};

export function stageMapNode(stageIndex: number): AricaMapNode {
  const safe = stageIndex % GAME_CONFIG.STAGES.length;
  return ARICA_MAP_NODES[safe] ?? ARICA_MAP_NODES[0];
}

/**
 * Every other fighter of the roster first, then the mirror match, then a final rematch against the
 * first rival on the hardest level. Each rival defends their signature location in Arica and the
 * final boss awaits atop El Morro de Arica.
 */
export function buildLadder(player: FighterChoice): ArcadeStep[] {
  const others = FIGHTER_ROSTER.filter(f => f.id !== player.characterId).map(f => f.id);
  const ids = [...others, player.characterId];
  ids.push(others[0] ?? player.characterId);
  const length = Math.max(GAME_CONFIG.ARCADE.MIN_FIGHTS, ids.length);
  while (ids.length < length) ids.push(ids[ids.length % Math.max(1, ids.length)]);
  // Rivals never wear the player's colour; the boss wears the last palette.
  const palettes = FIGHTER_PALETTES.map(p => p.id).filter(id => id !== player.paletteId);
  return ids.map((id, i) => {
    const boss = i === ids.length - 1;
    const level = ids.length === 1 ? CPU_DIFFICULTIES.length - 1 : Math.round(i * (CPU_DIFFICULTIES.length - 1) / (ids.length - 1));
    const fallbackStage = GAME_CONFIG.ARCADE.STAGE_ORDER[i % GAME_CONFIG.ARCADE.STAGE_ORDER.length] % GAME_CONFIG.STAGES.length;
    const stageIndex = boss ? 0 : (FIGHTER_HOME_STAGE[id] ?? fallbackStage);
    return {
      opponent: normalizeChoice({ characterId: id, paletteId: boss ? palettes[palettes.length - 1] : palettes[i % palettes.length] }),
      difficulty: CPU_DIFFICULTIES[level],
      stageIndex,
      boss,
    };
  });
}

export function newRun(player: FighterChoice, survival = false): ArcadeRun {
  return { player: normalizeChoice(player), step: 0, continues: 0, ...(survival ? { survival: true } : {}) };
}

/** Generates the N-th rival for endless Survival mode (escalating difficulty across all stages & fighters). */
export function survivalStep(player: FighterChoice, step: number): ArcadeStep {
  const others = FIGHTER_ROSTER.filter(f => f.id !== player.characterId).map(f => f.id);
  const pool = [...others, player.characterId];
  const id = pool[step % pool.length];
  const palettes = FIGHTER_PALETTES.map(p => p.id).filter(pid => pid !== player.paletteId || id !== player.characterId);
  const paletteId = palettes[step % Math.max(1, palettes.length)] ?? 'amethyst';
  const difficulty: CpuDifficulty = step < 2 ? 'easy' : step < 5 ? 'normal' : 'hard';
  const boss = step > 0 && (step + 1) % 7 === 0;
  const fallbackStage = GAME_CONFIG.ARCADE.STAGE_ORDER[step % GAME_CONFIG.ARCADE.STAGE_ORDER.length] % GAME_CONFIG.STAGES.length;
  const stageIndex = boss ? 0 : (FIGHTER_HOME_STAGE[id] ?? fallbackStage);
  return {
    opponent: normalizeChoice({ characterId: id, paletteId }),
    difficulty,
    stageIndex,
    boss,
  };
}

/** Credits rolled after the ending. Provenance follows the records kept in art/ and scripts/. */
export const CREDITS: readonly { heading: string; lines: string[] }[] = [
  { heading: 'Fighter Family', lines: ['Juego de pelea 2D para navegador'] },
  { heading: 'Creación y dirección', lines: ['Jorell'] },
  { heading: 'Luchadores', lines: FIGHTER_ROSTER.map(f => `${f.name} · ${f.power}`) },
  {
    heading: 'Arte de luchadores', lines: [
      'Plantel unificado · 1572 poses en 205 animaciones',
      'generadas con ImageGen integrado a partir de los dibujos originales',
      'Prompts y procedencia: art/roster-unified',
      'Tilin y César · 300 poses cada uno. Joako · 198 poses',
      'Jorell · 210 poses, lentes y dos dragones en el mismo brazo',
      'Tata · 192 poses, brindis, montaje y pedaleo · 165 cm',
      'Pai · 180 poses, barrida y tanque · 170 cm',
      'Mai · 208 poses y Barrida impecable · 180 cm',
    ]
  },
  {
    heading: 'Escenarios e ilustraciones', lines: [
      'Costanera del Morro, Playa Chinchorro, Catedral San Marcos y portada:',
      'ImageGen integrado · art/arica',
      'Muelle de pescadores, Estación Arica–La Paz y desembocadura del San José',
      'Paisajes, aves, vegetación y objetos · art/arica/circuito',
      'Retratos del súper e ilustraciones del menú: art/super-canto, art/cesar-menu-3d, art/cesar-drive',
      'Arena Urbana, Templo Antiguo y Azotea: escenarios originales del proyecto',
    ]
  },
  {
    heading: 'Música y sonido', lines: [
      'Música del menú: «Cinturão de Elite», creada con IA por Jorell',
      'Música de combate: «Hardline Beatdown», creada con IA por Jorell',
      'Pistas originales alternativas, golpes, voces y efectos sintetizados por código, sin grabaciones externas',
      'scripts/generate-music.mjs · generate-sounds.mjs · generate-menu-sounds.mjs',
      'generate-super-sound.mjs · generate-drive-sound.mjs · generate-build-sound.mjs · generate-kame-sound.mjs',
      'generate-bike-sound.mjs · botella, pedales, campanilla e impacto de Tata',
      'generate-tank-sound.mjs · motor, disparo y explosión de Pai',
      'generate-broom-sound.mjs · cerdas y golpes de escoba de Mai',
      'generate-fighter-voices.mjs · voces formánticas provisionales para César, Joako, Jorell, Tata, Pai y Mai',
    ]
  },
  {
    heading: 'Tipografías', lines: [
      'Chivo · Anton · Black Ops One',
      'Todas con licencia SIL Open Font License 1.1 (textos en assets/fonts/OFL-*.txt)',
    ]
  },
  { heading: 'Programación', lines: ['TypeScript · Phaser 3 · Vite', 'Pruebas con Playwright', 'Desarrollo asistido por IA (Claude Code y Codex)'] },
  { heading: 'Gracias por jugar', lines: ['Arica, Chile'] },
];

