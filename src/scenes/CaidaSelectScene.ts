// ============================================================
// CaidaSelectScene — Selection of «Caída Libre»: up to six seats (person or CPU), map, stocks and
// time (FUN-11)
// ============================================================

import Phaser from 'phaser';
import { CPU_DIFFICULTIES, CpuDifficulty, GAME_CONFIG, ITEM_MODES, ItemMode, normalizeDifficulty, normalizeItemMode } from '../config/gameConfig';
import { FIGHTER_PALETTES, FIGHTER_ROSTER, FighterChoice, fighterPalette, normalizeChoice, rosterEntry } from '../config/roster';
import { menuArtKey, playUiSound } from '../config/characters';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio } from '../systems/GameAudio';
import { announce } from '../systems/Announcer';
import { platformMap } from '../systems/PlatformWorld';
import { drawArcadeBackdrop } from '../ui/PanelChrome';
import { ensureFaceTexture } from '../ui/selection/fighterFaces';
import { SLOT_COLORS } from '../ui/PlatformArena';
import { FONT_IMPACT, FONT_UI } from '../ui/fonts';
import { C, CSS } from '../ui/theme';
import type { PlaySetup } from './ModeSelectScene';
import type { SlotSetup } from './CaidaLibreScene';

/** One seat of the match: a fighter and whether a person or the CPU plays it. */
export interface Seat { characterId: string; human: boolean }

/** Time limits offered (seconds; 0 = none). */
const TIMES = [0, 120, 180, 300];
const ITEM_LABELS: Record<ItemMode, string> = { all: 'Todos', completo: 'Completo', none: 'Ninguno' };

/**
 * Seat controls for the fight: people take J1, J2 (their keyboards, pads and touch) and then the
 * 3rd, 4th… gamepads; the rest is the CPU. Repeated fighters get other colours.
 */
export function seatsToSlots(seats: Seat[]): SlotSetup[] {
  let person = 0;
  const seen = new Map<string, number>();
  return seats.map(seat => {
    const copies = seen.get(seat.characterId) ?? 0; seen.set(seat.characterId, copies + 1);
    const paletteId = FIGHTER_PALETTES[copies % FIGHTER_PALETTES.length].id;
    if (!seat.human) return { characterId: seat.characterId, paletteId, control: 'cpu' };
    const n = person++;
    return n === 0 ? { characterId: seat.characterId, paletteId, control: 'p1' }
      : n === 1 ? { characterId: seat.characterId, paletteId, control: 'p2' }
        : { characterId: seat.characterId, paletteId, control: 'pad', pad: n };
  });
}

export class CaidaSelectScene extends Phaser.Scene {
  seats: Seat[] = [];
  active = 0;
  map = 0;
  stocks: number = GAME_CONFIG.PLATFORM.STOCKS.DEFAULT;
  timeLimit = 0;
  difficulty: CpuDifficulty = 'normal';
  items: ItemMode = 'all';
  private returnData: Record<string, unknown> = {};
  private content!: Phaser.GameObjects.Container;

  constructor() { super({ key: 'CaidaSelectScene' }); }

