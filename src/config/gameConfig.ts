// ============================================================
// GAME CONFIG — Central configuration for all game parameters
// ============================================================

/** Who controls the rival: the CPU, a passive practice dummy, or a second local player. */
export type GameMode = 'cpu' | 'training' | 'versus';
export const GAME_MODES: readonly GameMode[] = ['cpu', 'training', 'versus'];
export function normalizeMode(value?: string): GameMode {
  return GAME_MODES.includes(value as GameMode) ? value as GameMode : 'cpu';
}

export type CpuDifficulty = 'easy' | 'normal' | 'hard';
export const CPU_DIFFICULTIES: readonly CpuDifficulty[] = ['easy', 'normal', 'hard'];
export interface CpuProfile {
  label: string;
  reactionMs: number;
  blockChance: number;
  attackCooldownMs: [number, number];
  antiAirChance: number;
  punishChance: number;
  jumpCooldownMs: number;
  attacks: [number, number, number, number];
  /** Chance to cancel a light hit that connected into a heavy follow-up. */
  comboChance: number;
  /** Chance per decision to use the command special when the rival is in its range. */
  commandChance: number;
  /** Chance to dash in from far away, and to back-dash out of an incoming attack. */
  dashChance: number;
  backdashChance: number;
  /** Chance to sweep when close, and to cancel a heavy hit that connected into the command special. */
  sweepChance: number;
  /** Chance to throw a rival standing close (above all a blocking one), and to break a throw. */
  throwChance: number;
  techChance: number;
}
export function normalizeDifficulty(value?: string): CpuDifficulty {
  return CPU_DIFFICULTIES.includes(value as CpuDifficulty) ? value as CpuDifficulty : 'normal';
}

/** Kind of fight: the classic best of 3 with health bars, or «Caída Libre» on platforms with stocks (FUN-10). */
export type RuleKind = 'classic' | 'caidaLibre';
/** Chilean market items and hazards, only El Completo, or none. */
export type ItemMode = 'all' | 'completo' | 'none';
export const ITEM_MODES: readonly ItemMode[] = ['all', 'completo', 'none'];
export function normalizeItemMode(value?: string): ItemMode {
  return ITEM_MODES.includes(value as ItemMode) ? value as ItemMode : 'all';
}
export function effectiveItemMode(rules?: Partial<MatchRules>): ItemMode {
  return normalizeItemMode(rules?.items);
}
export interface MatchRules {
  kind: RuleKind;
  /** Stocks per fighter in «Caída Libre» (PLATFORM.STOCKS.MIN–MAX). */
  stocks: number;
  /** Seconds, or null for no clock (only «Caída Libre» can go without one). */
  timeLimit: number | null;
  /** «Caída Libre»: fighters in the match (2 to PLATFORM.MAX_FIGHTERS). */
  fighters: number;
  /** «Caída Libre»: index in PLATFORM.MAPS. */
  map: number;
  /** «Caída Libre»: arena items toggle (omitted when default 'all'). */
  items?: ItemMode;
  /** «Caída Libre»: 2-team battle (Azul vs Rojo, no friendly fire; omitted when false). */
  teams?: boolean;
}
export function normalizeRules(value?: Partial<MatchRules>): MatchRules {
  if (value?.kind !== 'caidaLibre') return { kind: 'classic', stocks: 1, timeLimit: null, fighters: 2, map: 0 };
  const P = GAME_CONFIG.PLATFORM, clamp = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v))) : fallback;
  const timeLimit = typeof value.timeLimit === 'number' && value.timeLimit > 0 ? Math.round(value.timeLimit) : null;
  const items = normalizeItemMode(value.items);
  const fighters = clamp(value.fighters, 2, P.MAX_FIGHTERS, 2);
  const teams = Boolean(value.teams) && fighters >= 3;
  return {
    kind: 'caidaLibre', timeLimit,
    stocks: clamp(value.stocks, P.STOCKS.MIN, P.STOCKS.MAX, P.STOCKS.DEFAULT),
    fighters,
    map: clamp(value.map, 0, P.MAPS.length - 1, 0),
    ...(items !== 'all' ? { items } : {}),
    ...(teams ? { teams: true } : {}),
  };
}

