import { Note } from 'tonal';
import { MODULE_MAP } from '../moduleCatalog';
import { formatKeySignatureName, formatNoteName } from '../notationFormat';
import {
  getDiatonicMidisInRange,
  midiToSpelled,
  parseKeySig,
} from '../pitch';
import type {
  ChoiceOption,
  NoteDuration,
  NoteEvent,
  PracticeSettings,
  SightReadingMeasure,
  SightReadingPassagePrompt,
  SightReadingStep,
  SingleClef,
} from '../types';
import { makeId, pickRandom, resolveKeySignature, shuffleArray } from './helpers';

function durationToBeats(dur: NoteDuration): number {
  switch (dur) {
    case 'w':
      return 4;
    case 'hd':
      return 3;
    case 'h':
      return 2;
    case 'qd':
      return 1.5;
    case 'q':
      return 1;
    case '8d':
      return 0.75;
    case '8':
      return 0.5;
    case '16':
      return 0.25;
  }
}

const RHYTHM_PATTERNS: Record<'whole-half' | 'quarter' | 'eighth', NoteDuration[][]> = {
  'whole-half': [['w'], ['h', 'h']],
  quarter: [
    ['q', 'q', 'q', 'q'],
    ['h', 'q', 'q'],
    ['q', 'q', 'h'],
  ],
  eighth: [
    ['q', '8', '8', 'q', 'q'],
    ['8', '8', 'q', 'h'],
    ['q', 'q', '8', '8', 'q'],
  ],
};

function generateMusicalLine(
  scaleMidis: number[],
  tonicPc: number,
  clef: SingleClef,
  barsCount: number,
  rhythmLevel: 'whole-half' | 'quarter' | 'eighth',
  keySig: string,
): NoteEvent[][] {
  if (scaleMidis.length === 0) return [];
  const midIdx = Math.floor(scaleMidis.length / 2);
  let curIdx = midIdx;

  // Start near tonic
  const tonicStartIdx = scaleMidis.findIndex((m) => m % 12 === tonicPc);
  if (tonicStartIdx !== -1) curIdx = tonicStartIdx;

  const bars: NoteEvent[][] = [];

  for (let b = 0; b < barsCount; b++) {
    const isFinalBar = b === barsCount - 1;
    const durations: NoteDuration[] = isFinalBar
      ? ['h', 'h']
      : pickRandom(RHYTHM_PATTERNS[rhythmLevel]);

    const barEvents: NoteEvent[] = [];
    for (let i = 0; i < durations.length; i++) {
      const isLastNote = isFinalBar && i === durations.length - 1;
      if (isLastNote) {
        // Resolve smoothly onto tonic
        let bestTonicIdx = curIdx;
        let bestDist = Infinity;
        scaleMidis.forEach((m, idx) => {
          if (m % 12 === tonicPc) {
            const d = Math.abs(idx - curIdx);
            if (d < bestDist) {
              bestDist = d;
              bestTonicIdx = idx;
            }
          }
        });
        curIdx = bestTonicIdx;
      } else if (b > 0 || i > 0) {
        // Stepwise-biased melodic contour (75% steps, 25% small skips up to 3rd)
        const deltas = [-2, -1, -1, 0, 1, 1, 2];
        const delta = pickRandom(deltas);
        curIdx = Math.max(0, Math.min(scaleMidis.length - 1, curIdx + delta));
      }

      const midi = scaleMidis[curIdx];
      barEvents.push({
        midi,
        spelled: midiToSpelled(midi, keySig),
        clef,
        duration: durations[i],
      });
    }
    bars.push(barEvents);
  }

  return bars;
}

