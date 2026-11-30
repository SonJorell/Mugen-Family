// ============================================================
// CaidaSelectScene — Selection of «Caída Libre»: 2–6 live adjustable seats
// (person or CPU), visual map platform silhouette preview, teams, palettes & rules.
// ============================================================

import Phaser from 'phaser';
import { CPU_DIFFICULTIES, CpuDifficulty, GAME_CONFIG, ITEM_MODES, ItemMode, normalizeDifficulty, normalizeItemMode } from '../config/gameConfig';
import { FIGHTER_PALETTES, FIGHTER_ROSTER, FighterChoice, fighterPalette, normalizeChoice, rosterEntry } from '../config/roster';
import { menuArtKey, playUiSound } from '../config/characters';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio } from '../systems/GameAudio';
import { announce } from '../systems/Announcer';
import { PlatformWorld, platformMap } from '../systems/PlatformWorld';
import { drawArcadeBackdrop, hardShadow } from '../ui/PanelChrome';
import { ensureFaceTexture } from '../ui/selection/fighterFaces';
import { SLOT_COLORS, TEAM_COLORS } from '../ui/PlatformArena';
import { isTouchDevice } from '../ui/TouchControls';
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
 * 3rd, 4th… gamepads; the rest is the CPU. Repeated fighters get other colours unless picked explicitly.
 */
export function seatsToSlots(seats: Seat[], palettes: (string | undefined)[] = [], teams = false, seatTeams: (0 | 1)[] = []): SlotSetup[] {
  let person = 0;
  const seen = new Map<string, number>();
  return seats.map((seat, i) => {
    const copies = seen.get(seat.characterId) ?? 0; seen.set(seat.characterId, copies + 1);
    const paletteId = palettes[i] ?? FIGHTER_PALETTES[copies % FIGHTER_PALETTES.length].id;
    const team: 0 | 1 | undefined = teams ? (seatTeams[i] ?? (i % 2 === 0 ? 0 : 1)) : undefined;
    const extra = team !== undefined ? { team } : {};
    if (!seat.human) return { characterId: seat.characterId, paletteId, control: 'cpu', ...extra };
    const n = person++;
    return n === 0 ? { characterId: seat.characterId, paletteId, control: 'p1', ...extra }
      : n === 1 ? { characterId: seat.characterId, paletteId, control: 'p2', ...extra }
        : { characterId: seat.characterId, paletteId, control: 'pad', pad: n, ...extra };
  });
}

export class CaidaSelectScene extends Phaser.Scene {
  seats: Seat[] = [];
  seatPalettes: (string | undefined)[] = [];
  seatTeams: (0 | 1)[] = [];
  teams = false;
  active = 0;
  map = 0;
  stocks: number = GAME_CONFIG.PLATFORM.STOCKS.DEFAULT;
  timeLimit = 0;
  difficulty: CpuDifficulty = 'normal';
  items: ItemMode = 'all';
  private returnData: Record<string, unknown> = {};
  private content!: Phaser.GameObjects.Container;

  constructor() { super({ key: 'CaidaSelectScene' }); }

