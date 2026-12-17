import { Note } from 'tonal';
import {
  type RawAccidentalMeasure,
  resolvePassageAccidentals,
} from '../accidentalStateMachine';
import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import { formatNoteName } from '../notationFormat';
import { midiToSpelled } from '../pitch';
import type {
  AccidentalPassagePrompt,
  AnalyticsStore,
  ChoiceOption,
  PracticeSettings,
} from '../types';
import { makeId, pickRandom, pickWeighted, resolveSingleClef, shuffleArray } from './helpers';

interface TrapTemplate {
  tag: 'carryOver' | 'octaveIndependent' | 'barReset' | 'courtesy';
  build: (octave: number) => {
    keySig: string;
    measures: RawAccidentalMeasure[];
    summary: string;
  };
}

const TRAP_TEMPLATES: TrapTemplate[] = [
  {
    tag: 'carryOver',
    build: (oct) => ({
      keySig: 'C',
      summary: 'Measure-long accidental carry-over: an accidental applies to the same pitch throughout that bar.',
      measures: [
        {
          measureIndex: 0,
          notes: [
            { beatIndex: 0, letter: 'F', octave: oct, writtenAcc: '#' },
            { beatIndex: 1, letter: 'G', octave: oct },
            { beatIndex: 2, letter: 'F', octave: oct, isTargetTrap: true },
            { beatIndex: 3, letter: 'E', octave: oct },
          ],
        },
        {
          measureIndex: 1,
          notes: [
            { beatIndex: 0, letter: 'D', octave: oct },
            { beatIndex: 1, letter: 'E', octave: oct },
            { beatIndex: 2, letter: 'F', octave: oct, forceCourtesy: true },
            { beatIndex: 3, letter: 'C', octave: oct },
          ],
        },
      ],
    }),
  },
  {
    tag: 'octaveIndependent',
    build: (oct) => ({
      keySig: 'C',
      summary: 'Octave independence: an accidental only alters notes in that exact octave, not an octave higher or lower.',
      measures: [
        {
          measureIndex: 0,
          notes: [
            { beatIndex: 0, letter: 'C', octave: oct, writtenAcc: '#' },
            { beatIndex: 1, letter: 'E', octave: oct },
            { beatIndex: 2, letter: 'C', octave: oct + 1, isTargetTrap: true },
            { beatIndex: 3, letter: 'G', octave: oct },
          ],
        },
        {
          measureIndex: 1,
          notes: [
            { beatIndex: 0, letter: 'A', octave: oct },
            { beatIndex: 1, letter: 'G', octave: oct },
            { beatIndex: 2, letter: 'E', octave: oct },
            { beatIndex: 3, letter: 'C', octave: oct },
          ],
        },
      ],
    }),
  },
  {
    tag: 'barReset',
    build: (oct) => ({
      keySig: 'G',
      summary: 'Barline reset: a natural or accidental in Bar 1 expires at the barline, restoring the key signature in Bar 2.',
      measures: [
        {
          measureIndex: 0,
          notes: [
            { beatIndex: 0, letter: 'G', octave: oct },
            { beatIndex: 1, letter: 'F', octave: oct, writtenAcc: 'n' },
            { beatIndex: 2, letter: 'E', octave: oct },
            { beatIndex: 3, letter: 'D', octave: oct },
          ],
        },
        {
          measureIndex: 1,
          notes: [
            { beatIndex: 0, letter: 'E', octave: oct },
            { beatIndex: 1, letter: 'F', octave: oct, isTargetTrap: true },
            { beatIndex: 2, letter: 'G', octave: oct },
            { beatIndex: 3, letter: 'G', octave: oct },
          ],
        },
      ],
    }),
  },
  {
    tag: 'courtesy',
    build: (oct) => ({
      keySig: 'F',
      summary: 'Courtesy accidental: a cautionary accidental reminds the player after a barline that the key signature is back in force.',
      measures: [
        {
          measureIndex: 0,
          notes: [
            { beatIndex: 0, letter: 'A', octave: oct },
            { beatIndex: 1, letter: 'B', octave: oct, writtenAcc: 'n' },
            { beatIndex: 2, letter: 'C', octave: oct + 1 },
            { beatIndex: 3, letter: 'A', octave: oct },
          ],
        },
        {
          measureIndex: 1,
          notes: [
            { beatIndex: 0, letter: 'B', octave: oct, forceCourtesy: true, isTargetTrap: true },
            { beatIndex: 1, letter: 'A', octave: oct },
            { beatIndex: 2, letter: 'G', octave: oct },
            { beatIndex: 3, letter: 'F', octave: oct },
          ],
        },
      ],
    }),
  },
];

