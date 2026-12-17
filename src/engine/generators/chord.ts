import { Note } from 'tonal';
import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import { formatChordSymbol, formatPitchClass } from '../notationFormat';
import {
  CHORD_QUALITY_META,
  INVERSION_LABELS,
  buildChordNotes,
  getChordSymbol,
} from '../voiceLeading';
import type {
  AnalyticsStore,
  ChoiceOption,
  ChordPrompt,
  ChordQuality,
  Inversion,
  ModuleId,
  PracticeSettings,
} from '../types';
import { makeId, pickRandom, pickWeighted, resolveSingleClef, shuffleArray } from './helpers';

const CHORD_ROOTS = ['C', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export function generateChordPrompt(
  moduleId: Extract<
    ModuleId,
    'staff-chord' | 'construct-chord' | 'kb-chord' | 'ear-dictation'
  >,
  settings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
): ChordPrompt {
  const def = MODULE_MAP[moduleId];
  const singleClef =
    moduleId === 'kb-chord' ? 'treble' : resolveSingleClef(settings.clef);

  const allowedQualities: ChordQuality[] =
    settings.chordQualities.length > 0
      ? settings.chordQualities
      : ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4', 'maj7', 'dom7', 'min7', 'm7b5', 'dim7'];

  const weights = allowedQualities.map((q) => {
    const key = `${moduleId}::${q}`;
    if (avoidKey && key === avoidKey && allowedQualities.length > 1) return 0.05;
    return computeWeakSpotWeight(analytics?.stats[key]);
  });

  const quality = pickWeighted(allowedQualities, weights);
  const meta = CHORD_QUALITY_META[quality];
  const root = pickRandom(CHORD_ROOTS);

  const maxInv = meta.isSeventh ? 3 : 2;
  const invCandidates: Inversion[] = settings.allowInversions
    ? settings.allowedInversions.filter((i) => i <= maxInv)
    : [0];
  const inversion: Inversion =
    invCandidates.length > 0 && moduleId !== 'ear-dictation'
      ? pickRandom(invCandidates)
      : 0;

  const baseOctave = singleClef === 'treble' ? 4 : 3;
  const notes = buildChordNotes(root, quality, inversion, baseOctave, singleClef);
  const symbol = getChordSymbol(root, quality);
  const inversionLabel = INVERSION_LABELS[inversion];
  const targetPitchClasses = Array.from(
    new Set(notes.map((n) => ((n.midi % 12) + 12) % 12)),
  );

  // Build 4 distinct choices
  const allQualities = Object.keys(CHORD_QUALITY_META) as ChordQuality[];
  const choiceQualities = [quality];
  for (const cand of shuffleArray(allQualities)) {
    if (choiceQualities.length >= 4) break;
    if (!choiceQualities.includes(cand)) choiceQualities.push(cand);
  }

  const choices: ChoiceOption[] = shuffleArray(choiceQualities).map((q) => {
    const sym = getChordSymbol(root, q);
    const qMeta = CHORD_QUALITY_META[q];
    return {
      id: q,
      label: formatChordSymbol(sym, settings.notationSystem),
      sublabel: qMeta.label,
      spelledRoot: root,
      qualitySuffix: qMeta.shortSuffix,
    };
  });

  const formattedSym = formatChordSymbol(symbol, settings.notationSystem);
  const formattedRoot = formatPitchClass(root, settings.notationSystem);

  return {
    id: makeId('chord'),
    moduleId,
    generatorKind: 'chord',
    interactionMode: def.interactionMode,
    clef: moduleId === 'kb-chord' ? 'treble' : settings.clef,
    singleClef,
    keySignature: 'C',
    focusMidis: notes.map((n) => n.midi),
    promptTitle:
      moduleId === 'construct-chord'
        ? `Build ${formattedSym} (${meta.label}) — ${inversionLabel}`
        : moduleId === 'kb-chord'
          ? `Identify this chord on the keyboard`
          : `Identify or play this ${inversionLabel.toLowerCase()} chord`,
    promptSubtitle:
      moduleId === 'construct-chord'
        ? `Stack ${notes.length} notes vertically from lowest (${Note.pitchClass(notes[0].spelled)} in bass).`
        : settings.allowInversions
          ? `Root: ${formattedRoot} • ${inversionLabel}`
          : `${meta.label}`,
    root,
    quality,
    qualityLabel: meta.label,
    symbol,
    inversion,
    inversionLabel,
    notes,
    targetPitchClasses,
    choices,
    correctChoiceId: quality,
    analyticsKey: `${moduleId}::${quality}`,
    analyticsLabel: `${meta.label} (${inversionLabel})`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: settings.clef,
      keySignature: 'C',
      subTag: quality,
    },
  };
}