  init(data: Record<string, unknown> & { setup?: PlaySetup; playerChoice?: FighterChoice; difficulty?: string; seats?: Seat[]; seatPalettes?: (string | undefined)[]; seatTeams?: (0 | 1)[]; teams?: boolean; map?: number; stocks?: number; time?: number; items?: string }): void {
    this.returnData = { ...(data ?? {}) };
    const setup = data?.setup ?? { kind: 'caidaLibre', where: 'local', humans: 1, fighters: 4 };
    const first = normalizeChoice(data?.playerChoice).characterId;
    const others = FIGHTER_ROSTER.map(f => f.id).filter(id => id !== first);
    this.seats = data?.seats?.length ? data.seats.map(s => ({ ...s }))
      : Array.from({ length: setup.fighters }, (_, i) => ({ characterId: i === 0 ? first : others[(i - 1) % others.length], human: i < setup.humans }));
    this.seatPalettes = this.seats.map((_, i) => data?.seatPalettes?.[i]);
    this.seatTeams = this.seats.map((_, i) => data?.seatTeams?.[i] ?? (i % 2 === 0 ? 0 : 1));
    this.teams = Boolean(data?.teams) && this.seats.length >= 3;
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
    drawArcadeBackdrop(this, 0.78);
    this.content = this.add.container(0, 0);
    const key = (name: string, action: () => void) => this.input.keyboard!.on('keydown-' + name, (event: KeyboardEvent) => {
      event.preventDefault(); if (!event.repeat) action();
    });
    for (const k of ['LEFT', 'A']) key(k, () => this.moveSeat(-1));
    for (const k of ['RIGHT', 'D']) key(k, () => this.moveSeat(1));
    for (const k of ['UP', 'W', 'Q']) key(k, () => this.cycleFighter(-1));
    for (const k of ['DOWN', 'S', 'E']) key(k, () => this.cycleFighter(1));
    key('X', () => this.toggleHuman(this.active));
    key('P', () => this.cyclePalette(this.active));
    key('R', () => this.randomSeat(this.active));
    key('M', () => this.toggleTeams());
    key('B', () => this.cycleMap());
    key('V', () => this.cycleStocks());
    key('T', () => this.cycleTime());
    key('C', () => this.cycleDifficulty());
    key('G', () => this.cycleItems());
    key('PLUS', () => this.addSeat());
    key('MINUS', () => this.removeSeat());
    for (const k of ['ENTER', 'SPACE']) key(k, () => this.start());
    key('ESC', () => this.back());
    this.render();
  }

  private get touch(): boolean { return isTouchDevice(this.game); }

  moveSeat(dir: number): void { this.active = Phaser.Math.Wrap(this.active + dir, 0, this.seats.length); playUiSound(this, 'menu-move', 0.4); this.render(); }
  cycleFighter(dir: number): void {
    const ids = FIGHTER_ROSTER.map(f => f.id), seat = this.seats[this.active];
    seat.characterId = ids[Phaser.Math.Wrap(ids.indexOf(seat.characterId) + dir, 0, ids.length)];
    playUiSound(this, 'menu-move', 0.4); this.render();
  }
  randomSeat(i: number): void {
    const seat = this.seats[i];
    if (!seat) return;
    const others = FIGHTER_ROSTER.filter(f => f.id !== seat.characterId);
    const pick = others[Math.floor(Math.random() * others.length)] ?? FIGHTER_ROSTER[0];
    seat.characterId = pick.id;
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }
  /** Adds a new CPU seat directly on this screen (up to MAX_FIGHTERS = 6). */
  addSeat(): void {
    if (this.seats.length >= GAME_CONFIG.PLATFORM.MAX_FIGHTERS) return;
    const used = new Set(this.seats.map(s => s.characterId));
    const next = FIGHTER_ROSTER.find(f => !used.has(f.id))?.id ?? FIGHTER_ROSTER[this.seats.length % FIGHTER_ROSTER.length].id;
    const idx = this.seats.length;
    this.seats.push({ characterId: next, human: false });
    this.seatPalettes.push(undefined);
    this.seatTeams.push(idx % 2 === 0 ? 0 : 1);
    this.active = idx;
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }
  /** Removes the last seat (down to 2 fighters) without forcing the player back to ModeSelect. */
  removeSeat(): void {
    if (this.seats.length <= 2) return;
    this.seats.pop();
    this.seatPalettes.pop();
    this.seatTeams.pop();
    if (this.seats.length < 3) this.teams = false;
    this.active = Math.min(this.active, this.seats.length - 1);
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }
  cyclePalette(i: number): void {
    const ids = FIGHTER_PALETTES.map(p => p.id);
    const current = this.seatPalettes[i] ?? seatsToSlots(this.seats, this.seatPalettes)[i].paletteId ?? 'original';
    this.seatPalettes[i] = ids[(ids.indexOf(current as typeof ids[number]) + 1) % ids.length];
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }
  toggleTeams(): void {
    if (this.seats.length < 3) return;
    this.teams = !this.teams;
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }
  toggleSeatTeam(i: number): void {
    if (!this.teams) return;
    this.seatTeams[i] = this.seatTeams[i] === 0 ? 1 : 0;
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }
  /** Person ↔ CPU. Seat 1 (J1) is always a person. */
  toggleHuman(i: number): void { if (i > 0) { this.seats[i].human = !this.seats[i].human; playUiSound(this, 'menu-move', 0.4); this.render(); } }
  cycleMap(): void { this.map = (this.map + 1) % GAME_CONFIG.PLATFORM.MAPS.length; playUiSound(this, 'menu-move', 0.4); this.render(); }
  cycleStocks(): void { const { MIN, MAX } = GAME_CONFIG.PLATFORM.STOCKS; this.stocks = this.stocks >= MAX ? MIN : this.stocks + 1; playUiSound(this, 'menu-move', 0.4); this.render(); }
  cycleTime(): void { this.timeLimit = TIMES[(TIMES.indexOf(this.timeLimit) + 1) % TIMES.length]; playUiSound(this, 'menu-move', 0.4); this.render(); }
  cycleDifficulty(): void { this.difficulty = CPU_DIFFICULTIES[(CPU_DIFFICULTIES.indexOf(this.difficulty) + 1) % CPU_DIFFICULTIES.length]; playUiSound(this, 'menu-move', 0.4); this.render(); }
  cycleItems(): void { this.items = ITEM_MODES[(ITEM_MODES.indexOf(this.items) + 1) % ITEM_MODES.length]; playUiSound(this, 'menu-move', 0.4); this.render(); }

