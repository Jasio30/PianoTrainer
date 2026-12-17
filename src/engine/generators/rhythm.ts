import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import type {
  AnalyticsStore,
  ChoiceOption,
  ModuleId,
  NoteDuration,
  PracticeSettings,
  RhythmBeatEvent,
  RhythmPrompt,
  TimeSignatureStr,
} from '../types';
import { makeId, pickRandom, pickWeighted, shuffleArray } from './helpers';

interface RhythmAtom {
  duration: NoteDuration;
  durationBeats: number;
  isRest?: boolean;
  tieStart?: boolean;
  isTiedContinuation?: boolean;
  tuplet?: 3;
}

const BASIC_4_4_BARS: RhythmAtom[][] = [
  [
    { duration: 'q', durationBeats: 1 },
    { duration: 'q', durationBeats: 1 },
    { duration: 'h', durationBeats: 2 },
  ],
  [
    { duration: 'h', durationBeats: 2 },
    { duration: 'q', durationBeats: 1 },
    { duration: 'q', durationBeats: 1 },
  ],
  [
    { duration: 'q', durationBeats: 1 },
    { duration: '8', durationBeats: 0.5 },
    { duration: '8', durationBeats: 0.5 },
    { duration: 'q', durationBeats: 1 },
    { duration: 'q', durationBeats: 1 },
  ],
  [
    { duration: 'w', durationBeats: 4 },
  ],
];

const DOTTED_TIE_4_4_BARS: RhythmAtom[][] = [
  [
    { duration: 'qd', durationBeats: 1.5 },
    { duration: '8', durationBeats: 0.5 },
    { duration: 'q', durationBeats: 1 },
    { duration: 'q', durationBeats: 1, isRest: true },
  ],
  [
    { duration: 'q', durationBeats: 1 },
    { duration: 'q', durationBeats: 1, tieStart: true },
    { duration: '8', durationBeats: 0.5, isTiedContinuation: true },
    { duration: '8', durationBeats: 0.5 },
    { duration: 'q', durationBeats: 1 },
  ],
  [
    { duration: 'hd', durationBeats: 3 },
    { duration: 'q', durationBeats: 1 },
  ],
  [
    { duration: 'q', durationBeats: 1, isRest: true },
    { duration: 'qd', durationBeats: 1.5 },
    { duration: '8', durationBeats: 0.5 },
    { duration: 'q', durationBeats: 1 },
  ],
];

const TRIPLET_SYNC_4_4_BARS: RhythmAtom[][] = [
  [
    { duration: '8', durationBeats: 1 / 3, tuplet: 3 },
    { duration: '8', durationBeats: 1 / 3, tuplet: 3 },
    { duration: '8', durationBeats: 1 / 3, tuplet: 3 },
    { duration: 'q', durationBeats: 1 },
    { duration: '8', durationBeats: 0.5 },
    { duration: 'q', durationBeats: 1 },
    { duration: '8', durationBeats: 0.5 },
  ],
  [
    { duration: '8', durationBeats: 0.5 },
    { duration: 'q', durationBeats: 1 },
    { duration: '8', durationBeats: 0.5 },
    { duration: '8', durationBeats: 1 / 3, tuplet: 3 },
    { duration: '8', durationBeats: 1 / 3, tuplet: 3 },
    { duration: '8', durationBeats: 1 / 3, tuplet: 3 },
    { duration: 'q', durationBeats: 1 },
  ],
  [
    { duration: '8', durationBeats: 0.5, isRest: true },
    { duration: '8', durationBeats: 0.5 },
    { duration: 'q', durationBeats: 1 },
    { duration: 'qd', durationBeats: 1.5 },
    { duration: '8', durationBeats: 0.5 },
  ],
];

interface TimeSigSpec {
  sig: TimeSignatureStr;
  beatsPerBar: number;
  beatValue: number;
  barAtoms: RhythmAtom[];
  label: string;
}

