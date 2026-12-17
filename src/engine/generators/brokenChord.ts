import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import { formatChordSymbol } from '../notationFormat';
import { CHORD_QUALITY_META, buildChordNotes, getChordSymbol } from '../voiceLeading';
import type {
  AnalyticsStore,
  BrokenChordPrompt,
  ChoiceOption,
  ChordQuality,
  NoteEvent,
  PracticeSettings,
} from '../types';
import { makeId, pickRandom, pickWeighted, resolveSingleClef, shuffleArray } from './helpers';

const PATTERN_TYPES = [
  { type: 'alberti', label: 'Alberti Bass (1–5–3–5)' },
  { type: 'waltz', label: 'Waltz Bass (1–3/5–3/5)' },
  { type: 'arpeggio', label: 'Rolled Arpeggio (1–3–5–3)' },
] as const;

const BROKEN_CHORD_ROOTS = ['C', 'G', 'F', 'D', 'A', 'Bb', 'Eb', 'E'];
const BROKEN_QUALITIES: ChordQuality[] = ['maj', 'min', 'dom7', 'dim'];

export function generateBrokenChordPrompt(
  settings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
): BrokenChordPrompt {
  const moduleId = 'broken-chords' as const;
  const def = MODULE_MAP[moduleId];
  const singleClef =
    settings.clef === 'treble' ? 'treble' : resolveSingleClef('bass');
  const baseOctave = singleClef === 'bass' ? 3 : 4;

  const pattern = pickRandom(PATTERN_TYPES);
  const root = pickRandom(BROKEN_CHORD_ROOTS);
  const allowedQ = BROKEN_QUALITIES.filter((q) =>
    settings.chordQualities.includes(q),
  );
  const qPool = allowedQ.length > 0 ? allowedQ : BROKEN_QUALITIES;
  const weights = qPool.map((q) => {
    const key = `${moduleId}::${pattern.type}:${q}`;
    if (avoidKey && key === avoidKey) return 0.05;
    return computeWeakSpotWeight(analytics?.stats[key]);
  });
  const quality = pickWeighted(qPool, weights);

  const stacked = buildChordNotes(root, quality, 0, baseOctave, singleClef);
  const n0 = stacked[0];
  const n1 = stacked[1] ?? stacked[0];
  const n2 = stacked[2] ?? stacked[1] ?? stacked[0];
  const n3 = stacked[3] ?? n1;

  let figureNotes: NoteEvent[];
  if (pattern.type === 'alberti') {
    figureNotes = [
      { ...n0, duration: '8' },
      { ...n2, duration: '8' },
      { ...n1, duration: '8' },
      { ...n2, duration: '8' },
      { ...n0, duration: '8' },
      { ...n2, duration: '8' },
      { ...n1, duration: '8' },
      { ...n2, duration: '8' },
    ];
  } else if (pattern.type === 'waltz') {
    figureNotes = [
      { ...n0, duration: 'q' },
      { ...n1, duration: 'q' },
      { ...n2, duration: 'q' },
    ];
  } else {
    figureNotes = [
      { ...n0, duration: '8' },
      { ...n1, duration: '8' },
      { ...n2, duration: '8' },
      { ...n3, duration: '8' },
      { ...n2, duration: '8' },
      { ...n1, duration: '8' },
      { ...n0, duration: 'q' },
    ];
  }

  const symbol = getChordSymbol(root, quality);
  const formattedSym = formatChordSymbol(symbol, settings.notationSystem);

  const distractorRoots = shuffleArray(
    BROKEN_CHORD_ROOTS.filter((r) => r !== root),
  ).slice(0, 2);
  const distractorSymbols = [
    symbol,
    getChordSymbol(root, quality === 'maj' ? 'min' : 'maj'),
    getChordSymbol(distractorRoots[0], quality),
    getChordSymbol(distractorRoots[1], quality === 'dim' ? 'min' : quality),
  ];

  const uniqueChoices = Array.from(new Set(distractorSymbols));
  const choices: ChoiceOption[] = shuffleArray(uniqueChoices).map((sym) => ({
    id: sym,
    label: formatChordSymbol(sym, settings.notationSystem),
    sublabel: CHORD_QUALITY_META[quality].label,
  }));

  const targetPitchClasses = Array.from(
    new Set(stacked.map((n) => ((n.midi % 12) + 12) % 12)),
  );

  return {
    id: makeId('broken'),
    moduleId,
    generatorKind: 'brokenChord',
    interactionMode: def.interactionMode,
    clef: singleClef,
    singleClef,
    keySignature: 'C',
    focusMidis: stacked.map((n) => n.midi),
    promptTitle: `Identify or play the underlying harmony (${pattern.label})`,
    promptSubtitle: `Select ${formattedSym} or play the blocked chord on the keyboard.`,
    patternType: pattern.type,
    patternLabel: pattern.label,
    root,
    quality,
    symbol,
    targetPitchClasses,
    figureNotes,
    choices,
    correctChoiceId: symbol,
    analyticsKey: `${moduleId}::${pattern.type}:${quality}`,
    analyticsLabel: `${pattern.label} • ${symbol}`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: singleClef,
      keySignature: 'C',
      subTag: `${pattern.type}-${quality}`,
    },
  };
}