function buildStepsFromMeasures(
  measures: SightReadingMeasure[],
  hands: 'rh' | 'lh' | 'both',
): SightReadingStep[] {
  const steps: SightReadingStep[] = [];
  let stepIndex = 0;

  for (const measure of measures) {
    const attackMap = new Map<
      number,
      { trebleIdx: number | null; bassIdx: number | null }
    >();

    if (hands === 'rh' || hands === 'both') {
      let beat = 0;
      measure.trebleEvents.forEach((ev, idx) => {
        const key = Math.round(beat * 4);
        const existing = attackMap.get(key) ?? { trebleIdx: null, bassIdx: null };
        existing.trebleIdx = idx;
        attackMap.set(key, existing);
        beat += durationToBeats(ev.duration);
      });
    }

    if (hands === 'lh' || hands === 'both') {
      let beat = 0;
      measure.bassEvents.forEach((ev, idx) => {
        const key = Math.round(beat * 4);
        const existing = attackMap.get(key) ?? { trebleIdx: null, bassIdx: null };
        existing.bassIdx = idx;
        attackMap.set(key, existing);
        beat += durationToBeats(ev.duration);
      });
    }

    const sortedKeys = Array.from(attackMap.keys()).sort((a, b) => a - b);
    for (const k of sortedKeys) {
      const entry = attackMap.get(k)!;
      const targetMidis: number[] = [];
      const targetSpelled: string[] = [];

      if (entry.trebleIdx !== null) {
        const t = measure.trebleEvents[entry.trebleIdx];
        targetMidis.push(t.midi);
        targetSpelled.push(t.spelled);
      }
      if (entry.bassIdx !== null) {
        const b = measure.bassEvents[entry.bassIdx];
        targetMidis.push(b.midi);
        targetSpelled.push(b.spelled);
      }

      const beatInMeasure = k / 4;
      steps.push({
        stepIndex: stepIndex++,
        measureIndex: measure.measureIndex,
        beatInMeasure,
        globalBeat: measure.measureIndex * 4 + beatInMeasure,
        trebleEventIndex: entry.trebleIdx,
        bassEventIndex: entry.bassIdx,
        targetMidis,
        targetSpelled,
      });
    }
  }

  return steps;
}

export function generateSightReadingFlowPrompt(
  settings: PracticeSettings,
): SightReadingPassagePrompt {
  const moduleId = 'sight-reading-flow' as const;
  const def = MODULE_MAP[moduleId];
  const keySig = resolveKeySignature(
    settings.keySignature,
    settings.includeMinorKeys,
    Math.min(3, settings.maxKeyAccidentals),
  );
  const { tonic } = parseKeySig(keySig);
  const tonicPc = Note.chroma(tonic) ?? 0;

  const hands = settings.flowHands;
  const clef = hands === 'rh' ? 'treble' : hands === 'lh' ? 'bass' : 'grand';
  const singleClef: SingleClef = hands === 'lh' ? 'bass' : 'treble';
  const barsCount = settings.flowBars;

  const rhScale = getDiatonicMidisInRange(keySig, 60, 76);
  const lhScale = getDiatonicMidisInRange(keySig, 43, 60);

  const rhBars =
    hands === 'rh' || hands === 'both'
      ? generateMusicalLine(
          rhScale,
          tonicPc,
          'treble',
          barsCount,
          settings.flowRhythmLevel,
          keySig,
        )
      : Array.from({ length: barsCount }, () => []);

  const lhBars =
    hands === 'lh' || hands === 'both'
      ? generateMusicalLine(
          lhScale,
          tonicPc,
          'bass',
          barsCount,
          hands === 'both' ? 'whole-half' : settings.flowRhythmLevel,
          keySig,
        )
      : Array.from({ length: barsCount }, () => []);

  const measures: SightReadingMeasure[] = [];
  for (let b = 0; b < barsCount; b++) {
    measures.push({
      measureIndex: b,
      trebleEvents: rhBars[b] ?? [],
      bassEvents: lhBars[b] ?? [],
    });
  }

  const steps = buildStepsFromMeasures(measures, hands);
  const focusMidis = Array.from(new Set(steps.flatMap((s) => s.targetMidis)));
  const formattedKey = formatKeySignatureName(keySig, settings.notationSystem);

  return {
    id: makeId('flow'),
    moduleId,
    generatorKind: 'sightReadingPassage',
    interactionMode: 'KeyboardPlay',
    clef,
    singleClef,
    keySignature: keySig,
    focusMidis,
    promptTitle: `Sight-Reading Flow (${barsCount} bars in ${formattedKey})`,
    promptSubtitle: settings.disappearingBar
      ? 'Disappearing Bar Look-Ahead active: bar fades after beat 1 to train reading ahead.'
      : `Read smoothly ahead (${hands.toUpperCase()} • ${settings.flowRhythmLevel}).`,
    subkind: 'flow',
    hands,
    rhythmLevel: settings.flowRhythmLevel,
    timeSignature: '4/4',
    measures,
    steps,
    choices: [],
    correctChoiceId: '',
    analyticsKey: `${moduleId}::${hands}:${settings.flowRhythmLevel}`,
    analyticsLabel: `Sight-Reading (${hands.toUpperCase()}, ${barsCount} bars)`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef,
      keySignature: keySig,
      subTag: `${hands}-${settings.flowRhythmLevel}`,
    },
  };
}

