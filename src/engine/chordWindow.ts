import type { MatchStrictness } from './types';

export type WindowResult =
  | { status: 'idle' }
  | { status: 'pending' }
  | { status: 'correct'; playedMidis: number[] }
  | {
      status: 'wrong';
      playedMidis: number[];
      missingMidis: number[];
      extraMidis: number[];
    };

function normalizeValue(midi: number, strictness: MatchStrictness): number {
  return strictness === 'octave' ? midi : ((midi % 12) + 12) % 12;
}

/**
 * Deterministic simultaneous chord-press buffer (~80ms default) with injectable timestamps.
 * Isolates newly pressed `attemptNotes` from keys held across prompt transitions (`heldNotes`).
 */
export class ChordWindowAccumulator {
  private windowMs: number;
  private targetMidis: number[] = [];
  private strictness: MatchStrictness = 'octave';
  private heldNotes = new Set<number>();
  private attemptNotes = new Set<number>();
  private windowStartMs: number | null = null;

  constructor(windowMs = 80) {
    this.windowMs = windowMs;
  }

  setWindowMs(ms: number): void {
    this.windowMs = Math.max(0, ms);
  }

  getHeldNotes(): number[] {
    return Array.from(this.heldNotes).sort((a, b) => a - b);
  }

  getAttemptNotes(): number[] {
    return Array.from(this.attemptNotes).sort((a, b) => a - b);
  }

  hasPendingAttempt(): boolean {
    return this.attemptNotes.size > 0 && this.windowStartMs !== null;
  }

  setTarget(targetMidis: number[], strictness: MatchStrictness = 'octave'): void {
    this.targetMidis = [...targetMidis];
    this.strictness = strictness;
    this.attemptNotes.clear();
    this.windowStartMs = null;
  }

  clearAttempt(): void {
    this.attemptNotes.clear();
    this.windowStartMs = null;
  }

  resetAll(): void {
    this.heldNotes.clear();
    this.attemptNotes.clear();
    this.windowStartMs = null;
  }

  noteOff(midi: number): void {
    this.heldNotes.delete(midi);
  }

  noteOn(midi: number, velocity: number, nowMs: number): WindowResult {
    if (velocity <= 0) {
      this.noteOff(midi);
      return this.hasPendingAttempt() ? { status: 'pending' } : { status: 'idle' };
    }

    this.heldNotes.add(midi);

    if (this.targetMidis.length === 0) {
      return { status: 'idle' };
    }

    this.attemptNotes.add(midi);

    const targetSet = new Set(
      this.targetMidis.map((m) => normalizeValue(m, this.strictness)),
    );

    // Single-note target evaluates immediately with 0ms lag
    if (targetSet.size <= 1) {
      const played = this.getAttemptNotes();
      const targetVal = Array.from(targetSet)[0];
      const playedVal = normalizeValue(midi, this.strictness);
      this.clearAttempt();

      if (playedVal === targetVal) {
        return { status: 'correct', playedMidis: played };
      }
      return {
        status: 'wrong',
        playedMidis: played,
        missingMidis: [...this.targetMidis],
        extraMidis: [midi],
      };
    }

    if (this.windowStartMs === null) {
      this.windowStartMs = nowMs;
    }

    const evalResult = this.evaluateCurrentAttempt();
    if (evalResult.isExactMatch) {
      const played = this.getAttemptNotes();
      this.clearAttempt();
      return { status: 'correct', playedMidis: played };
    }

    return { status: 'pending' };
  }

  tick(nowMs: number): WindowResult {
    if (this.windowStartMs === null || this.attemptNotes.size === 0) {
      return { status: 'idle' };
    }

    if (nowMs - this.windowStartMs < this.windowMs) {
      return { status: 'pending' };
    }

    const evalResult = this.evaluateCurrentAttempt();
    const played = this.getAttemptNotes();
    this.clearAttempt();

    if (evalResult.isExactMatch) {
      return { status: 'correct', playedMidis: played };
    }

    return {
      status: 'wrong',
      playedMidis: played,
      missingMidis: evalResult.missingMidis,
      extraMidis: evalResult.extraMidis,
    };
  }

  private evaluateCurrentAttempt(): {
    isExactMatch: boolean;
    missingMidis: number[];
    extraMidis: number[];
  } {
    const targetNorms = new Set(
      this.targetMidis.map((m) => normalizeValue(m, this.strictness)),
    );
    const attemptArr = Array.from(this.attemptNotes);
    const attemptNorms = new Set(
      attemptArr.map((m) => normalizeValue(m, this.strictness)),
    );

    const missingMidis = this.targetMidis.filter(
      (m) => !attemptNorms.has(normalizeValue(m, this.strictness)),
    );
    const extraMidis = attemptArr.filter(
      (m) => !targetNorms.has(normalizeValue(m, this.strictness)),
    );

    return {
      isExactMatch: missingMidis.length === 0 && extraMidis.length === 0,
      missingMidis,
      extraMidis,
    };
  }
}
