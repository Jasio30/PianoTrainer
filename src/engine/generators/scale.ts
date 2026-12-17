import { Note, Scale } from 'tonal';
import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import { formatPitchClass } from '../notationFormat';
import type {
  AnalyticsStore,
  ChoiceOption,
  ModuleId,
  NoteEvent,
  PracticeSettings,
  ScaleKind,
  ScalePrompt,
} from '../types';
import { makeId, pickRandom, pickWeighted, resolveSingleClef, shuffleArray } from './helpers';

export const SCALE_LABELS: Record<ScaleKind, string> = {
  major: 'Major (Ionian)',
  'natural minor': 'Natural Minor',
  'harmonic minor': 'Harmonic Minor',
  'melodic minor': 'Melodic Minor',
  'major pentatonic': 'Major Pentatonic',
  'minor pentatonic': 'Minor Pentatonic',
  ionian: 'Ionian Mode',
  dorian: 'Dorian Mode',
  phrygian: 'Phrygian Mode',
  lydian: 'Lydian Mode',
  mixolydian: 'Mixolydian Mode',
  aeolian: 'Aeolian Mode',
  locrian: 'Locrian Mode',
};

const TONIC_POOL = ['C', 'G', 'D', 'A', 'F', 'Bb', 'Eb', 'E', 'Ab'];

function tonalScaleName(tonic: string, kind: ScaleKind): string {
  if (kind === 'natural minor') return `${tonic} minor`;
  return `${tonic} ${kind}`;
}

export function buildScaleNoteEvents(
  tonic: string,
  kind: ScaleKind,
  startOctave: number,
  clef: 'treble' | 'bass',
): NoteEvent[] {
  const res = Scale.get(tonalScaleName(tonic, kind));
  const pcs = res.notes.length > 0 ? res.notes : Scale.get(`${tonic} major`).notes;
  const fullPcs = [...pcs, pcs[0]];

  const events: NoteEvent[] = [];
  let oct = startOctave;
  let prevMidi = -1;

  for (const pc of fullPcs) {
    let spelled = `${pc}${oct}`;
    let midi = Note.midi(spelled) ?? 60;
    while (midi <= prevMidi) {
      oct += 1;
      spelled = `${pc}${oct}`;
      midi = Note.midi(spelled) ?? midi + 12;
    }
    prevMidi = midi;
    events.push({
      midi,
      spelled,
      clef,
      duration: 'q',
    });
  }

  return events;
}

export function generateScalePrompt(
  moduleId: Extract<ModuleId, 'staff-scale' | 'construct-scale' | 'kb-scale'>,
  settings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
): ScalePrompt {
  const def = MODULE_MAP[moduleId];
  const singleClef =
    moduleId === 'kb-scale' ? 'treble' : resolveSingleClef(settings.clef);

  const allowedKinds: ScaleKind[] =
    settings.scaleKinds.length > 0
      ? settings.scaleKinds
      : ['major', 'natural minor', 'harmonic minor', 'dorian', 'mixolydian'];

  const weights = allowedKinds.map((kind) => {
    const key = `${moduleId}::${kind}`;
    if (avoidKey && key === avoidKey && allowedKinds.length > 1) return 0.05;
    return computeWeakSpotWeight(analytics?.stats[key]);
  });

  const scaleKind = pickWeighted(allowedKinds, weights);
  const tonic =
    settings.keySignature !== 'Random'
      ? settings.keySignature.replace(/m$/, '')
      : pickRandom(TONIC_POOL);

  const startOctave = singleClef === 'treble' ? 4 : 2;
  const notes = buildScaleNoteEvents(tonic, scaleKind, startOctave, singleClef);
  const scaleLabel = SCALE_LABELS[scaleKind];

  const allKinds = Object.keys(SCALE_LABELS) as ScaleKind[];
  const distractorKinds = [scaleKind];
  for (const cand of shuffleArray(allKinds)) {
    if (distractorKinds.length >= 4) break;
    if (!distractorKinds.includes(cand)) {
      distractorKinds.push(cand);
    }
  }

  const choices: ChoiceOption[] = shuffleArray(distractorKinds).map((k) => ({
    id: k,
    label: SCALE_LABELS[k],
  }));

  const tonicDisplay = formatPitchClass(tonic, settings.notationSystem);

  return {
    id: makeId('scale'),
    moduleId,
    generatorKind: 'scale',
    interactionMode: def.interactionMode,
    clef: moduleId === 'kb-scale' ? 'treble' : settings.clef,
    singleClef,
    keySignature: 'C',
    focusMidis: notes.map((n) => n.midi),
    promptTitle:
      moduleId === 'construct-scale'
        ? `Build ${tonicDisplay} ${scaleLabel} (ascending)`
        : moduleId === 'kb-scale'
          ? `Identify the ${tonicDisplay} scale pattern`
          : `Identify this ${tonicDisplay} scale or mode`,
    promptSubtitle:
      moduleId === 'construct-scale'
        ? `Place all ${notes.length} ascending notes starting on ${notes[0].spelled}.`
        : `${notes.length - 1}-note scale shown with explicit accidentals.`,
    tonic,
    scaleKind,
    scaleLabel,
    notes,
    choices,
    correctChoiceId: scaleKind,
    analyticsKey: `${moduleId}::${scaleKind}`,
    analyticsLabel: `${tonic} ${scaleLabel}`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: settings.clef,
      keySignature: 'C',
      subTag: scaleKind,
    },
  };
}
