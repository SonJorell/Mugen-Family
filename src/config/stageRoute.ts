import { GAME_CONFIG } from './gameConfig';

// A compressed waterfront loop. Registry indices stay stable for saved matches and the classic arenas.
const routeIds = ['arica_morro', 'arica_catedral', 'arica_estacion', 'arica_sanjose', 'arica_chinchorro', 'arica_muelle'];
export const ARICA_ROUTE = routeIds.map(id => GAME_CONFIG.STAGES.findIndex(stage => stage.id === id));
export const REGIONAL_STAGES = GAME_CONFIG.STAGES.map((_, i) => i).filter(i => ARICA_ROUTE.includes(i));
export const CLASSIC_STAGES = GAME_CONFIG.STAGES.map((_, i) => i).filter(i => !ARICA_ROUTE.includes(i));

export function neighbouringStage(index: number, direction: 1 | -1): number | undefined {
  const i = ARICA_ROUTE.indexOf(index);
  return i < 0 ? undefined : ARICA_ROUTE[(i + direction + ARICA_ROUTE.length) % ARICA_ROUTE.length];
}

export const STAGE_INTERACTION = {
  edge: 155, travelMs: 780, crossingMs: 310, grabPriority: 150, pickupRadius: 96,
  slots: [385, 1510], throwSpeed: 690, throwLift: -190, gravity: 925, radius: 22,
};
export type StageProp = 'buoy' | 'ball' | 'crate';
export const SECTOR_PROPS: Record<string, readonly [StageProp, StageProp]> = {
  arica_morro: ['buoy', 'crate'], arica_chinchorro: ['ball', 'ball'], arica_catedral: ['crate', 'ball'],
  arica_muelle: ['buoy', 'crate'], arica_estacion: ['crate', 'crate'], arica_sanjose: ['ball', 'buoy'],
};
export const SCENERY_ASSETS = ['buoy', 'ball', 'crate', 'boat', 'pennants', 'palm', 'gull-up', 'gull-level', 'gull-down'];
