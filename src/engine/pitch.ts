import { Key, Note } from 'tonal';
import type {
  AccidentalGlyph,
  AccidentalPreference,
  MatchStrictness,
  SingleClef,
} from './types';

export interface KeySignatureMeta {
  keySig: string;
  majorKey: string;
  minorKey: string;
  accidentalsCount: number;
  accidentalType: 'sharp' | 'flat' | 'none';
  circleIndex: number;
  sharpsOrFlatsOrder: string[];
}

export const SHARP_ORDER_LETTERS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'] as const;
export const FLAT_ORDER_LETTERS = ['B', 'E', 'A', 'D', 'G', 'C', 'F'] as const;

export const TREBLE_SHARP_POSITIONS = ['F#5', 'C#5', 'G#5', 'D#5', 'A#4', 'E#5', 'B#4'] as const;
export const TREBLE_FLAT_POSITIONS = ['Bb4', 'Eb5', 'Ab4', 'Db5', 'Gb4', 'Cb5', 'Fb4'] as const;
export const BASS_SHARP_POSITIONS = ['F#3', 'C#3', 'G#3', 'D#3', 'A#2', 'E#3', 'B#2'] as const;
export const BASS_FLAT_POSITIONS = ['Bb2', 'Eb3', 'Ab2', 'Db3', 'Gb2', 'Cb3', 'Fb2'] as const;

export const KEY_SIGNATURES: KeySignatureMeta[] = [
  {
    keySig: 'C',
    majorKey: 'C',
    minorKey: 'Am',
    accidentalsCount: 0,
    accidentalType: 'none',
    circleIndex: 0,
    sharpsOrFlatsOrder: [],
  },
  {
    keySig: 'G',
    majorKey: 'G',
    minorKey: 'Em',
    accidentalsCount: 1,
    accidentalType: 'sharp',
    circleIndex: 1,
    sharpsOrFlatsOrder: ['F#'],
  },
  {
    keySig: 'D',
    majorKey: 'D',
    minorKey: 'Bm',
    accidentalsCount: 2,
    accidentalType: 'sharp',
    circleIndex: 2,
    sharpsOrFlatsOrder: ['F#', 'C#'],
  },
  {
    keySig: 'A',
    majorKey: 'A',
    minorKey: 'F#m',
    accidentalsCount: 3,
    accidentalType: 'sharp',
    circleIndex: 3,
    sharpsOrFlatsOrder: ['F#', 'C#', 'G#'],
  },
  {
    keySig: 'E',
    majorKey: 'E',
    minorKey: 'C#m',
    accidentalsCount: 4,
    accidentalType: 'sharp',
    circleIndex: 4,
    sharpsOrFlatsOrder: ['F#', 'C#', 'G#', 'D#'],
  },
  {
    keySig: 'B',
    majorKey: 'B',
    minorKey: 'G#m',
    accidentalsCount: 5,
    accidentalType: 'sharp',
    circleIndex: 5,
    sharpsOrFlatsOrder: ['F#', 'C#', 'G#', 'D#', 'A#'],
  },
  {
    keySig: 'F#',
    majorKey: 'F#',
    minorKey: 'D#m',
    accidentalsCount: 6,
    accidentalType: 'sharp',
    circleIndex: 6,
    sharpsOrFlatsOrder: ['F#', 'C#', 'G#', 'D#', 'A#', 'E#'],
  },
  {
    keySig: 'C#',
    majorKey: 'C#',
    minorKey: 'A#m',
    accidentalsCount: 7,
    accidentalType: 'sharp',
    circleIndex: 7,
    sharpsOrFlatsOrder: ['F#', 'C#', 'G#', 'D#', 'A#', 'E#', 'B#'],
  },
  {
    keySig: 'Cb',
    majorKey: 'Cb',
    minorKey: 'Abm',
    accidentalsCount: 7,
    accidentalType: 'flat',
    circleIndex: 5,
    sharpsOrFlatsOrder: ['Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb', 'Fb'],
  },
  {
    keySig: 'Gb',
    majorKey: 'Gb',
    minorKey: 'Ebm',
    accidentalsCount: 6,
    accidentalType: 'flat',
    circleIndex: 6,
    sharpsOrFlatsOrder: ['Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb'],
  },
  {
    keySig: 'Db',
    majorKey: 'Db',
    minorKey: 'Bbm',
    accidentalsCount: 5,
    accidentalType: 'flat',
    circleIndex: 7,
    sharpsOrFlatsOrder: ['Bb', 'Eb', 'Ab', 'Db', 'Gb'],
  },
  {
    keySig: 'Ab',
    majorKey: 'Ab',
    minorKey: 'Fm',
    accidentalsCount: 4,
    accidentalType: 'flat',
    circleIndex: 8,
    sharpsOrFlatsOrder: ['Bb', 'Eb', 'Ab', 'Db'],
  },
  {
    keySig: 'Eb',
    majorKey: 'Eb',
    minorKey: 'Cm',
    accidentalsCount: 3,
    accidentalType: 'flat',
    circleIndex: 9,
    sharpsOrFlatsOrder: ['Bb', 'Eb', 'Ab'],
  },
  {
    keySig: 'Bb',
    majorKey: 'Bb',
    minorKey: 'Gm',
    accidentalsCount: 2,
    accidentalType: 'flat',
    circleIndex: 10,
    sharpsOrFlatsOrder: ['Bb', 'Eb'],
  },
  {
    keySig: 'F',
    majorKey: 'F',
    minorKey: 'Dm',
    accidentalsCount: 1,
    accidentalType: 'flat',
    circleIndex: 11,
    sharpsOrFlatsOrder: ['Bb'],
  },
];

