// ============================================================
// characters — Acceso genérico a manifiestos y texturas por luchador
// ============================================================

import Phaser from 'phaser';
import { AnimationRegistry } from '../animation/AnimationRegistry';
import { SpriteSheetLoader, SpriteSheetOptions } from '../animation/SpriteSheetLoader';
import { FIGHTER_ROSTER, FighterStats, rosterEntry } from './roster';
import { DRIVE_ASSETS } from '../combat/driveAssets';
import { FIGHTER_VOICES, voiceKey, voiceUrl } from './voices';

export interface CharacterManifest {
  characterId: string;
  name: string;
  assetPath: string;
  animations: Record<string, string[]>;
  spriteSheet?: SpriteSheetOptions;
}

export const manifestKey = (characterId: string) => `${characterId}_manifest`;
export const superPortraitKey = (characterId: string) => `${characterId}_super_portrait`;
/** Textura de la ilustración de portada de un luchador. */
export const menuArtKey = (characterId: string) => `menu_${characterId}_3d`;
/** Efectos de interfaz (portada y selección). */
export const UI_SOUNDS = ['menu-impact', 'menu-whoosh', 'menu-move'] as const;
export type UiSound = typeof UI_SOUNDS[number];

/**
 * Reproduce un efecto de interfaz. Se omite mientras el navegador mantiene el audio bloqueado
 * (antes del primer clic o tecla), para que no suene con retraso al desbloquearse.
 */
export function playUiSound(scene: Phaser.Scene, key: UiSound, volume = 0.6): void {
  if (scene.sound.locked || !scene.cache.audio.exists(key)) return;
  scene.sound.play(key, { volume });
}

/**
 * Archivos que cada súper necesita además de los sprites del luchador; se descargan cuando empieza
 * una pelea con quien la usa (MOB-01), no al abrir el juego.
 */
export const SPECIAL_ASSETS: Record<FighterStats['special'], { images?: Record<string, string>; audio?: string[] }> = {
  sonic: { audio: ['super-canto'] },
  drive: { images: DRIVE_ASSETS, audio: ['super-drive'] },
  build: { images: { joako_rifle: '/assets/characters/joako/rifle.webp' }, audio: ['super-build'] },
  kame: { audio: ['super-kame'] },
  bike: { audio: ['super-bike'] },
  tank: { images: { 'pai-tank': '/assets/characters/pai-unified/tank.webp', 'pai-blast': '/assets/characters/pai-unified/blast.webp' }, audio: ['super-tank'] },
  broom: { images: { 'mai-pan': '/assets/characters/mai-unified/pan.webp' }, audio: ['super-broom', 'sfx-pan-clang'] },
};

/** Sonidos que solo suenan en combate. */
export const FIGHT_AUDIO = ['music-fight'] as const;

/** Clave de la textura cruda de un cuadro de una animación. */
export const rawFrameKey = (characterId: string, animName: string, index: number) => `${characterId}_RAW_${animName}_${index}`;

/** Encola los cuadros de las animaciones de un luchador que todavía no están cargados. */
export function queueAnimationFrames(scene: Phaser.Scene, manifest: CharacterManifest, only?: (animName: string) => boolean, dryRun = false): number {
  let queued = 0;
  for (const [animName, files] of Object.entries(manifest.animations)) {
    if (!files?.length || (only && !only(animName))) continue;
    animationUrls(manifest, animName).forEach((url, idx) => {
      const key = rawFrameKey(manifest.characterId, animName, idx);
      if (scene.textures.exists(key)) return;
      if (!dryRun) scene.load.image(key, url);
      queued++;
    });
  }
  return queued;
}

/**
 * Encola todo lo que una pelea necesita de estos luchadores y aún no está en memoria: sus
 * animaciones, el retrato y los archivos de su súper, y la música de combate. Devuelve cuántos
 * archivos encoló (0 si ya estaba todo, como en una revancha).
 */
