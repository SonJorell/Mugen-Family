// ============================================================
// ComboTrials — Interactive combo challenges for Practice mode (FUN-09)
// ============================================================

import { comboExamples, ComboExample, ComboToken, describeCombo } from '../config/combos';
import { activeKeys, loadBindings } from '../input/Bindings';
import { keyLabel } from '../input/InputMapping';
import { COMMAND_MOVES } from '../combat/AttackDefinition';

const STORAGE_KEY = 'fighter-trials';

const COMMAND_NAMES = new Set(Object.values(COMMAND_MOVES).map(m => m.name));

/** Maps a landed attack/action name to the matching ComboToken(s). */
function matchesToken(token: ComboToken, action: string): boolean {
  switch (token) {
    case 'LP': return action === 'LIGHT_PUNCH' || action === 'AIR_PUNCH';
    case 'LK': return action === 'LIGHT_KICK' || action === 'AIR_KICK';
    case 'HP': return action === 'HEAVY_PUNCH';
    case 'HK': return action === 'HEAVY_KICK';
    case 'D+LK': return action === 'CROUCH_LIGHT';
    case 'D+HP': return action === 'LAUNCHER';
    case 'D+HK': return action === 'SWEEP';
    case 'CMD': return action === 'COMMAND_SPECIAL' || COMMAND_NAMES.has(action);
    case 'DASH': return action === 'DASH';
    case 'SUPER': return action === 'SPECIAL_ATTACK' || action === 'SUPER';
    case 'JUMP': return action === 'JUMP';
    default: return false;
  }
}

export function loadCompletedTrials(): Record<string, string[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    return raw && typeof raw === 'object' ? raw as Record<string, string[]> : {};
  } catch { return {}; }
}

function saveCompletedTrial(characterId: string, title: string): void {
  try {
    const all = loadCompletedTrials();
    const list = new Set(all[characterId] ?? []);
    list.add(title);
    all[characterId] = [...list];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch { /* storage optional */ }
}

/** Tracks one fighter's interactive combo trials in Practice mode. */
export class ComboTrials {
  readonly list: ComboExample[];
  index = 0;
  step = 0;
  justCompletedMs = 0;
  private completed: Set<string>;

  onComplete?: (trial: ComboExample) => void;

  constructor(readonly characterId: string) {
    this.list = comboExamples(characterId);
    this.completed = new Set(loadCompletedTrials()[characterId] ?? []);
    // Start on the first uncompleted trial if any.
    const firstTodo = this.list.findIndex(t => !this.completed.has(t.title));
    if (firstTodo >= 0) this.index = firstTodo;
  }

  get current(): ComboExample { return this.list[this.index] ?? this.list[0]; }
  get doneCount(): number { return this.list.filter(t => this.completed.has(t.title)).length; }
  isCompleted(title: string): boolean { return this.completed.has(title); }

  next(): void {
    this.index = (this.index + 1) % this.list.length;
    this.step = 0;
    this.justCompletedMs = 0;
  }

  prev(): void {
    this.index = (this.index - 1 + this.list.length) % this.list.length;
    this.step = 0;
    this.justCompletedMs = 0;
  }

  /** Feeds a connected hit, dash, or super confirmation into the active trial. */
  recordAction(action: string): boolean {
    const trial = this.current;
    if (!trial) return false;
    const expected = trial.route[this.step];
    if (expected && matchesToken(expected, action)) {
      this.step++;
      if (this.step >= trial.route.length) {
        this.completed.add(trial.title);
        saveCompletedTrial(this.characterId, trial.title);
        this.step = 0;
        this.justCompletedMs = 1800;
        this.onComplete?.(trial);
        return true;
      }
      return false;
    }
    // If the move matches step 0, restart cleanly from step 1 so back-to-back tries feel effortless.
    this.step = matchesToken(trial.route[0], action) ? 1 : 0;
    return false;
  }

  /** Combo ended without completing the trial: reset progress cleanly. */
  resetProgress(): void {
    this.step = 0;
  }

  tick(delta: number): void {
    if (this.justCompletedMs > 0) this.justCompletedMs = Math.max(0, this.justCompletedMs - delta);
  }

  /** Formats the active trial card text with the player's own P1 bindings. */
  formatLines(): string[] {
    const trial = this.current;
    const p1 = activeKeys(loadBindings(), 'p1', false);
    const keyOf = (b: keyof typeof p1) => keyLabel(p1[b][0] ?? '');
    const doneMark = this.completed.has(trial.title) ? '✓ ' : '';
    const header = `RETO ${this.index + 1}/${this.list.length} (${this.doneCount}/${this.list.length}) · ${doneMark}${trial.title}`;
    const routeStr = trial.route.map((tok, i) => {
      const label = describeCombo([tok], keyOf);
      if (i < this.step) return `[✓ ${label}]`;
      if (i === this.step) return `▶ ${label}`;
      return label;
    }).join('  →  ');
    const footer = this.justCompletedMs > 0
      ? '¡RETO COMPLETADO! · Tab para siguiente'
      : trial.note ? `${trial.note} · Tab siguiente reto` : 'Conecta la secuencia · Tab siguiente reto';
    return [header, routeStr, footer];
  }
}
