// ============================================================
// FighterLoading — Downloads a fight's fighters on demand behind the loading screen (MOB-01)
// ============================================================

import Phaser from 'phaser';
import { linearFilterKeys, queueFightAssets } from '../config/characters';
import { LoadingScreen } from './LoadingScreen';

/**
 * Call from a scene's preload(). Queues what these fighters still miss (sprites, super portrait,
 * super files and, for fights, the fight music) and shows the loading screen while it downloads;
 * the screen is removed before create(). With everything already in memory (a rematch) it does
 * nothing. Returns how many files were queued.
 */
export function preloadFighters(scene: Phaser.Scene, characterIds: string[], options: { fightAudio?: boolean } = {}): number {
  const queued = queueFightAssets(scene, characterIds, options);
  if (!queued) return 0;
  const loading = new LoadingScreen(scene);
  scene.load.once(Phaser.Loader.Events.COMPLETE, () => {
    loading.destroy();
    for (const key of linearFilterKeys()) {
      if (scene.textures.exists(key)) scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
  });
  return queued;
}
