// ============================================================
// NetHost — The host side of a network match: guests' buttons in, snapshots out (NET-LAN)
// ============================================================

import Phaser from 'phaser';
import type { Fighter } from '../characters/Fighter';
import type { InputState } from '../input/InputManager';
import { LanClient, LanMessage } from './LanClient';
import { RemoteInput } from './RemoteInput';
import type { CompletoSnapshot } from '../combat/CompletoItem';
import type { PickupKind } from '../combat/ArenaPickups';
import type { WaveStyle } from '../combat/SonicWave';
import type { SuperSync } from '../combat/SuperMove';
import type { PetKind } from '../combat/PetAssists';
import type { SnapProp } from '../systems/StageProps';

/** Which seat each guest plays. */
export interface NetSeat { slot: number; peer: string }

/** What the host passes to a fight scene. */
export interface NetConfig { role: 'host'; seats: NetSeat[]; setup?: unknown }

/** One fighter as the guests draw it. */
export interface SnapFighter {
  k: string; x: number; y: number; fx: boolean; tint: number; a: number; v: boolean; s: number; sy: number; d: number;
  hp: number; mhp: number; e: number; pct: number; st: number; state: string;
  waves: [number, number, number, WaveStyle?, number?][];
  boost?: boolean;
  attackBoost?: boolean;
}

export interface SnapPickup { id: number; k: PickupKind; x: number; y: number; t: number; armed?: boolean }
export interface SnapAssist { pet: PetKind; cd: number; max: number; active: boolean }

export interface Snapshot {
  pets?: import('../combat/PetAssists').PetPose[];
  assists?: [SnapAssist, SnapAssist];
  props?: SnapProp[];
  type: 'snap'; kind: 'classic' | 'caidaLibre'; phase: string; time: number; cam: { x: number; y: number; zoom: number };
  stage?: number; round?: number; wins?: [number, number]; f: SnapFighter[];
  ev: { k: string; x: number; y: number; s?: string; c?: string }[];
  winner?: string | null; super?: boolean; superInfo?: SuperSync | null;
  winnerSlot?: number; winnerTeam?: 0 | 1;
  item?: CompletoSnapshot | null; pickups?: SnapPickup[]; worldTime?: number; kos?: number[]; note?: string;
}

/** Snapshots per second sent to the guests (about every other frame). */
const SNAP_MS = 1000 / 30;

export function snapFighter(f: Fighter, stocks = 0): SnapFighter {
  const s = f.sprite;
  return {
    k: s.texture.key, x: Math.round(f.x), y: Math.round(f.y), fx: s.flipX, tint: s.tintTopLeft, a: s.alpha, v: s.visible,
    s: s.scaleX, sy: s.scaleY, d: s.depth, hp: f.currentHealth, mhp: f.maxHealth, e: Math.floor(f.energy), pct: Math.floor(f.percent),
    st: stocks, state: f.combatState.state,
    waves: f.sonicWaves.filter(w => w.active).map(w => [Math.round(w.x), Math.round(w.y), w.direction, w.style, Math.round(w.ageMs)]),
    ...(f.boosted ? { boost: true } : {}),
    ...(f.attackBoosted ? { attackBoost: true } : {}),
  };
}

export class NetHost {
  private readonly inputs = new Map<number, RemoteInput>();
  private readonly offs: (() => void)[] = [];
  private events: Snapshot['ev'] = [];
  private sinceSnap = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly client: LanClient, readonly seats: NetSeat[],
    onPeerLeft: (slot: number) => void) {
    for (const seat of seats) this.inputs.set(seat.slot, new RemoteInput());
    this.offs.push(client.on('relay', (message: LanMessage) => {
      const data = message.data as { type?: string; state?: Partial<InputState>; t?: number } | undefined;
      if (data?.type === 'ping' && typeof data.t === 'number' && message.from) {
        this.client.relay({ type: 'pong', t: data.t }, String(message.from));
        return;
      }
      const seat = seats.find(s => s.peer === message.from);
      if (seat && data?.type === 'input' && data.state) this.inputs.get(seat.slot)?.push(data.state);
    }));
    this.offs.push(client.on('peer-left', (message: LanMessage) => {
      const seat = seats.find(s => s.peer === message.id);
      if (seat) onPeerLeft(seat.slot);
    }));
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  /** The remote buttons of a seat, to give to its PlayerFighter. */
  inputFor(slot: number): RemoteInput | undefined { return this.inputs.get(slot); }

  /** A moment the guests should hear and see (a hit). */
  event(e: Snapshot['ev'][number]): void { if (this.events.length < 16) this.events.push(e); }

  /** Sends the state about 30 times per second (`force` for the last one of a match). */
  update(delta: number, build: () => Omit<Snapshot, 'ev' | 'type'>, force = false): void {
    this.sinceSnap += delta;
    if (!force && this.sinceSnap < SNAP_MS) return;
    this.sinceSnap = 0;
    this.client.relay({ type: 'snap', ...build(), ev: this.events });
    this.events = [];
  }

  destroy(): void { this.offs.forEach(off => off()); this.offs.length = 0; }
}