  init(data: Record<string, unknown> & { setup?: PlaySetup; playerChoice?: FighterChoice; difficulty?: string; seats?: Seat[]; map?: number; stocks?: number; time?: number; items?: string }): void {
    this.returnData = { ...(data ?? {}) };
    const setup = data?.setup ?? { kind: 'caidaLibre', where: 'local', humans: 1, fighters: 4 };
    const first = normalizeChoice(data?.playerChoice).characterId;
    const others = FIGHTER_ROSTER.map(f => f.id).filter(id => id !== first);
    this.seats = data?.seats?.length ? data.seats.map(s => ({ ...s }))
      : Array.from({ length: setup.fighters }, (_, i) => ({ characterId: i === 0 ? first : others[(i - 1) % others.length], human: i < setup.humans }));
    this.active = 0;
    this.map = data?.map ?? 0;
    this.stocks = data?.stocks ?? GAME_CONFIG.PLATFORM.STOCKS.DEFAULT;
    this.timeLimit = data?.time ?? 0;
    this.difficulty = normalizeDifficulty(data?.difficulty);
    this.items = normalizeItemMode(data?.items);
  }

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    announce(this, 'select');
    drawArcadeBackdrop(this, 0.8);
    this.content = this.add.container(0, 0);
    const key = (name: string, action: () => void) => this.input.keyboard!.on('keydown-' + name, (event: KeyboardEvent) => {
      event.preventDefault(); if (!event.repeat) action();
    });
    for (const k of ['LEFT', 'A']) key(k, () => this.moveSeat(-1));
    for (const k of ['RIGHT', 'D']) key(k, () => this.moveSeat(1));
    for (const k of ['UP', 'W', 'Q']) key(k, () => this.cycleFighter(-1));
    for (const k of ['DOWN', 'S', 'E']) key(k, () => this.cycleFighter(1));
    key('X', () => this.toggleHuman(this.active));
    key('B', () => this.cycleMap());
    key('V', () => this.cycleStocks());
    key('T', () => this.cycleTime());
    key('C', () => this.cycleDifficulty());
    key('G', () => this.cycleItems());
    for (const k of ['ENTER', 'SPACE']) key(k, () => this.start());
    key('ESC', () => this.back());
    this.render();
  }

  private get touch(): boolean { return this.game.device.input.touch || navigator.maxTouchPoints > 0; }

  moveSeat(dir: number): void { this.active = Phaser.Math.Wrap(this.active + dir, 0, this.seats.length); playUiSound(this, 'menu-move', 0.4); this.render(); }
  cycleFighter(dir: number): void {
    const ids = FIGHTER_ROSTER.map(f => f.id), seat = this.seats[this.active];
    seat.characterId = ids[Phaser.Math.Wrap(ids.indexOf(seat.characterId) + dir, 0, ids.length)];
    playUiSound(this, 'menu-move', 0.4); this.render();
  }
  /** Person ↔ CPU. Seat 1 (J1) is always a person. */
  toggleHuman(i: number): void { if (i > 0) { this.seats[i].human = !this.seats[i].human; this.render(); } }
  cycleMap(): void { this.map = (this.map + 1) % GAME_CONFIG.PLATFORM.MAPS.length; this.render(); }
  cycleStocks(): void { const { MIN, MAX } = GAME_CONFIG.PLATFORM.STOCKS; this.stocks = this.stocks >= MAX ? MIN : this.stocks + 1; this.render(); }
  cycleTime(): void { this.timeLimit = TIMES[(TIMES.indexOf(this.timeLimit) + 1) % TIMES.length]; this.render(); }
  cycleDifficulty(): void { this.difficulty = CPU_DIFFICULTIES[(CPU_DIFFICULTIES.indexOf(this.difficulty) + 1) % CPU_DIFFICULTIES.length]; this.render(); }
  cycleItems(): void { this.items = ITEM_MODES[(ITEM_MODES.indexOf(this.items) + 1) % ITEM_MODES.length]; this.render(); }

  private back(): void { this.scene.start('ModeSelectScene', { ...this.returnData, lastMode: 'caidaLibre' }); }

  /** The match data for CaidaLibreScene. */
  matchData() {
    const slots = seatsToSlots(this.seats);
    return {
      ...this.returnData,
      rules: {
        kind: 'caidaLibre', stocks: this.stocks, timeLimit: this.timeLimit || null, fighters: this.seats.length, map: this.map,
        ...(this.items !== 'all' ? { items: this.items } : {}),
      },
      mode: slots.some(s => s.control === 'p2') ? 'versus' : 'cpu', difficulty: this.difficulty, slots,
      playerChoice: { characterId: this.seats[0].characterId, paletteId: 'original' },
      opponentChoice: { characterId: this.seats[1].characterId, paletteId: slots[1].paletteId ?? 'original' },
      seats: this.seats.map(s => ({ ...s })), map: this.map, stocks: this.stocks, time: this.timeLimit, items: this.items,
    };
  }

  private start(): void {
    playUiSound(this, 'menu-whoosh', 0.5);
    this.scene.start('CaidaLibreScene', this.matchData());
  }

  private button(x: number, y: number, w: number, label: string, name: string, action: () => void, primary = false): void {
    const h = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 52;
    const bg = this.add.rectangle(x, y, w, h, primary ? C.primary : 0x1f6fd6, primary ? 1 : 0.6).setStrokeStyle(2, 0x7fd4ff, 0.8)
      .setName(name).setInteractive({ useHandCursor: true });
    bg.on('pointerdown', action);
    this.content.add([bg, this.add.text(x, y, label, {
      fontFamily: primary ? FONT_IMPACT : FONT_UI, fontSize: primary ? '28px' : '17px', fontStyle: primary ? 'normal' : 'bold', color: '#ffffff',
    }).setOrigin(0.5)]);
  }

  private render(): void {
    this.content.removeAll(true);
    const W = GAME_CONFIG.WIDTH, add = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.content.add(o); return o; };
    add(this.add.text(48, 24, 'CAÍDA LIBRE', { fontFamily: FONT_IMPACT, fontSize: '48px', color: '#fff7ec' }));
    add(this.add.text(52, 84, 'Toca una cara para el puesto marcado · toca «Jugador / CPU» para cambiarlo', {
      fontFamily: FONT_UI, fontSize: '17px', color: '#7fd4ff',
    }));
    // The roster: tap a face to give it to the highlighted seat.
    const tile = this.touch ? 84 : 76, step = tile + 8;
    FIGHTER_ROSTER.forEach((fighter, i) => {
      const x = W / 2 + (i - (FIGHTER_ROSTER.length - 1) / 2) * step, y = 160;
      const frame = add(this.add.rectangle(x, y, tile, tile, C.ivory, 0.35).setStrokeStyle(2, C.ivory, 0.8)
        .setName(`caida-pick-${fighter.id}`).setInteractive({ useHandCursor: true }));
      frame.on('pointerdown', () => { this.seats[this.active].characterId = fighter.id; this.render(); });
      const face = ensureFaceTexture(this, fighter.id);
      if (face) add(this.add.image(x, y, face).setDisplaySize(tile - 6, tile - 6));
      add(this.add.text(x, y + tile / 2 - 4, fighter.name.toUpperCase(), { fontFamily: FONT_UI, fontSize: '12px', fontStyle: 'bold', color: CSS.ivory, backgroundColor: '#121114' }).setOrigin(0.5, 1));
    });
    // The seats.
    const n = this.seats.length, gap = 10, cardW = Math.min(190, (W - 60 - gap * (n - 1)) / n), cardH = 230;
    const left = (W - (cardW * n + gap * (n - 1))) / 2;
    let person = 0;
    this.seats.forEach((seat, i) => {
      const x = left + i * (cardW + gap) + cardW / 2, y = 345, color = SLOT_COLORS[i % SLOT_COLORS.length], on = i === this.active;
      const tag = seat.human ? `J${++person}` : 'CPU';
      const card = add(this.add.rectangle(x, y, cardW, cardH, C.ink, on ? 0.85 : 0.55).setStrokeStyle(on ? 5 : 2, color, on ? 1 : 0.7)
        .setName(`caida-seat-${i}`).setInteractive({ useHandCursor: true }));
      card.on('pointerdown', () => { this.active = i; this.render(); });
      const art = menuArtKey(seat.characterId);
      if (this.textures.exists(art)) {
        const image = add(this.add.image(x, y + 52, art).setOrigin(0.5, 1));
        const scale = Math.min((cardH - 90) / image.height, (cardW - 16) / image.width);
        image.setScale(scale).setTint(fighterPalette({ characterId: seat.characterId, paletteId: seatsToSlots(this.seats)[i].paletteId ?? 'original' }).tint);
      }
      add(this.add.text(x, y + 58, rosterEntry(seat.characterId).name.toUpperCase(), { fontFamily: FONT_IMPACT, fontSize: '22px', color: CSS.ivory }).setOrigin(0.5, 0));
      // Person / CPU chip (J1 is always a person).
      const chipH = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 34;
      const chip = add(this.add.rectangle(x, y + cardH / 2 + chipH / 2 + 6, cardW, chipH, color, seat.human ? 1 : 0.35)
        .setName(`caida-control-${i}`).setInteractive({ useHandCursor: i > 0 }));
      chip.on('pointerdown', () => this.toggleHuman(i));
      add(this.add.text(x, chip.y, seat.human ? `${tag} · Jugador` : 'CPU', { fontFamily: FONT_UI, fontSize: '17px', fontStyle: 'bold', color: '#121114' }).setOrigin(0.5));
    });
    // Match settings and buttons.
    const y1 = this.touch ? 560 : 548, y2 = this.touch ? 652 : 620;
    const bw = 232, stepX = 244;
    this.button(W / 2 - stepX * 2, y1, bw, `Mapa: ${platformMap(this.map).name}`, 'caida-map', () => this.cycleMap());
    this.button(W / 2 - stepX, y1, bw, `Vidas: ${this.stocks}`, 'caida-stocks', () => this.cycleStocks());
    this.button(W / 2, y1, bw, `Tiempo: ${this.timeLimit ? `${this.timeLimit / 60} min` : 'Sin límite'}`, 'caida-time', () => this.cycleTime());
    this.button(W / 2 + stepX, y1, bw, `Objetos: ${ITEM_LABELS[this.items]}`, 'caida-items', () => this.cycleItems());
    this.button(W / 2 + stepX * 2, y1, bw, `CPU: ${GAME_CONFIG.CPU_DIFFICULTY[this.difficulty].label}`, 'caida-difficulty', () => this.cycleDifficulty());
    this.button(W / 2 - 230, y2, 300, 'Volver', 'caida-back', () => this.back());
    this.button(W / 2 + 230, y2, 300, '¡A pelear!', 'caida-start', () => this.start(), true);
    if (!this.touch) add(this.add.text(W / 2, 690, '← → Puesto   ↑ ↓ / Q E Luchador   X Jugador/CPU   B Mapa   V Vidas   T Tiempo   G Objetos   C CPU   Enter Pelear   Esc Volver', {
      fontFamily: FONT_UI, fontSize: '13px', color: '#d3dce2',
    }).setOrigin(0.5, 0.5));
  }
}
