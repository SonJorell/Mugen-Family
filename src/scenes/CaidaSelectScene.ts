// ============================================================
// CaidaSelectScene — Smoked-glass arcade selection for «Caída Libre» (Locura):
// 2–6 live seats, 8-tile roster strip (+ Azar), real map thumbnails, vector-icon rule pills.
// ============================================================

import Phaser from 'phaser';
import { CPU_DIFFICULTIES, CpuDifficulty, GAME_CONFIG, ITEM_MODES, ItemMode, normalizeDifficulty, normalizeItemMode } from '../config/gameConfig';
import { FIGHTER_PALETTES, FIGHTER_ROSTER, FighterChoice, fighterPalette, normalizeChoice, rosterEntry } from '../config/roster';
import { playUiSound } from '../config/characters';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio, JUKEBOX_TRACKS, jukeboxShortLabel, JukeboxTrack, normalizeJukeboxTrack } from '../systems/GameAudio';
import { announce } from '../systems/Announcer';
import { platformMap } from '../systems/PlatformWorld';
import { ensureCrispPortraitTexture, ensureTileFaceTexture } from '../ui/selection/fighterFaces';
import { ensureGlowTexture } from '../ui/menu/MenuEffects';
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

type RuleIcon = 'heart' | 'clock' | 'box' | 'cpu';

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

/** Draws a sleek rounded smoked-glass pill with subtle drop shadow, top highlight & glowing rim. */
function drawGlassPill(
  g: Phaser.GameObjects.Graphics,
  x: number, y: number, w: number, h: number, r: number,
  fill: number, fillAlpha: number, stroke: number, strokeAlpha: number, strokeW = 2, glow = false,
): void {
  const lx = x - w / 2, ty = y - h / 2;
  g.clear();
  if (glow) {
    g.lineStyle(strokeW + 6, stroke, 0.2).strokeRoundedRect(lx - 2, ty - 2, w + 4, h + 4, r + 2);
    g.lineStyle(strokeW + 2, stroke, 0.35).strokeRoundedRect(lx - 1, ty - 1, w + 2, h + 2, r + 1);
  }
  // Soft shadow beneath pill
  g.fillStyle(0x090c14, 0.48).fillRoundedRect(lx + 2, ty + 4, w, h, r);
  // Main smoked-glass fill
  g.fillStyle(fill, fillAlpha).fillRoundedRect(lx, ty, w, h, r);
  // Subtle specular top lip
  g.fillStyle(0xffffff, fill === C.primary ? 0.16 : 0.08).fillRoundedRect(lx + 2, ty + 2, w - 4, Math.max(8, h * 0.36), Math.max(2, r - 2));
  // Crisp border
  g.lineStyle(strokeW, stroke, strokeAlpha).strokeRoundedRect(lx, ty, w, h, r);
}

