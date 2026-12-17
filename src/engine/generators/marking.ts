import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import type {
  AnalyticsStore,
  ChoiceOption,
  MarkingPrompt,
  PracticeSettings,
  SightReadingMeasure,
} from '../types';
import { makeId, pickWeighted, shuffleArray } from './helpers';

interface MarkingSpec {
  id: string;
  category: MarkingPrompt['markingCategory'];
  symbol: string;
  name: string;
  meaning: string;
  dynamic?: string;
  articulation?: 'staccato' | 'tenuto' | 'accent' | 'marcato' | 'fermata';
  ornament?: 'trill' | 'mordent' | 'turn';
  roadmapLabel?: string;
  repeatType?: MarkingPrompt['repeatType'];
}

const MARKING_SPECS: MarkingSpec[] = [
  {
    id: 'pp',
    category: 'dynamic',
    symbol: 'pp',
    name: 'Pianissimo',
    meaning: 'Play very softly',
    dynamic: 'pp',
  },
  {
    id: 'mp',
    category: 'dynamic',
    symbol: 'mp',
    name: 'Mezzo-piano',
    meaning: 'Play moderately softly',
    dynamic: 'mp',
  },
  {
    id: 'mf',
    category: 'dynamic',
    symbol: 'mf',
    name: 'Mezzo-forte',
    meaning: 'Play moderately loudly',
    dynamic: 'mf',
  },
  {
    id: 'ff',
    category: 'dynamic',
    symbol: 'ff',
    name: 'Fortissimo',
    meaning: 'Play very loudly',
    dynamic: 'ff',
  },
  {
    id: 'sfz',
    category: 'dynamic',
    symbol: 'sfz',
    name: 'Sforzando',
    meaning: 'Sudden strong accent on a single note/chord',
    dynamic: 'sfz',
  },
  {
    id: 'staccato',
    category: 'articulation',
    symbol: '•',
    name: 'Staccato',
    meaning: 'Play short and detached (separated)',
    articulation: 'staccato',
  },
  {
    id: 'tenuto',
    category: 'articulation',
    symbol: '—',
    name: 'Tenuto',
    meaning: 'Hold for full note value with slight weight',
    articulation: 'tenuto',
  },
  {
    id: 'accent',
    category: 'articulation',
    symbol: '>',
    name: 'Accent',
    meaning: 'Strike the note with added emphasis',
    articulation: 'accent',
  },
  {
    id: 'fermata',
    category: 'articulation',
    symbol: '𝄐',
    name: 'Fermata',
    meaning: 'Hold longer than written duration (at performer discretion)',
    articulation: 'fermata',
  },
  {
    id: 'trill',
    category: 'ornament',
    symbol: 'tr',
    name: 'Trill',
    meaning: 'Rapidly alternate between the written note and upper neighbor',
    ornament: 'trill',
  },
  {
    id: 'mordent',
    category: 'ornament',
    symbol: '𝆖',
    name: 'Mordent',
    meaning: 'Quick single alternation with the neighbor note',
    ornament: 'mordent',
  },
  {
    id: 'turn',
    category: 'ornament',
    symbol: '𝆗',
    name: 'Turn (Gruppetto)',
    meaning: 'Upper neighbor → principal → lower neighbor → principal',
    ornament: 'turn',
  },
  {
    id: 'dc-al-fine',
    category: 'roadmap',
    symbol: 'D.C. al Fine',
    name: 'Da Capo al Fine',
    meaning: 'Return to the very beginning and play until "Fine"',
    roadmapLabel: 'D.C. al Fine',
    repeatType: 'dc-al-fine',
  },
  {
    id: 'ds-al-coda',
    category: 'roadmap',
    symbol: 'D.S. al Coda',
    name: 'Dal Segno al Coda',
    meaning: 'Jump back to the Segno (𝄋), play to "To Coda", then jump to Coda (𝄌)',
    roadmapLabel: 'D.S. al Coda',
    repeatType: 'ds-al-coda',
  },
  {
    id: 'repeat-signs',
    category: 'roadmap',
    symbol: '𝄆  𝄇',
    name: 'Repeat Section',
    meaning: 'Repeat the enclosed measures once from the opening repeat sign',
    roadmapLabel: 'Repeat Section',
    repeatType: 'repeat-both',
  },
  {
    id: 'volta',
    category: 'roadmap',
    symbol: '1. / 2.',
    name: '1st & 2nd Endings (Volta)',
    meaning: 'Play 1st ending on pass 1, repeat back, then skip to 2nd ending on pass 2',
    roadmapLabel: '1. / 2. Endings',
    repeatType: 'volta',
  },
];

export function generateMarkingPrompt(
  _settings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
): MarkingPrompt {
  const moduleId = 'markings-roadmaps' as const;
  const def = MODULE_MAP[moduleId];

  const weights = MARKING_SPECS.map((m) => {
    const key = `${moduleId}::${m.id}`;
    if (avoidKey && key === avoidKey) return 0.05;
    return computeWeakSpotWeight(analytics?.stats[key]);
  });

  const spec = pickWeighted(MARKING_SPECS, weights);

  const measures: SightReadingMeasure[] = [
    {
      measureIndex: 0,
      trebleEvents: [
        {
          midi: 64,
          spelled: 'E4',
          clef: 'treble',
          duration: 'q',
          dynamic: spec.dynamic,
          articulation: spec.articulation,
          ornament: spec.ornament,
        },
        { midi: 67, spelled: 'G4', clef: 'treble', duration: 'q' },
        { midi: 69, spelled: 'A4', clef: 'treble', duration: 'q' },
        { midi: 67, spelled: 'G4', clef: 'treble', duration: 'q' },
      ],
      bassEvents: [],
    },
  ];

  if (spec.category === 'roadmap') {
    measures.push({
      measureIndex: 1,
      trebleEvents: [
        { midi: 65, spelled: 'F4', clef: 'treble', duration: 'q' },
        { midi: 64, spelled: 'E4', clef: 'treble', duration: 'q' },
        { midi: 62, spelled: 'D4', clef: 'treble', duration: 'q' },
        { midi: 60, spelled: 'C4', clef: 'treble', duration: 'q' },
      ],
      bassEvents: [],
    });
  }

  const sameCat = MARKING_SPECS.filter(
    (m) => m.id !== spec.id && m.category === spec.category,
  );
  const otherCat = MARKING_SPECS.filter((m) => m.id !== spec.id);
  const distractorPool = shuffleArray(
    sameCat.length >= 3 ? sameCat : otherCat,
  ).slice(0, 3);

  const choices: ChoiceOption[] = shuffleArray([spec, ...distractorPool]).map(
    (m) => ({
      id: m.id,
      label: `${m.name} (${m.symbol})`,
      sublabel: m.meaning,
    }),
  );

  return {
    id: makeId('mark'),
    moduleId,
    generatorKind: 'marking',
    interactionMode: def.interactionMode,
    clef: 'treble',
    singleClef: 'treble',
    keySignature: 'C',
    focusMidis: [64, 67, 69],
    promptTitle: `Identify this ${spec.category} marking`,
    promptSubtitle: 'Select the matching term and musical instruction.',
    markingCategory: spec.category,
    markingSymbol: spec.symbol,
    markingName: spec.name,
    measures,
    roadmapLabel: spec.roadmapLabel,
    repeatType: spec.repeatType,
    choices,
    correctChoiceId: spec.id,
    analyticsKey: `${moduleId}::${spec.id}`,
    analyticsLabel: `${spec.name} (${spec.symbol})`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: 'treble',
      keySignature: 'C',
      subTag: spec.category,
    },
  };
}