export interface LandmarkDef {
  midi: number;
  spelled: string;
  clef: SingleClef;
  line: number;
  label: string;
}

export const LANDMARKS: LandmarkDef[] = [
  { midi: 53, spelled: 'F3', clef: 'bass', line: 1, label: 'Bass F (F3)' },
  { midi: 60, spelled: 'C4', clef: 'treble', line: 5, label: 'Middle C (C4)' },
  { midi: 60, spelled: 'C4', clef: 'bass', line: -1, label: 'Middle C (C4)' },
  { midi: 67, spelled: 'G4', clef: 'treble', line: 3, label: 'Treble G (G4)' },
];

const DIATONIC_LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

export function parseKeySig(keySig: string): {
  tonic: string;
  mode: 'major' | 'minor';
  meta: KeySignatureMeta;
} {
  const trimmed = keySig.trim();
  const isMinor = trimmed.endsWith('m');
  const tonic = isMinor ? trimmed.slice(0, -1) : trimmed;
  const meta =
    KEY_SIGNATURES.find(
      (k) =>
        (isMinor && k.minorKey === trimmed) ||
        (!isMinor && k.majorKey === trimmed),
    ) ?? KEY_SIGNATURES[0];
  return {
    tonic: tonic || 'C',
    mode: isMinor ? 'minor' : 'major',
    meta,
  };
}

export function getExpectedKeySigPlacements(
  keySig: string,
  clef: SingleClef,
): Array<{ letter: string; acc: '#' | 'b'; octave: number; spelled: string }> {
  const { meta } = parseKeySig(keySig);
  if (meta.accidentalsCount === 0 || meta.accidentalType === 'none') {
    return [];
  }
  const source =
    clef === 'treble'
      ? meta.accidentalType === 'sharp'
        ? TREBLE_SHARP_POSITIONS
        : TREBLE_FLAT_POSITIONS
      : meta.accidentalType === 'sharp'
        ? BASS_SHARP_POSITIONS
        : BASS_FLAT_POSITIONS;

  return source.slice(0, meta.accidentalsCount).map((spelled) => {
    const parsed = Note.get(spelled);
    return {
      letter: parsed.letter,
      acc: (parsed.acc === '#' ? '#' : 'b') as '#' | 'b',
      octave: parsed.oct ?? 4,
      spelled,
    };
  });
}

export function getScalePitchClasses(keySig: string): string[] {
  const { tonic, mode } = parseKeySig(keySig);
  if (mode === 'minor') {
    return [...Key.minorKey(tonic).natural.scale];
  }
  return [...Key.majorKey(tonic).scale];
}

