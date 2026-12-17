import { describe, expect, it } from 'vitest';
import { getDiatonicChordTable } from '../generators/diatonicHarmony';
import { evaluatePitchMatch } from '../evaluator';
import type { ChordQuality, Inversion } from '../types';
import { buildChordNotes, findBestVoiceLeading } from '../voiceLeading';

describe('Chord inversions, diatonic harmony & voice-leading solver', () => {
  it('builds all 11 chord qualities across supported inversions cleanly', () => {
    const qualities: ChordQuality[] = [
      'maj',
      'min',
      'dim',
      'aug',
      'sus2',
      'sus4',
      'maj7',
      'dom7',
      'min7',
      'm7b5',
      'dim7',
    ];

    for (const q of qualities) {
      const isSeventh = ['maj7', 'dom7', 'min7', 'm7b5', 'dim7'].includes(q);
      const maxInv: Inversion = isSeventh ? 3 : 2;
      for (let inv = 0; inv <= maxInv; inv++) {
        const notes = buildChordNotes('C', q, inv as Inversion, 4, 'treble');
        expect(notes.length).toBe(isSeventh ? 4 : 3);
        for (let i = 1; i < notes.length; i++) {
          expect(notes[i].midi).toBeGreaterThan(notes[i - 1].midi);
        }
      }
    }
  });

  it('validates diatonic chords in major and harmonic minor keys', () => {
    const cMaj = getDiatonicChordTable('C', false);
    expect(cMaj.map((d) => d.romanNumeral)).toEqual([
      'I',
      'ii',
      'iii',
      'IV',
      'V',
      'vi',
      'vii°',
    ]);
    expect(cMaj[4].harmonicFunction).toBe('Dominant');

    const aHarmMinor = getDiatonicChordTable('Am', true);
    expect(aHarmMinor).toHaveLength(7);
    expect(aHarmMinor[4].chordSymbol).toContain('E');
  });

  it('computes minimal-movement close inversion in voice-leading solver', () => {
    // From C4-E4-G4 (60, 64, 67) -> F major [5, 9, 0]
    // 2nd inversion C4-F4-A4 (60, 65, 69) has total movement |60-60| + |65-64| + |69-67| = 3 semitones!
    const vl = findBestVoiceLeading([60, 64, 67], [5, 9, 0], 'C', {
      minMidi: 48,
      maxMidi: 72,
    });
    expect(vl.voicingMidis).toEqual([60, 65, 69]);
    expect(vl.totalDistance).toBe(3);
    expect(vl.inversionIndex).toBe(2);

    // From C4-F4-A4 (60, 65, 69) -> G7 [7, 11, 2, 5] or G triad [7, 11, 2] -> B3-D4-G4 (59, 62, 67) = 1+3+2 = 6
    const vlG = findBestVoiceLeading([60, 65, 69], [7, 11, 2], 'C', {
      minMidi: 48,
      maxMidi: 72,
    });
    expect(vlG.totalDistance).toBeLessThanOrEqual(6);
  });

  it('evaluates pitch matching across enharmonic spellings and octave/pitchClass strictness', () => {
    // F#3 - A3 - C4 - Eb4 played as Gb3 - A3 - C4 - D#4 matches in octave mode
    expect(evaluatePitchMatch([54, 57, 60, 63], [54, 57, 60, 63], 'octave').correct).toBe(true);
    expect(evaluatePitchMatch([66, 57, 60, 63], [54, 57, 60, 63], 'octave').correct).toBe(false);
    expect(evaluatePitchMatch([66, 57, 60, 63], [54, 57, 60, 63], 'pitchClass').correct).toBe(true);
  });
});
