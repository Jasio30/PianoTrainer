import { Chord, Key, Note } from 'tonal';
import { computeWeakSpotWeight } from '../analytics';
import { MODULE_MAP } from '../moduleCatalog';
import { formatChordSymbol, formatKeySignatureName } from '../notationFormat';
import { midiToSpelled } from '../pitch';
import type {
  AnalyticsStore,
  DiatonicHarmonyPrompt,
  HarmonicFunction,
  NoteEvent,
  PracticeSettings,
} from '../types';
import { makeId, pickRandom, pickWeighted, resolveKeySignature } from './helpers';

function mapTonalFunction(fn: string): HarmonicFunction {
  if (fn === 'D') return 'Dominant';
  if (fn === 'SD') return 'Subdominant';
  return 'Tonic';
}

function formatDegreeRoman(grade: string, triadSymbol: string): string {
  const parsed = Chord.get(triadSymbol);
  const quality = parsed.quality;
  if (quality === 'Minor') return grade.toLowerCase();
  if (quality === 'Diminished') return `${grade.toLowerCase()}°`;
  if (quality === 'Augmented') return `${grade.toUpperCase()}+`;
  return grade.toUpperCase();
}

export interface DiatonicDegreeInfo {
  degree: number;
  romanNumeral: string;
  harmonicFunction: HarmonicFunction;
  chordSymbol: string;
  targetPitchClasses: number[];
  notes: NoteEvent[];
}

export function getDiatonicChordTable(
  keySig: string,
  useHarmonicMinor = false,
): DiatonicDegreeInfo[] {
  const isMinor = keySig.endsWith('m');
  const tonic = isMinor ? keySig.slice(0, -1) : keySig;
  const info = isMinor
    ? useHarmonicMinor
      ? Key.minorKey(tonic).harmonic
      : Key.minorKey(tonic).natural
    : Key.majorKey(tonic);

  const chords = info.triads;
  const numerals = info.grades;
  const functions = info.chordsHarmonicFunction;

  const out: DiatonicDegreeInfo[] = [];
  for (let i = 0; i < 7; i++) {
    const chordSymbol = chords[i] || `${tonic}`;
    const roman = formatDegreeRoman(numerals[i] || String(i + 1), chordSymbol);
    const parsedChord = Chord.get(chordSymbol);
    const pcs = parsedChord.notes.length >= 3 ? parsedChord.notes : [tonic];

    let oct = 4;
    let prevMidi = -1;
    const notes: NoteEvent[] = [];
    for (const pc of pcs) {
      let sp = `${pc}${oct}`;
      let m = Note.midi(sp) ?? 60;
      while (m <= prevMidi) {
        oct += 1;
        sp = `${pc}${oct}`;
        m = Note.midi(sp) ?? m + 12;
      }
      prevMidi = m;
      notes.push({
        midi: m,
        spelled: sp,
        clef: 'treble',
        duration: 'w',
      });
    }

    out.push({
      degree: i + 1,
      romanNumeral: roman,
      harmonicFunction: mapTonalFunction(functions[i] ?? 'T'),
      chordSymbol,
      targetPitchClasses: notes.map((n) => ((n.midi % 12) + 12) % 12),
      notes,
    });
  }
  return out;
}

export function generateDiatonicHarmonyPrompt(
  settings: PracticeSettings,
  analytics?: AnalyticsStore,
  avoidKey?: string,
): DiatonicHarmonyPrompt {
  const moduleId = 'harmony-diatonic' as const;
  const def = MODULE_MAP[moduleId];
  const keySig = resolveKeySignature(
    settings.keySignature,
    settings.harmonyIncludeMinor,
    Math.min(4, settings.maxKeyAccidentals),
  );
  const isMinor = keySig.endsWith('m');
  const useHarmonicMinor = isMinor && Math.random() < 0.5;
  const mode: DiatonicHarmonyPrompt['mode'] = isMinor
    ? useHarmonicMinor
      ? 'harmonic-minor'
      : 'natural-minor'
    : 'major';

  const table = getDiatonicChordTable(keySig, useHarmonicMinor);
  const weights = table.map((item) => {
    const key = `${moduleId}::${keySig}:${item.romanNumeral}`;
    if (avoidKey && key === avoidKey) return 0.05;
    return computeWeakSpotWeight(analytics?.stats[key]);
  });
  const chosen = pickWeighted(table, weights);

  const answerStyle: 'play' | 'identify' =
    settings.inputSource === 'mouse' && Math.random() < 0.35 ? 'identify' : 'play';

  // Build bass/treble playable voicing around C3–C4 for keyboard play
  const bassMidis = chosen.notes.map((n) => n.midi - 12);
  const bassEvents: NoteEvent[] = bassMidis.map((m) => ({
    midi: m,
    spelled: midiToSpelled(m, keySig),
    clef: settings.clef === 'bass' ? 'bass' : 'treble',
    duration: 'w',
  }));
  const displayNotes = settings.clef === 'bass' ? bassEvents : chosen.notes;

  const tonic = isMinor ? keySig.slice(0, -1) : keySig;
  const formattedKey = formatKeySignatureName(keySig, settings.notationSystem);
  const formattedChord = formatChordSymbol(chosen.chordSymbol, settings.notationSystem);

  return {
    id: makeId('diat'),
    moduleId,
    generatorKind: 'diatonicHarmony',
    interactionMode: answerStyle === 'identify' ? 'StaffIdentify' : 'KeyboardPlay',
    clef: settings.clef === 'bass' ? 'bass' : 'treble',
    singleClef: settings.clef === 'bass' ? 'bass' : 'treble',
    keySignature: keySig,
    focusMidis: displayNotes.map((n) => n.midi),
    promptTitle:
      answerStyle === 'identify'
        ? `Identify the Roman numeral in ${formattedKey}`
        : `Play ${chosen.romanNumeral} (${formattedChord}) in ${formattedKey}`,
    promptSubtitle:
      answerStyle === 'identify'
        ? `Select the diatonic Roman numeral and harmonic function (${mode.replace('-', ' ')}).`
        : `Function: ${chosen.harmonicFunction} • Play on keyboard or click chord keys.`,
    tonic,
    mode,
    degree: chosen.degree,
    romanNumeral: chosen.romanNumeral,
    harmonicFunction: chosen.harmonicFunction,
    chordSymbol: chosen.chordSymbol,
    targetPitchClasses: chosen.targetPitchClasses,
    notes: displayNotes,
    answerStyle,
    analyticsKey: `${moduleId}::${keySig}:${chosen.romanNumeral}`,
    analyticsLabel: `${keySig} ${chosen.romanNumeral} (${chosen.chordSymbol})`,
    analyticsMeta: {
      moduleId,
      category: def.category,
      clef: settings.clef,
      keySignature: keySig,
      subTag: chosen.romanNumeral,
    },
  };
}

export function pickRandomProgressionKey(settings: PracticeSettings): string {
  return pickRandom(
    settings.keySignature !== 'Random'
      ? [settings.keySignature]
      : ['C', 'G', 'F', 'D', 'Bb', 'Am', 'Em'],
  );
}