export function getKeyLetterAlterations(keySig: string): Record<string, AccidentalGlyph> {
  const scale = getScalePitchClasses(keySig);
  const map: Record<string, AccidentalGlyph> = {
    C: '',
    D: '',
    E: '',
    F: '',
    G: '',
    A: '',
    B: '',
  };
  for (const pc of scale) {
    const parsed = Note.get(pc);
    if (parsed.letter) {
      map[parsed.letter] = (parsed.acc ?? '') as AccidentalGlyph;
    }
  }
  return map;
}

export function prefersFlats(keySig: string, pref: AccidentalPreference = 'key'): boolean {
  if (pref === 'flats') return true;
  if (pref === 'sharps') return false;
  const { meta } = parseKeySig(keySig);
  return meta.accidentalType === 'flat';
}

export function toMidi(noteOrMidi: string | number): number | null {
  if (typeof noteOrMidi === 'number') {
    return Number.isFinite(noteOrMidi) ? Math.round(noteOrMidi) : null;
  }
  return Note.midi(noteOrMidi);
}

export function toPitchClass(noteOrMidi: string | number): number | null {
  if (typeof noteOrMidi === 'number') {
    return Number.isFinite(noteOrMidi) ? ((Math.round(noteOrMidi) % 12) + 12) % 12 : null;
  }
  const c = Note.chroma(noteOrMidi);
  return typeof c === 'number' ? c : null;
}

export function areNotesEqual(
  a: string | number,
  b: string | number,
  strictness: MatchStrictness,
): boolean {
  if (strictness === 'octave') {
    const ma = toMidi(a);
    const mb = toMidi(b);
    return ma !== null && mb !== null && ma === mb;
  }
  const ca = toPitchClass(a);
  const cb = toPitchClass(b);
  return ca !== null && cb !== null && ca === cb;
}

export function normalizeAccidentalToken(acc: string | undefined | null): AccidentalGlyph {
  if (!acc) return '';
  if (acc === '♯') return '#';
  if (acc === '♭') return 'b';
  if (acc === '♮') return 'n';
  if (acc === '𝄪' || acc === 'x') return '##';
  if (acc === '𝄫') return 'bb';
  if (acc === '#' || acc === 'b' || acc === 'n' || acc === '##' || acc === 'bb') {
    return acc;
  }
  return '';
}

export function areStrictSpellingsEqual(a: string, b: string): boolean {
  const pa = Note.get(a);
  const pb = Note.get(b);
  if (!pa.letter || !pb.letter || pa.oct === undefined || pb.oct === undefined) {
    return false;
  }
  return (
    pa.letter.toUpperCase() === pb.letter.toUpperCase() &&
    (pa.acc ?? '') === (pb.acc ?? '') &&
    pa.oct === pb.oct
  );
}

/**
 * Spell a MIDI number cleanly according to the current key signature or accidental preference.
 */
export function midiToSpelled(
  midi: number,
  keySig = 'C',
  accPref: AccidentalPreference = 'key',
): string {
  const targetChroma = ((midi % 12) + 12) % 12;

  if (accPref === 'key') {
    const scale = getScalePitchClasses(keySig);
    const diatonicMatch = scale.find((pc) => Note.chroma(pc) === targetChroma);
    if (diatonicMatch) {
      const baseOctave = Math.floor(midi / 12) - 1;
      for (const octOffset of [0, -1, 1]) {
        const candidate = `${diatonicMatch}${baseOctave + octOffset}`;
        if (Note.midi(candidate) === midi) {
          return candidate;
        }
      }
    }
  }

  return prefersFlats(keySig, accPref)
    ? Note.fromMidi(midi)
    : Note.fromMidiSharps(midi);
}

export function spelledToVexKey(spelled: string): string {
  const parsed = Note.get(spelled);
  if (!parsed.letter || parsed.oct === undefined) {
    return 'c/4';
  }
  const acc = parsed.acc ?? '';
  return `${parsed.letter.toLowerCase()}${acc}/${parsed.oct}`;
}

export function vexKeyToSpelled(vexKey: string): string {
  const [pitch, octStr] = vexKey.split('/');
  if (!pitch || !octStr) return 'C4';
  const letter = pitch[0].toUpperCase();
  const acc = pitch.slice(1);
  return `${letter}${acc}${octStr}`;
}

/**
 * Convert a VexFlow staff line index (0 = top line, 4 = bottom line, 0.5 = half-step down)
 * into a diatonic letter + octave for Treble or Bass clef.
 */