export function generateAccidentalPassagePrompt(
  settings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
): AccidentalPassagePrompt {
  const moduleId = 'accidental-carryover' as const;
  const def = MODULE_MAP[moduleId];
  const singleClef = resolveSingleClef(settings.clef);
  const baseOctave = singleClef === 'treble' ? 4 : 3;

  const weights = TRAP_TEMPLATES.map((t) => {
    const key = `${moduleId}::${t.tag}`;
    if (avoidKey && key === avoidKey) return 0.05;
    return computeWeakSpotWeight(analytics?.stats[key]);
  });

  const chosenTemplate = pickWeighted(TRAP_TEMPLATES, weights);
  const built = chosenTemplate.build(baseOctave);
  const resolved = resolvePassageAccidentals(built.keySig, built.measures);

  const targetIndex = Math.max(
    0,
    resolved.findIndex((n) => n.isTargetTrap),
  );
  const target = resolved[targetIndex];

  // Build 4 enharmonic/accidental choices around the target note
  const parsed = Note.get(target.effectiveSpelled);
  const letter = parsed.letter || 'F';
  const oct = parsed.oct ?? baseOctave;
  const rawCandidates = [
    target.effectiveSpelled,
    `${letter}${oct}`,
    `${letter}#${oct}`,
    `${letter}b${oct}`,
  ];
  const uniquePitches: string[] = [];
  for (const c of rawCandidates) {
    const m = Note.midi(c);
    if (m !== null && !uniquePitches.some((u) => Note.midi(u) === m)) {
      uniquePitches.push(c);
    }
  }
  while (uniquePitches.length < 4) {
    const randMidi = target.effectiveMidi + pickRandom([-2, -1, 1, 2, 3]);
    const sp = midiToSpelled(randMidi, built.keySig);
    if (!uniquePitches.some((u) => Note.midi(u) === randMidi)) {
      uniquePitches.push(sp);
    }
  }

  const choices: ChoiceOption[] = shuffleArray(uniquePitches).map((sp) => ({
    id: sp,
    label: formatNoteName(sp, settings.notationSystem, { includeOctave: true }),
    spelledRoot: sp,
  }));

  return {
    id: makeId('acctrap'),
    moduleId,
    generatorKind: 'accidentalPassage',
    interactionMode: 'KeyboardPlay',
    clef: singleClef,
    singleClef,
    keySignature: built.keySig,
    focusMidis: resolved.map((n) => n.effectiveMidi),
    promptTitle: 'Accidental Carry-Over Trap: What is the highlighted note?',
    promptSubtitle:
      'Play the highlighted target note on the keyboard (or choose its exact pitch below).',
    timeSignature: '4/4',
    notes: resolved,
    targetIndex,
    targetMidi: target.effectiveMidi,
    targetSpelled: target.effectiveSpelled,
    ruleSummary: `${built.summary} (${target.explanation})`,
    choices,
    correctChoiceId: target.effectiveSpelled,
    analyticsKey: `${moduleId}::${chosenTemplate.tag}`,
    analyticsLabel: `Accidental Trap (${chosenTemplate.tag})`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: singleClef,
      keySignature: built.keySig,
      subTag: chosenTemplate.tag,
    },
  };
}
