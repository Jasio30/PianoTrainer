import { describe, expect, it } from 'vitest';
import {
  evaluateKeySignatureConstruction,
  evaluateStrictCollection,
  evaluateStrictNoteSpelling,
} from '../evaluator';
import {
  formatChordSymbol,
  formatIntervalFull,
  formatIntervalShort,
  formatKeySignatureName,
  formatNoteName,
} from '../notationFormat';
import {
  KEY_SIGNATURES,
  areNotesEqual,
  areStrictSpellingsEqual,
  buildSpelledFromLine,
  diatonicToStaffLine,
  getExpectedKeySigPlacements,
  midiToSpelled,
  spelledToVexKey,
  staffLineToDiatonic,
  vexKeyToSpelled,
} from '../pitch';

describe('Pitch, enharmonics, key signatures & staff line math', () => {
  it('treats C#4 and Db4 as enharmonically equal in pitch matching but distinct in strict spelling', () => {
    expect(areNotesEqual('C#4', 'Db4', 'octave')).toBe(true);
    expect(areNotesEqual('C#4', 'Db5', 'octave')).toBe(false);
    expect(areNotesEqual('C#4', 'Db5', 'pitchClass')).toBe(true);

    expect(areStrictSpellingsEqual('C#4', 'Db4')).toBe(false);
    expect(evaluateStrictNoteSpelling('F#4', 'Gb4')).toBe(false);
    expect(evaluateStrictNoteSpelling('F#4', 'F#4')).toBe(true);
  });

  it('rejects enharmonically respelled tritone intervals in strict Staff Construction', () => {
    const a4Result = evaluateStrictCollection(['C4', 'F#4'], ['C4', 'F#4'], false);
    expect(a4Result.correct).toBe(true);

    const wrongSpelling = evaluateStrictCollection(['C4', 'Gb4'], ['C4', 'F#4'], false);
    expect(wrongSpelling.correct).toBe(false);
    expect(wrongSpelling.pitchCorrectButWrongSpelling).toBe(true);
  });

  it('supports all 15 key signatures (0 to 7 sharps/flats) and validates ordered clef placements', () => {
    expect(KEY_SIGNATURES).toHaveLength(15);
    expect(KEY_SIGNATURES.some((k) => k.majorKey === 'C#' && k.accidentalsCount === 7)).toBe(true);
    expect(KEY_SIGNATURES.some((k) => k.majorKey === 'Cb' && k.accidentalsCount === 7)).toBe(true);

    const trebleE = getExpectedKeySigPlacements('E', 'treble');
    expect(trebleE.map((p) => p.spelled)).toEqual(['F#5', 'C#5', 'G#5', 'D#5']);
    expect(evaluateKeySignatureConstruction(trebleE, 'E', 'treble').correct).toBe(true);

    // Out-of-order sharps should fail
    const outOfOrder = [trebleE[1], trebleE[0], trebleE[2], trebleE[3]];
    expect(evaluateKeySignatureConstruction(outOfOrder, 'E', 'treble').correct).toBe(false);

    // Wrong octave (F#4 instead of F#5 in treble key sig) should fail
    const wrongOctave = [{ letter: 'F', acc: '#', octave: 4 }, ...trebleE.slice(1)];
    expect(evaluateKeySignatureConstruction(wrongOctave, 'E', 'treble').correct).toBe(false);

    // 7 flats in bass clef
    const bassCb = getExpectedKeySigPlacements('Cb', 'bass');
    expect(bassCb).toHaveLength(7);
    expect(evaluateKeySignatureConstruction(bassCb, 'Cb', 'bass').correct).toBe(true);
  });

  it('round-trips VexFlow staff line indices accurately for treble & bass clefs', () => {
    // Treble landmarks: G4 = line 3, C4 = line 5, F5 = line 0
    expect(diatonicToStaffLine('treble', 'G', 4)).toBe(3);
    expect(diatonicToStaffLine('treble', 'C', 4)).toBe(5);
    expect(diatonicToStaffLine('treble', 'F', 5)).toBe(0);
    expect(staffLineToDiatonic('treble', 3)).toEqual({ letter: 'G', octave: 4, line: 3 });
    expect(staffLineToDiatonic('treble', 5)).toEqual({ letter: 'C', octave: 4, line: 5 });

    // Bass landmarks: F3 = line 1, C4 = line -1, G2 = line 4
    expect(diatonicToStaffLine('bass', 'F', 3)).toBe(1);
    expect(diatonicToStaffLine('bass', 'C', 4)).toBe(-1);
    expect(diatonicToStaffLine('bass', 'G', 2)).toBe(4);
    expect(staffLineToDiatonic('bass', 1)).toEqual({ letter: 'F', octave: 3, line: 1 });

    const built = buildSpelledFromLine('treble', 3, '#');
    expect(built.spelled).toBe('G#4');
    expect(built.midi).toBe(68);
  });

  it('converts spelled pitches to VexFlow keys and back, and formats EN / DE-PL / Solfege', () => {
    expect(spelledToVexKey('F#4')).toBe('f#/4');
    expect(vexKeyToSpelled('bb/3')).toBe('Bb3');
    expect(midiToSpelled(66, 'G')).toBe('F#4');

    expect(formatNoteName('B4', 'english')).toBe('B');
    expect(formatNoteName('B4', 'german-polish')).toBe('H');
    expect(formatNoteName('Bb4', 'german-polish')).toBe('B');
    expect(formatNoteName('F#4', 'solfege', { includeOctave: true })).toBe('Fa♯4');

    expect(formatKeySignatureName('Bb', 'german-polish')).toBe('B-Dur');
    expect(formatChordSymbol('Bbmaj7', 'german-polish')).toBe('Bmaj7');
    expect(formatIntervalShort('4A')).toBe('A4');
    expect(formatIntervalFull('5d')).toBe('Diminished 5th');
  });
});
