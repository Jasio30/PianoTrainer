import { Chord, Note } from 'tonal';
import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import { formatChordSymbol, formatKeySignatureName } from '../notationFormat';
import { getDiatonicMidisInRange, midiToSpelled } from '../pitch';
import { findBestVoiceLeading } from '../voiceLeading';
import type {
  AnalyticsStore,
  ChoiceOption,
  ModuleId,
  NoteEvent,
  PracticeSettings,
  ProgressionPrompt,
  ProgressionStep,
} from '../types';
import { getDiatonicChordTable } from './diatonicHarmony';
import { makeId, pickRandom, pickWeighted, resolveKeySignature, shuffleArray } from './helpers';

interface ProgressionTemplate {
  name: string;
  degrees: number[];
  cadenceType?: 'Authentic' | 'Plagal' | 'Half' | 'Deceptive';
}

const PROGRESSION_TEMPLATES: ProgressionTemplate[] = [
  { name: 'I – V – vi – IV', degrees: [1, 5, 6, 4] },
  { name: 'ii – V – I', degrees: [2, 5, 1] },
  { name: 'I – vi – IV – V', degrees: [1, 6, 4, 5] },
  { name: 'I – IV – V – I', degrees: [1, 4, 5, 1] },
];

const CADENCE_TEMPLATES: ProgressionTemplate[] = [
  { name: 'Authentic Cadence (V → I)', degrees: [4, 5, 1], cadenceType: 'Authentic' },
  { name: 'Plagal Cadence (IV → I)', degrees: [5, 4, 1], cadenceType: 'Plagal' },
  { name: 'Half Cadence (IV → V)', degrees: [1, 4, 5], cadenceType: 'Half' },
  { name: 'Deceptive Cadence (V → vi)', degrees: [4, 5, 6], cadenceType: 'Deceptive' },
];

const LEAD_SHEET_TEMPLATES = [
  {
    name: 'Jazz Turnaround (Imaj7 – vi7 – ii7 – V7)',
    symbols: ['maj7', 'm7', 'm7', '7'] as const,
    degrees: [1, 6, 2, 5],
  },
  {
    name: 'Pop Anthem (I – V – vi – IV)',
    symbols: ['', '', 'm', ''] as const,
    degrees: [1, 5, 6, 4],
  },
  {
    name: 'Classic Cadence (IVmaj7 – V7 – iii7 – vi7)',
    symbols: ['maj7', '7', 'm7', 'm7'] as const,
    degrees: [4, 5, 3, 6],
  },
];

function buildMelodyForChord(
  keySig: string,
  targetPitchClasses: number[],
  prevMelodyMidi: number,
  barNoteCount: number,
  chordSymbol?: string,
): NoteEvent[] {
  const scaleMidis = getDiatonicMidisInRange(keySig, 62, 79);
  const chordTonePool = scaleMidis.filter((m) =>
    targetPitchClasses.includes(((m % 12) + 12) % 12),
  );
  const anchor =
    chordTonePool.length > 0
      ? chordTonePool.reduce((best, m) =>
          Math.abs(m - prevMelodyMidi) < Math.abs(best - prevMelodyMidi) ? m : best,
        )
      : 67;

  if (barNoteCount === 1) {
    return [
      {
        midi: anchor,
        spelled: midiToSpelled(anchor, keySig),
        clef: 'treble',
        duration: 'w',
        chordSymbol,
      },
    ];
  }

  // 4-beat bar (2 halves or 4 quarters) starting on chord tone and moving smoothly
  const events: NoteEvent[] = [];
  let curMidi = anchor;
  const durations: Array<'h' | 'q'> =
    barNoteCount === 2 ? ['h', 'h'] : ['q', 'q', 'q', 'q'];

  for (let i = 0; i < durations.length; i++) {
    if (i === 0) {
      curMidi = anchor;
    } else {
      const idx = scaleMidis.indexOf(curMidi);
      const stepDelta = Math.random() < 0.5 ? 1 : -1;
      const nextIdx = Math.max(
        0,
        Math.min(scaleMidis.length - 1, (idx === -1 ? 4 : idx) + stepDelta),
      );
      curMidi = scaleMidis[nextIdx];
    }
    events.push({
      midi: curMidi,
      spelled: midiToSpelled(curMidi, keySig),
      clef: 'treble',
      duration: durations[i],
      chordSymbol: i === 0 ? chordSymbol : undefined,
    });
  }

  return events;
}

