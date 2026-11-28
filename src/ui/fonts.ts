// ============================================================
// fonts — The game's typefaces, bundled in public/assets/fonts
// ============================================================
//
// Roles ("Arcade Impact HUD"):
//   UI      Chivo for menus, data and interface text.
//   NAME    Black Ops One for fighter names (HUD, selection, versus, menu, pause).
//   NUMBER  Anton for the clock, health values, combo counter and button callouts.
//   IMPACT  Black Ops One for titles, logo, VS and big announcements (ROUND, ¡PELEA!, K.O., victory).
//           It replaced Edo SZ (Vic Fieger, freeware with no written redistribution terms) so the game can
//           be published (CAL-07); edosz.ttf is kept outside the build in art/legacy-public/assets/fonts.
//
// Licences: every bundled face is SIL OFL 1.1 (Chivo, Anton and Black Ops One; see the OFL-*.txt files).
// Bebas Neue, Rajdhani and Teko are not loaded; they moved to art/legacy-public/assets/fonts (CAL-04).
//
// Phaser draws text on a canvas, so a face must be loaded before the first text that uses it is
// created; BootScene waits for `loadGameFonts()` before the game goes on.

export const FONT_UI = "Chivo, 'Trebuchet MS', sans-serif";
export const FONT_NAME = "'Black Ops One', Impact, 'Arial Narrow', sans-serif";
export const FONT_NUMBER = "Anton, Impact, 'Arial Black', sans-serif";
export const FONT_IMPACT = "'Black Ops One', Impact, 'Arial Black', sans-serif";

const FACES: { family: string; file: string; weight: string }[] = [
  { family: 'Chivo', file: 'Chivo[wght].ttf', weight: '100 900' },
  { family: 'Anton', file: 'Anton-Regular.ttf', weight: '400' },
  { family: 'Black Ops One', file: 'BlackOpsOne-Regular.ttf', weight: '400' },
];

let loading: Promise<void> | null = null;

/** Registers and loads every bundled face. Never rejects: a face that fails falls back to the system font. */
export function loadGameFonts(): Promise<void> {
  if (loading) return loading;
  const base = `${import.meta.env.BASE_URL}assets/fonts/`;
  loading = Promise.all(FACES.map(async ({ family, file, weight }) => {
    try {
      const face = new FontFace(family, `url("${base}${encodeURIComponent(file)}")`, { weight });
      document.fonts.add(await face.load());
    } catch (error) {
      console.warn(`No se pudo cargar la fuente ${family} (${file})`, error);
    }
  })).then(() => undefined);
  return loading;
}