  private back(): void { this.scene.start('ModeSelectScene', { ...this.returnData, lastMode: 'caidaLibre' }); }

  /** The match data for CaidaLibreScene. */
  matchData() {
    const slots = seatsToSlots(this.seats, this.seatPalettes, this.teams, this.seatTeams);
    return {
      ...this.returnData,
      rules: {
        kind: 'caidaLibre', stocks: this.stocks, timeLimit: this.timeLimit || null, fighters: this.seats.length, map: this.map,
        ...(this.items !== 'all' ? { items: this.items } : {}),
        ...(this.teams ? { teams: true } : {}),
      },
      mode: slots.some(s => s.control === 'p2') ? 'versus' : 'cpu', difficulty: this.difficulty, slots,
      playerChoice: { characterId: this.seats[0].characterId, paletteId: slots[0].paletteId ?? 'original' },
      opponentChoice: { characterId: this.seats[1].characterId, paletteId: slots[1].paletteId ?? 'original' },
      seats: this.seats.map(s => ({ ...s })), seatPalettes: [...this.seatPalettes], seatTeams: [...this.seatTeams],
      teams: this.teams, map: this.map, stocks: this.stocks, time: this.timeLimit, items: this.items,
    };
  }

  private start(): void {
    playUiSound(this, 'menu-whoosh', 0.5);
    this.scene.start('CaidaLibreScene', this.matchData());
  }