export function generateProgressionPrompt(
  moduleId: Extract<
    ModuleId,
    'harmony-progression' | 'harmony-melody-chord' | 'harmony-lead-sheet'
  >,
  settings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
): ProgressionPrompt {
  const def = MODULE_MAP[moduleId];
  const includeMinor =
    moduleId === 'harmony-progression' && settings.harmonyIncludeMinor;
  const keySig = resolveKeySignature(
    settings.keySignature,
    includeMinor,
    Math.min(3, settings.maxKeyAccidentals),
  );
  const isMinor = keySig.endsWith('m');
  const tonic = isMinor ? keySig.slice(0, -1) : keySig;
  const table = getDiatonicChordTable(keySig, isMinor);

  let subkind: ProgressionPrompt['subkind'] = 'progression';
  let template: ProgressionTemplate = PROGRESSION_TEMPLATES[0];
  let cadenceType: ProgressionPrompt['cadenceType'] | undefined;

  if (moduleId === 'harmony-progression') {
    const combined = [...PROGRESSION_TEMPLATES, ...CADENCE_TEMPLATES];
    const weights = combined.map((t) => {
      const key = `${moduleId}::${t.name}`;
      if (avoidKey && key === avoidKey) return 0.05;
      return computeWeakSpotWeight(analytics?.stats[key]);
    });
    template = pickWeighted(combined, weights);
    cadenceType = template.cadenceType;
    subkind = cadenceType ? 'cadence' : 'progression';
  } else if (moduleId === 'harmony-melody-chord') {
    subkind = 'melody-chord';
    template = pickRandom(PROGRESSION_TEMPLATES);
  } else {
    subkind = 'lead-sheet';
  }

  const steps: ProgressionStep[] = [];
  let prevLhMidis: number[] = [];
  let prevMelodyMidi = 67;

  if (moduleId === 'harmony-lead-sheet') {
    const lsTemplate = pickRandom(LEAD_SHEET_TEMPLATES);
    for (let bar = 0; bar < 4; bar++) {
      const degree = lsTemplate.degrees[bar];
      const degInfo = table[degree - 1] ?? table[0];
      const rootPc = Note.pitchClass(degInfo.chordSymbol.replace(/(m|dim|aug|7|maj7|m7b5).*/, '')) || tonic;
      const customSymbol = `${rootPc}${lsTemplate.symbols[bar]}`;
      const chordObj = Chord.get(customSymbol);
      const targetPitchClasses = (
        chordObj.notes.length >= 3 ? chordObj.notes : degInfo.notes.map((n) => n.spelled)
      )
        .map((n) => Note.chroma(n))
        .filter((c): c is number => typeof c === 'number');

      const vl = findBestVoiceLeading(prevLhMidis, targetPitchClasses, keySig, {
        minMidi: 48,
        maxMidi: 65,
      });
      prevLhMidis = vl.voicingMidis;

      const defaultMidis = targetPitchClasses.map((pc, idx) => 48 + pc + (idx === 0 ? 0 : 0));
      const melodyNotes = buildMelodyForChord(
        keySig,
        targetPitchClasses,
        prevMelodyMidi,
        bar === 3 ? 2 : 4,
        formatChordSymbol(customSymbol, settings.notationSystem),
      );
      prevMelodyMidi = melodyNotes[melodyNotes.length - 1].midi;

      steps.push({
        stepIndex: bar,
        barIndex: bar,
        degree,
        romanNumeral: degInfo.romanNumeral,
        harmonicFunction: degInfo.harmonicFunction,
        chordSymbol: customSymbol,
        targetPitchClasses,
        melodyNotes,
        defaultVoicingMidis: defaultMidis,
        defaultVoicingSpelled: defaultMidis.map((m) => midiToSpelled(m, keySig)),
        closestInversionMidis: vl.voicingMidis,
        closestInversionSpelled: vl.voicingSpelled,
        closestInversionIndex: vl.inversionIndex,
        voiceLeadingDistance: vl.totalDistance,
      });
    }

    const focusMidis = [
      ...steps.flatMap((s) => s.closestInversionMidis),
      ...steps.flatMap((s) => s.melodyNotes.map((m) => m.midi)),
    ];

    return {
      id: makeId('lead'),
      moduleId,
      generatorKind: 'progression',
      interactionMode: 'KeyboardPlay',
      clef: 'grand',
      singleClef: 'treble',
      keySignature: keySig,
      focusMidis,
      promptTitle: `Lead Sheet: ${lsTemplate.name} in ${formatKeySignatureName(keySig, settings.notationSystem)}`,
      promptSubtitle:
        settings.leadSheetHandMode === 'rh'
          ? 'Play the right-hand melody across all 4 bars.'
          : settings.leadSheetHandMode === 'both'
            ? 'Play each bar’s LH chord voicing with the RH melody.'
            : 'Comp the chord symbols in the left hand (voice-leading hints active).',
      subkind: 'lead-sheet',
      tonic,
      mode: isMinor ? 'minor' : 'major',
      progressionName: lsTemplate.name,
      timeSignature: '4/4',
      leadSheetHandMode: settings.leadSheetHandMode,
      steps,
      choices: [],
      correctChoiceId: '',
      analyticsKey: `${moduleId}::${lsTemplate.name}`,
      analyticsLabel: `${lsTemplate.name} (${keySig})`,
      analyticsMeta: {
        moduleId,
        category: def.category,
        clef: 'grand',
        keySignature: keySig,
        subTag: 'lead-sheet',
      },
    };
  }

  // Progression, Cadence, or Melody-to-Chord
  for (let i = 0; i < template.degrees.length; i++) {
    const degree = template.degrees[i];
    const degInfo = table[degree - 1] ?? table[0];
    const vl = findBestVoiceLeading(prevLhMidis, degInfo.targetPitchClasses, keySig, {
      minMidi: 46,
      maxMidi: 65,
    });
    prevLhMidis = vl.voicingMidis;

    const melodyNotes = buildMelodyForChord(
      keySig,
      degInfo.targetPitchClasses,
      prevMelodyMidi,
      1,
      subkind === 'melody-chord'
        ? `${degInfo.romanNumeral} (${degInfo.harmonicFunction})`
        : formatChordSymbol(degInfo.chordSymbol, settings.notationSystem),
    );
    prevMelodyMidi = melodyNotes[0].midi;

    steps.push({
      stepIndex: i,
      barIndex: i,
      degree,
      romanNumeral: degInfo.romanNumeral,
      harmonicFunction: degInfo.harmonicFunction,
      chordSymbol: degInfo.chordSymbol,
      targetPitchClasses: degInfo.targetPitchClasses,
      melodyNotes,
      defaultVoicingMidis: degInfo.notes.map((n) => n.midi - 12),
      defaultVoicingSpelled: degInfo.notes.map((n) =>
        midiToSpelled(n.midi - 12, keySig),
      ),
      closestInversionMidis: vl.voicingMidis,
      closestInversionSpelled: vl.voicingSpelled,
      closestInversionIndex: vl.inversionIndex,
      voiceLeadingDistance: vl.totalDistance,
    });
  }

  const cadenceChoices: ChoiceOption[] = shuffleArray([
    { id: 'Authentic', label: 'Authentic Cadence (V → I)', sublabel: 'Final, resolved closure' },
    { id: 'Plagal', label: 'Plagal Cadence (IV → I)', sublabel: 'Amen / hymn closure' },
    { id: 'Half', label: 'Half Cadence (→ V)', sublabel: 'Open, expectant pause' },
    { id: 'Deceptive', label: 'Deceptive Cadence (V → vi)', sublabel: 'Surprise detour' },
  ]);

  const formattedKey = formatKeySignatureName(keySig, settings.notationSystem);

  return {
    id: makeId('prog'),
    moduleId,
    generatorKind: 'progression',
    interactionMode: 'KeyboardPlay',
    clef: 'grand',
    singleClef: 'treble',
    keySignature: keySig,
    focusMidis: [
      ...steps.flatMap((s) => s.closestInversionMidis),
      ...steps.flatMap((s) => s.melodyNotes.map((m) => m.midi)),
    ],
    promptTitle:
      subkind === 'melody-chord'
        ? `Melody-to-Chord Matcher in ${formattedKey}`
        : cadenceType
          ? `${cadenceType} Cadence in ${formattedKey}`
          : `${template.name} in ${formattedKey}`,
    promptSubtitle:
      subkind === 'melody-chord'
        ? 'Play the matching chord in the left hand. Toggle Voice-Leading Hint to see minimal movement.'
        : cadenceType
          ? 'Play each chord step in order or identify the cadence type.'
          : 'Play the progression chords in order on the keyboard or select Roman numerals.',
    subkind,
    tonic,
    mode: isMinor ? 'minor' : 'major',
    progressionName: template.name,
    cadenceType,
    timeSignature: '4/4',
    steps,
    choices: cadenceType ? cadenceChoices : [],
    correctChoiceId: cadenceType ?? '',
    analyticsKey: `${moduleId}::${template.name}`,
    analyticsLabel: `${template.name} (${keySig})`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: 'grand',
      keySignature: keySig,
      subTag: cadenceType ?? template.name,
    },
  };
}
