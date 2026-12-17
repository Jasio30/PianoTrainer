import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import type {
  AnalyticsStore,
  DrillPrompt,
  ModuleId,
  PracticeSettings,
} from '../types';
import { generateAccidentalPassagePrompt } from './accidentalPassage';
import { generateBrokenChordPrompt } from './brokenChord';
import { generateChordPrompt } from './chord';
import { generateDiatonicHarmonyPrompt } from './diatonicHarmony';
import { pickRandom, pickWeighted } from './helpers';
import { generateIntervalPrompt } from './interval';
import { generateKeySignaturePrompt } from './keySignature';
import { generateMarkingPrompt } from './marking';
import { generateNotePrompt } from './note';
import { generateProgressionPrompt } from './progression';
import { generateRhythmPrompt } from './rhythm';
import { generateScalePrompt } from './scale';
import {
  generateMelodyDictationPrompt,
  generateSightReadingFlowPrompt,
  generateSpotMistakePrompt,
} from './sightReadingPassage';

export function resolveEffectiveSettings(
  moduleId: ModuleId,
  globalSettings: PracticeSettings,
  moduleOverrides?: Partial<Record<ModuleId, Partial<PracticeSettings>>>,
): PracticeSettings {
  const def = MODULE_MAP[moduleId];
  return {
    ...globalSettings,
    ...(def?.defaultOverrides ?? {}),
    ...(moduleOverrides?.[moduleId] ?? {}),
  };
}

export function generateDrillForModule(
  moduleId: ModuleId,
  globalSettings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
  moduleOverrides?: Partial<Record<ModuleId, Partial<PracticeSettings>>>,
): DrillPrompt {
  const settings = resolveEffectiveSettings(
    moduleId,
    globalSettings,
    moduleOverrides,
  );

  switch (moduleId) {
    case 'staff-note':
    case 'construct-note':
    case 'kb-note':
    case 'kb-reverse-note':
      return generateNotePrompt(moduleId, settings, analytics, avoidKey);

    case 'staff-keysig':
    case 'construct-keysig':
      return generateKeySignaturePrompt(moduleId, settings, analytics, avoidKey);

    case 'staff-interval':
    case 'construct-interval':
    case 'kb-interval':
      return generateIntervalPrompt(moduleId, settings, analytics, avoidKey);

    case 'staff-scale':
    case 'construct-scale':
    case 'kb-scale':
      return generateScalePrompt(moduleId, settings, analytics, avoidKey);

    case 'staff-chord':
    case 'construct-chord':
    case 'kb-chord':
      return generateChordPrompt(moduleId, settings, analytics, avoidKey);

    case 'harmony-diatonic':
      return generateDiatonicHarmonyPrompt(settings, analytics, avoidKey);

    case 'harmony-progression':
    case 'harmony-melody-chord':
    case 'harmony-lead-sheet':
      return generateProgressionPrompt(moduleId, settings, analytics, avoidKey);

    case 'rhythm-tap':
    case 'time-sig-bar':
      return generateRhythmPrompt(moduleId, settings, analytics, avoidKey);

    case 'accidental-carryover':
      return generateAccidentalPassagePrompt(settings, analytics, avoidKey);

    case 'broken-chords':
      return generateBrokenChordPrompt(settings, analytics, avoidKey);

    case 'markings-roadmaps':
      return generateMarkingPrompt(settings, analytics, avoidKey);

    case 'sight-reading-flow':
      return generateSightReadingFlowPrompt(settings);

    case 'ear-spot-mistake':
      return generateSpotMistakePrompt(settings);

    case 'ear-dictation': {
      const kind =
        settings.dictationKind === 'mixed'
          ? pickRandom(['interval', 'chord', 'melody'] as const)
          : settings.dictationKind;

      if (kind === 'interval') {
        const iv = generateIntervalPrompt(
          'ear-dictation',
          settings,
          analytics,
          avoidKey,
        );
        return {
          ...iv,
          interactionMode: 'EarIdentify',
          promptTitle: 'Ear Dictation: Interval',
          promptSubtitle:
            'Listen to the interval, then identify, play it back, or place it on the staff.',
        };
      }
      if (kind === 'chord') {
        const ch = generateChordPrompt(
          'ear-dictation',
          settings,
          analytics,
          avoidKey,
        );
        return {
          ...ch,
          interactionMode: 'EarIdentify',
          promptTitle: 'Ear Dictation: Chord Quality',
          promptSubtitle:
            'Listen to the chord, then identify, play it back, or construct it on the staff.',
        };
      }
      return generateMelodyDictationPrompt(settings);
    }
  }
}

export function generateNextSessionDrill(
  playlist: ModuleId[],
  settings: PracticeSettings,
  analytics?: AnalyticsStore,
  options?: {
    avoidKey?: string;
    weakSpotFocus?: boolean;
    moduleOverrides?: Partial<Record<ModuleId, Partial<PracticeSettings>>>;
  },
): DrillPrompt {
  const activeList: ModuleId[] =
    playlist.length > 0 ? playlist : ['staff-note'];

  let chosen: ModuleId;
  if (options?.weakSpotFocus && analytics && activeList.length > 1) {
    const weights = activeList.map((mod) => {
      const stats = Object.values(analytics.stats).filter(
        (s) => s.moduleId === mod && s.attempts > 0,
      );
      if (stats.length === 0) return 1.25;
      const avgWeight =
        stats.reduce((acc, s) => acc + computeWeakSpotWeight(s), 0) /
        stats.length;
      return avgWeight;
    });
    chosen = pickWeighted(activeList, weights);
  } else {
    chosen = pickRandom(activeList);
  }

  return generateDrillForModule(
    chosen,
    settings,
    analytics,
    options?.avoidKey,
    options?.moduleOverrides,
  );
}