export function staffLineToDiatonic(
  clef: SingleClef,
  line: number,
): { letter: (typeof DIATONIC_LETTERS)[number]; octave: number; line: number } {
  const snappedLine = Math.round(line * 2) / 2;
  // Treble line 0 = F5 (5*7 + 3 = 38); Bass line 0 = A3 (3*7 + 5 = 26)
  const topLineDiatonic = clef === 'treble' ? 38 : 26;
  const diatonicIndex = topLineDiatonic - Math.round(snappedLine * 2);
  const octave = Math.floor(diatonicIndex / 7);
  const letterIdx = ((diatonicIndex % 7) + 7) % 7;
  return {
    letter: DIATONIC_LETTERS[letterIdx],
    octave,
    line: snappedLine,
  };
}

export function diatonicToStaffLine(
  clef: SingleClef,
  letter: string,
  octave: number,
): number {
  const letterIdx = DIATONIC_LETTERS.indexOf(
    letter.toUpperCase() as (typeof DIATONIC_LETTERS)[number],
  );
  if (letterIdx === -1) return 2;
  const topLineDiatonic = clef === 'treble' ? 38 : 26;
  const diatonicIndex = octave * 7 + letterIdx;
  return (topLineDiatonic - diatonicIndex) / 2;
}

export function spelledToStaffLine(clef: SingleClef, spelled: string): number {
  const parsed = Note.get(spelled);
  if (!parsed.letter || parsed.oct === undefined) return 2;
  return diatonicToStaffLine(clef, parsed.letter, parsed.oct);
}

export function buildSpelledFromLine(
  clef: SingleClef,
  line: number,
  acc: AccidentalGlyph = '',
): { spelled: string; midi: number; letter: string; octave: number; acc: AccidentalGlyph; line: number } {
  const { letter, octave, line: snapped } = staffLineToDiatonic(clef, line);
  const effectiveAcc = acc === 'n' ? '' : acc;
  const spelled = `${letter}${effectiveAcc}${octave}`;
  const midi = Note.midi(spelled) ?? 60;
  return {
    spelled,
    midi,
    letter,
    octave,
    acc,
    line: snapped,
  };
}

export function getDiatonicMidisInRange(
  keySig: string,
  minMidi: number,
  maxMidi: number,
): number[] {
  const scale = getScalePitchClasses(keySig);
  const chromas = new Set(scale.map((n) => Note.chroma(n)));
  const out: number[] = [];
  for (let m = minMidi; m <= maxMidi; m++) {
    if (chromas.has(((m % 12) + 12) % 12)) {
      out.push(m);
    }
  }
  return out;
}

/**
 * Compute MIDI bounds for a clef respecting both octave span and max ledger-line depth (0..4).
 * Treble staff spans E4 (64) .. F5 (77); Bass staff spans G2 (43) .. A3 (57).
 */
export function getClefMidiBounds(
  clef: SingleClef,
  minOctave: number,
  maxOctave: number,
  maxLedgerLines = 2,
): { minMidi: number; maxMidi: number } {
  const ledgerDepth = Math.max(0, Math.min(4, maxLedgerLines));
  // Each ledger line covers roughly 3-4 semitones past staff edges
  const extraSemis = ledgerDepth === 0 ? 2 : ledgerDepth * 3 + 1;
  const staffLow = clef === 'treble' ? 64 : 43;
  const staffHigh = clef === 'treble' ? 77 : 57;

  const ledgerLow = staffLow - extraSemis;
  const ledgerHigh = staffHigh + extraSemis;

  const octLow = (minOctave + 1) * 12;
  const octHigh = (maxOctave + 1) * 12 + 11;

  const minMidi = Math.max(33, Math.max(ledgerLow, octLow));
  const maxMidi = Math.min(93, Math.min(ledgerHigh, octHigh));
  if (minMidi > maxMidi) {
    return clef === 'treble' ? { minMidi: 60, maxMidi: 79 } : { minMidi: 43, maxMidi: 60 };
  }
  return { minMidi, maxMidi };
}

export function getLedgerLineDepth(clef: SingleClef, spelled: string): number {
  const line = spelledToStaffLine(clef, spelled);
  if (line < 0) return Math.ceil(Math.abs(line));
  if (line > 4) return Math.ceil(line - 4);
  return 0;
}
