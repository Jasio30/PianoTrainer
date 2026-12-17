import { Note } from 'tonal';
import { getKeyLetterAlterations } from './pitch';
import type { AccidentalGlyph, AccidentalTrapNote } from './types';

export interface RawAccidentalNoteSpec {
  beatIndex: number;
  letter: string; // 'C'..'B'
  octave: number;
  /** Written accidental override on the notehead; omit/undefined to let state machine decide */
  writtenAcc?: AccidentalGlyph;
  /** Force printing a courtesy accidental when reverting to key signature */
  forceCourtesy?: boolean;
  isTargetTrap?: boolean;
  explanation?: string;
}

export interface RawAccidentalMeasure {
  measureIndex: number;
  notes: RawAccidentalNoteSpec[];
}

/**
 * Pure measure-aware accidental state machine enforcing:
 * 1. Key signature baseline alterations
 * 2. Measure-long accidental carry-over within the same (letter, octave)
 * 3. Strict octave independence (F#4 does NOT sharpen F5 or F3)
 * 4. Bar-line resets & optional courtesy accidentals
 */
export function resolvePassageAccidentals(
  keySignature: string,
  measures: RawAccidentalMeasure[],
): AccidentalTrapNote[] {
  const keyBase = getKeyLetterAlterations(keySignature);
  const result: AccidentalTrapNote[] = [];

  let prevBarAlteredKeys = new Set<string>();

  for (const measure of measures) {
    const activeOverrides = new Map<string, AccidentalGlyph>();
    const currentBarAlteredKeys = new Set<string>();

    for (const raw of measure.notes) {
      const letter = raw.letter.toUpperCase();
      const oct = raw.octave;
      const pitchKey = `${letter}:${oct}`;
      const keySigAcc = keyBase[letter] ?? '';
      const hasMeasureOverride = activeOverrides.has(pitchKey);
      const currentEffective = hasMeasureOverride
        ? activeOverrides.get(pitchKey)!
        : keySigAcc;

      let effectiveAcc: AccidentalGlyph = currentEffective;
      let displayedAccidental: AccidentalGlyph | null = null;
      let isCourtesy = false;
      let ruleTag: AccidentalTrapNote['ruleTag'] = 'keySig';
      let defaultExplanation = `Follows the ${keySignature} key signature.`;

      if (raw.writtenAcc !== undefined) {
        const targetAcc: AccidentalGlyph = raw.writtenAcc === 'n' ? '' : raw.writtenAcc;
        effectiveAcc = targetAcc;

        if (targetAcc !== currentEffective) {
          displayedAccidental = targetAcc === '' ? 'n' : targetAcc;
          if (targetAcc === keySigAcc) {
            activeOverrides.delete(pitchKey);
          } else {
            activeOverrides.set(pitchKey, targetAcc);
            currentBarAlteredKeys.add(pitchKey);
          }
          ruleTag = 'explicit';
          defaultExplanation = `Explicit ${displayedAccidental === 'n' ? 'natural' : displayedAccidental} alters ${letter}${oct} for the rest of bar ${measure.measureIndex + 1}.`;
        } else if (raw.forceCourtesy) {
          displayedAccidental = targetAcc === '' ? 'n' : targetAcc;
          isCourtesy = true;
          ruleTag = 'courtesy';
          defaultExplanation = `Courtesy accidental reminds that ${letter}${oct} returned to the key signature after the barline.`;
        }
      } else {
        if (hasMeasureOverride) {
          effectiveAcc = activeOverrides.get(pitchKey)!;
          ruleTag = 'carryOver';
          defaultExplanation = `Accidental carries over to every ${letter}${oct} in the same measure.`;
        } else {
          // Check if same letter in another octave was altered in this bar
          const otherOctaveAltered = Array.from(activeOverrides.keys()).some((k) => {
            const [kLetter, kOctStr] = k.split(':');
            return kLetter === letter && Number(kOctStr) !== oct;
          });

          if (otherOctaveAltered) {
            effectiveAcc = keySigAcc;
            ruleTag = 'octaveIndependent';
            defaultExplanation = `Accidentals are octave-independent: an alteration in another octave does not affect ${letter}${oct}.`;
          } else if (prevBarAlteredKeys.has(pitchKey)) {
            effectiveAcc = keySigAcc;
            ruleTag = 'barReset';
            if (raw.forceCourtesy) {
              displayedAccidental = keySigAcc === '' ? 'n' : keySigAcc;
              isCourtesy = true;
            }
            defaultExplanation = `Barline resets the previous measure's accidental back to the ${keySignature} key signature.`;
          } else {
            effectiveAcc = keySigAcc;
            ruleTag = 'keySig';
          }
        }
      }

      const effectiveSpelled = `${letter}${effectiveAcc}${oct}`;
      const effectiveMidi = Note.midi(effectiveSpelled) ?? 60;

      result.push({
        barIndex: measure.measureIndex,
        beatIndex: raw.beatIndex,
        writtenSpelled: `${letter}${oct}`,
        effectiveSpelled,
        effectiveMidi,
        displayedAccidental,
        isCourtesy,
        ruleTag,
        explanation: raw.explanation ?? defaultExplanation,
        isTargetTrap: Boolean(raw.isTargetTrap),
      });
    }

    prevBarAlteredKeys = currentBarAlteredKeys;
  }

  return result;
}
