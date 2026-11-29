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
}

/**
 * Every other fighter of the roster first, then the mirror match, then a final rematch against the
 * first rival on the hardest level. Difficulty climbs evenly from the first to the last fight.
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
    return {
      opponent: normalizeChoice({ characterId: id, paletteId: boss ? palettes[palettes.length - 1] : palettes[i % palettes.length] }),
      difficulty: CPU_DIFFICULTIES[level],
      stageIndex: GAME_CONFIG.ARCADE.STAGE_ORDER[i % GAME_CONFIG.ARCADE.STAGE_ORDER.length] % GAME_CONFIG.STAGES.length,
      boss,
    };
  });
}

export function newRun(player: FighterChoice): ArcadeRun {
  return { player: normalizeChoice(player), step: 0, continues: 0 };
}

/** Credits rolled after the ending. Provenance follows the records kept in art/ and scripts/. */
export const CREDITS: readonly { heading: string; lines: string[] }[] = [
  { heading: 'Fighter Family', lines: ['Juego de pelea 2D para navegador'] },
  { heading: 'Creación y dirección', lines: ['Jorell'] },
  { heading: 'Luchadores', lines: FIGHTER_ROSTER.map(f => `${f.name} · ${f.power}`) },
  { heading: 'Arte de luchadores', lines: [
    'Plantel unificado · 1572 poses en 205 animaciones',
    'generadas con ImageGen integrado a partir de los dibujos originales',
    'Prompts y procedencia: art/roster-unified',
    'Tilin y César · 300 poses cada uno. Joako · 198 poses',
    'Jorell · 210 poses, lentes y dos dragones en el mismo brazo',
    'Tata · 192 poses, brindis, montaje y pedaleo · 165 cm',
    'Pai · 180 poses, barrida y tanque · 170 cm',
    'Mai · 192 poses y Barrida impecable · 180 cm',
  ] },
  { heading: 'Escenarios e ilustraciones', lines: [
    'Costanera del Morro, Playa Chinchorro, Catedral San Marcos y portada:',
    'ImageGen integrado · art/arica',
    'Muelle de pescadores, Estación Arica–La Paz y desembocadura del San José',
    'Paisajes, aves, vegetación y objetos · art/arica/circuito',
    'Retratos del súper e ilustraciones del menú: art/super-canto, art/cesar-menu-3d, art/cesar-drive',
    'Arena Urbana, Templo Antiguo y Azotea: escenarios originales del proyecto',
  ] },
  { heading: 'Música y sonido', lines: [
    'Música del menú: «Cinturão de Elite», creada con IA por Jorell',
    'Música de combate: «Hardline Beatdown», creada con IA por Jorell',
    'Pistas originales alternativas, golpes, voces y efectos sintetizados por código, sin grabaciones externas',
    'scripts/generate-music.mjs · generate-sounds.mjs · generate-menu-sounds.mjs',
    'generate-super-sound.mjs · generate-drive-sound.mjs · generate-build-sound.mjs · generate-kame-sound.mjs',
    'generate-bike-sound.mjs · botella, pedales, campanilla e impacto de Tata',
    'generate-tank-sound.mjs · motor, disparo y explosión de Pai',
    'generate-broom-sound.mjs · cerdas y golpes de escoba de Mai',
    'generate-fighter-voices.mjs · voces formánticas provisionales para César, Joako, Jorell, Tata, Pai y Mai',
  ] },
  { heading: 'Tipografías', lines: [
    'Chivo · Anton · Black Ops One',
    'Todas con licencia SIL Open Font License 1.1 (textos en assets/fonts/OFL-*.txt)',
  ] },
  { heading: 'Programación', lines: ['TypeScript · Phaser 3 · Vite', 'Pruebas con Playwright', 'Desarrollo asistido por IA (Claude Code y Codex)'] },
  { heading: 'Gracias por jugar', lines: ['Arica, Chile'] },
];

