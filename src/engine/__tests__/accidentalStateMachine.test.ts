import { describe, expect, it } from 'vitest';
import { resolvePassageAccidentals } from '../accidentalStateMachine';

describe('Accidental carry-over state machine', () => {
  it('carries accidentals within a measure, enforces octave independence, and resets at barlines', () => {
    const resolved = resolvePassageAccidentals('C', [
      {
        measureIndex: 0,
        notes: [
          { beatIndex: 0, letter: 'F', octave: 4, writtenAcc: '#' }, // explicit F#4 (66)
          { beatIndex: 1, letter: 'F', octave: 4 }, // carries over -> F#4 (66), no glyph
          { beatIndex: 2, letter: 'F', octave: 5 }, // octave independent -> F5 (77)!
          { beatIndex: 3, letter: 'F', octave: 4, writtenAcc: 'n' }, // cancelled -> F4 (65)
        ],
      },
      {
        measureIndex: 1,
        notes: [
          { beatIndex: 0, letter: 'G', octave: 4, writtenAcc: '#' }, // explicit G#4 (68)
          { beatIndex: 1, letter: 'F', octave: 4 }, // keySig F4 (65)
        ],
      },
      {
        measureIndex: 2,
        notes: [
          { beatIndex: 0, letter: 'G', octave: 4, forceCourtesy: true }, // barline reset + courtesy natural -> G4 (67)
        ],
      },
    ]);

    expect(resolved.map((n) => n.effectiveSpelled)).toEqual([
      'F#4',
      'F#4',
      'F5',
      'F4',
      'G#4',
      'F4',
      'G4',
    ]);

    expect(resolved[0].displayedAccidental).toBe('#');
    expect(resolved[1].displayedAccidental).toBeNull();
    expect(resolved[1].ruleTag).toBe('carryOver');
    expect(resolved[2].ruleTag).toBe('octaveIndependent');
    expect(resolved[3].displayedAccidental).toBe('n');
    expect(resolved[6].displayedAccidental).toBe('n');
    expect(resolved[6].isCourtesy).toBe(true);
    expect(resolved[6].ruleTag).toBe('barReset');
  });

  it('respects non-C key signatures when resetting across barlines', () => {
    const resolved = resolvePassageAccidentals('G', [
      {
        measureIndex: 0,
        notes: [
          { beatIndex: 0, letter: 'F', octave: 4, writtenAcc: 'n' }, // F4 natural
          { beatIndex: 1, letter: 'F', octave: 4 }, // stays F4 natural
        ],
      },
      {
        measureIndex: 1,
        notes: [
          { beatIndex: 0, letter: 'F', octave: 4, forceCourtesy: true }, // resets to F#4 from key of G
        ],
      },
    ]);

    expect(resolved.map((n) => n.effectiveSpelled)).toEqual(['F4', 'F4', 'F#4']);
    expect(resolved[2].displayedAccidental).toBe('#');
    expect(resolved[2].isCourtesy).toBe(true);
  });
});
