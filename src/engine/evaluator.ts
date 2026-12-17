import { Note } from 'tonal';
import {
  areNotesEqual,
  areStrictSpellingsEqual,
  getExpectedKeySigPlacements,
  toMidi,
  toPitchClass,
} from './pitch';
import type { MatchStrictness, SingleClef } from './types';

export interface PitchEvaluationResult {
  correct: boolean;
  missingMidis: number[];
  extraMidis: number[];
}

export function evaluatePitchMatch(
  playedMidis: number[],
  expectedMidis: number[],
  strictness: MatchStrictness,
): PitchEvaluationResult {
  if (playedMidis.length === 0 || expectedMidis.length === 0) {
    return {
      correct: false,
      missingMidis: [...expectedMidis],
      extraMidis: [...playedMidis],
    };
  }

  const normalize = (m: number) =>
    strictness === 'octave' ? m : ((m % 12) + 12) % 12;

  const expectedSet = new Set(expectedMidis.map(normalize));
  const playedSet = new Set(playedMidis.map(normalize));

  const missingMidis = expectedMidis.filter((m) => !playedSet.has(normalize(m)));
  const extraMidis = playedMidis.filter((m) => !expectedSet.has(normalize(m)));

  return {
    correct: missingMidis.length === 0 && extraMidis.length === 0,
    missingMidis,
    extraMidis,
  };
}

export function evaluateSingleNotePitch(
  played: string | number,
  expected: string | number,
  strictness: MatchStrictness,
): boolean {
  return areNotesEqual(played, expected, strictness);
}

/**
 * Strict theory spelling comparison: F#4 !== Gb4 even though both are MIDI 66.
 */
export function evaluateStrictNoteSpelling(
  placedSpelled: string,
  expectedSpelled: string,
): boolean {
  return areStrictSpellingsEqual(placedSpelled, expectedSpelled);
}

export interface StrictCollectionResult {
  correct: boolean;
  pitchCorrectButWrongSpelling: boolean;
  matchedCount: number;
  totalExpected: number;
}

/**
 * Evaluates Staff Construction for intervals, scales, and chords.
 * Enforces exact letter, accidental, and octave placement.
 */
export function evaluateStrictCollection(
  placedSpelled: string[],
  expectedSpelled: string[],
  ordered: boolean,
): StrictCollectionResult {
  if (placedSpelled.length !== expectedSpelled.length) {
    return {
      correct: false,
      pitchCorrectButWrongSpelling: false,
      matchedCount: 0,
      totalExpected: expectedSpelled.length,
    };
  }

  let matchedCount = 0;
  let pitchMatchedCount = 0;

  if (ordered) {
    for (let i = 0; i < expectedSpelled.length; i++) {
      if (areStrictSpellingsEqual(placedSpelled[i], expectedSpelled[i])) {
        matchedCount++;
      }
      const ma = toMidi(placedSpelled[i]);
      const mb = toMidi(expectedSpelled[i]);
      if (ma !== null && mb !== null && ma === mb) {
        pitchMatchedCount++;
      }
    }
  } else {
    const sortedPlaced = [...placedSpelled].sort(
      (a, b) => (toMidi(a) ?? 0) - (toMidi(b) ?? 0),
    );
    const sortedExpected = [...expectedSpelled].sort(
      (a, b) => (toMidi(a) ?? 0) - (toMidi(b) ?? 0),
    );
    for (let i = 0; i < sortedExpected.length; i++) {
      if (areStrictSpellingsEqual(sortedPlaced[i], sortedExpected[i])) {
        matchedCount++;
      }
      const ma = toMidi(sortedPlaced[i]);
      const mb = toMidi(sortedExpected[i]);
      if (ma !== null && mb !== null && ma === mb) {
        pitchMatchedCount++;
      }
    }
  }

  const correct = matchedCount === expectedSpelled.length;
  return {
    correct,
    pitchCorrectButWrongSpelling: !correct && pitchMatchedCount === expectedSpelled.length,
    matchedCount,
    totalExpected: expectedSpelled.length,
  };
}