const TIME_SIG_SPECS: TimeSigSpec[] = [
  {
    sig: '2/4',
    beatsPerBar: 2,
    beatValue: 4,
    label: 'Simple Duple (2 quarter beats)',
    barAtoms: [
      { duration: 'q', durationBeats: 1 },
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
    ],
  },
  {
    sig: '3/4',
    beatsPerBar: 3,
    beatValue: 4,
    label: 'Simple Triple (3 quarter beats)',
    barAtoms: [
      { duration: 'q', durationBeats: 1 },
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: 'q', durationBeats: 1 },
    ],
  },
  {
    sig: '4/4',
    beatsPerBar: 4,
    beatValue: 4,
    label: 'Simple Quadruple (4 quarter beats)',
    barAtoms: [
      { duration: 'q', durationBeats: 1 },
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: 'h', durationBeats: 2 },
    ],
  },
  {
    sig: '6/8',
    beatsPerBar: 3, // in quarter beats (6 eighth notes = 3 quarter beats)
    beatValue: 8,
    label: 'Compound Duple (two groups of 3 eighths)',
    barAtoms: [
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: 'qd', durationBeats: 1.5 },
    ],
  },
  {
    sig: '9/8',
    beatsPerBar: 4.5, // 9 eighths = 4.5 quarter beats
    beatValue: 8,
    label: 'Compound Triple (three groups of 3 eighths)',
    barAtoms: [
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: 'qd', durationBeats: 1.5 },
      { duration: 'q', durationBeats: 1 },
      { duration: '8', durationBeats: 0.5 },
    ],
  },
  {
    sig: '12/8',
    beatsPerBar: 6, // 12 eighths = 6 quarter beats
    beatValue: 8,
    label: 'Compound Quadruple (four groups of 3 eighths)',
    barAtoms: [
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: 'qd', durationBeats: 1.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: 'qd', durationBeats: 1.5 },
    ],
  },
];

interface BarCompletionSpec {
  sig: TimeSignatureStr;
  beatsPerBar: number;
  beatValue: number;
  givenAtoms: RhythmAtom[];
  missingDuration: NoteDuration;
  missingLabel: string;
  isRest: boolean;
}

const BAR_COMPLETION_SPECS: BarCompletionSpec[] = [
  {
    sig: '4/4',
    beatsPerBar: 4,
    beatValue: 4,
    givenAtoms: [
      { duration: 'q', durationBeats: 1 },
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: 'q', durationBeats: 1 },
    ],
    missingDuration: 'q',
    missingLabel: 'Quarter Note (1 beat)',
    isRest: false,
  },
  {
    sig: '4/4',
    beatsPerBar: 4,
    beatValue: 4,
    givenAtoms: [
      { duration: 'q', durationBeats: 1 },
      { duration: '8', durationBeats: 0.5 },
      { duration: 'h', durationBeats: 2 },
    ],
    missingDuration: '8',
    missingLabel: 'Eighth Note (½ beat)',
    isRest: false,
  },
  {
    sig: '3/4',
    beatsPerBar: 3,
    beatValue: 4,
    givenAtoms: [
      { duration: 'qd', durationBeats: 1.5 },
      { duration: '8', durationBeats: 0.5 },
    ],
    missingDuration: 'q',
    missingLabel: 'Quarter Note (1 beat)',
    isRest: false,
  },
  {
    sig: '6/8',
    beatsPerBar: 3,
    beatValue: 8,
    givenAtoms: [
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
      { duration: '8', durationBeats: 0.5 },
    ],
    missingDuration: 'qd',
    missingLabel: 'Dotted Quarter (3 eighths)',
    isRest: false,
  },
  {
    sig: '4/4',
    beatsPerBar: 4,
    beatValue: 4,
    givenAtoms: [
      { duration: 'h', durationBeats: 2 },
      { duration: '8', durationBeats: 0.5 },
    ],
    missingDuration: 'qd',
    missingLabel: 'Dotted Quarter (1½ beats)',
    isRest: false,
  },
];

const DURATION_CHOICE_CATALOG: Array<{
  id: NoteDuration;
  label: string;
  sublabel: string;
}> = [
  { id: '8', label: 'Eighth Note (♪)', sublabel: '0.5 quarter beats' },
  { id: 'q', label: 'Quarter Note (♩)', sublabel: '1 quarter beat' },
  { id: 'qd', label: 'Dotted Quarter (♩.)', sublabel: '1.5 quarter beats' },
  { id: 'h', label: 'Half Note (𝅗𝅥)', sublabel: '2 quarter beats' },
  { id: 'hd', label: 'Dotted Half (𝅗𝅥.)', sublabel: '3 quarter beats' },
];