export function queueFightAssets(scene: Phaser.Scene, characterIds: string[], options: { dryRun?: boolean; fightAudio?: boolean } = {}): number {
  let queued = 0;
  const { dryRun = false, fightAudio = true } = options;
  const image = (key: string, url: string) => { if (!scene.textures.exists(key)) { if (!dryRun) scene.load.image(key, url); queued++; } };
  const audio = (key: string) => { if (!scene.cache.audio.exists(key)) { if (!dryRun) scene.load.audio(key, `/assets/audio/${key}.wav`); queued++; } };
  for (const id of new Set(characterIds.map(c => rosterEntry(c).id))) {
    const entry = rosterEntry(id), manifest = scene.cache.json.get(manifestKey(id)) as CharacterManifest | undefined;
    if (manifest) queued += queueAnimationFrames(scene, manifest, undefined, dryRun);
    image(superPortraitKey(id), entry.superPortraitPath);
    const extra = SPECIAL_ASSETS[entry.stats.special];
    for (const [key, url] of Object.entries(extra.images ?? {})) image(key, url);
    for (const key of extra.audio ?? []) audio(key);
    // Voice lines (AUD-02) come with the fighter, like the sprites.
    for (const line of Object.values(FIGHTER_VOICES[id] ?? {}).flat()) {
      const key = voiceKey(id, line.file);
      if (!scene.cache.audio.exists(key)) { if (!dryRun) scene.load.audio(key, voiceUrl(id, line.file)); queued++; }
    }
  }
  if (fightAudio) FIGHT_AUDIO.forEach(audio);
  return queued;
}

/** Imágenes grandes que se ven mejor con filtro lineal (ilustraciones, retratos, cinemáticas). */
export function linearFilterKeys(): string[] {
  return [
    ...FIGHTER_ROSTER.flatMap(f => [menuArtKey(f.id), superPortraitKey(f.id)]),
    ...Object.values(SPECIAL_ASSETS).flatMap(extra => Object.keys(extra.images ?? {})),
  ];
}

/** Valida la forma mínima de un manifiesto cargado. */
export function isValidManifest(manifest: unknown): manifest is CharacterManifest {
  const m = manifest as CharacterManifest | undefined;
  return !!m && typeof m.characterId === 'string' && typeof m.assetPath === 'string' && !!m.animations &&
    Array.isArray(m.animations.IDLE) && m.animations.IDLE.length > 0 &&
    Object.values(m.animations).every(files => Array.isArray(files) && files.every(f => typeof f === 'string'));
}

/** Manifiesto del luchador desde la caché; si no existe, el del primer personaje del plantel. */
export function getManifest(scene: Phaser.Scene, characterId: string): CharacterManifest {
  const id = rosterEntry(characterId).id;
  return (scene.cache.json.get(manifestKey(id)) ?? scene.cache.json.get(manifestKey(FIGHTER_ROSTER[0].id))) as CharacterManifest;
}

/** Ordena los archivos de una animación por su sufijo numérico (_1, _2, …). */
export function sortAnimationFiles(files: string[]): string[] {
  return [...files].sort((a, b) => {
    const na = parseInt(a.match(/_(\d+)\./)?.[1] ?? '0', 10);
    const nb = parseInt(b.match(/_(\d+)\./)?.[1] ?? '0', 10);
    return na - nb;
  });
}

/** URLs absolutas de las imágenes de una animación. */
export function animationUrls(manifest: CharacterManifest, animName: string): string[] {
  return sortAnimationFiles(manifest.animations[animName] ?? [])
    .map(f => f.startsWith('/') ? f : `${manifest.assetPath}${animName}/${f}`);
}

/**
 * Procesa (una sola vez por partida del navegador) las texturas de un luchador y
 * registra todas sus animaciones con el prefijo de su id.
 */
export function createCharacterLoader(scene: Phaser.Scene, manifest: CharacterManifest, registry = new AnimationRegistry()) {
  const loader = new SpriteSheetLoader(scene, registry, manifest.characterId, manifest.assetPath, null, manifest.spriteSheet);
  for (const animName of Object.keys(manifest.animations)) {
    loader.loadAnimationFromUrls(animName, animationUrls(manifest, animName));
  }
  return { registry, loader };
}

/**
 * Crea un alias de un luchador ya procesado (por ejemplo, el rival cuando ambos
 * eligen al mismo personaje). Reutiliza las texturas sin volver a recortarlas.
 */
export function createAliasLoader(scene: Phaser.Scene, aliasId: string, manifest: CharacterManifest) {
  const registry = new AnimationRegistry();
  const loader = new SpriteSheetLoader(scene, registry, aliasId, manifest.assetPath, manifest.characterId, manifest.spriteSheet);
  for (const [animName, files] of Object.entries(manifest.animations)) {
    loader.loadAnimationFromUrls(animName, files ?? []);
  }
  return { registry, loader };
}