export interface KeySigConstructionResult {
  correct: boolean;
  reason?: string;
}

/**
 * Validates Key Signature Construction: exact accidental count, exact sharp/flat order
 * (F-C-G-D-A-E-B / B-E-A-D-G-C-F), and exact standard clef octave positions.
 */
export function evaluateKeySignatureConstruction(
  placed: Array<{ letter: string; acc: string; octave: number }>,
  targetKeySig: string,
  clef: SingleClef,
): KeySigConstructionResult {
  const expected = getExpectedKeySigPlacements(targetKeySig, clef);

  if (expected.length === 0) {
    return placed.length === 0
      ? { correct: true }
      : { correct: false, reason: 'C Major / A Minor has 0 sharps or flats.' };
  }

  if (placed.length !== expected.length) {
    return {
      correct: false,
      reason: `Expected ${expected.length} accidentals, placed ${placed.length}.`,
    };
  }

  for (let i = 0; i < expected.length; i++) {
    const exp = expected[i];
    const got = placed[i];
    const gotLetter = got.letter.toUpperCase();
    const gotAcc = got.acc === '♯' ? '#' : got.acc === '♭' ? 'b' : got.acc;

    if (gotAcc !== exp.acc) {
      return {
        correct: false,
        reason: `Accidental #${i + 1} should be ${exp.acc === '#' ? 'sharp' : 'flat'}.`,
      };
    }
    if (gotLetter !== exp.letter) {
      return {
        correct: false,
        reason: `Check key-signature order: #${i + 1} must be on ${exp.letter}, not ${gotLetter}.`,
      };
    }
    if (got.octave !== exp.octave) {
      return {
        correct: false,
        reason: `${exp.letter}${exp.acc} #${i + 1} belongs on octave ${exp.octave} in ${clef} clef.`,
      };
    }
  }

  return { correct: true };
}

export function evaluateChordPitchClasses(
  detectedPitchClasses: number[],
  expectedPitchClasses: number[],
): boolean {
  const exp = new Set(expectedPitchClasses.map((p) => ((p % 12) + 12) % 12));
  const got = new Set(detectedPitchClasses.map((p) => ((p % 12) + 12) % 12));
  if (exp.size === 0 || exp.size !== got.size) return false;
  for (const p of exp) {
    if (!got.has(p)) return false;
  }
  return true;
}

export interface RhythmTapEvaluation {
  grade: 'perfect' | 'early' | 'late' | 'miss';
  deltaMs: number;
}

export function evaluateRhythmTap(
  tapTimeMs: number,
  expectedTimeMs: number,
  tolerances: { perfectMs?: number; goodMs?: number } = {},
): RhythmTapEvaluation {
  const perfectMs = tolerances.perfectMs ?? 55;
  const goodMs = tolerances.goodMs ?? 145;
  const deltaMs = Math.round(tapTimeMs - expectedTimeMs);
  const absDelta = Math.abs(deltaMs);

  if (absDelta <= perfectMs) {
    return { grade: 'perfect', deltaMs };
  }
  if (absDelta <= goodMs) {
    return { grade: deltaMs < 0 ? 'early' : 'late', deltaMs };
  }
  return { grade: 'miss', deltaMs };
}

export function extractPitchClassesFromMidis(midis: number[]): number[] {
  return Array.from(
    new Set(
      midis
        .map((m) => toPitchClass(m))
        .filter((pc): pc is number => pc !== null),
    ),
  ).sort((a, b) => a - b);
}

export function noteSpelledFromParts(letter: string, acc: string, octave: number): string {
  const cleanAcc = acc === 'n' ? '' : acc;
  const cand = `${letter.toUpperCase()}${cleanAcc}${octave}`;
  return Note.get(cand).name ? cand : `${letter.toUpperCase()}${octave}`;
}
