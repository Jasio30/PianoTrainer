import { Note } from 'tonal';
import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import { formatNoteName } from '../notationFormat';
import {
  LANDMARKS,
  getClefMidiBounds,
  getDiatonicMidisInRange,
  getLedgerLineDepth,
  midiToSpelled,
} from '../pitch';
import type {
  AnalyticsStore,
  ChoiceOption,
  ModuleId,
  NotePrompt,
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

const CHROMATIC_NOTE_POOL = [
  'C',
  'C#',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'Gb',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
];

export function generateNotePrompt(
  moduleId: Extract<
    ModuleId,
    'staff-note' | 'construct-note' | 'kb-note' | 'kb-reverse-note'
  >,
  settings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
): NotePrompt {
  const def = MODULE_MAP[moduleId];
  const singleClef =
    moduleId === 'kb-note' ? 'treble' : resolveSingleClef(settings.clef);
  const keySig =
    moduleId === 'kb-note' || moduleId === 'construct-note'
      ? settings.keySignature === 'Random'
        ? 'C'
        : resolveKeySignature(settings.keySignature, false, settings.maxKeyAccidentals)
      : resolveKeySignature(
          settings.keySignature,
          settings.includeMinorKeys,
          settings.maxKeyAccidentals,
        );

  const bounds = getClefMidiBounds(
    singleClef,
    settings.minOctave,
    settings.maxOctave,
    settings.maxLedgerLines,
  );

  const candidates: number[] = [];
  if (settings.includeAccidentals || moduleId === 'kb-note' || moduleId === 'construct-note') {
    const start = moduleId === 'kb-note' ? 48 : bounds.minMidi;
    const end = moduleId === 'kb-note' ? 72 : bounds.maxMidi;
    for (let m = start; m <= end; m++) {
      candidates.push(m);
    }
  } else {
    candidates.push(...getDiatonicMidisInRange(keySig, bounds.minMidi, bounds.maxMidi));
  }

  const uniqueCandidates = Array.from(new Set(candidates));
  const weights = uniqueCandidates.map((midi) => {
    const key = `${moduleId}::${singleClef}:${midi}`;
    if (avoidKey && key === avoidKey && uniqueCandidates.length > 1) return 0.05;
    return computeWeakSpotWeight(analytics?.stats[key]);
  });

  const targetMidi = pickWeighted(uniqueCandidates, weights);
  let targetSpelled = midiToSpelled(targetMidi, keySig, settings.accidentalPreference);

  if (moduleId === 'construct-note' && settings.includeAccidentals) {
    // Allow explicit sharp/flat spelling prompts like F#4 or Bb2
    const oct = Math.floor(targetMidi / 12) - 1;
    const pcName = CHROMATIC_NOTE_POOL[targetMidi % 12];
    const alt = `${pcName}${oct}`;
    if (Note.midi(alt) === targetMidi) {
      targetSpelled = alt;
    }
  }

  const landmark = LANDMARKS.find(
    (l) => l.midi === targetMidi && l.clef === singleClef,
  );
  const ledgerDepth = getLedgerLineDepth(singleClef, targetSpelled);
  const pc = Note.pitchClass(targetSpelled) || 'C';

  // Build 4-choice options for StaffIdentify / KeyboardIdentify
  const distractors: string[] = [pc];
  const candidatePcs = shuffleArray(
    settings.includeAccidentals || moduleId === 'kb-note'
      ? ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
      : ['C', 'D', 'E', 'F', 'G', 'A', 'B'],
  );
  for (const cand of candidatePcs) {
    if (distractors.length >= 4) break;
    if (Note.chroma(cand) !== Note.chroma(pc) && !distractors.includes(cand)) {
      distractors.push(cand);
    }
  }

  const choices: ChoiceOption[] = shuffleArray(distractors).map((d) => ({
    id: d,
    label: formatNoteName(d, settings.notationSystem),
    spelledRoot: d,
  }));

  const displayFormat: 'staff' | 'name' =
    moduleId === 'kb-reverse-note' && Math.random() < 0.45 ? 'name' : 'staff';

  const formattedTarget = formatNoteName(targetSpelled, settings.notationSystem, {
    includeOctave: true,
  });

  const promptTitle =
    moduleId === 'construct-note'
      ? `Place ${formattedTarget} on the ${singleClef} staff`
      : moduleId === 'kb-note'
        ? 'Identify the highlighted piano key'
        : moduleId === 'kb-reverse-note'
          ? displayFormat === 'name'
            ? `Play ${formattedTarget} on the keyboard`
            : 'Play the notated pitch on the keyboard'
          : 'Identify or play this note';

  const promptSubtitle =
    moduleId === 'construct-note'
      ? 'Select an accidental if needed and click the exact line or space.'
      : moduleId === 'kb-reverse-note'
        ? 'Use mouse, QWERTY, MIDI, or microphone.'
        : settings.landmarkHelper && landmark
          ? `Landmark: ${landmark.label}`
          : `${singleClef === 'treble' ? 'Treble' : 'Bass'} clef${keySig !== 'C' ? ` • Key of ${keySig}` : ''}`;

  return {
    id: makeId('note'),
    moduleId,
    generatorKind: 'note',
    interactionMode: def.interactionMode,
    clef: moduleId === 'kb-note' ? 'treble' : settings.clef,
    singleClef,
    keySignature: keySig,
    focusMidis: [targetMidi],
    promptTitle,
    promptSubtitle,
    targetMidi,
    targetSpelled,
    isLandmark: Boolean(landmark),
    landmarkLabel: landmark?.label,
    ledgerDepth,
    displayFormat,
    choices,
    correctChoiceId: pc,
    analyticsKey: `${moduleId}::${singleClef}:${targetMidi}`,
    analyticsLabel: `${targetSpelled} (${singleClef})`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: settings.clef,
      keySignature: keySig,
      subTag: targetSpelled,
    },
  };
}

export function pickRandomTargetMidi(minMidi: number, maxMidi: number): number {
  const pool: number[] = [];
  for (let m = minMidi; m <= maxMidi; m++) pool.push(m);
  return pickRandom(pool);
}