export function generateSpotMistakePrompt(
  settings: PracticeSettings,
): SightReadingPassagePrompt {
  const moduleId = 'ear-spot-mistake' as const;
  const def = MODULE_MAP[moduleId];
  const keySig = resolveKeySignature(settings.keySignature, false, 2);
  const { tonic } = parseKeySig(keySig);
  const tonicPc = Note.chroma(tonic) ?? 0;

  const singleClef: SingleClef = settings.clef === 'bass' ? 'bass' : 'treble';
  const scaleMidis = getDiatonicMidisInRange(
    keySig,
    singleClef === 'treble' ? 60 : 45,
    singleClef === 'treble' ? 76 : 59,
  );
  const barNotes = generateMusicalLine(
    scaleMidis,
    tonicPc,
    singleClef,
    2,
    'quarter',
    keySig,
  );

  // Force clean 4-quarter pattern in bar 1 & 2 for ultra-clear click hitboxes
  const cleanMeasures: SightReadingMeasure[] = [0, 1].map((mIdx) => {
    const evs = (barNotes[mIdx] ?? []).slice(0, 4);
    while (evs.length < 4) {
      const m = scaleMidis[Math.floor(scaleMidis.length / 2)] ?? 64;
      evs.push({
        midi: m,
        spelled: midiToSpelled(m, keySig),
        clef: singleClef,
        duration: 'q',
      });
    }
    const qEvents: NoteEvent[] = evs.map((e) => ({ ...e, duration: 'q' }));
    return {
      measureIndex: mIdx,
      trebleEvents: singleClef === 'treble' ? qEvents : [],
      bassEvents: singleClef === 'bass' ? qEvents : [],
    };
  });

  const flatEvents = cleanMeasures.flatMap((m) =>
    singleClef === 'treble' ? m.trebleEvents : m.bassEvents,
  );
  const candidateIdx = pickRandom([1, 2, 3, 4, 5, 6]);
  const errorMeasureIndex = Math.floor(candidateIdx / 4);
  const errorInBarIdx = candidateIdx % 4;
  const errorKind: 'pitch' | 'rhythm' = Math.random() < 0.72 ? 'pitch' : 'rhythm';

  const playedMeasures: SightReadingMeasure[] = cleanMeasures.map((m) => ({
    measureIndex: m.measureIndex,
    trebleEvents: m.trebleEvents.map((e) => ({ ...e })),
    bassEvents: m.bassEvents.map((e) => ({ ...e })),
  }));

  const targetList =
    singleClef === 'treble'
      ? playedMeasures[errorMeasureIndex].trebleEvents
      : playedMeasures[errorMeasureIndex].bassEvents;

  const originalEv = targetList[errorInBarIdx];
  let writtenLabel = formatNoteName(originalEv.spelled, settings.notationSystem, {
    includeOctave: true,
  });
  let playedLabel = writtenLabel;

  if (errorKind === 'pitch') {
    const shift = pickRandom([-2, -1, 1, 2, 3]);
    const wrongMidi = originalEv.midi + shift;
    const wrongSpelled = midiToSpelled(wrongMidi, keySig);
    targetList[errorInBarIdx] = {
      ...originalEv,
      midi: wrongMidi,
      spelled: wrongSpelled,
    };
    playedLabel = formatNoteName(wrongSpelled, settings.notationSystem, {
      includeOctave: true,
    });
  } else {
    writtenLabel = `Beat ${errorInBarIdx + 1} (Quarter note)`;
    playedLabel = `Beat ${errorInBarIdx + 1} (Syncopated / displaced rhythm)`;
    // Shorten this note to eighth + lengthen neighbor to dotted quarter in played audio
    targetList[errorInBarIdx] = {
      ...originalEv,
      duration: '8',
    };
    const neighborIdx = errorInBarIdx < 3 ? errorInBarIdx + 1 : errorInBarIdx - 1;
    targetList[neighborIdx] = {
      ...targetList[neighborIdx],
      duration: 'qd',
    };
  }

  const steps = buildStepsFromMeasures(
    cleanMeasures,
    singleClef === 'treble' ? 'rh' : 'lh',
  );

  return {
    id: makeId('mistake'),
    moduleId,
    generatorKind: 'sightReadingPassage',
    interactionMode: 'EarIdentify',
    clef: singleClef,
    singleClef,
    keySignature: keySig,
    focusMidis: flatEvents.map((e) => e.midi),
    promptTitle: 'Spot the Mistake: Listen & Click the Errant Note',
    promptSubtitle:
      'One note in the audio differs in pitch or rhythm from the score. Click that notehead on the staff.',
    subkind: 'spot-mistake',
    hands: singleClef === 'treble' ? 'rh' : 'lh',
    rhythmLevel: 'quarter',
    timeSignature: '4/4',
    measures: cleanMeasures,
    steps,
    mistakeInfo: {
      errorKind,
      errorMeasureIndex,
      errorStepIndex: candidateIdx,
      errorNoteIndex: candidateIdx,
      writtenLabel,
      playedLabel,
      playedMeasures,
    },
    choices: [],
    correctChoiceId: String(candidateIdx),
    analyticsKey: `${moduleId}::${errorKind}`,
    analyticsLabel: `Spot Mistake (${errorKind})`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: singleClef,
      keySignature: keySig,
      subTag: errorKind,
    },
  };
}

