import { Note } from 'tonal';
import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import { formatIntervalFull, formatIntervalShort } from '../notationFormat';
import { getClefMidiBounds, getDiatonicMidisInRange, midiToSpelled } from '../pitch';
import type {
  AnalyticsStore,
  ChoiceOption,
  IntervalPrompt,
  ModuleId,
  NoteEvent,
  PracticeSettings,
} from '../types';
import {
  makeId,
  pickRandom,
  pickWeighted,
  resolveKeySignature,
  resolveSingleClef,
  shuffleArray,
} from './helpers';

interface IntervalSpec {
  tonal: string;
  semitones: number;
  size: number;
  isCompound: boolean;
}

const SIMPLE_INTERVALS: IntervalSpec[] = [
  { tonal: '2m', semitones: 1, size: 2, isCompound: false },
  { tonal: '2M', semitones: 2, size: 2, isCompound: false },
  { tonal: '3m', semitones: 3, size: 3, isCompound: false },
  { tonal: '3M', semitones: 4, size: 3, isCompound: false },
  { tonal: '4P', semitones: 5, size: 4, isCompound: false },
  { tonal: '4A', semitones: 6, size: 4, isCompound: false },
  { tonal: '5d', semitones: 6, size: 5, isCompound: false },
  { tonal: '5P', semitones: 7, size: 5, isCompound: false },
  { tonal: '6m', semitones: 8, size: 6, isCompound: false },
  { tonal: '6M', semitones: 9, size: 6, isCompound: false },
  { tonal: '7m', semitones: 10, size: 7, isCompound: false },
  { tonal: '7M', semitones: 11, size: 7, isCompound: false },
  { tonal: '8P', semitones: 12, size: 8, isCompound: false },
];

const COMPOUND_INTERVALS: IntervalSpec[] = [
  { tonal: '9m', semitones: 13, size: 9, isCompound: true },
  { tonal: '9M', semitones: 14, size: 9, isCompound: true },
  { tonal: '10m', semitones: 15, size: 10, isCompound: true },
  { tonal: '10M', semitones: 16, size: 10, isCompound: true },
  { tonal: '11P', semitones: 17, size: 11, isCompound: true },
  { tonal: '12P', semitones: 19, size: 12, isCompound: true },
];

