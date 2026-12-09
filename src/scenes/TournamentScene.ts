// ============================================================
// TournamentScene — Local single-elimination bracket tournament (4 or 8 fighters)
// ============================================================

import Phaser from 'phaser';
import { CpuDifficulty, GAME_CONFIG } from '../config/gameConfig';
import { FIGHTER_PALETTES, FIGHTER_ROSTER, fighterPalette, rosterEntry } from '../config/roster';
import { PET_KINDS, petInfo } from '../combat/PetAssists';
import { getManifest, menuArtKey, playUiSound } from '../config/characters';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio, JUKEBOX_TRACKS, JukeboxTrack, jukeboxShortLabel } from '../systems/GameAudio';
import {
  BracketSize,
  TournamentMatch,
  TournamentParticipant,
  TournamentState,
  createTournament,
  defaultParticipants,
  nextPendingMatch,
  recordTournamentWinner,
  roundTitle,
  shuffleParticipants,
  simulateCpuWinner,
} from '../config/tournament';
import { drawArcadeBackdrop, hardShadow } from '../ui/PanelChrome';
import { isTouchDevice } from '../ui/TouchControls';
import { FONT_IMPACT, FONT_NAME, FONT_UI } from '../ui/fonts';
import { C, CSS } from '../ui/theme';

export type TournamentView = 'setup' | 'bracket' | 'champion';

interface TournamentSceneData {
  tournament?: TournamentState;
  result?: 'player' | 'opponent' | 'draw';
  manifest?: unknown;
}

const DIFFS: CpuDifficulty[] = ['easy', 'normal', 'hard'];
const DIFF_LABEL: Record<CpuDifficulty, string> = { easy: 'Fácil', normal: 'Normal', hard: 'Difícil' };

export class TournamentScene extends Phaser.Scene {
  view: TournamentView = 'setup';
  bracketSize: BracketSize = 4;
  participants: TournamentParticipant[] = defaultParticipants(4);
  selectedSeed = 0;
  difficulty: CpuDifficulty = GAME_CONFIG.DEFAULT_CPU_DIFFICULTY;
  musicTrack: JukeboxTrack = 'auto';
  tournament: TournamentState | null = null;
  private statusNotice = '';
  private returnData: Record<string, unknown> = {};
  private content!: Phaser.GameObjects.Container;

  constructor() { super({ key: 'TournamentScene' }); }

  init(data: TournamentSceneData): void {
    this.returnData = { ...(data ?? {}) };
    delete this.returnData.tournament;
    delete this.returnData.result;
    this.statusNotice = '';

    if (data?.tournament) {
      this.tournament = data.tournament;
      this.bracketSize = data.tournament.size;
      this.difficulty = data.tournament.difficulty;
      this.musicTrack = data.tournament.musicTrack;
      this.participants = data.tournament.participants.map(p => ({ ...p, choice: { ...p.choice } }));
      if (data.result && this.tournament.activeMatch) {
        const { round, index } = this.tournament.activeMatch;
        if (data.result === 'draw') {
          this.tournament.activeMatch = undefined;
          this.statusNotice = '¡EMPATE! Vuelve a pelear para desempatar la llave.';
        } else {
          const side: 'a' | 'b' = data.result === 'player' ? 'a' : 'b';
          recordTournamentWinner(this.tournament, round, index, side);
        }
      }
      this.view = this.tournament.champion ? 'champion' : 'bracket';
      return;
    }

    this.tournament = null;
    this.view = 'setup';
    this.bracketSize = 4;
    this.participants = defaultParticipants(4);
    this.selectedSeed = 0;
    this.difficulty = GAME_CONFIG.DEFAULT_CPU_DIFFICULTY;
    this.musicTrack = 'auto';
  }

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    drawArcadeBackdrop(this, 0.8);
    this.content = this.add.container(0, 0);