export function generateMelodyDictationPrompt(
  settings: PracticeSettings,
): SightReadingPassagePrompt {
  const moduleId = 'ear-dictation' as const;
  const def = MODULE_MAP[moduleId];
  const keySig = resolveKeySignature(settings.keySignature, false, 2);
  const { tonic } = parseKeySig(keySig);
  const tonicPc = Note.chroma(tonic) ?? 0;
  const singleClef: SingleClef = settings.clef === 'bass' ? 'bass' : 'treble';

  const scaleMidis = getDiatonicMidisInRange(
    keySig,
    singleClef === 'treble' ? 60 : 48,
    singleClef === 'treble' ? 74 : 60,
  );
  const length = pickRandom([3, 4, 5]);
  const tonicMidis = scaleMidis.filter((m) => m % 12 === tonicPc);
  const tonicMidi = tonicMidis[0] ?? scaleMidis[0] ?? 60;

  let curIdx = Math.max(0, scaleMidis.indexOf(tonicMidi));
  const melodyEvents: NoteEvent[] = [];
  for (let i = 0; i < length; i++) {
    if (i > 0) {
      const delta = pickRandom([-2, -1, 1, 2]);
      curIdx = Math.max(0, Math.min(scaleMidis.length - 1, curIdx + delta));
    }
    const midi = scaleMidis[curIdx];
    melodyEvents.push({
      midi,
      spelled: midiToSpelled(midi, keySig),
      clef: singleClef,
      duration: 'q',
    });
  }

  const labelForSeq = (evs: NoteEvent[]) =>
    evs.map((e) => formatNoteName(e.spelled, settings.notationSystem)).join(' – ');

  const correctSeq = labelForSeq(melodyEvents);
  const distractors = new Set<string>([correctSeq]);

  while (distractors.size < 4) {
    const mutated = melodyEvents.map((ev, idx) => {
      if (idx === 0) return ev;
      const shift = pickRandom([-2, -1, 1, 2]);
      const pos = Math.max(
        0,
        Math.min(scaleMidis.length - 1, scaleMidis.indexOf(ev.midi) + shift),
      );
      const m = scaleMidis[pos];
      return { ...ev, midi: m, spelled: midiToSpelled(m, keySig) };
    });
    distractors.add(labelForSeq(mutated));
  }

  const choices: ChoiceOption[] = shuffleArray(Array.from(distractors)).map(
    (seq) => ({
      id: seq,
      label: seq,
    }),
  );

  const measure: SightReadingMeasure = {
    measureIndex: 0,
    trebleEvents: singleClef === 'treble' ? melodyEvents : [],
    bassEvents: singleClef === 'bass' ? melodyEvents : [],
  };
  const steps = buildStepsFromMeasures(
    [measure],
    singleClef === 'treble' ? 'rh' : 'lh',
  );

  return {
    id: makeId('dict'),
    moduleId,
    generatorKind: 'sightReadingPassage',
    interactionMode: 'EarIdentify',
    clef: singleClef,
    singleClef,
    keySignature: keySig,
    focusMidis: melodyEvents.map((e) => e.midi),
    promptTitle: `Melodic Dictation (${length} notes in ${formatKeySignatureName(keySig, settings.notationSystem)})`,
    promptSubtitle:
      'Listen to the phrase, then identify it, play it back on the keyboard, or construct it on the staff.',
    subkind: 'dictation',
    dictationKind: 'melody',
    tonicReferenceMidi: tonicMidi,
    hands: singleClef === 'treble' ? 'rh' : 'lh',
    rhythmLevel: 'quarter',
    timeSignature: '4/4',
    measures: [measure],
    steps,
    choices,
    correctChoiceId: correctSeq,
    analyticsKey: `${moduleId}::melody:${length}`,
    analyticsLabel: `Melodic Dictation (${length} notes)`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: singleClef,
      keySignature: keySig,
      subTag: `melody-${length}`,
    },
  };
}
