// ============================================================
// PreloadScene — Loads all assets, shows progress bar
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { SCENERY_ASSETS } from '../config/stageRoute';
import { LoadingScreen } from '../ui/LoadingScreen';
import { ANNOUNCER_LINES, announcerKey } from '../systems/Announcer';
import { FIGHTER_ROSTER } from '../config/roster';
import { CharacterManifest, isValidManifest, linearFilterKeys, manifestKey, menuArtKey, queueAnimationFrames, UI_SOUNDS } from '../config/characters';
import { FONT_UI } from '../ui/fonts';
import { C, CSS, drawGlass } from '../ui/theme';
import { preloadPetIcons } from '../combat/PetAssists';
import { CLASSIC_CARD_KEY, LOCURA_CARD_KEY } from '../ui/menu/ModeCardsArt';
import { ARICA_MAP_KEY } from '../config/arcade';

export class PreloadScene extends Phaser.Scene {
  private manifests: CharacterManifest[] = [];
  private failed = false;
  private loading!: LoadingScreen;

  constructor() {
    super({ key: 'PreloadScene' });
  }

  preload(): void {
    this.failed = false;
    this.loading = new LoadingScreen(this);
    // The manifests are a handful of tiny files: they fill the first few percent of the bar.
    this.loading.setPhase(0, 0.04);
    this.load.on('loaderror', () => { this.failed = true; });

    // Load every roster manifest
    for (const fighter of FIGHTER_ROSTER) this.load.json(manifestKey(fighter.id), fighter.manifestPath);

    // We can't dynamically load files without the manifest, so on complete
    // we'll chain a second load phase
    this.load.on('complete', this.onFirstLoadComplete, this);
  }

  private onFirstLoadComplete(): void {
    this.load.off('complete', this.onFirstLoadComplete, this);

    this.manifests = [];
    for (const fighter of FIGHTER_ROSTER) {
      const manifest = this.cache.json.get(manifestKey(fighter.id));
      if (!isValidManifest(manifest) || manifest.characterId !== fighter.id) {
        console.error(`[PreloadScene] Invalid manifest for ${fighter.id}`);
        this.showLoadError();
        return;
      }
      this.manifests.push(manifest);
    }

    // Queue stage images and the layered title-screen artwork.
    GAME_CONFIG.STAGES.forEach(stage => {
      this.load.image(stage.textureKey, stage.imagePath);
    });
    for (const part of SCENERY_ASSETS) this.load.image('arica-' + part, '/assets/stages/arica/layers/' + part + '.webp');
    preloadPetIcons(this);
    this.load.image('menu_arica_coast', '/assets/menu/arica-coast.webp');
    this.load.image(ARICA_MAP_KEY, '/assets/menu/arica-arcade-map.webp');
    this.load.image(CLASSIC_CARD_KEY, '/assets/menu/mode-classic.webp');
    this.load.image(LOCURA_CARD_KEY, '/assets/menu/mode-locura.webp');
    for (const fighter of FIGHTER_ROSTER) this.load.image(menuArtKey(fighter.id), fighter.menuArtPath);
    for (const key of ['hit-light', 'hit-heavy', 'hit-special', 'hit-block', 'voice-canto', 'music-menu', ...UI_SOUNDS, ...ANNOUNCER_LINES.map(announcerKey)]) {
      this.load.audio(key, `/assets/audio/${key}.wav`);
    }
    // The native HTML video owns loading and playback; avoid downloading it twice.

    // Only each fighter's IDLE here (the versus screen shows it). The other animations, the super
    // portrait and the super's own files load when a fight with that fighter starts (FightScene).
    this.manifests.forEach(manifest => queueAnimationFrames(this, manifest, anim => anim === 'IDLE'));
    this.loading.setPhase(0.04, 1);

    this.load.on('complete', () => {
      if (this.failed) {
        this.showLoadError();
        return;
      }
      for (const key of ['menu_arica_coast', ARICA_MAP_KEY, CLASSIC_CARD_KEY, LOCURA_CARD_KEY, ...linearFilterKeys(), ...GAME_CONFIG.STAGES.map(stage => stage.textureKey)]) {
        if (this.textures.exists(key)) this.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
      this.scene.start('MenuScene', { manifest: this.manifests[0] });
    });

    this.load.start();
  }

  private showLoadError(): void {
    this.add.rectangle(GAME_CONFIG.WIDTH / 2, GAME_CONFIG.HEIGHT / 2, GAME_CONFIG.WIDTH, GAME_CONFIG.HEIGHT, C.ink, 0.6).setDepth(9);
    drawGlass(this.add.graphics(), GAME_CONFIG.WIDTH / 2 - 400, GAME_CONFIG.HEIGHT / 2 - 125, 800, 250, { alpha: 0.92, chamfer: 18, shadow: 4 }).setDepth(10);
    this.add.text(GAME_CONFIG.WIDTH / 2, 320, 'No se pudieron cargar los archivos del juego.\nComprueba la conexión y vuelve a intentarlo.', {
      fontFamily: FONT_UI, fontSize: '22px', fontStyle: 'bold', color: CSS.ink, align: 'center',
    }).setOrigin(0.5).setDepth(11);
    this.add.text(GAME_CONFIG.WIDTH / 2, 410, 'Reintentar · Enter', {
      fontFamily: FONT_UI, fontStyle: 'bold', fontSize: '26px', color: CSS.primary,
    }).setOrigin(0.5).setDepth(11).setInteractive({ useHandCursor: true }).on('pointerdown', () => window.location.reload());
    this.input.keyboard?.once('keydown-ENTER', () => window.location.reload());
  }
}