    const key = (name: string, action: () => void) => this.input.keyboard!.on('keydown-' + name, (event: KeyboardEvent) => {
      event.preventDefault();
      if (!event.repeat) action();
    });
    for (const k of ['LEFT', 'A']) key(k, () => this.moveSeed(-1, 0));
    for (const k of ['RIGHT', 'D']) key(k, () => this.moveSeed(1, 0));
    for (const k of ['UP', 'W']) key(k, () => this.moveSeed(0, -1));
    for (const k of ['DOWN', 'S']) key(k, () => this.moveSeed(0, 1));
    key('T', () => { if (this.view === 'setup') this.toggleSize(); });
    key('M', () => { if (this.view === 'setup') this.cycleMusic(); });
    key('R', () => { if (this.view === 'setup') this.cycleAssist(); });
    key('C', () => { if (this.view === 'setup') this.toggleRole(); });
    key('F', () => { if (this.view === 'setup') this.cycleFighter(1); });
    for (const k of ['ENTER', 'SPACE']) key(k, () => this.primaryAction());
    key('ESC', () => this.back());

    this.render();
  }

  private get touch(): boolean { return isTouchDevice(this.game); }

  // ── Setup Mutators ───────────────────────────────────────

  private moveSeed(dx: number, dy: number): void {
    if (this.view !== 'setup') return;
    const cols = this.bracketSize === 8 ? 4 : 2;
    const rows = 2;
    const col = this.selectedSeed % cols;
    const row = Math.floor(this.selectedSeed / cols);
    const nextCol = (col + dx + cols) % cols;
    const nextRow = (row + dy + rows) % rows;
    this.selectedSeed = nextRow * cols + nextCol;
    playUiSound(this, 'menu-move', 0.38);
    this.render();
  }

  toggleSize(): void {
    if (this.view !== 'setup') return;
    const next: BracketSize = this.bracketSize === 4 ? 8 : 4;
    this.bracketSize = next;
    const fresh = defaultParticipants(next);
    for (let i = 0; i < Math.min(this.participants.length, fresh.length); i++) {
      fresh[i] = { ...this.participants[i], seed: i };
    }
    this.participants = fresh;
    this.selectedSeed = Math.min(this.selectedSeed, next - 1);
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }

  cycleDifficulty(): void {
    if (this.view !== 'setup') return;
    const idx = DIFFS.indexOf(this.difficulty);
    this.difficulty = DIFFS[(idx + 1) % DIFFS.length];
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }

  cycleMusic(): void {
    if (this.view !== 'setup') return;
    const idx = JUKEBOX_TRACKS.findIndex(t => t.id === this.musicTrack);
    this.musicTrack = JUKEBOX_TRACKS[(idx + 1) % JUKEBOX_TRACKS.length].id;
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }

  cycleFighter(dir = 1): void {
    if (this.view !== 'setup') return;
    const p = this.participants[this.selectedSeed];
    const idx = FIGHTER_ROSTER.findIndex(f => f.id === p.choice.characterId);
    const next = FIGHTER_ROSTER[(idx + dir + FIGHTER_ROSTER.length) % FIGHTER_ROSTER.length];
    // Pick an alternate palette automatically if another seed already uses original of this fighter.
    const dupOriginal = this.participants.some((o, i) => i !== this.selectedSeed && o.choice.characterId === next.id && o.choice.paletteId === 'original');
    const paletteId = dupOriginal ? FIGHTER_PALETTES[1].id : 'original';
    p.choice = { characterId: next.id, paletteId };
    playUiSound(this, 'menu-move', 0.42);
    this.render();
  }

  toggleRole(): void {
    if (this.view !== 'setup') return;
    const p = this.participants[this.selectedSeed];
    p.human = !p.human;
    playUiSound(this, 'menu-move', 0.42);
    this.render();
  }

  cycleAssist(): void {
    if (this.view !== 'setup') return;
    const p = this.participants[this.selectedSeed];
    const idx = PET_KINDS.indexOf(p.assist);
    p.assist = PET_KINDS[(idx + 1) % PET_KINDS.length];
    playUiSound(this, 'menu-move', 0.42);
    this.render();
  }

  shuffleSeeds(): void {
    if (this.view !== 'setup') return;
    this.participants = shuffleParticipants(this.participants);
    playUiSound(this, 'menu-whoosh', 0.45);
    this.render();
  }

  startTournament(): void {
    playUiSound(this, 'menu-whoosh', 0.55);
    this.tournament = createTournament(this.participants, this.difficulty, this.musicTrack);
    this.statusNotice = '';
    this.view = 'bracket';
    this.render();
  }

  // ── Bracket Flow ─────────────────────────────────────────

  launchNextMatch(forceHumanA = false): void {
    if (!this.tournament) return;
    const next = nextPendingMatch(this.tournament);
    if (!next) return;
    const { round, index, match } = next;
    if (!match.a || !match.b) return;

    this.tournament.activeMatch = { round, index };
    const aHuman = forceHumanA || match.a.human;
    const bHuman = match.b.human;
    // In FightScene, player (left) is always human when mode='cpu'. Swap sides cleanly if only B is human.
    const swapped = !aHuman && bHuman;
    const p1 = swapped ? match.b : match.a;
    const p2 = swapped ? match.a : match.b;
    const mode = aHuman && bHuman ? 'versus' : 'cpu';

    playUiSound(this, 'menu-whoosh', 0.55);
    this.scene.start('FightScene', {
      manifest: getManifest(this, p1.choice.characterId),
      stageIndex: match.stageIndex,
      mode,
      difficulty: this.tournament.difficulty,
      playerChoice: { ...p1.choice },
      opponentChoice: { ...p2.choice },
      playerAssist: p1.assist,
      opponentAssist: p2.assist,
      musicTrack: this.tournament.musicTrack,
      tournament: this.tournament,
      tournamentSwapped: swapped,
    });
  }

  simulateNextCpuMatch(): void {
    if (!this.tournament) return;
    const next = nextPendingMatch(this.tournament);
    if (!next || !next.match.a || !next.match.b) return;
    const side = simulateCpuWinner(next.match);
    const victor = side === 'a' ? next.match.a : next.match.b;
    recordTournamentWinner(this.tournament, next.round, next.index, side);
    this.statusNotice = `Resultado simulado: gana ${rosterEntry(victor.choice.characterId).name}.`;
    playUiSound(this, 'menu-whoosh', 0.5);
    if (this.tournament.champion) this.view = 'champion';
    this.render();
  }

  primaryAction(): void {
    if (this.view === 'setup') { this.startTournament(); return; }
    if (this.view === 'champion') {
      this.tournament = null;
      this.view = 'setup';
      this.statusNotice = '';
      playUiSound(this, 'menu-whoosh', 0.45);
      this.render();
      return;
    }
    const next = this.tournament ? nextPendingMatch(this.tournament) : null;
    if (!next || !next.match.a || !next.match.b) return;
    if (!next.match.a.human && !next.match.b.human) this.simulateNextCpuMatch();
    else this.launchNextMatch(false);
  }

  back(): void {
    playUiSound(this, 'menu-move', 0.4);
    if (this.view === 'bracket') {
      this.tournament = null;
      this.view = 'setup';
      this.statusNotice = '';
      this.render();
      return;
    }
    if (this.view === 'champion') {
      this.scene.start('MenuScene', this.returnData);
      return;
    }
    if (this.returnData.fromModeSelect) this.scene.start('ModeSelectScene', this.returnData);
    else this.scene.start('SelectionScene', this.returnData);
  }

  // ── Rendering ────────────────────────────────────────────

  private btn(
    x: number, y: number, w: number, h: number, label: string, name: string,
    opts: { primary?: boolean; accent?: number; fontSize?: string; onClick: () => void },
  ): void {
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.content.add(o); return o; };
    const accent = opts.accent ?? (opts.primary ? C.gold : C.ivory);
    const fill = opts.primary ? C.primary : C.ink;
    hardShadow(this, x, y, w, h, 4).forEach(add);
    const bg = add(this.add.rectangle(x, y, w, h, fill, opts.primary ? 1 : 0.9)
      .setStrokeStyle(2, accent, opts.primary ? 1 : 0.85)
      .setName(name).setInteractive({ useHandCursor: true }));
    bg.on('pointerover', () => bg.setStrokeStyle(3, C.gold, 1));
    bg.on('pointerout', () => bg.setStrokeStyle(2, accent, opts.primary ? 1 : 0.85));
    bg.on('pointerdown', opts.onClick);
    add(this.add.text(x, y, label, {
      fontFamily: opts.primary ? FONT_IMPACT : FONT_UI,
      fontSize: opts.fontSize ?? (opts.primary ? '26px' : '17px'),
      fontStyle: opts.primary ? 'normal' : 'bold',
      color: opts.primary ? CSS.white : CSS.ivory,
    }).setOrigin(0.5));
  }

  private render(): void {
    this.content.removeAll(true);
    if (this.view === 'setup') this.renderSetup();
    else if (this.view === 'bracket') this.renderBracket();
    else this.renderChampion();
  }

  private renderSetup(): void {
    const W = GAME_CONFIG.WIDTH;
    const touch = this.touch;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.content.add(o); return o; };

    add(this.add.text(44, 18, 'TORNEO LOCAL', {
      fontFamily: FONT_IMPACT, fontSize: '48px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 6,
    }));
    add(this.add.text(46, 74, 'Arma tus llaves de 4 u 8 · Mezcla jugadores locales y CPU', {
      fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', color: CSS.gold,
    }));

    // Top-right settings chips (always >= TOUCH.MIN_TARGET on touch)
    const hdrH = touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 46;
    const hdrY = touch ? 54 : 50;
    this.btn(W - 510, hdrY, 178, hdrH, `Llave: ${this.bracketSize}`, 'tourney-size', {
      accent: C.gold, fontSize: '17px', onClick: () => this.toggleSize(),
    });
    this.btn(W - 318, hdrY, 178, hdrH, `CPU: ${DIFF_LABEL[this.difficulty]}`, 'tourney-diff', {
      accent: C.tertiary, fontSize: '17px', onClick: () => this.cycleDifficulty(),
    });
    this.btn(W - 122, hdrY, 190, hdrH, `♪ ${jukeboxShortLabel(this.musicTrack)}`, 'tourney-music', {
      accent: C.ivory, fontSize: '16px', onClick: () => this.cycleMusic(),
    });

    // Participant grid (2 rows: 2x2 for 4, 4x2 for 8)
    const cols = this.bracketSize === 8 ? 4 : 2;
    const cardW = this.bracketSize === 8 ? 286 : 472;
    const cardH = 142;
    const gapX = this.bracketSize === 8 ? 16 : 36;
    const gapY = 16;
    const gridW = cols * cardW + (cols - 1) * gapX;
    const startX = (W - gridW) / 2 + cardW / 2;
    const startY = 186;

    this.participants.forEach((p, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);
      const on = i === this.selectedSeed;
      const entry = rosterEntry(p.choice.characterId);
      const pal = fighterPalette(p.choice);
      const pet = petInfo(p.assist);

      hardShadow(this, x, y, cardW, cardH, 5).forEach(add);
      const bg = add(this.add.rectangle(x, y, cardW, cardH, C.ink, on ? 0.94 : 0.78)
        .setStrokeStyle(on ? 4 : 2, on ? C.gold : (p.human ? C.primary : C.tertiary), on ? 1 : 0.6)
        .setName(`tourney-slot-${i}`).setInteractive({ useHandCursor: true }));
      bg.on('pointerdown', () => {
        if (this.selectedSeed === i) this.cycleFighter(1);
        else { this.selectedSeed = i; playUiSound(this, 'menu-move', 0.38); this.render(); }
      });

      // Top accent strip
      add(this.add.rectangle(x, y - cardH / 2 + 4, cardW - 4, 6, p.human ? C.primary : C.tertiary, on ? 1 : 0.7));

      // Portrait thumbnail on left
      const artKey = menuArtKey(entry.id);
      const thumbX = x - cardW / 2 + 54;
      add(this.add.rectangle(thumbX, y + 6, 76, 108, 0x1e2433, 0.9).setStrokeStyle(1.5, on ? C.gold : C.ivory, 0.55));
      if (this.textures.exists(artKey)) {
        const img = add(this.add.image(thumbX, y + 8, artKey).setTint(pal.tint));
        const sc = Math.min(72 / img.width, 102 / img.height);
        img.setScale(sc);
      }

      // Text metadata
      const tx = x - cardW / 2 + 104;
      add(this.add.text(tx, y - 48, `#${i + 1} · ${p.human ? 'JUGADOR' : 'CPU'}`, {
        fontFamily: FONT_UI, fontSize: '13px', fontStyle: 'bold',
        color: p.human ? CSS.primary : CSS.tertiary,
      }));
      add(this.add.text(tx, y - 24, entry.name.toUpperCase(), {
        fontFamily: FONT_NAME, fontSize: '30px', color: CSS.ivory,
      }));
      add(this.add.text(tx, y + 16, `Refuerzo: ${pet.name}`, {
        fontFamily: FONT_UI, fontSize: '15px', fontStyle: 'bold', color: CSS.gold,
      }));
      add(this.add.text(tx, y + 40, on ? 'Toca: cambiar luchador' : pal.name, {
        fontFamily: FONT_UI, fontSize: '12px', color: on ? '#b8f2ff' : '#9ca5b0',
      }));
    });

    // Selected seed quick editor bar
    const sel = this.participants[this.selectedSeed];
    const selEntry = rosterEntry(sel.choice.characterId);
    const editH = touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 50;
    const editY = touch ? 488 : 492;
    add(this.add.text(W / 2, editY - editH / 2 - 15, `EDITANDO PUESTO #${this.selectedSeed + 1}: ${selEntry.name.toUpperCase()}`, {
      fontFamily: FONT_UI, fontSize: '13px', fontStyle: 'bold', color: CSS.gold,
    }).setOrigin(0.5));

    const editBtns: [string, string, number, () => void][] = [
      ['Luchador (F) ›', 'tourney-fighter', C.ivory, () => this.cycleFighter(1)],
      [sel.human ? 'Rol: Jugador (C)' : 'Rol: CPU (C)', 'tourney-role', sel.human ? C.primary : C.tertiary, () => this.toggleRole()],
      [`Refuerzo: ${petInfo(sel.assist).name} (R)`, 'tourney-assist', C.gold, () => this.cycleAssist()],
      ['Mezclar llaves', 'tourney-shuffle', C.ivory, () => this.shuffleSeeds()],
    ];
    const bw = 256, bGap = 18;
    const bStart = (W - (bw * editBtns.length + bGap * (editBtns.length - 1))) / 2 + bw / 2;
    editBtns.forEach(([label, name, accent, onClick], idx) => {
      this.btn(bStart + idx * (bw + bGap), editY, bw, editH, label, name, { accent, fontSize: '17px', onClick });
    });

    // Bottom navigation & Start CTA
    const navH = touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 56;
    const navY = touch ? 616 : 614;
    this.btn(164, navY, 210, navH, '‹  Volver', 'tourney-back', { accent: C.ivory, fontSize: '20px', onClick: () => this.back() });
    this.btn(W - 230, navY, 340, navH, '¡EMPEZAR TORNEO!  ▶', 'tourney-start', { primary: true, fontSize: '27px', onClick: () => this.startTournament() });

    if (!touch) {
      add(this.add.text(W / 2, 694, '← → ↑ ↓  Puesto     F  Luchador     C  Jugador/CPU     R  Refuerzo     T  4/8     Enter  Empezar     Esc  Volver', {
        fontFamily: FONT_UI, fontSize: '14px', color: '#d8d2cc',
      }).setOrigin(0.5));
    }
  }

  private renderBracket(): void {
    const t = this.tournament;
    if (!t) return;
    const W = GAME_CONFIG.WIDTH;
    const touch = this.touch;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.content.add(o); return o; };
    const next = nextPendingMatch(t);

    add(this.add.text(44, 18, `TORNEO DE ${t.size} · LLAVES`, {
      fontFamily: FONT_IMPACT, fontSize: '46px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 6,
    }));
    const subtitle = this.statusNotice || (next && next.match.a && next.match.b
      ? `Siguiente (${roundTitle(t.size, next.round)}): ${rosterEntry(next.match.a.choice.characterId).name} vs ${rosterEntry(next.match.b.choice.characterId).name}`
      : 'Torneo completado');
    add(this.add.text(46, 74, subtitle, {
      fontFamily: FONT_UI, fontSize: '17px', fontStyle: 'bold', color: CSS.gold,
    }));

    // Bracket tree coordinates
    const totalRounds = t.rounds.length;
    const boxW = t.size === 8 ? 276 : 330;
    const boxH = t.size === 8 ? 84 : 106;
    const colXs = t.size === 8 ? [210, 610, 1010] : [300, 820];
    const topY = 148;
    const botY = 528;

    const matchCenterY = (round: number, index: number): number => {
      const count = t.rounds[round].length;
      if (count === 1) return (topY + botY) / 2;
      const step = (botY - topY) / count;
      return topY + step * (index + 0.5);
    };

    // Connector lines behind match cards
    const lines = add(this.add.graphics());
    for (let r = 0; r < totalRounds - 1; r++) {
      const x1 = colXs[r] + boxW / 2;
      const x2 = colXs[r + 1] - boxW / 2;
      const midX = (x1 + x2) / 2;
      for (let i = 0; i < t.rounds[r].length; i++) {
        const y1 = matchCenterY(r, i);
        const y2 = matchCenterY(r + 1, Math.floor(i / 2));
        const decided = !!t.rounds[r][i].winner;
        lines.lineStyle(decided ? 3 : 2, decided ? C.gold : C.ivory, decided ? 0.9 : 0.38);
        lines.beginPath();
        lines.moveTo(x1, y1);
        lines.lineTo(midX, y1);
        lines.lineTo(midX, y2);
        lines.lineTo(x2, y2);
        lines.strokePath();
      }
    }

    // Round column headers & match boxes
    for (let r = 0; r < totalRounds; r++) {
      const cx = colXs[r];
      add(this.add.text(cx, 114, roundTitle(t.size, r), {
        fontFamily: FONT_UI, fontSize: '14px', fontStyle: 'bold',
        color: r === totalRounds - 1 ? CSS.gold : '#b8c4d0',
      }).setOrigin(0.5));

      t.rounds[r].forEach((match, idx) => {
        const cy = matchCenterY(r, idx);
        const isNext = next?.round === r && next?.index === idx;
        this.drawMatchBox(add, cx, cy, boxW, boxH, match, isNext);
      });
    }

    // Bottom bar actions
    const navH = touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 56;
    const navY = touch ? 620 : 618;
    this.btn(174, navY, 232, navH, '‹  Salir del torneo', 'tourney-abort', { accent: C.ivory, fontSize: '18px', onClick: () => this.back() });

    if (next && next.match.a && next.match.b) {
      const cpuOnly = !next.match.a.human && !next.match.b.human;
      const stageName = GAME_CONFIG.STAGES[next.match.stageIndex]?.name ?? 'Arica';
      add(this.add.text(W / 2 - (cpuOnly ? 160 : 60), navY - navH / 2 - 14, `Escenario: ${stageName}`, {
        fontFamily: FONT_UI, fontSize: '13px', fontStyle: 'bold', color: '#cfd8e3',
      }).setOrigin(0.5));

      if (cpuOnly) {
        this.btn(W - 492, navY, 240, navH, 'Tomar control (J1)', 'tourney-fight', {
          accent: C.tertiary, fontSize: '18px', onClick: () => this.launchNextMatch(true),
        });
        this.btn(W - 196, navY, 316, navH, '⚡ SIMULAR COMBATE', 'tourney-sim', {
          primary: true, fontSize: '25px', onClick: () => this.simulateNextCpuMatch(),
        });
      } else {
        this.btn(W - 224, navY, 352, navH, '¡PELEAR COMBATE!  ▶', 'tourney-fight', {
          primary: true, fontSize: '26px', onClick: () => this.launchNextMatch(false),
        });
      }
    }
  }

  private drawMatchBox(
    add: <T extends Phaser.GameObjects.GameObject>(o: T) => T,
    cx: number, cy: number, w: number, h: number,
    match: TournamentMatch, isNext: boolean,
  ): void {
    hardShadow(this, cx, cy, w, h, 4).forEach(add);
    add(this.add.rectangle(cx, cy, w, h, C.ink, isNext ? 0.95 : 0.84)
      .setStrokeStyle(isNext ? 3.5 : 1.5, isNext ? C.gold : (match.winner ? C.primary : C.ivory), isNext ? 1 : 0.45));

    if (isNext) {
      add(this.add.text(cx, cy - h / 2 - 10, 'SIGUIENTE', {
        fontFamily: FONT_UI, fontSize: '11px', fontStyle: 'bold', color: CSS.ink,
        backgroundColor: CSS.gold, padding: { x: 8, y: 1 },
      }).setOrigin(0.5));
    }

    // Mid divider
    add(this.add.rectangle(cx, cy, w - 12, 1.5, C.ivory, 0.22));

    const drawRow = (p: TournamentParticipant | null, rowOffset: number, side: 'a' | 'b') => {
      const ry = cy + rowOffset;
      const won = match.winner === side;
      const lost = !!match.winner && !won;
      if (won) add(this.add.rectangle(cx, ry, w - 6, h / 2 - 5, C.primary, 0.24));
      if (!p) {
        add(this.add.text(cx - w / 2 + 16, ry, 'Por definir…', {
          fontFamily: FONT_UI, fontSize: '15px', color: '#7f8994',
        }).setOrigin(0, 0.5));
        return;
      }
      const name = rosterEntry(p.choice.characterId).name.toUpperCase();
      const role = p.human ? `J${p.seed + 1}` : 'CPU';
      const pet = petInfo(p.assist).name;
      add(this.add.text(cx - w / 2 + 14, ry, `${won ? '★ ' : ''}${name}`, {
        fontFamily: FONT_NAME, fontSize: h > 90 ? '22px' : '19px',
        color: won ? CSS.gold : lost ? '#7f8893' : CSS.ivory,
      }).setOrigin(0, 0.5));
      add(this.add.text(cx + w / 2 - 14, ry, `${role} · ${pet}`, {
        fontFamily: FONT_UI, fontSize: '12px', fontStyle: 'bold',
        color: lost ? '#656e78' : (p.human ? CSS.primary : CSS.tertiary),
      }).setOrigin(1, 0.5));
    };

    drawRow(match.a, -h * 0.24, 'a');
    drawRow(match.b, h * 0.24, 'b');
  }

  private renderChampion(): void {
    const t = this.tournament;
    const champ = t?.champion;
    if (!t || !champ) return;
    const W = GAME_CONFIG.WIDTH;
    const touch = this.touch;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.content.add(o); return o; };
    const entry = rosterEntry(champ.choice.characterId);
    const pal = fighterPalette(champ.choice);
    const pet = petInfo(champ.assist);

    // Showcase card
    hardShadow(this, W / 2, 310, 960, 440, 8).forEach(add);
    add(this.add.rectangle(W / 2, 310, 960, 440, C.ink, 0.92).setStrokeStyle(3, C.gold, 1));
    add(this.add.rectangle(W / 2, 95, 956, 8, C.primary, 1));

    // Champion artwork on the right
    const artKey = menuArtKey(entry.id);
    if (this.textures.exists(artKey)) {
      const img = add(this.add.image(W / 2 + 275, 326, artKey).setTint(pal.tint));
      const sc = Math.min(340 / img.width, 390 / img.height);
      img.setScale(sc);
    }

    const leftX = W / 2 - 430;
    add(this.add.text(leftX, 134, `🏆  CAMPEÓN DEL TORNEO (${t.size} PARTICIPANTES)`, {
      fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', color: CSS.gold,
    }));
    add(this.add.text(leftX, 174, entry.name.toUpperCase(), {
      fontFamily: FONT_IMPACT, fontSize: '86px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 6,
    }).setName('tourney-champion-name'));
    add(this.add.text(leftX, 276, `${champ.human ? `Jugador #${champ.seed + 1}` : 'CPU'}  ·  Refuerzo: ${pet.name}  ·  CPU ${DIFF_LABEL[t.difficulty]}`, {
      fontFamily: FONT_UI, fontSize: '19px', fontStyle: 'bold', color: CSS.tertiary,
    }));
    add(this.add.text(leftX, 328, `«${entry.victoryQuote}»`, {
      fontFamily: FONT_UI, fontSize: '24px', color: CSS.ivory, wordWrap: { width: 510 },
    }));
    add(this.add.text(leftX, 456, `Rondas superadas: ${t.rounds.length} de ${t.rounds.length} invicto`, {
      fontFamily: FONT_UI, fontSize: '17px', fontStyle: 'bold', color: CSS.gold,
    }));

    const navH = touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 56;
    const navY = touch ? 616 : 614;
    this.btn(W / 2 - 190, navY, 300, navH, 'Nuevo torneo (Enter)', 'tourney-new', {
      primary: true, fontSize: '25px', onClick: () => this.primaryAction(),
    });
    this.btn(W / 2 + 190, navY, 260, navH, 'Menú principal', 'tourney-menu', {
      accent: C.ivory, fontSize: '20px', onClick: () => this.back(),
    });
  }
}
