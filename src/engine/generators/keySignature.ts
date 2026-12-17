import { Note } from 'tonal';
import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import { formatKeySignatureName } from '../notationFormat';
import { KEY_SIGNATURES, getExpectedKeySigPlacements, parseKeySig } from '../pitch';
import type {
  AnalyticsStore,
  ChoiceOption,
  KeySignaturePrompt,
  ModuleId,
  PracticeSettings,
} from '../types';
import {
  makeId,
  pickWeighted,
  resolveSingleClef,
  shuffleArray,
} from './helpers';

export function generateKeySignaturePrompt(
  moduleId: Extract<ModuleId, 'staff-keysig' | 'construct-keysig'>,
  settings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
): KeySignaturePrompt {
  const def = MODULE_MAP[moduleId];
  const singleClef = resolveSingleClef(settings.clef);

  const pool = KEY_SIGNATURES.filter(
    (k) =>
      k.accidentalsCount <= settings.maxKeyAccidentals &&
      (moduleId === 'staff-keysig' || k.accidentalsCount >= 1),
  );
  const effectivePool = pool.length > 0 ? pool : KEY_SIGNATURES;

  const candidates: Array<{ keySig: string; mode: 'major' | 'minor' }> = [];
  for (const k of effectivePool) {
    candidates.push({ keySig: k.majorKey, mode: 'major' });
    if (settings.includeMinorKeys) {
      candidates.push({ keySig: k.minorKey, mode: 'minor' });
    }
  }

  const weights = candidates.map((c) => {
    const key = `${moduleId}::${c.keySig}`;
    if (avoidKey && key === avoidKey && candidates.length > 1) return 0.05;
    return computeWeakSpotWeight(analytics?.stats[key]);
  });

  const chosen = pickWeighted(candidates, weights);
  const { tonic, mode, meta } = parseKeySig(chosen.keySig);
  const relativeKey = mode === 'major' ? meta.minorKey : meta.majorKey;

  const sameModePool = KEY_SIGNATURES.map((k) =>
    mode === 'major' ? k.majorKey : k.minorKey,
  ).filter((k) => k !== chosen.keySig);

  const distractors = shuffleArray(sameModePool).slice(0, 3);
  if (!distractors.includes(relativeKey) && distractors.length > 0) {
    distractors[0] = relativeKey;
  }

  const optionKeys = shuffleArray([chosen.keySig, ...distractors.slice(0, 3)]);
  const choices: ChoiceOption[] = optionKeys.map((k) => ({
    id: k,
    label: formatKeySignatureName(k, settings.notationSystem),
    keySigToken: k,
  }));

  const expectedPlacements = getExpectedKeySigPlacements(chosen.keySig, singleClef);
  const tonicMidi = Note.midi(`${tonic}4`) ?? 60;
  const formattedKey = formatKeySignatureName(chosen.keySig, settings.notationSystem);

  return {
    id: makeId('keysig'),
    moduleId,
    generatorKind: 'keySignature',
    interactionMode: def.interactionMode,
    clef: settings.clef,
    singleClef,
    keySignature: chosen.keySig,
    focusMidis: [tonicMidi],
    promptTitle:
      moduleId === 'construct-keysig'
        ? `Construct the key signature of ${formattedKey}`
        : 'Identify this key signature',
    promptSubtitle:
      moduleId === 'construct-keysig'
        ? `Place ${meta.accidentalsCount} ${meta.accidentalType === 'sharp' ? 'sharps (F-C-G-D-A-E-B)' : 'flats (B-E-A-D-G-C-F)'} in standard ${singleClef} order.`
        : mode === 'minor'
          ? 'Select the minor key represented on the staff.'
          : 'Select the major key represented on the staff.',
    targetKeySig: chosen.keySig,
    tonic,
    mode,
    accidentalsCount: meta.accidentalsCount,
    accidentalType: meta.accidentalType,
    relativeKey,
    expectedPlacements,
    choices,
    correctChoiceId: chosen.keySig,
    analyticsKey: `${moduleId}::${chosen.keySig}`,
    analyticsLabel: `${chosen.keySig} (${meta.accidentalsCount}${meta.accidentalType === 'sharp' ? '♯' : meta.accidentalType === 'flat' ? '♭' : ''})`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: settings.clef,
      keySignature: chosen.keySig,
      subTag: chosen.keySig,
    },
  };
}