export function generateIntervalPrompt(
  moduleId: Extract<
    ModuleId,
    'staff-interval' | 'construct-interval' | 'kb-interval' | 'ear-dictation'
  >,
  settings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
): IntervalPrompt {
  const def = MODULE_MAP[moduleId];
  const singleClef =
    moduleId === 'kb-interval' ? 'treble' : resolveSingleClef(settings.clef);
  const keySig =
    moduleId === 'construct-interval' || moduleId === 'kb-interval'
      ? 'C'
      : resolveKeySignature(
          settings.keySignature,
          settings.includeMinorKeys,
          settings.maxKeyAccidentals,
        );

  const simpleFiltered = SIMPLE_INTERVALS.filter(
    (iv) =>
      iv.size >= settings.minIntervalSize && iv.size <= settings.maxIntervalSize,
  );
  let pool = simpleFiltered.length > 0 ? [...simpleFiltered] : [...SIMPLE_INTERVALS];
  if (settings.includeCompoundIntervals && moduleId !== 'construct-interval') {
    pool = [...pool, ...COMPOUND_INTERVALS];
  }

  const weights = pool.map((iv) => {
    const key = `${moduleId}::${iv.tonal}`;
    if (avoidKey && key === avoidKey && pool.length > 1) return 0.05;
    return computeWeakSpotWeight(analytics?.stats[key]);
  });
  const chosen = pickWeighted(pool, weights);

  const direction: 'asc' | 'desc' =
    moduleId === 'kb-interval'
      ? 'asc'
      : settings.intervalDirection === 'both'
        ? Math.random() < 0.5
          ? 'asc'
          : 'desc'
        : settings.intervalDirection;

  const mode: 'melodic' | 'harmonic' =
    moduleId === 'kb-interval'
      ? 'harmonic'
      : settings.intervalMode === 'both'
        ? Math.random() < 0.5
          ? 'melodic'
          : 'harmonic'
        : settings.intervalMode;

  const bounds = getClefMidiBounds(
    singleClef,
    settings.minOctave,
    settings.maxOctave,
    settings.maxLedgerLines,
  );

  // Pick a clean anchor note so target note stays comfortably inside clef bounds
  const anchorMin =
    direction === 'asc'
      ? bounds.minMidi
      : Math.min(bounds.maxMidi, bounds.minMidi + chosen.semitones);
  const anchorMax =
    direction === 'asc'
      ? Math.max(bounds.minMidi, bounds.maxMidi - chosen.semitones)
      : bounds.maxMidi;

  const diatonicAnchors = getDiatonicMidisInRange(
    keySig,
    Math.min(anchorMin, anchorMax),
    Math.max(anchorMin, anchorMax),
  );
  const anchorMidi =
    diatonicAnchors.length > 0
      ? pickRandom(diatonicAnchors)
      : singleClef === 'treble'
        ? 64
        : 48;

  let anchorSpelled = midiToSpelled(anchorMidi, keySig, settings.accidentalPreference);
  // Avoid double-accidental anchors in strict construction
  if ((Note.get(anchorSpelled).acc ?? '').length > 1) {
    anchorSpelled = Note.fromMidiSharps(anchorMidi);
  }

  const signedInterval =
    direction === 'asc' ? chosen.tonal : `-${chosen.tonal}`;
  let targetSpelled = Note.transpose(anchorSpelled, signedInterval);
  let targetMidi = Note.midi(targetSpelled);

  if (!targetSpelled || targetMidi === null) {
    anchorSpelled = singleClef === 'treble' ? 'C4' : 'C3';
    targetSpelled = Note.transpose(anchorSpelled, signedInterval);
    targetMidi = Note.midi(targetSpelled) ?? 67;
  }

  const anchorEvent: NoteEvent = {
    midi: Note.midi(anchorSpelled) ?? anchorMidi,
    spelled: anchorSpelled,
    clef: singleClef,
    duration: mode === 'harmonic' ? 'w' : 'h',
  };
  const targetEvent: NoteEvent = {
    midi: targetMidi,
    spelled: targetSpelled,
    clef: singleClef,
    duration: mode === 'harmonic' ? 'w' : 'h',
  };

  const notes: [NoteEvent, NoteEvent] =
    mode === 'harmonic' && targetEvent.midi < anchorEvent.midi
      ? [targetEvent, anchorEvent]
      : [anchorEvent, targetEvent];

  const shortName = formatIntervalShort(chosen.tonal);
  const fullName = formatIntervalFull(chosen.tonal);

  // Build 4 distinct choices (explicitly include enharmonic tritone twin when A4/d5)
  const distractorSpecs = [chosen];
  if (chosen.tonal === '4A') {
    const d5 = pool.find((p) => p.tonal === '5d');
    if (d5) distractorSpecs.push(d5);
  } else if (chosen.tonal === '5d') {
    const a4 = pool.find((p) => p.tonal === '4A');
    if (a4) distractorSpecs.push(a4);
  }

  for (const cand of shuffleArray(pool)) {
    if (distractorSpecs.length >= 4) break;
    if (!distractorSpecs.some((s) => s.tonal === cand.tonal)) {
      distractorSpecs.push(cand);
    }
  }

  const choices: ChoiceOption[] = shuffleArray(distractorSpecs).map((s) => ({
    id: s.tonal,
    label: formatIntervalShort(s.tonal),
    sublabel: formatIntervalFull(s.tonal),
  }));

  const dirWord = direction === 'asc' ? 'above' : 'below';

  return {
    id: makeId('iv'),
    moduleId,
    generatorKind: 'interval',
    interactionMode: def.interactionMode,
    clef: moduleId === 'kb-interval' ? 'treble' : settings.clef,
    singleClef,
    keySignature: keySig,
    focusMidis: [anchorEvent.midi, targetEvent.midi],
    promptTitle:
      moduleId === 'construct-interval'
        ? `Place a ${fullName} (${shortName}) ${dirWord} ${anchorSpelled}`
        : moduleId === 'kb-interval'
          ? 'Identify the highlighted keyboard interval'
          : `Identify this ${mode} interval`,
    promptSubtitle:
      moduleId === 'construct-interval'
        ? `Strict enharmonic spelling enforced (anchor ${anchorSpelled} is locked).`
        : `${mode === 'harmonic' ? 'Harmonic (stacked)' : `Melodic (${direction === 'asc' ? 'ascending' : 'descending'})`}`,
    mode,
    direction,
    notes,
    anchorNote: anchorEvent,
    targetNote: targetEvent,
    semitones: chosen.semitones,
    tonalInterval: chosen.tonal,
    shortName,
    fullName,
    isCompound: chosen.isCompound,
    choices,
    correctChoiceId: chosen.tonal,
    analyticsKey: `${moduleId}::${chosen.tonal}`,
    analyticsLabel: `${shortName} (${fullName})`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: settings.clef,
      keySignature: keySig,
      subTag: shortName,
    },
  };
}
