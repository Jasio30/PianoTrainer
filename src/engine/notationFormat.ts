import { Chord, Interval, Note } from 'tonal';
import { parseKeySig } from './pitch';
import type { NotationSystem } from './types';

const UNICODE_ACC: Record<string, string> = {
  '#': '♯',
  b: '♭',
  '##': '𝄪',
  bb: '𝄫',
  n: '♮',
};

const SOLFEGE_LETTERS: Record<string, string> = {
  C: 'Do',
  D: 'Re',
  E: 'Mi',
  F: 'Fa',
  G: 'Sol',
  A: 'La',
  B: 'Si',
};

const INTERVAL_QUALITY_FULL: Record<string, string> = {
  m: 'Minor',
  M: 'Major',
  P: 'Perfect',
  A: 'Augmented',
  d: 'Diminished',
};

const INTERVAL_NUM_ORDINAL: Record<number, string> = {
  1: 'Unison',
  2: '2nd',
  3: '3rd',
  4: '4th',
  5: '5th',
  6: '6th',
  7: '7th',
  8: 'Octave',
  9: '9th',
  10: '10th',
  11: '11th',
  12: '12th',
  13: '13th',
  14: '14th',
  15: '15th (Double Octave)',
};

export function toUnicodeAccidental(acc: string): string {
  if (!acc) return '';
  return UNICODE_ACC[acc] ?? acc;
}

export function formatPitchClass(
  pitchClass: string,
  system: NotationSystem,
  unicodeAccidentals = true,
): string {
  const parsed = Note.get(pitchClass);
  const letter = (parsed.letter || pitchClass[0] || 'C').toUpperCase();
  const acc = parsed.acc ?? '';
  const accGlyph = unicodeAccidentals ? toUnicodeAccidental(acc) : acc;

  if (system === 'english') {
    return `${letter}${accGlyph}`;
  }

  if (system === 'german-polish') {
    if (letter === 'B' && acc === '') return 'H';
    if (letter === 'B' && acc === 'b') return 'B';
    if (letter === 'B' && acc === 'bb') return unicodeAccidentals ? 'H𝄫' : 'Hbb';
    return `${letter}${accGlyph}`;
  }

  // Solfège (fixed-Do)
  const sol = SOLFEGE_LETTERS[letter] ?? letter;
  return `${sol}${accGlyph}`;
}

export function formatNoteName(
  spelled: string,
  system: NotationSystem,
  options?: { includeOctave?: boolean; unicodeAccidentals?: boolean },
): string {
  const includeOctave = options?.includeOctave ?? false;
  const unicode = options?.unicodeAccidentals ?? true;
  const parsed = Note.get(spelled);
  if (!parsed.letter) return spelled;
  const base = formatPitchClass(`${parsed.letter}${parsed.acc ?? ''}`, system, unicode);
  return includeOctave && parsed.oct !== undefined ? `${base}${parsed.oct}` : base;
}

export function formatKeySignatureName(
  keySig: string,
  system: NotationSystem,
): string {
  const { tonic, mode } = parseKeySig(keySig);
  const formattedTonic = formatPitchClass(tonic, system, true);
  if (system === 'german-polish') {
    const minorTonic = formattedTonic.toLowerCase();
    return mode === 'minor' ? `${minorTonic}-moll` : `${formattedTonic}-Dur`;
  }
  if (system === 'solfege') {
    return `${formattedTonic} ${mode === 'minor' ? 'Minor' : 'Major'}`;
  }
  return `${formattedTonic} ${mode === 'minor' ? 'Minor' : 'Major'}`;
}

export function formatChordSymbol(
  symbol: string,
  system: NotationSystem,
): string {
  const [tonic, type, bass] = Chord.tokenize(symbol);
  if (!tonic) return symbol;
  const formattedRoot = formatPitchClass(tonic, system, true);
  const formattedBass = bass ? `/${formatPitchClass(bass, system, true)}` : '';
  return `${formattedRoot}${type ?? ''}${formattedBass}`;
}

/**
 * Convert Tonal interval notation ('3M', '4A', '5d', '8P', '10M') -> 'M3', 'A4', 'd5', 'P8', 'M10'.
 */
export function formatIntervalShort(tonalInterval: string): string {
  const parsed = Interval.get(tonalInterval);
  if (!parsed.num || !parsed.q) return tonalInterval;
  const num = Math.abs(parsed.num);
  return `${parsed.q}${num}`;
}

export function formatIntervalFull(tonalInterval: string): string {
  const parsed = Interval.get(tonalInterval);
  if (!parsed.num || !parsed.q) return tonalInterval;
  const num = Math.abs(parsed.num);
  if (num === 1 && parsed.q === 'P') return 'Perfect Unison';
  if (num === 8 && parsed.q === 'P') return 'Perfect Octave';
  const quality = INTERVAL_QUALITY_FULL[parsed.q] ?? parsed.q;
  const ord = INTERVAL_NUM_ORDINAL[num] ?? `${num}th`;
  return `${quality} ${ord}`;
}