  private button(x: number, y: number, w: number, label: string, name: string, action: () => void, primary = false, accent?: number): void {
    const h = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 48;
    const stroke = primary ? C.gold : accent ?? C.ivory;
    hardShadow(this, x, y, w, h, 4).forEach(s => this.content.add(s));
    const bg = this.add.rectangle(x, y, w, h, primary ? C.primary : C.ink, primary ? 1 : 0.86)
      .setStrokeStyle(primary ? 2.5 : 1.5, stroke, primary ? 1 : 0.7)
      .setName(name).setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setStrokeStyle(2.5, C.gold, 1));
    bg.on('pointerout', () => bg.setStrokeStyle(primary ? 2.5 : 1.5, stroke, primary ? 1 : 0.7));
    bg.on('pointerdown', action);
    this.content.add([bg, this.add.text(x, y, label, {
      fontFamily: primary ? FONT_IMPACT : FONT_UI, fontSize: primary ? '26px' : '16px', fontStyle: primary ? 'normal' : 'bold',
      color: primary ? CSS.white : CSS.ivory,
    }).setOrigin(0.5)]);
  }

  /** Renders a crisp miniature platform diagram of the chosen map inside the Map button. */
  private renderMapButton(x: number, y: number, w: number): void {
    const h = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 54;
    const mapDef = platformMap(this.map);
    hardShadow(this, x, y, w, h, 4).forEach(s => this.content.add(s));
    const bg = this.add.rectangle(x, y, w, h, C.ink, 0.9)
      .setStrokeStyle(2, C.tertiary, 0.9).setName('caida-map').setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setStrokeStyle(2.5, C.gold, 1));
    bg.on('pointerout', () => bg.setStrokeStyle(2, C.tertiary, 0.9));
    bg.on('pointerdown', () => this.cycleMap());
    this.content.add(bg);

    // Mini platform silhouette on the left side of the button using PlatformWorld geometry
    const world = new PlatformWorld(mapDef);
    const boxW = 92, boxH = h - 12, bx = x - w / 2 + 8, by = y - boxH / 2;
    const g = this.add.graphics();
    g.fillStyle(mapDef.theme.skyTop, 0.85).fillRect(bx, by, boxW, boxH);
    g.lineStyle(1, C.ivory, 0.45).strokeRect(bx, by, boxW, boxH);
    const allPlats = world.platforms;
    const minX = Math.min(...allPlats.map(p => p.left)) - 80;
    const maxX = Math.max(...allPlats.map(p => p.right)) + 80;
    const minY = Math.min(...allPlats.map(p => p.top)) - 80;
    const maxY = Math.max(...allPlats.map(p => p.top)) + 140;
    const sx = (px: number) => bx + 4 + ((px - minX) / Math.max(1, maxX - minX)) * (boxW - 8);
    const sy = (py: number) => by + 4 + ((py - minY) / Math.max(1, maxY - minY)) * (boxH - 8);
    for (const pl of allPlats) {
      const lx = sx(pl.left), rx = sx(pl.right), ty = sy(pl.top), pw = Math.max(4, rx - lx);
      if (!pl.passThrough) {
        g.fillStyle(mapDef.theme.rock, 1).fillRect(lx, ty, pw, 6);
        g.fillStyle(mapDef.theme.deck, 1).fillRect(lx, ty, pw, 2.5);
      } else {
        g.fillStyle(pl.moving ? C.tertiary : C.gold, 1).fillRect(lx, ty, pw, 2.5);
      }
    }
    this.content.add(g);

    const hasMoving = world.moving.length > 0;
    const tx = bx + boxW + 10;
    this.content.add(this.add.text(tx, y - (hasMoving ? 15 : 10), `MAPA ${this.map + 1}/${GAME_CONFIG.PLATFORM.MAPS.length}`, {
      fontFamily: FONT_UI, fontSize: '11px', fontStyle: 'bold', color: CSS.tertiary,
    }).setOrigin(0, 0.5));
    this.content.add(this.add.text(tx, y + (hasMoving ? 3 : 7), mapDef.name, {
      fontFamily: FONT_UI, fontSize: '15px', fontStyle: 'bold', color: CSS.ivory,
    }).setOrigin(0, 0.5));
    if (hasMoving) {
      this.content.add(this.add.text(tx, y + 18, '↔ Plataformas móviles', {
        fontFamily: FONT_UI, fontSize: '10.5px', fontStyle: 'bold', color: CSS.gold,
      }).setOrigin(0, 0.5));
    }
  }

  private render(): void {
    this.content.removeAll(true);
    const W = GAME_CONFIG.WIDTH, add = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.content.add(o); return o; };
    const humans = this.seats.filter(s => s.human).length, cpus = this.seats.length - humans;

    // Header + live fighter count (+ / −) & random button
    add(this.add.text(64, 22, 'CAÍDA LIBRE', { fontFamily: FONT_IMPACT, fontSize: '46px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 5 }));
    add(this.add.text(68, 82, `${this.seats.length} luchadores · ${humans} ${humans === 1 ? 'Jugador' : 'Jugadores'} · ${cpus} CPU  —  Toca un rostro para el puesto marcado`, {
      fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', color: CSS.gold,
    }));

    const hdrH = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 44, hdrY = this.touch ? 58 : 60;
    const canLess = this.seats.length > 2, canMore = this.seats.length < GAME_CONFIG.PLATFORM.MAX_FIGHTERS;
    const makeHdrBtn = (x: number, w: number, label: string, name: string, enabled: boolean, accent: number, action: () => void) => {
      hardShadow(this, x, hdrY, w, hdrH, 3).forEach(add);
      const bg = add(this.add.rectangle(x, hdrY, w, hdrH, C.ink, enabled ? 0.9 : 0.4)
        .setStrokeStyle(2, enabled ? accent : 0x555c66, enabled ? 0.9 : 0.4).setName(name));
      if (enabled) {
        bg.setInteractive({ useHandCursor: true });
        bg.on('pointerover', () => bg.setStrokeStyle(2.5, C.gold, 1));
        bg.on('pointerout', () => bg.setStrokeStyle(2, accent, 0.9));
        bg.on('pointerdown', action);
      }
      add(this.add.text(x, hdrY, label, {
        fontFamily: FONT_UI, fontSize: '17px', fontStyle: 'bold', color: enabled ? CSS.ivory : '#7d8590',
      }).setOrigin(0.5));
    };
    makeHdrBtn(W - 352, 74, '−', 'caida-less', canLess, C.ivory, () => this.removeSeat());
    add(this.add.text(W - 270, hdrY, `${this.seats.length}P`, {
      fontFamily: FONT_IMPACT, fontSize: '26px', color: CSS.tertiary, stroke: CSS.ink, strokeThickness: 4,
    }).setOrigin(0.5));
    makeHdrBtn(W - 188, 74, '+', 'caida-more', canMore, C.tertiary, () => this.addSeat());
    makeHdrBtn(W - 92, 98, '? Azar', 'caida-random', true, C.gold, () => this.randomSeat(this.active));

    // Roster strip: sits cleanly below the gold header rule (y = 124).
    const tile = this.touch ? 76 : 70, step = tile + 8, rosterY = this.touch ? 168 : 166;
    const activeChar = this.seats[this.active]?.characterId;
    FIGHTER_ROSTER.forEach((fighter, i) => {
      const x = W / 2 + (i - (FIGHTER_ROSTER.length - 1) / 2) * step;
      const picked = fighter.id === activeChar;
      const frame = add(this.add.rectangle(x, rosterY, tile, tile, C.ink, 0.72)
        .setStrokeStyle(picked ? 3.5 : 1.5, picked ? C.gold : C.ivory, picked ? 1 : 0.65)
        .setName(`caida-pick-${fighter.id}`).setInteractive({ useHandCursor: true }));
      frame.on('pointerdown', () => { this.seats[this.active].characterId = fighter.id; playUiSound(this, 'menu-move', 0.4); this.render(); });
      const face = ensureFaceTexture(this, fighter.id);
      if (face) add(this.add.image(x, rosterY, face).setDisplaySize(tile - 6, tile - 6));
      add(this.add.rectangle(x, rosterY + tile / 2 - 8, tile - 4, 16, C.ink, 0.85));
      add(this.add.text(x, rosterY + tile / 2 - 2, fighter.name.toUpperCase(), {
        fontFamily: FONT_UI, fontSize: '11.5px', fontStyle: 'bold', color: picked ? CSS.gold : CSS.ivory,
      }).setOrigin(0.5, 1));
    });

    // Seat cards: clearly show who is J1 (Tú), J2 (Jugador) or CPU.
    const n = this.seats.length, gap = 10, cardW = Math.min(194, (W - 64 - gap * (n - 1)) / n);
    const cardH = this.touch ? 172 : 198, cardY = this.touch ? 308 : 322;
    const left = (W - (cardW * n + gap * (n - 1))) / 2;
    const previewSlots = seatsToSlots(this.seats, this.seatPalettes, this.teams, this.seatTeams);
    let person = 0;
    this.seats.forEach((seat, i) => {
      const x = left + i * (cardW + gap) + cardW / 2, on = i === this.active;
      const team = this.teams ? (this.seatTeams[i] ?? (i % 2 === 0 ? 0 : 1)) : undefined;
      const color = team !== undefined ? TEAM_COLORS[team] : SLOT_COLORS[i % SLOT_COLORS.length];
      const tag = seat.human ? `J${++person}` : 'CPU';

      hardShadow(this, x, cardY, cardW, cardH, 5).forEach(add);
      const card = add(this.add.rectangle(x, cardY, cardW, cardH, C.ink, on ? 0.92 : 0.72)
        .setStrokeStyle(on ? 4 : 2, on ? C.gold : color, on ? 1 : 0.7)
        .setName(`caida-seat-${i}`).setInteractive({ useHandCursor: true }));
      card.on('pointerdown', () => { this.active = i; playUiSound(this, 'menu-move', 0.35); this.render(); });
      add(this.add.rectangle(x, cardY - cardH / 2 + 4, cardW - 4, 6, color, on ? 1 : 0.75));

      const pal = fighterPalette({ characterId: seat.characterId, paletteId: previewSlots[i].paletteId ?? 'original' });
      const art = menuArtKey(seat.characterId);
      if (this.textures.exists(art)) {
        const image = add(this.add.image(x, cardY + cardH / 2 - 42, art).setOrigin(0.5, 1));
        const scale = Math.min((cardH - 64) / image.height, (cardW - 18) / image.width);
        image.setScale(scale).setTint(pal.tint);
      }
      add(this.add.text(x, cardY + cardH / 2 - 36, rosterEntry(seat.characterId).name.toUpperCase(), {
        fontFamily: FONT_IMPACT, fontSize: '21px', color: on ? CSS.gold : CSS.ivory, stroke: CSS.ink, strokeThickness: 4,
      }).setOrigin(0.5, 0));

      // Visual palette dot (interactive on desktop; touch uses the full-size Color button below so every touch target >= 72px)
      const swatch = add(this.add.circle(x + cardW / 2 - 18, cardY - cardH / 2 + 22, 10, pal.swatch)
        .setStrokeStyle(2, C.ivory, 0.9).setName(`caida-palette-${i}`));
      if (!this.touch) {
        swatch.setInteractive({ useHandCursor: true });
        swatch.on('pointerdown', () => { this.active = i; this.cyclePalette(i); });
      }

      // Team badge when Teams mode is active
      if (team !== undefined) {
        const tBg = add(this.add.rectangle(x - cardW / 2 + 34, cardY - cardH / 2 + 22, 56, 22, TEAM_COLORS[team], 0.95)
          .setName(`caida-team-${i}`));
        if (!this.touch) {
          tBg.setInteractive({ useHandCursor: true });
          tBg.on('pointerdown', () => this.toggleSeatTeam(i));
        }
        add(this.add.text(tBg.x, tBg.y, team === 0 ? 'AZUL' : 'ROJO', {
          fontFamily: FONT_UI, fontSize: '12px', fontStyle: 'bold', color: CSS.ink,
        }).setOrigin(0.5));
      }

      // High-contrast Person / CPU control chip (J1 is always Tú)
      const chipH = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 36;
      const chipY = cardY + cardH / 2 + chipH / 2 + 6;
      const chip = add(this.add.rectangle(x, chipY, cardW, chipH, seat.human ? color : 0x202736, seat.human ? 0.96 : 0.92)
        .setStrokeStyle(1.5, seat.human ? C.ivory : color, 0.85)
        .setName(`caida-control-${i}`));
      if (i > 0) {
        chip.setInteractive({ useHandCursor: true });
        chip.on('pointerdown', () => this.toggleHuman(i));
      }
      const chipLabel = i === 0 ? `${tag} · TÚ` : seat.human ? `${tag} · JUGADOR` : 'CPU (tocar)';
      add(this.add.text(x, chipY, chipLabel, {
        fontFamily: FONT_UI, fontSize: '15px', fontStyle: 'bold', color: seat.human ? CSS.ink : CSS.ivory,
      }).setOrigin(0.5));
    });

    // Row 1: Visual Map Preview + Match Rules
    const y1 = this.touch ? 526 : 520, y2 = this.touch ? 626 : 604;
    const mapW = 326, ruleW = 202, rGap = 12;
    const row1Total = mapW + 4 * ruleW + 4 * rGap;
    const r1Left = (W - row1Total) / 2;
    this.renderMapButton(r1Left + mapW / 2, y1, mapW);
    const rulesX0 = r1Left + mapW + rGap + ruleW / 2;
    this.button(rulesX0, y1, ruleW, `Vidas: ${this.stocks}`, 'caida-stocks', () => this.cycleStocks());
    this.button(rulesX0 + (ruleW + rGap), y1, ruleW, `Tiempo: ${this.timeLimit ? `${this.timeLimit / 60} min` : 'Sin límite'}`, 'caida-time', () => this.cycleTime());
    this.button(rulesX0 + (ruleW + rGap) * 2, y1, ruleW, `Objetos: ${ITEM_LABELS[this.items]}`, 'caida-items', () => this.cycleItems());
    this.button(rulesX0 + (ruleW + rGap) * 3, y1, ruleW, `CPU: ${GAME_CONFIG.CPU_DIFFICULTY[this.difficulty].label}`, 'caida-difficulty', () => this.cycleDifficulty());

    // Row 2: Back, Active Seat Palette, Teams toggle (+ active team toggle if teams on), Primary Start CTA
    const activePal = fighterPalette({ characterId: this.seats[this.active].characterId, paletteId: previewSlots[this.active].paletteId ?? 'original' });
    const actions: { w: number; label: string; name: string; action: () => void; primary?: boolean; accent?: number }[] = [
      { w: 170, label: '‹ Volver', name: 'caida-back', action: () => this.back() },
      { w: 196, label: `Color: ${activePal.name}`, name: 'caida-palette-btn', action: () => this.cyclePalette(this.active), accent: activePal.swatch },
    ];
    if (this.seats.length >= 3) {
      actions.push({ w: 256, label: `Modo: ${this.teams ? '2 Equipos' : 'Todos vs Todos'}`, name: 'caida-teams', action: () => this.toggleTeams(), accent: C.tertiary });
      if (this.teams) {
        const t = this.seatTeams[this.active] ?? (this.active % 2 === 0 ? 0 : 1);
        actions.push({ w: 178, label: `Equipo: ${t === 0 ? 'AZUL' : 'ROJO'}`, name: 'caida-team-btn', action: () => this.toggleSeatTeam(this.active), accent: TEAM_COLORS[t] });
      }
    }
    actions.push({ w: 280, label: '¡A PELEAR!  ▶', name: 'caida-start', action: () => this.start(), primary: true });

    const aGap = 14, totalA = actions.reduce((s, a) => s + a.w, 0) + aGap * (actions.length - 1);
    let ax = (W - totalA) / 2;
    for (const a of actions) {
      this.button(ax + a.w / 2, y2, a.w, a.label, a.name, a.action, !!a.primary, a.accent);
      ax += a.w + aGap;
    }

    if (!this.touch) {
      add(this.add.text(W / 2, 696, '← → Puesto   ↑ ↓ Luchador   X Jugador/CPU   + − Luchadores   P Color   B Mapa   Enter Pelear', {
        fontFamily: FONT_UI, fontSize: '14px', color: '#d8d2cc',
      }).setOrigin(0.5));
    }
  }
}