export const GAME_CONFIG = {
  // Canvas dimensions
  WIDTH: 1280,
  HEIGHT: 720,

  // Stage
  STAGE_WIDTH: 1920,
  STAGE_HEIGHT: 720,
  FLOOR_Y: 580,
  DEFAULT_STAGE_INDEX: 0,
  STAGES: [
    {
      id: 'arica_morro',
      name: 'Costanera del Morro',
      textureKey: 'stage_arica_morro',
      imagePath: '/assets/stages/arica/morro.webp',
      floorY: 580,
    },
    {
      id: 'arica_chinchorro',
      name: 'Playa Chinchorro',
      textureKey: 'stage_arica_chinchorro',
      imagePath: '/assets/stages/arica/chinchorro.webp',
      floorY: 580,
    },
    {
      id: 'arica_catedral',
      name: 'Catedral San Marcos',
      textureKey: 'stage_arica_catedral',
      imagePath: '/assets/stages/arica/catedral.webp',
      floorY: 580,
    },
    {
      id: 'arena_urbana',
      name: 'Arena Urbana Nocturna',
      textureKey: 'stage_arena_urbana',
      imagePath: '/assets/stages/ARENA URBANA NOCTURNA/ARENA URBANA NOCTURNA.webp',
      floorY: 580,
    },
    {
      id: 'templo_antiguo',
      name: 'Templo Antiguo',
      textureKey: 'stage_templo_antiguo',
      imagePath: '/assets/stages/TEMPLO ANTIGUO/TEMPLO ANTIGUO.webp',
      floorY: 580,
    },
    {
      id: 'azotea',
      name: 'Azotea de Rascacielos',
      textureKey: 'stage_azotea',
      imagePath: '/assets/stages/AZOTEA DE RASCACIELOS/AZOTEA DE RASCACIELOS.webp',
      floorY: 580,
    },
    { id: 'arica_muelle', name: 'Muelle de pescadores', textureKey: 'stage_arica_muelle', imagePath: '/assets/stages/arica/muelle.webp', floorY: 580 },
    { id: 'arica_estacion', name: 'Estación Arica–La Paz', textureKey: 'stage_arica_estacion', imagePath: '/assets/stages/arica/estacion.webp', floorY: 580 },
    { id: 'arica_sanjose', name: 'Desembocadura del San José', textureKey: 'stage_arica_sanjose', imagePath: '/assets/stages/arica/san-jose.webp', floorY: 580 },
  ],

  // Physics
  GRAVITY: 1800,
  JUMP_VELOCITY: -820,
  DOUBLE_JUMP_VELOCITY: -650,
  MAX_JUMPS: 2,
  WALK_SPEED: 260,
  DASH_SPEED: 500,
  MAX_VELOCITY_X: 400,

  // Character
  CHAR_SCALE: 0.38,
  CHAR_ANCHOR_X: 0.5,
  CHAR_ANCHOR_Y: 0.975,

  // Combat
  MAX_HEALTH: 100,
  ROUND_TIME: 99,
  /** An attack pressed this long before the fighter can act again still comes out (ms). */
  INPUT_BUFFER_MS: 120,
  /**
   * A jump pressed this long before the fighter can jump again (attack recovery, dash, landing
   * without jumps left) still comes out as soon as it can (ms).
   */
  JUMP_BUFFER_MS: 120,
  /** Rounds needed to win the match (best of 3). */
  ROUNDS_TO_WIN: 2,
  /** Hard cap so repeated draws cannot extend a match forever. */
  MAX_ROUNDS: 5,
  /** Pause between the end of a round and the next round's intro (ms). */
  ROUND_TRANSITION_MS: 3400,
  /** Pause after the deciding round before returning to the menu (ms). */
  MATCH_END_MS: 4500,

  /**
   * CPU behaviour per difficulty. Times in ms, chances 0–1.
   * reactionMs: pause between decisions · blockChance: guard against an incoming attack ·
   * attackCooldownMs: [min, max] gap between attacks · antiAirChance: heavy punch at a close jump ·
   * punishChance: strike a whiffed or blocked attack during its recovery · jumpCooldownMs: gap
   * between approach jumps · attacks: weights for LIGHT_PUNCH, LIGHT_KICK, HEAVY_PUNCH, HEAVY_KICK ·
   * comboChance: cancel a light hit that connected into a heavy one · commandChance: use the
   * command special when the rival is in its range · dashChance / backdashChance: dash in from far
   * away / back-dash out of an incoming attack.
   */
  CPU_DIFFICULTY: {
    easy:   { label: 'Fácil',   reactionMs: 260, blockChance: 0.12, attackCooldownMs: [1150, 1550], antiAirChance: 0,    punishChance: 0,    jumpCooldownMs: 7000, attacks: [4, 4, 1, 1], comboChance: 0, commandChance: 0.06, dashChance: 0.05, backdashChance: 0, sweepChance: 0.03, throwChance: 0.03, techChance: 0 },
    normal: { label: 'Normal',  reactionMs: 160, blockChance: 0.34, attackCooldownMs: [750, 950],   antiAirChance: 0.25, punishChance: 0.25, jumpCooldownMs: 5200, attacks: [3, 3, 2, 2], comboChance: 0.35, commandChance: 0.15, dashChance: 0.15, backdashChance: 0.1, sweepChance: 0.08, throwChance: 0.1, techChance: 0.3 },
    hard:   { label: 'Difícil', reactionMs: 105, blockChance: 0.7,  attackCooldownMs: [420, 650],   antiAirChance: 0.65, punishChance: 0.75, jumpCooldownMs: 3800, attacks: [2, 2, 3, 3], comboChance: 0.8, commandChance: 0.25, dashChance: 0.3, backdashChance: 0.25, sweepChance: 0.12, throwChance: 0.2, techChance: 0.6 },
  } as Record<CpuDifficulty, CpuProfile>,
  DEFAULT_CPU_DIFFICULTY: 'normal' as CpuDifficulty,

  /**
   * Dashes: a double tap on forward or back (both taps within DOUBLE_TAP_MS) or the dash key with a
   * direction. Speed in px/s, times in ms. The back dash starts invulnerable and ends with a
   * recovery the rival can punish. No air dash (the double jump already covers air movement).
   */
  DASH: {
    DOUBLE_TAP_MS: 220,
    // A forward dash can turn into a ground attack after ATTACK_CANCEL_MS (dash-cancel combos).
    FORWARD: { SPEED: 640, ACTIVE_MS: 190, RECOVERY_MS: 90, INVULN_MS: 0, ATTACK_CANCEL_MS: 100 },
    BACK: { SPEED: 560, ACTIVE_MS: 210, RECOVERY_MS: 170, INVULN_MS: 110 },
  },

  /**
   * Command input ↓ ↘ → + punch: down must come first, then forward within WINDOW_MS, and the punch
   * within PRESS_MS of reaching forward. The diagonal is optional.
   */
  COMMAND: { WINDOW_MS: 450, PRESS_MS: 260 },

  /** Arcade ladder: fewest fights, and the arenas used in order (culminating at El Morro). */
  ARCADE: { MIN_FIGHTS: 3, STAGE_ORDER: [2, 1, 6, 7, 8, 3, 4, 0, 5] },

  /** Practice mode: inputs kept in the viewer, and the calm needed before health refills (ms). */
  TRAINING: { INPUT_HISTORY: 12, REFILL_DELAY_MS: 1000 },

  /**
   * On-screen controls for touch screens (1280×720 canvas units): a pad bottom-left, six buttons
   * bottom-right, clear of the HUD at the top. HIT_SLACK enlarges each button's touch area.
   */
  TOUCH: {
    BUTTON_RADIUS: 46,
    HIT_SLACK: 1.25,
    ALPHA: 0.42,
    EXTRA_POINTERS: 3,
    PAD: { x: 190, y: 575, gap: 88 },
    ACTIONS: { x: 1000, y: 560, gap: 104 },
    /**
     * Smallest side of anything tapped in the menus on a touch screen (canvas units). 72 units are
     * about 44 CSS px on a phone 430 px tall in landscape, 41 px on one 412 px tall.
     */
    MIN_TARGET: 72,
    /** Choices in Configuración: button size, and button opacity at rest. */
    SCALES: [0.8, 1, 1.2],
    OPACITIES: [0.2, 0.3, 0.42, 0.55, 0.7],
    /** Space kept between a scaled button group and the screen edge. */
    EDGE_MARGIN: 10,
    /**
     * Reading the joystick and the cruceta (D-pad): no direction inside DEADZONE (fraction of the
     * radius); outside it, the thumb's angle picks one of 8 directions. Within CARDINAL_DEG of
     * straight sideways only left/right count (so walking never jumps or crouches by accident),
     * within CARDINAL_DEG of straight up/down only jump/crouch; in between, both (diagonals).
     */
    STICK: { DEADZONE: 0.24, DPAD_DEADZONE: 0.16, CARDINAL_DEG: 30 },
    /** Vibration (ms) when player 1 lands a hit, has it blocked, or takes one. */
    VIBRATE_MS: { HIT: 18, BLOCKED: 8, HURT: 40 },
  },

  /**
   * «Rendimiento» quality (Configuración; the default on touch screens): simple hit sparks instead
   * of the simulated pixel ones, no floating motes, still Arica scenery, fewer menu embers, no
   * shader sweeps and a still picture instead of the selection video.
   */
  QUALITY: { MENU_EMBERS_BACK: 0, MENU_EMBERS_FRONT: 8 },

  /**
   * «Caída Libre» (FUN-10): a platform fight. Damage adds up as a percentage and every hit sends
   * the target flying further: knockback = (BASE + PER_PERCENT × %) × (1 + PER_DAMAGE × damage) /
   * weight, LIFT of it upwards. Leaving the blast zones costs a stock. World units (stage px).
   */
  PLATFORM: {
    STOCKS: { DEFAULT: 3, MIN: 1, MAX: 5 },
    KNOCKBACK: { BASE: 180, PER_PERCENT: 7, PER_DAMAGE: 0.04, LIFT: 0.55, HITSTUN_PER_SPEED: 0.12 },
    /** Horizontal speed kept per 1/60 s in the air (players drift a little after a launch). */
    AIR_DRAG: 0.985,
    /** Rising recovery (special button in the air), once per trip to the air. */
    RECOVERY: { VELOCITY: 900, DRIFT: 260 },
    DROP_THROUGH_MS: 250,
    INVULNERABLE_MS: 2000,
    /**
     * Maps (FUN-10). Each has a solid main island with open edges, optional solid side islands,
     * one-way floating platforms (no platform is more than PLATFORM_REACH above another one under
     * it, so every fighter reaches all of them with the double jump), six reappearing marks and
     * its blast zones. Backdrop: a stage id of STAGES (Arica painting).
     */
    MAPS: [
      {
        id: 'morro', name: 'Isla del Morro', backdrop: 'arica_morro',
        theme: { skyTop: 0x1a2852, skyBottom: 0xeb8c54, abyssTop: 0x1d4a6b, abyssBottom: 0x06111f, rock: 0x623f2a, deck: 0xcfa878, plank: 0x694932, trim: 0xffd8a0 },
        main: { left: 40, right: 1960, top: 610 },
        solid: [] as { left: number; right: number; top: number }[],
        floating: [
          { left: 200, right: 560, top: 460 },
          { left: 1440, right: 1800, top: 460 },
          { left: 780, right: 1220, top: 340 },
          { left: 420, right: 740, top: 210 },
          { left: 1260, right: 1580, top: 210 },
        ],
        respawn: [320, 1680, 740, 1260, 540, 1460],
        blast: { left: -780, right: 2780, top: -880, bottom: 1280 },
      },
      {
        id: 'chinchorro', name: 'Playa Chinchorro', backdrop: 'arica_chinchorro',
        theme: { skyTop: 0x1d78b5, skyBottom: 0x99dcff, abyssTop: 0x136a8a, abyssBottom: 0x05283d, rock: 0x8f6b47, deck: 0xebd29e, plank: 0x7c5534, trim: 0xfff0c4 },
        main: { left: 520, right: 1480, top: 600 },
        solid: [
          { left: -120, right: 340, top: 640 },
          { left: 1660, right: 2120, top: 640 },
        ],
        floating: [
          { left: 140, right: 540, top: 480 },
          { left: 1460, right: 1860, top: 480 },
          { left: 720, right: 1280, top: 440 },
          { left: 820, right: 1180, top: 280 },
          { left: 320, right: 620, top: 320 },
          { left: 1380, right: 1680, top: 320 },
        ],
        respawn: [700, 1300, 110, 1890, 900, 1100],
        blast: { left: -940, right: 2940, top: -880, bottom: 1280 },
      },
      {
        id: 'catedral', name: 'Plaza de la Catedral', backdrop: 'arica_catedral',
        theme: { skyTop: 0x16193b, skyBottom: 0x874e6c, abyssTop: 0x20213d, abyssBottom: 0x090a17, rock: 0x4b4252, deck: 0xd9cbb8, plank: 0x5c475e, trim: 0xffe4be },
        main: { left: 140, right: 1860, top: 630 },
        solid: [] as { left: number; right: number; top: number }[],
        floating: [
          { left: 260, right: 620, top: 480 },
          { left: 1380, right: 1740, top: 480 },
          { left: 780, right: 1220, top: 370 },
          { left: 380, right: 700, top: 240 },
          { left: 1300, right: 1620, top: 240 },
          { left: 820, right: 1180, top: 100 },
        ],
        respawn: [380, 1620, 740, 1260, 1000, 560],
        blast: { left: -780, right: 2680, top: -960, bottom: 1300 },
      },
      {
        id: 'muelle', name: 'Muelle de Pescadores', backdrop: 'arica_muelle',
        theme: { skyTop: 0x153559, skyBottom: 0xd6966b, abyssTop: 0x13425c, abyssBottom: 0x041624, rock: 0x4a392d, deck: 0xb98d62, plank: 0x455a6e, trim: 0x9ce3ff },
        main: { left: -40, right: 980, top: 630 },
        solid: [
          { left: 1160, right: 2040, top: 530 },
        ],
        floating: [
          { left: 860, right: 1260, top: 480 },
          { left: 120, right: 480, top: 470 },
          { left: 520, right: 860, top: 330 },
          { left: 1320, right: 1720, top: 370 },
          { left: 960, right: 1320, top: 220 },
        ],
        moving: [
          { width: 260, x0: 560, y0: 410, ampX: 340, ampY: 0, speed: 0.72, phase: 0 },
        ],
        respawn: [220, 1580, 540, 1340, 820, 1840],
        blast: { left: -860, right: 2860, top: -900, bottom: 1300 },
      },
      {
        id: 'templo', name: 'Templo Antiguo', backdrop: 'templo_antiguo',
        theme: { skyTop: 0x122229, skyBottom: 0x5c7c74, abyssTop: 0x172b2a, abyssBottom: 0x071012, rock: 0x474f4c, deck: 0xb8b59f, plank: 0x593a28, trim: 0xf5cc7a },
        main: { left: 320, right: 1680, top: 640 },
        solid: [
          { left: -180, right: 200, top: 520 },
          { left: 1800, right: 2180, top: 520 },
        ],
        floating: [
          { left: 460, right: 840, top: 480 },
          { left: 1160, right: 1540, top: 480 },
          { left: 800, right: 1200, top: 340 },
          { left: 60, right: 420, top: 360 },
          { left: 1580, right: 1940, top: 360 },
          { left: 760, right: 1240, top: 180 },
        ],
        respawn: [540, 1460, 0, 1980, 860, 1140],
        blast: { left: -980, right: 2980, top: -920, bottom: 1320 },
      },
      {
        id: 'azotea', name: 'Azotea de Rascacielos', backdrop: 'azotea',
        theme: { skyTop: 0x0b1026, skyBottom: 0x2c4270, abyssTop: 0x111a33, abyssBottom: 0x050712, rock: 0x2b3142, deck: 0x8e99ad, plank: 0x3b485e, trim: 0x6ce5ff },
        main: { left: -80, right: 860, top: 610 },
        solid: [
          { left: 1140, right: 2080, top: 610 },
        ],
        floating: [
          { left: 780, right: 1220, top: 470 },
          { left: 140, right: 520, top: 460 },
          { left: 1480, right: 1860, top: 460 },
          { left: 460, right: 820, top: 310 },
          { left: 1180, right: 1540, top: 310 },
          { left: 820, right: 1180, top: 165 },
        ],
        moving: [
          { width: 220, x0: 1000, y0: 410, ampX: 0, ampY: 165, speed: 0.92, phase: 0 },
        ],
        respawn: [220, 1780, 620, 1380, 420, 1580],
        blast: { left: -900, right: 2900, top: -900, bottom: 1300 },
      },
      {
        id: 'anzota', name: 'Cuevas de Anzota', hint: 'Cornisas a distintas alturas', backdrop: 'smash-anzota', artPath: '/assets/stages/smash/anzota.webp',
        theme: { skyTop: 0x36416a, skyBottom: 0xe8a575, abyssTop: 0x24586b, abyssBottom: 0x102335, rock: 0x634956, deck: 0xb87e61, plank: 0x805a5c, trim: 0xffdcac },
        main: { left: 440, right: 1540, top: 650 },
        solid: [{ left: 20, right: 300, top: 555 }, { left: 1690, right: 1980, top: 490 }],
        floating: [
          { left: 250, right: 535, top: 405 }, { left: 545, right: 860, top: 490 },
          { left: 865, right: 1150, top: 335 }, { left: 1230, right: 1520, top: 495 },
          { left: 1470, right: 1740, top: 335 }, { left: 1130, right: 1390, top: 180 },
        ],
        respawn: [620, 1380, 170, 1840, 845, 1155],
        blast: { left: -620, right: 2590, top: -790, bottom: 1260 },
      },
      {
        id: 'lluta', name: 'Viaducto de Lluta', hint: 'Un carro cruza el vacío', backdrop: 'smash-lluta', artPath: '/assets/stages/smash/lluta.webp',
        theme: { skyTop: 0x457795, skyBottom: 0xf3d8a3, abyssTop: 0x8a7055, abyssBottom: 0x344036, rock: 0x534544, deck: 0xa95f43, plank: 0x5a4744, trim: 0xffca79 },
        main: { left: 70, right: 830, top: 595 },
        solid: [{ left: 1170, right: 1930, top: 595 }],
        floating: [
          { left: 375, right: 700, top: 445 }, { left: 1300, right: 1625, top: 445 },
          { left: 665, right: 980, top: 300 }, { left: 1020, right: 1335, top: 300 },
        ],
        moving: [{ width: 260, x0: 1000, y0: 525, ampX: 235, ampY: 0, speed: 0.75 }],
        respawn: [585, 1415, 245, 1755, 735, 1265],
        blast: { left: -545, right: 2545, top: -780, bottom: 1240 },
      },
      {
        id: 'surire', name: 'Salar de Surire', hint: 'Dos elevadores alternos', backdrop: 'smash-surire', artPath: '/assets/stages/smash/surire.webp',
        theme: { skyTop: 0x516c9b, skyBottom: 0xf4d3bf, abyssTop: 0x519b9c, abyssBottom: 0x244855, rock: 0x6a919b, deck: 0xd9ded6, plank: 0x9ebbbd, trim: 0xfff4de },
        main: { left: 705, right: 1295, top: 505 },
        solid: [{ left: 90, right: 515, top: 640 }, { left: 1485, right: 1910, top: 640 }],
        floating: [
          { left: 160, right: 450, top: 480 }, { left: 1550, right: 1840, top: 480 },
          { left: 565, right: 870, top: 335 }, { left: 1130, right: 1435, top: 335 },
          { left: 865, right: 1135, top: 180 },
        ],
        moving: [
          { width: 160, x0: 605, y0: 570, ampX: 0, ampY: 95, speed: 0.67 },
          { width: 160, x0: 1395, y0: 570, ampX: 0, ampY: 95, speed: 0.67, phase: Math.PI },
        ],
        respawn: [830, 1170, 305, 1695, 450, 1550],
        blast: { left: -540, right: 2540, top: -810, bottom: 1260 },
      },
    ],
    /** Highest step between platforms (px): every fighter clears it with the double jump. */
    PLATFORM_REACH: 190,
    /** Most fighters in a match. */
    MAX_FIGHTERS: 6,
    CAMERA: { MIN_ZOOM: 0.38, MAX_ZOOM: 1, PADDING_X: 380, PADDING_Y: 300, HEAD: 280, LERP: 0.08 },
    /** % at which the HUD number turns fully red. */
    PERCENT_RED: 150,
    /** Ledge grab on solid island edges when falling near a lip. */
    LEDGE_GRAB: {
      MAX_MS: 1200,
      COOLDOWN_MS: 650,
      RANGE_X: 34,
      RANGE_Y_UP: 22,
      RANGE_Y_DOWN: 64,
      HOP_VY: 640,
      HOP_VX: 250,
      HANG_OFFSET_Y: 42,
    },
    /** Flying «Completo Italiano» power item: break it to unleash your character's Super Move. */
    COMPLETO: {
      FIRST_SPAWN_MS: [9000, 15000] as readonly [number, number],
      RESPAWN_MS: [17000, 26000] as readonly [number, number],
      LIFETIME_MS: 20000,
      MAX_HP: 22,
      HIT_COOLDOWN_MS: 180,
      RADIUS: 42,
      SPEED_X: 165,
      WAVE_AMPLITUDE: 110,
      WAVE_FREQ: 1.45,
      SUPER_LAUNCH_MULT: 1.35,
      SUPER_LAUNCH_DAMAGE: 34,
      POST_SUPER_INVULN_MS: 500,
    },
    /** Chilean market items in «Caída Libre». */
    ITEMS: {
      FIRST_SPAWN_MS: [8000, 13000] as readonly [number, number],
      RESPAWN_MS: [11000, 18000] as readonly [number, number],
      LIFETIME_MS: 16000,
      MAX_ACTIVE: 2,
      RADIUS: 34,
      EMPANADA_HEAL: 25,
      ENERGETICA_MS: 8000,
      ENERGETICA_SPEED: 1.25,
      MERKEN_DAMAGE: 1.25,
      MERKEN_MS: 8000,
      OLLA_FUSE_MS: 1400,
      OLLA_RADIUS: 188,
      TROMPO_TRIP_MS: 1600,
      TROMPO_REACH: 320,
    },
  },

  /**
   * Menu music. «Cinturão de Elite» (made by Jorell with AI, MP3) loads in the background after the
   * first menu screen; until it arrives the menu stays quiet, and if it fails the original
   * synthesized track plays. The loop skips the silence at both ends (seconds).
   */
  MENU_MUSIC: {
    KEY: 'music-cinturao',
    URL: '/assets/audio/cinturao-de-elite.mp3',
    LOOP_START: 0.09,
    LOOP_END: 174.9,
  },

  /**
   * Fight music: «Hardline Beatdown» (made by Jorell with AI, MP3). It downloads in the background
   * once the menu song is in; if it fails, the original synthesized fight track plays.
   */
  FIGHT_MUSIC: {
    KEY: 'music-hardline',
    URL: '/assets/audio/hardline-beatdown.mp3',
    LOOP_START: 0.08,
    LOOP_END: 170.7,
  } as { KEY: string; URL: string; LOOP_START?: number; LOOP_END?: number },

  /** Announcer lines play at this level before the announcer volume of Configuración. */
  ANNOUNCER_GAIN: 0.9,

  /**
   * Combos. The counter shows from MIN_HITS_SHOWN hits and lingers LINGER_MS. Damage scaling: the
   * first FREE_HITS hits are whole, then each hit loses SCALE_STEP down to MIN_SCALE. A combo stops
   * at MAX_HITS (the last hit knocks down) and never takes more than DAMAGE_CAP of the defender's
   * maximum health (supers excluded), so there are no infinite loops.
   */
  COMBO: { MIN_HITS_SHOWN: 2, LINGER_MS: 1000, FREE_HITS: 2, SCALE_STEP: 0.15, MIN_SCALE: 0.3, MAX_HITS: 8, DAMAGE_CAP: 0.45 },

  /**
   * Throw (light punch + light kick up close). The two presses may be PRESS_WINDOW_MS apart (a light
   * attack still starting turns into the throw). The held fighter breaks free by pressing the same
   * within TECH_WINDOW_MS; then both are pushed apart by TECH_PUSH (px/s). HOLD_DISTANCE keeps the
   * held fighter in front of the thrower.
   */
  GRAB: { PRESS_WINDOW_MS: 60, TECH_WINDOW_MS: 250, HOLD_DISTANCE: 70, TECH_PUSH: 340 },

  /**
   * Just guard (Parry): pressing block within WINDOW_MS of an incoming attack negates chip damage
   * and blockstun, grants ENERGY_GAIN, and triggers a golden parry flash for counterattack advantage.
   */
  PARRY: { WINDOW_MS: 110, ENERGY_GAIN: 15, HITSTOP_MS: 85 },

  /**
   * Juggles after a launcher (↓ + heavy punch): launch speed (px/s up), the pop each extra air hit
   * gives, sideways carry, how many hits fit in the air, and how much heavier gravity gets per air
   * hit. The defender lands knocked down.
   */
  JUGGLE: { LAUNCH_VELOCITY: 760, POP_VELOCITY: 380, CARRY_SPEED: 60, MAX_HITS: 3, GRAVITY_STEP: 0.35 },

  /** Hit feel: freeze on contact, camera shake and sparks. Times in ms. */
  /** Prototype: pixel-art hit sparks from pixelfx (src/systems/HitEffects.ts); false keeps the vector sparks. */
  HIT_EFFECTS: true,
  /** Screen pixels per effect pixel (integer). 2 keeps the sparks from covering the fighters. */
  HIT_EFFECT_SCALE: 2,
  /** Strength of the effects' additive glow (pixelfx default 1). */
  HIT_EFFECT_GLOW: 0.7,

  HIT_FEEL: {
    /** Both fighters freeze this long when a hit connects; the round clock keeps running. */
    HITSTOP_MS: { light: 55, heavy: 90, knockdown: 120, block: 50 },
    /** Camera shake on strong hits (skipped with prefers-reduced-motion). */
    SHAKE: {
      heavy: { duration: 110, intensity: 0.004 },
      knockdown: { duration: 170, intensity: 0.007 },
    },
    /** Spark bursts at the contact point. */
    SPARKS: {
      light: { size: 46, color: 0xffb347, duration: 170 },
      heavy: { size: 74, color: 0xff6a3d, duration: 230 },
      block: { size: 58, color: 0x7fd6ff, duration: 190 },
    },
  },

  // Camera
  CAMERA_ZOOM: 1.0,
  CLASSIC_CAMERA_RISE: 80,

  // Debug (Toggle with F1 in-game)
  DEBUG_MODE: false,
  SHOW_HITBOXES: true,
  SHOW_HURTBOXES: true,
  SHOW_ANCHOR: true,
  SHOW_DEBUG_TEXT: false,

  // Chroma key
  CHROMA_COLOR: { r: 0, g: 255, b: 0 },
  CHROMA_TOLERANCE: 145,

  // Animation frame rates
  ANIM_FRAMERATES: {
    IDLE:           { frameRate: 6,  repeat: -1 },
    WALK_FORWARD:   { frameRate: 10, repeat: -1 },
    WALK_BACKWARD:  { frameRate: 10, repeat: -1 },
    DASH:           { frameRate: 12, repeat: 0  },
    CROUCH:         { frameRate: 6,  repeat: 0  },
    JUMP:           { frameRate: 8,  repeat: 0  },
    LIGHT_PUNCH:    { frameRate: 14, repeat: 0  },
    HEAVY_PUNCH:    { frameRate: 10, repeat: 0  },
    LIGHT_KICK:     { frameRate: 14, repeat: 0  },
    HEAVY_KICK:     { frameRate: 10, repeat: 0  },
    BLOCK:          { frameRate: 6,  repeat: 0  },
    HIT_REACTION:   { frameRate: 10, repeat: 0  },
    KNOCKDOWN:      { frameRate: 8,  repeat: 0  },
    GET_UP:         { frameRate: 8,  repeat: 0  },
    TAUNT:          { frameRate: 8,  repeat: 0  },
    VICTORY:        { frameRate: 6,  repeat: -1 },
    DEFEAT:         { frameRate: 6,  repeat: 0  },
    SPECIAL_ATTACK: { frameRate: 12, repeat: 0  },
    STUN:           { frameRate: 8,  repeat: -1 },
    AIR_PUNCH:      { frameRate: 14, repeat: 0  },
    AIR_KICK:       { frameRate: 14, repeat: 0  },
    DOUBLE_JUMP:    { frameRate: 12, repeat: 0  },
    LANDING:        { frameRate: 14, repeat: 0  },
    // Character-specific cinematic animations
    BUILD:          { frameRate: 10, repeat: 0  },
    FIRE:           { frameRate: 12, repeat: 0  },
    TELEPORT:       { frameRate: 14, repeat: 0  },
    TRANSFORM:      { frameRate: 10, repeat: 0  },
    CHARGE:         { frameRate: 10, repeat: 0  },
    BEAM:           { frameRate: 12, repeat: 0  },
    POWER_RETURN:   { frameRate: 10, repeat: 0  },
    DRINK:          { frameRate: 10, repeat: 0  },
    MOUNT_BIKE:     { frameRate: 10, repeat: 0  },
    CYCLE:          { frameRate: 14, repeat: -1 },
    CELEBRATE:      { frameRate: 10, repeat: 0  },
  } as Record<string, { frameRate: number; repeat: number }>,

  // All known animation names
  ANIMATION_NAMES: [
    'IDLE',
    'WALK_FORWARD',
    'WALK_BACKWARD',
    'DASH',
    'CROUCH',
    'JUMP',
    'LIGHT_PUNCH',
    'HEAVY_PUNCH',
    'LIGHT_KICK',
    'HEAVY_KICK',
    'BLOCK',
    'HIT_REACTION',
    'KNOCKDOWN',
    'GET_UP',
    'TAUNT',
    'VICTORY',
    'DEFEAT',
    'SPECIAL_ATTACK',
    'STUN',
    'AIR_PUNCH',
    'AIR_KICK',
    'DOUBLE_JUMP',
    'LANDING',
  ] as const,
};

export type AnimationName = typeof GAME_CONFIG.ANIMATION_NAMES[number] | string;