/** Draws crisp white vector icons for the 4 Caída Libre rule pills. */
function drawRuleIcon(g: Phaser.GameObjects.Graphics, icon: RuleIcon, cx: number, cy: number): void {
  g.fillStyle(0xfdfbf7, 0.96);
  g.lineStyle(2, 0xfdfbf7, 0.96);
  if (icon === 'heart') {
    g.fillCircle(cx - 4.2, cy - 2.5, 4.5);
    g.fillCircle(cx + 4.2, cy - 2.5, 4.5);
    g.fillTriangle(cx - 8.6, cy - 1, cx + 8.6, cy - 1, cx, cy + 8);
  } else if (icon === 'clock') {
    g.strokeCircle(cx, cy + 1, 7.5);
    g.lineBetween(cx - 3, cy - 9, cx + 3, cy - 9);
    g.lineBetween(cx, cy + 1, cx, cy - 3.5);
    g.lineBetween(cx, cy + 1, cx + 4, cy + 2.5);
  } else if (icon === 'box') {
    // Isometric item cube
    g.beginPath();
    g.moveTo(cx, cy - 8.5);
    g.lineTo(cx + 8, cy - 4);
    g.lineTo(cx + 8, cy + 4.5);
    g.lineTo(cx, cy + 9);
    g.lineTo(cx - 8, cy + 4.5);
    g.lineTo(cx - 8, cy - 4);
    g.closePath();
    g.strokePath();
    g.lineBetween(cx - 8, cy - 4, cx, cy + 0.5);
    g.lineBetween(cx + 8, cy - 4, cx, cy + 0.5);
    g.lineBetween(cx, cy + 0.5, cx, cy + 9);
  } else {
    // Microchip CPU icon
    g.fillRoundedRect(cx - 6, cy - 6, 12, 12, 2);
    g.fillStyle(0x18202d, 1).fillRect(cx - 3.5, cy - 3.5, 7, 7);
    g.lineStyle(1.8, 0xfdfbf7, 0.95);
    for (const d of [-3.5, 0, 3.5]) {
      g.lineBetween(cx + d, cy - 9, cx + d, cy - 6);
      g.lineBetween(cx + d, cy + 6, cx + d, cy + 9);
      g.lineBetween(cx - 9, cy + d, cx - 6, cy + d);
      g.lineBetween(cx + 6, cy + d, cx + 9, cy + d);
    }
  }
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
  musicTrack: JukeboxTrack = 'auto';
  private returnData: Record<string, unknown> = {};
  private content!: Phaser.GameObjects.Container;

  constructor() { super({ key: 'CaidaSelectScene' }); }

  init(data: Record<string, unknown> & { setup?: PlaySetup; playerChoice?: FighterChoice; difficulty?: string; seats?: Seat[]; seatPalettes?: (string | undefined)[]; seatTeams?: (0 | 1)[]; teams?: boolean; map?: number; stocks?: number; time?: number; items?: string; musicTrack?: JukeboxTrack }): void {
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
    this.musicTrack = normalizeJukeboxTrack(data?.musicTrack);
  }

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    announce(this, 'select');
    this.drawWarmCoastBackdrop();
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
    key('K', () => this.cycleMusic());
    key('N', () => this.openLan());
    key('PLUS', () => this.addSeat());
    key('MINUS', () => this.removeSeat());
    for (const k of ['ENTER', 'SPACE']) key(k, () => this.start());
    key('ESC', () => this.back());
    this.render();
  }

  /** Warm sunlit Arica coast backdrop letting the sunset shine through the smoked-glass cards. */
  private drawWarmCoastBackdrop(): void {
    const W = GAME_CONFIG.WIDTH, H = GAME_CONFIG.HEIGHT;
    if (this.textures.exists('menu_arica_coast')) {
      this.add.image(W / 2, H / 2, 'menu_arica_coast').setDisplaySize(1324, 745);
    } else {
      this.add.rectangle(W / 2, H / 2, W, H, 0x222638);
    }
    const wash = this.add.graphics();
    // Subtle top sky shade for crisp header readability + warm bottom beach tint
    wash.fillGradientStyle(0x16111c, 0x16111c, 0x16111c, 0x16111c, 0.34, 0.24, 0.0, 0.0)
      .fillRect(0, 0, W, 130);
    wash.fillGradientStyle(0x10131e, 0x10131e, 0x0c0f18, 0x0c0f18, 0.0, 0.0, 0.42, 0.48)
      .fillRect(0, H - 230, W, 230);
    // Clean dark footer band along the very bottom edge (desktop)
    if (!this.touch) {
      wash.fillStyle(0x12151e, 0.84).fillRect(0, H - 38, W, 38);
      wash.lineStyle(1, 0xffffff, 0.16).lineBetween(0, H - 38, W, H - 38);
    }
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
  /** Person ↔ CPU (including Seat 0, enabling full CPU-vs-CPU Spectator matches). */
  toggleHuman(i: number): void {
    if (!this.seats[i]) return;
    this.seats[i].human = !this.seats[i].human;
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }
  cycleMap(): void { this.map = (this.map + 1) % GAME_CONFIG.PLATFORM.MAPS.length; playUiSound(this, 'menu-move', 0.4); this.render(); }
  cycleStocks(): void { const { MIN, MAX } = GAME_CONFIG.PLATFORM.STOCKS; this.stocks = this.stocks >= MAX ? MIN : this.stocks + 1; playUiSound(this, 'menu-move', 0.4); this.render(); }
  cycleTime(): void { this.timeLimit = TIMES[(TIMES.indexOf(this.timeLimit) + 1) % TIMES.length]; playUiSound(this, 'menu-move', 0.4); this.render(); }
  cycleDifficulty(): void { this.difficulty = CPU_DIFFICULTIES[(CPU_DIFFICULTIES.indexOf(this.difficulty) + 1) % CPU_DIFFICULTIES.length]; playUiSound(this, 'menu-move', 0.4); this.render(); }
  cycleItems(): void { this.items = ITEM_MODES[(ITEM_MODES.indexOf(this.items) + 1) % ITEM_MODES.length]; playUiSound(this, 'menu-move', 0.4); this.render(); }
  cycleMusic(): void {
    const idx = JUKEBOX_TRACKS.findIndex(t => t.id === this.musicTrack);
    this.musicTrack = JUKEBOX_TRACKS[(idx + 1) % JUKEBOX_TRACKS.length].id;
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }

  private back(): void {
    if (this.returnData.fromModeSelect) this.scene.start('ModeSelectScene', { ...this.returnData, lastMode: 'caidaLibre' });
    else this.scene.start('MenuScene', this.returnData);
  }

  openLan(): void {
    playUiSound(this, 'menu-whoosh', 0.5);
    this.scene.start('LobbyScene', {
      ...this.returnData,
      setup: { kind: 'caidaLibre', where: 'lan', humans: 2, fighters: Math.max(2, this.seats.length), teams: this.teams },
    });
  }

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
      ...(this.musicTrack !== 'auto' ? { musicTrack: this.musicTrack } : {}),
    };
  }

  private start(): void {
    playUiSound(this, 'menu-whoosh', 0.5);
    this.scene.start('CaidaLibreScene', this.matchData());
  }

  /** Sleek smoked-glass rounded pill button with optional vector icon or palette dot. */
  private pillButton(
    x: number, y: number, w: number, h: number, label: string, name: string, action: () => void,
    opts: { primary?: boolean; accent?: number; icon?: RuleIcon; swatch?: number } = {},
  ): void {
    const primary = !!opts.primary;
    const fill = primary ? C.primary : 0x1a202c;
    const alpha = primary ? 0.98 : 0.84;
    const stroke = primary ? 0xffb366 : (opts.accent ?? 0xd7e1ec);
    const strokeAlpha = primary ? 0.95 : 0.65;
    const g = this.add.graphics();
    drawGlassPill(g, x, y, w, h, 10, fill, alpha, stroke, strokeAlpha, primary ? 2.5 : 1.6, primary);
    this.content.add(g);

    const hit = this.add.rectangle(x, y, w, h, 0x000000, 0).setName(name).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => drawGlassPill(g, x, y, w, h, 10, primary ? 0xff661a : 0x242d3d, primary ? 1 : 0.92, C.gold, 1, 2.5, true));
    hit.on('pointerout', () => drawGlassPill(g, x, y, w, h, 10, fill, alpha, stroke, strokeAlpha, primary ? 2.5 : 1.6, primary));
    hit.on('pointerdown', action);
    this.content.add(hit);

    if (opts.icon) {
      const txt = this.add.text(x + 12, y, label, {
        fontFamily: FONT_UI, fontSize: '15.5px', fontStyle: 'bold', color: CSS.ivory,
      }).setOrigin(0.5);
      const iconG = this.add.graphics();
      drawRuleIcon(iconG, opts.icon, txt.x - txt.width / 2 - 15, y);
      this.content.add([iconG, txt]);
    } else if (opts.swatch !== undefined) {
      const txt = this.add.text(x + 9, y, label, {
        fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', color: CSS.ivory,
      }).setOrigin(0.5);
      const dot = this.add.circle(txt.x - txt.width / 2 - 13, y, 6.5, opts.swatch).setStrokeStyle(1.5, C.ivory, 0.9);
      this.content.add([dot, txt]);
    } else {
      const txt = this.add.text(x, y, label, {
        fontFamily: primary ? FONT_IMPACT : FONT_UI,
        fontSize: primary ? '25px' : '16.5px',
        fontStyle: primary ? 'normal' : 'bold',
        color: primary ? CSS.white : CSS.ivory,
        ...(primary ? { stroke: CSS.ink, strokeThickness: 3 } : {}),
      }).setOrigin(0.5);
      this.content.add(txt);
    }
  }

  /** Renders the glowing cyan MAPA card with a real cover-cropped stage preview thumbnail. */
  private renderMapButton(x: number, y: number, w: number, h: number): void {
    const mapDef = platformMap(this.map);
    const g = this.add.graphics();
    drawGlassPill(g, x, y, w, h, 10, 0x162130, 0.86, C.tertiary, 0.95, 2.2, true);
    this.content.add(g);

    const hit = this.add.rectangle(x, y, w, h, 0x000000, 0).setName('caida-map').setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => drawGlassPill(g, x, y, w, h, 10, 0x1c2c40, 0.94, C.gold, 1, 2.6, true));
    hit.on('pointerout', () => drawGlassPill(g, x, y, w, h, 10, 0x162130, 0.86, C.tertiary, 0.95, 2.2, true));
    hit.on('pointerdown', () => this.cycleMap());
    this.content.add(hit);

    // Real stage artwork thumbnail on the left inside a crisp bordered inset
    const thumbW = 92, thumbH = h - 14;
    const thumbX = x - w / 2 + 10 + thumbW / 2;
    const stageEntry = GAME_CONFIG.STAGES.find(s => s.id === mapDef.backdrop);
    if (stageEntry && this.textures.exists(stageEntry.textureKey)) {
      const src = this.textures.get(stageEntry.textureKey).getSourceImage();
      const cover = Math.max(thumbW / src.width, thumbH / src.height);
      const cw = Math.min(src.width, thumbW / cover);
      const ch = Math.min(src.height, thumbH / cover);
      const cropX = (src.width - cw) / 2;
      const cropY = (src.height - ch) * 0.45;
      const thumb = this.add.image(thumbX, y, stageEntry.textureKey).setScale(cover).setCrop(cropX, cropY, cw, ch);
      thumb.setPosition(
        thumbX - (cropX + cw / 2 - src.width / 2) * cover,
        y - (cropY + ch / 2 - src.height / 2) * cover,
      );
      this.content.add(thumb);
    } else {
      this.content.add(this.add.rectangle(thumbX, y, thumbW, thumbH, mapDef.theme.skyTop, 0.9));
    }
    const thumbRim = this.add.graphics();
    thumbRim.lineStyle(1.5, C.ivory, 0.72).strokeRoundedRect(thumbX - thumbW / 2, y - thumbH / 2, thumbW, thumbH, 4);
    this.content.add(thumbRim);

    const tx = thumbX + thumbW / 2 + 12;
    this.content.add(this.add.text(tx, y - 11, 'MAPA', {
      fontFamily: FONT_UI, fontSize: '12px', fontStyle: 'bold', color: CSS.tertiary,
    }).setOrigin(0, 0.5));
    const mapText = `${mapDef.name} · Mapa ${this.map + 1}/${GAME_CONFIG.PLATFORM.MAPS.length}`;
    const label = this.add.text(tx, y + 8, mapText, {
      fontFamily: FONT_UI, fontSize: '14.5px', fontStyle: 'bold', color: CSS.ivory,
    }).setOrigin(0, 0.5);
    const maxTextW = x + w / 2 - tx - 10;
    if (label.width > maxTextW) label.setFontSize(Math.max(11.5, Math.floor(14.5 * maxTextW / label.width)));
    this.content.add(label);
  }

  private render(): void {
    this.content.removeAll(true);
    const W = GAME_CONFIG.WIDTH, add = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.content.add(o); return o; };
    const humans = this.seats.filter(s => s.human).length, cpus = this.seats.length - humans;

    // ── Header Title + Subtitle ──
    add(this.add.text(56, 20, 'CAÍDA LIBRE', {
      fontFamily: FONT_IMPACT, fontSize: '46px', color: '#fff8ec', stroke: CSS.ink, strokeThickness: 6,
      shadow: { offsetX: 3, offsetY: 3, color: CSS.ink, blur: 0, fill: true, stroke: true },
    }));
    const subtitle = humans === 0
      ? `${this.seats.length} luchadores · Espectador (CPU vs CPU) — Toca un puesto para jugar`
      : `${this.seats.length} luchadores · ${humans} ${humans === 1 ? 'Jugador' : 'Jugadores'} · ${cpus} CPU — Toca un rostro para el puesto marcado`;
    add(this.add.text(58, 76, subtitle, {
      fontFamily: FONT_UI, fontSize: '15.5px', fontStyle: 'bold', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 4,
    }));

    // ── Header Controls: En red · Música · Unified [ − | 4P | + ] Capsule · ? Azar ──
    const hdrH = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 46;
    const hdrY = this.touch ? 48 : 50;
    const canLess = this.seats.length > 2, canMore = this.seats.length < GAME_CONFIG.PLATFORM.MAX_FIGHTERS;

    // Compact utility pills cleanly left of the player counter
    this.pillButton(W - 602, hdrY, 120, hdrH, '🌐 En red', 'caida-lan', () => this.openLan(), { accent: C.tertiary });
    this.pillButton(W - 468, hdrY, 128, hdrH, `♪ ${jukeboxShortLabel(this.musicTrack)}`, 'caida-music', () => this.cycleMusic(), { accent: C.gold });

    // Unified glowing cyan capsule: [ − | 4P | + ]
    const capX = W - 270, capW = 240, segW = 78;
    const capG = add(this.add.graphics());
    drawGlassPill(capG, capX, hdrY, capW, hdrH, 10, 0x142230, 0.88, C.tertiary, 0.95, 2.2, true);
    capG.lineStyle(1.5, C.tertiary, 0.45)
      .lineBetween(capX - capW / 2 + segW, hdrY - hdrH / 2 + 8, capX - capW / 2 + segW, hdrY + hdrH / 2 - 8)
      .lineBetween(capX + capW / 2 - segW, hdrY - hdrH / 2 + 8, capX + capW / 2 - segW, hdrY + hdrH / 2 - 8);

    const lessX = capX - capW / 2 + segW / 2;
    const lessHit = add(this.add.rectangle(lessX, hdrY, segW, hdrH, 0x000000, 0).setName('caida-less'));
    if (canLess) {
      lessHit.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.removeSeat());
    }
    add(this.add.text(lessX, hdrY - 1, '−', {
      fontFamily: FONT_UI, fontSize: '26px', fontStyle: 'bold', color: canLess ? CSS.ivory : '#5d6b7a',
    }).setOrigin(0.5));

    add(this.add.text(capX, hdrY, `${this.seats.length}P`, {
      fontFamily: FONT_IMPACT, fontSize: '28px', color: CSS.tertiary, stroke: CSS.ink, strokeThickness: 4,
    }).setOrigin(0.5));

    const moreX = capX + capW / 2 - segW / 2;
    const moreHit = add(this.add.rectangle(moreX, hdrY, segW, hdrH, 0x000000, 0).setName('caida-more'));
    if (canMore) {
      moreHit.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.addSeat());
    }
    add(this.add.text(moreX, hdrY - 1, '+', {
      fontFamily: FONT_UI, fontSize: '26px', fontStyle: 'bold', color: canMore ? CSS.ivory : '#5d6b7a',
    }).setOrigin(0.5));

    this.pillButton(W - 88, hdrY, 108, hdrH, '? Azar', 'caida-random', () => this.randomSeat(this.active), { accent: C.gold });

    // ── Top-Center 8-Tile Roster Strip (7 Fighters + ? Azar) ──
    const totalTiles = FIGHTER_ROSTER.length + 1;
    const tile = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 68;
    const step = tile + 8;
    const rosterY = this.touch ? 148 : 152;
    const activeChar = this.seats[this.active]?.characterId;

    FIGHTER_ROSTER.forEach((fighter, i) => {
      const x = W / 2 + (i - (totalTiles - 1) / 2) * step;
      const picked = fighter.id === activeChar;
      if (picked) {
        add(this.add.rectangle(x, rosterY, tile + 8, tile + 8, C.primary, 0.25));
      }
      const frame = add(this.add.rectangle(x, rosterY, tile, tile, C.ivory, 0.35)
        .setStrokeStyle(picked ? 3.5 : 2, picked ? C.primary : C.ivory, picked ? 1 : 0.9)
        .setName(`caida-pick-${fighter.id}`).setInteractive({ useHandCursor: true }));
      frame.on('pointerdown', () => { this.seats[this.active].characterId = fighter.id; playUiSound(this, 'menu-move', 0.4); this.render(); });
      const face = ensureTileFaceTexture(this, fighter.id, tile - 4, tile - 4);
      if (face) add(this.add.image(x, rosterY, face).setDisplaySize(tile - 4, tile - 4));
      add(this.add.rectangle(x, rosterY + tile / 2 - 9, tile - 4, 16, C.ink, 0.86));
      add(this.add.text(x, rosterY + tile / 2 - 1, fighter.name.toUpperCase(), {
        fontFamily: FONT_UI, fontSize: '12px', fontStyle: 'bold', color: picked ? CSS.gold : CSS.ivory,
      }).setOrigin(0.5, 1));
    });

    // 8th tile: ? Azar
    {
      const rx = W / 2 + (FIGHTER_ROSTER.length - (totalTiles - 1) / 2) * step;
      const bg = add(this.add.rectangle(rx, rosterY, tile, tile, C.ivory, 0.88)
        .setStrokeStyle(2, C.ivory, 1).setName('caida-pick-random').setInteractive({ useHandCursor: true }));
      bg.on('pointerover', () => bg.setStrokeStyle(3, C.gold, 1));
      bg.on('pointerout', () => bg.setStrokeStyle(2, C.ivory, 1));
      bg.on('pointerdown', () => this.randomSeat(this.active));
      add(this.add.text(rx, rosterY - 8, '?', { fontFamily: FONT_IMPACT, fontSize: '34px', color: CSS.ink }).setOrigin(0.5));
      add(this.add.rectangle(rx, rosterY + tile / 2 - 9, tile - 4, 16, C.ink, 0.88));
      add(this.add.text(rx, rosterY + tile / 2 - 1, 'Azar', {
        fontFamily: FONT_UI, fontSize: '12px', fontStyle: 'bold', color: CSS.ivory,
      }).setOrigin(0.5, 1));
    }

    // ── Frosted-Glass Full-Body Seat Cards (2–6) with Glowing Borders ──
    const n = this.seats.length;
    const gap = n >= 5 ? 12 : 16;
    const cardW = Math.min(204, (W - 96 - gap * (n - 1)) / n);
    const cardH = this.touch ? 162 : 212;
    const cardY = this.touch ? 276 : 312;
    const left = (W - (cardW * n + gap * (n - 1))) / 2;
    const previewSlots = seatsToSlots(this.seats, this.seatPalettes, this.teams, this.seatTeams);
    let person = 0;

    this.seats.forEach((seat, i) => {
      const x = left + i * (cardW + gap) + cardW / 2, on = i === this.active;
      const team = this.teams ? (this.seatTeams[i] ?? (i % 2 === 0 ? 0 : 1)) : undefined;
      const slotAccent = team !== undefined ? TEAM_COLORS[team] : (seat.human ? (i === 0 ? C.primary : SLOT_COLORS[i % SLOT_COLORS.length]) : C.tertiary);
      const borderColor = on ? (seat.human ? 0xff7b29 : C.gold) : (seat.human ? slotAccent : 0x5adcf0);
      const tag = seat.human ? `J${++person}` : 'CPU';
      const cornerBadge = seat.human ? `${person}P` : 'CPU';

      // Smoked-glass rounded seat frame with glowing halo on the active slot
      const cardG = add(this.add.graphics());
      drawGlassPill(cardG, x, cardY, cardW, cardH, 12, on ? 0x1d1a1f : 0x141b26, on ? 0.72 : 0.64, borderColor, on ? 1 : 0.78, on ? 3.2 : 2, on || i <= 1);
      // Warm/cool radial glow inside card behind the fighter
      add(this.add.image(x, cardY - 6, ensureGlowTexture(this))
        .setDisplaySize(cardW * 0.92, cardH * 0.85)
        .setTint(on ? C.primary : slotAccent)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(on ? 0.24 : 0.1));

      const hit = add(this.add.rectangle(x, cardY, cardW, cardH, 0x000000, 0)
        .setName(`caida-seat-${i}`).setInteractive({ useHandCursor: true }));
      hit.on('pointerdown', () => { this.active = i; playUiSound(this, 'menu-move', 0.35); this.render(); });

      // Top-left corner role tag (1P / 2P / CPU or AZUL / ROJO in Teams mode)
      const tagG = add(this.add.graphics());
      const tagW = team !== undefined ? 56 : 46;
      const tagFill = team !== undefined ? TEAM_COLORS[team] : (seat.human ? C.primary : C.tertiary);
      tagG.fillStyle(tagFill, 0.96).fillRoundedRect(x - cardW / 2 + 2, cardY - cardH / 2 + 2, tagW, 24, { tl: 10, tr: 2, br: 8, bl: 2 });
      const tagLabel = team !== undefined ? (team === 0 ? 'AZUL' : 'ROJO') : cornerBadge;
      const tagTxt = add(this.add.text(x - cardW / 2 + 2 + tagW / 2, cardY - cardH / 2 + 14, tagLabel, {
        fontFamily: FONT_UI, fontSize: '12.5px', fontStyle: 'bold', color: seat.human && team === undefined ? CSS.white : CSS.ink,
      }).setOrigin(0.5));
      if (team !== undefined) {
        const teamHit = add(this.add.rectangle(x - cardW / 2 + 2 + tagW / 2, cardY - cardH / 2 + 14, tagW, 24, 0x000000, 0).setName(`caida-team-${i}`));
        if (!this.touch) teamHit.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.toggleSeatTeam(i));
      }
      void tagTxt;

      // Top-right circular badge (palette swatch + role mini-ring)
      const pal = fighterPalette({ characterId: seat.characterId, paletteId: previewSlots[i].paletteId ?? 'original' });
      const badgeX = x + cardW / 2 - 20, badgeY = cardY - cardH / 2 + 20;
      const swatch = add(this.add.circle(badgeX, badgeY, 12, pal.id === 'original' ? (seat.human ? 0xd4a44a : 0x5c7288) : pal.swatch, 0.95)
        .setStrokeStyle(2, C.ivory, 0.88).setName(`caida-palette-${i}`));
      add(this.add.text(badgeX, badgeY, seat.human ? `${person}P` : 'CPU', {
        fontFamily: FONT_UI, fontSize: '9px', fontStyle: 'bold', color: CSS.ink,
      }).setOrigin(0.5));
      if (!this.touch) {
        swatch.setInteractive({ useHandCursor: true });
        swatch.on('pointerdown', () => { this.active = i; this.cyclePalette(i); });
      }

      // Ground shadow + full-body fighter art
      const feetY = cardY + cardH / 2 - (this.touch ? 34 : 44);
      add(this.add.ellipse(x, feetY - 2, cardW * 0.44, 10, 0x090c14, 0.55));
      const art = ensureCrispPortraitTexture(this, seat.characterId, 460);
      if (this.textures.exists(art)) {
        const image = add(this.add.image(x, feetY, art).setOrigin(0.5, 1));
        const scale = Math.min((cardH - (this.touch ? 54 : 68)) / image.height, (cardW - 22) / image.width);
        image.setScale(scale).setTint(pal.tint);
      }

      // Fighter name along bottom of glass card
      add(this.add.text(x, cardY + cardH / 2 - (this.touch ? 28 : 34), rosterEntry(seat.characterId).name.toUpperCase(), {
        fontFamily: FONT_IMPACT, fontSize: n >= 5 ? '20px' : '23px',
        color: on ? CSS.gold : CSS.ivory, stroke: CSS.ink, strokeThickness: 5,
      }).setOrigin(0.5, 0));

      // Rounded pill Human ↔ CPU toggle directly beneath the card
      const chipH = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 38;
      const chipY = cardY + cardH / 2 + chipH / 2 + 8;
      const chipG = add(this.add.graphics());
      const chipFill = seat.human ? C.primary : 0x18212e;
      const chipStroke = seat.human ? 0xffb366 : (on ? C.gold : (i === 1 ? C.tertiary : 0x7a8a9c));
      drawGlassPill(chipG, x, chipY, cardW, chipH, 8, chipFill, seat.human ? 0.98 : 0.88, chipStroke, seat.human ? 0.95 : 0.85, 1.8, seat.human || i === 1);
      const chip = add(this.add.rectangle(x, chipY, cardW, chipH, 0x000000, 0)
        .setName(`caida-control-${i}`).setInteractive({ useHandCursor: true }));
      chip.on('pointerdown', () => this.toggleHuman(i));
      const chipLabel = seat.human ? (i === 0 ? `${tag} · TÚ` : `${tag} · JUGADOR`) : 'CPU (tocar)';
      add(this.add.text(x, chipY, chipLabel, {
        fontFamily: FONT_UI, fontSize: '15px', fontStyle: 'bold',
        color: seat.human ? CSS.white : CSS.ivory,
        ...(seat.human ? { stroke: CSS.ink, strokeThickness: 2 } : {}),
      }).setOrigin(0.5));
    });

    // ── Row 1: Real Map Thumbnail Card + 4 Rounded Glass Rule Pills with Vector Icons ──
    const y1 = this.touch ? 516 : 524;
    const h1 = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 54;
    const mapW = 342, ruleW = 198, rGap = 12;
    const row1Total = mapW + 4 * ruleW + 4 * rGap;
    const r1Left = (W - row1Total) / 2;
    this.renderMapButton(r1Left + mapW / 2, y1, mapW, h1);
    const rulesX0 = r1Left + mapW + rGap + ruleW / 2;
    this.pillButton(rulesX0, y1, ruleW, h1, `Vidas: ${this.stocks}`, 'caida-stocks', () => this.cycleStocks(), { icon: 'heart' });
    this.pillButton(rulesX0 + (ruleW + rGap), y1, ruleW, h1, `Tiempo: ${this.timeLimit ? `${this.timeLimit / 60} min` : 'Sin límite'}`, 'caida-time', () => this.cycleTime(), { icon: 'clock' });
    this.pillButton(rulesX0 + (ruleW + rGap) * 2, y1, ruleW, h1, `Objetos: ${ITEM_LABELS[this.items]}`, 'caida-items', () => this.cycleItems(), { icon: 'box' });
    this.pillButton(rulesX0 + (ruleW + rGap) * 3, y1, ruleW, h1, `CPU: ${GAME_CONFIG.CPU_DIFFICULTY[this.difficulty].label}`, 'caida-difficulty', () => this.cycleDifficulty(), { icon: 'cpu' });

    // ── Row 2: Back · Color · Mode · Glowing ¡A PELEAR! ▶ CTA ──
    const y2 = this.touch ? 614 : 602;
    const h2 = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 50;
    const activePal = fighterPalette({ characterId: this.seats[this.active].characterId, paletteId: previewSlots[this.active].paletteId ?? 'original' });
    const actions: { w: number; label: string; name: string; action: () => void; primary?: boolean; accent?: number; swatch?: number }[] = [
      { w: 176, label: '◂  Volver', name: 'caida-back', action: () => this.back() },
      { w: 206, label: `Color: ${activePal.name}`, name: 'caida-palette-btn', action: () => this.cyclePalette(this.active), swatch: activePal.swatch },
    ];
    if (this.seats.length >= 3) {
      actions.push({ w: 262, label: `Modo: ${this.teams ? '2 Equipos' : 'Todos vs Todos'}`, name: 'caida-teams', action: () => this.toggleTeams() });
      if (this.teams) {
        const t = this.seatTeams[this.active] ?? (this.active % 2 === 0 ? 0 : 1);
        actions.push({ w: 180, label: `Equipo: ${t === 0 ? 'AZUL' : 'ROJO'}`, name: 'caida-team-btn', action: () => this.toggleSeatTeam(this.active), accent: TEAM_COLORS[t] });
      }
    }
    actions.push({ w: 292, label: '¡A PELEAR!  ▶', name: 'caida-start', action: () => this.start(), primary: true });

    const aGap = 14, totalA = actions.reduce((s, a) => s + a.w, 0) + aGap * (actions.length - 1);
    let ax = (W - totalA) / 2;
    for (const a of actions) {
      this.pillButton(ax + a.w / 2, y2, a.w, h2, a.label, a.name, a.action, { primary: a.primary, accent: a.accent, swatch: a.swatch });
      ax += a.w + aGap;
    }

    if (!this.touch) {
      add(this.add.text(W / 2, 701, '← → Puesto    ↑ ↓ Luchador    X Jugador/CPU    + − Luchadores    P Color    B Mapa    Enter Pelear', {
        fontFamily: FONT_UI, fontSize: '14px', fontStyle: 'bold', color: '#e4ecf4',
      }).setOrigin(0.5));
    }
  }
}