export function generateRhythmPrompt(
  moduleId: Extract<ModuleId, 'rhythm-tap' | 'time-sig-bar'>,
  settings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
): RhythmPrompt {
  const def = MODULE_MAP[moduleId];

  if (moduleId === 'time-sig-bar') {
    const isCompletion = Math.random() < 0.5;
    if (isCompletion) {
      const spec = pickRandom(BAR_COMPLETION_SPECS);
      const events: RhythmBeatEvent[] = [];
      let beatCursor = 0;
      spec.givenAtoms.forEach((atom, idx) => {
        events.push({
          index: idx,
          barIndex: 0,
          beatOffset: beatCursor,
          durationBeats: atom.durationBeats,
          duration: atom.duration,
          hand: 'any',
          isRest: Boolean(atom.isRest),
          isTiedContinuation: false,
          tuplet: atom.tuplet,
        });
        beatCursor += atom.durationBeats;
      });

      const correctDur = spec.missingDuration;
      const distractors = shuffleArray(
        DURATION_CHOICE_CATALOG.filter((d) => d.id !== correctDur),
      ).slice(0, 3);
      const correctEntry =
        DURATION_CHOICE_CATALOG.find((d) => d.id === correctDur) ??
        DURATION_CHOICE_CATALOG[1];

      const choices: ChoiceOption[] = shuffleArray([
        correctEntry,
        ...distractors,
      ]).map((c) => ({
        id: c.id,
        label: c.label,
        sublabel: c.sublabel,
        durationToken: c.id,
      }));

      return {
        id: makeId('timesig'),
        moduleId,
        generatorKind: 'rhythm',
        interactionMode: 'StaffIdentify',
        clef: 'treble',
        singleClef: 'treble',
        keySignature: 'C',
        focusMidis: [71],
        promptTitle: `Complete the ${spec.sig} measure`,
        promptSubtitle: 'Pick the missing note value needed to fill this bar exactly.',
        subkind: 'bar-completion',
        twoHandMode: false,
        timeSignature: spec.sig,
        beatsPerBar: spec.beatsPerBar,
        beatValue: spec.beatValue,
        barsCount: 1,
        events,
        missingSlotBeat: beatCursor,
        choices,
        correctChoiceId: correctDur,
        analyticsKey: `${moduleId}::complete:${spec.sig}:${correctDur}`,
        analyticsLabel: `Bar Completion (${spec.sig})`,
        analyticsMeta: {
          moduleId,
          category: def.category,
          clef: 'treble',
          keySignature: 'C',
          subTag: `complete-${spec.sig}`,
        },
      };
    }

    const weights = TIME_SIG_SPECS.map((s) => {
      const key = `${moduleId}::id:${s.sig}`;
      if (avoidKey && key === avoidKey) return 0.05;
      return computeWeakSpotWeight(analytics?.stats[key]);
    });
    const spec = pickWeighted(TIME_SIG_SPECS, weights);
    const events: RhythmBeatEvent[] = [];
    let cursor = 0;
    spec.barAtoms.forEach((atom, idx) => {
      events.push({
        index: idx,
        barIndex: 0,
        beatOffset: cursor,
        durationBeats: atom.durationBeats,
        duration: atom.duration,
        hand: 'any',
        isRest: Boolean(atom.isRest),
        isTiedContinuation: false,
      });
      cursor += atom.durationBeats;
    });

    const distractors = shuffleArray(
      TIME_SIG_SPECS.filter((s) => s.sig !== spec.sig),
    ).slice(0, 3);
    const choices: ChoiceOption[] = shuffleArray([spec, ...distractors]).map(
      (s) => ({
        id: s.sig,
        label: s.sig,
        sublabel: s.label,
      }),
    );

    return {
      id: makeId('timesig'),
      moduleId,
      generatorKind: 'rhythm',
      interactionMode: 'StaffIdentify',
      clef: 'treble',
      singleClef: 'treble',
      keySignature: 'C',
      focusMidis: [71],
      promptTitle: 'Identify the Time Signature from rhythmic grouping',
      promptSubtitle: 'Count total beats and examine how eighth notes are beamed.',
      subkind: 'time-signature',
      twoHandMode: false,
      timeSignature: spec.sig,
      beatsPerBar: spec.beatsPerBar,
      beatValue: spec.beatValue,
      barsCount: 1,
      events,
      choices,
      correctChoiceId: spec.sig,
      analyticsKey: `${moduleId}::id:${spec.sig}`,
      analyticsLabel: `Time Sig ${spec.sig}`,
      analyticsMeta: {
        moduleId,
        category: def.category,
        clef: 'treble',
        keySignature: 'C',
        subTag: spec.sig,
      },
    };
  }

  // Module 20: Rhythm Tapper (1-hand or 2-hand F+J)
  const twoHand = settings.rhythmTwoHand;
  const pool =
    settings.rhythmDifficulty === 'basic'
      ? BASIC_4_4_BARS
      : settings.rhythmDifficulty === 'dotted-ties'
        ? [...BASIC_4_4_BARS, ...DOTTED_TIE_4_4_BARS]
        : [...DOTTED_TIE_4_4_BARS, ...TRIPLET_SYNC_4_4_BARS];

  const barsCount = 2;
  const events: RhythmBeatEvent[] = [];
  let idxCounter = 0;

  if (!twoHand) {
    for (let bar = 0; bar < barsCount; bar++) {
      const atoms = pickRandom(pool);
      let beatOffset = bar * 4;
      for (const atom of atoms) {
        events.push({
          index: idxCounter++,
          barIndex: bar,
          beatOffset,
          durationBeats: atom.durationBeats,
          duration: atom.duration,
          hand: 'any',
          isRest: Boolean(atom.isRest),
          isTiedContinuation: Boolean(atom.isTiedContinuation),
          tuplet: atom.tuplet,
        });
        beatOffset += atom.durationBeats;
      }
    }
  } else {
    // Two-hand independence: RH + LH lines
    const rhPool = pool;
    const lhPool = BASIC_4_4_BARS;
    for (let bar = 0; bar < barsCount; bar++) {
      const rhAtoms = pickRandom(rhPool);
      let rhOffset = bar * 4;
      for (const atom of rhAtoms) {
        events.push({
          index: idxCounter++,
          barIndex: bar,
          beatOffset: rhOffset,
          durationBeats: atom.durationBeats,
          duration: atom.duration,
          hand: 'rh',
          isRest: Boolean(atom.isRest),
          isTiedContinuation: Boolean(atom.isTiedContinuation),
          tuplet: atom.tuplet,
        });
        rhOffset += atom.durationBeats;
      }
      const lhAtoms = pickRandom(lhPool);
      let lhOffset = bar * 4;
      for (const atom of lhAtoms) {
        events.push({
          index: idxCounter++,
          barIndex: bar,
          beatOffset: lhOffset,
          durationBeats: atom.durationBeats,
          duration: atom.duration,
          hand: 'lh',
          isRest: Boolean(atom.isRest),
          isTiedContinuation: Boolean(atom.isTiedContinuation),
          tuplet: atom.tuplet,
        });
        lhOffset += atom.durationBeats;
      }
    }
  }

  return {
    id: makeId('rhythm'),
    moduleId,
    generatorKind: 'rhythm',
    interactionMode: 'RhythmTap',
    clef: twoHand ? 'grand' : 'treble',
    singleClef: 'treble',
    keySignature: 'C',
    focusMidis: [60, 72],
    promptTitle: twoHand
      ? 'Two-Hand Rhythm Tapper (F = LH, J = RH)'
      : 'Rhythm Tapper (Tap Space or Click Pad)',
    promptSubtitle: twoHand
      ? `Tap F (left hand) and J (right hand) cleanly after the 4-beat count-in (${settings.bpm} BPM).`
      : `Tap Space / click / MIDI along to the metronome after the 4-beat count-in (${settings.bpm} BPM).`,
    subkind: 'tap',
    twoHandMode: twoHand,
    timeSignature: '4/4',
    beatsPerBar: 4,
    beatValue: 4,
    barsCount,
    events,
    choices: [],
    correctChoiceId: '',
    analyticsKey: `${moduleId}::${settings.rhythmDifficulty}:${twoHand ? '2h' : '1h'}`,
    analyticsLabel: `Rhythm (${settings.rhythmDifficulty}, ${twoHand ? '2-Hand' : '1-Hand'})`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: twoHand ? 'grand' : 'treble',
      keySignature: 'C',
      subTag: settings.rhythmDifficulty,
    },
  };
}
