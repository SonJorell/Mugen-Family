// ============================================================
// main.ts — Entry point
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from './config/gameConfig';
import { BootScene } from './scenes/BootScene';
import { PreloadScene } from './scenes/PreloadScene';
import { MenuScene } from './scenes/MenuScene';
import { FightScene } from './scenes/FightScene';
import { CaidaLibreScene } from './scenes/CaidaLibreScene';
import { ModeSelectScene } from './scenes/ModeSelectScene';
import { CaidaSelectScene } from './scenes/CaidaSelectScene';
import { LobbyScene } from './scenes/LobbyScene';
import { NetViewScene } from './scenes/NetViewScene';
import { CharacterTestScene } from './scenes/CharacterTestScene';
import { PauseScene } from './scenes/PauseScene';
import { SelectionScene } from './scenes/SelectionScene';
import { SettingsScene } from './scenes/SettingsScene';
import { ArcadeScene } from './scenes/ArcadeScene';
import { CreditsScene } from './scenes/CreditsScene';
import { ControlsScene } from './scenes/ControlsScene';
import { StatsScene } from './scenes/StatsScene';
import { TutorialScene } from './scenes/TutorialScene';
import { TournamentScene } from './scenes/TournamentScene';
import { ASSET_BASE } from './config/assetBase';
import { installMobileShell } from './systems/MobileShell';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: GAME_CONFIG.WIDTH,
  height: GAME_CONFIG.HEIGHT,
  parent: 'game-container',
  backgroundColor: '#121114',
  transparent: true,
  pixelArt: false,
  antialias: true,
  roundPixels: false,
  scene: [
    BootScene,
    PreloadScene,
    MenuScene,
    SelectionScene,
    FightScene,
    CaidaLibreScene,
    ModeSelectScene,
    CaidaSelectScene,
    LobbyScene,
    NetViewScene,
    CharacterTestScene,
    PauseScene,
    SettingsScene,
    ArcadeScene,
    CreditsScene,
    ControlsScene,
    StatsScene,
    TutorialScene,
    TournamentScene,
  ],
  // Every /assets/... URL is loaded under Vite's base path (GitHub Pages serves from a subfolder).
  loader: { baseURL: ASSET_BASE },
  // Gamepads: the first pad drives player 1, the second one player 2.
  input: { gamepad: true },
  scale: {
    mode: Phaser.Scale.FIT,
    // #game-container already centres the canvas with flexbox; Phaser's own margins would add a second
    // offset, shifting the game off the video background and cutting its right edge.
    autoCenter: Phaser.Scale.NO_CENTER,
    fullscreenTarget: 'game-container',
  },
  render: {
    pixelArt: false,
    antialias: true,
    antialiasGL: false,
    roundPixels: false,
  },
};

const game = new Phaser.Game(config);
installMobileShell(game);

// PWA (MOB-06): only in the top-level build (skip inside third-party iframes like itch.io so
// precache.json doesn't compete with initial game downloads). Relative so BASE_PATH still works.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.self === window.top) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('./sw.js').catch(() => undefined); });
}
