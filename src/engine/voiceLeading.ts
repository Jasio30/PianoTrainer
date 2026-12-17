import { Chord, Note } from 'tonal';
import { midiToSpelled } from './pitch';
import type { ChordQuality, Inversion, NoteEvent, SingleClef } from './types';

export interface ChordQualityMeta {
  quality: ChordQuality;
  tonalSuffix: string;
  label: string;
  shortSuffix: string;
  isSeventh: boolean;
}

export const CHORD_QUALITY_META: Record<ChordQuality, ChordQualityMeta> = {
  maj: { quality: 'maj', tonalSuffix: '', label: 'Major Triad', shortSuffix: '', isSeventh: false },
  min: { quality: 'min', tonalSuffix: 'm', label: 'Minor Triad', shortSuffix: 'm', isSeventh: false },
  dim: { quality: 'dim', tonalSuffix: 'dim', label: 'Diminished Triad', shortSuffix: 'dim', isSeventh: false },
  aug: { quality: 'aug', tonalSuffix: 'aug', label: 'Augmented Triad', shortSuffix: 'aug', isSeventh: false },
  sus2: { quality: 'sus2', tonalSuffix: 'sus2', label: 'Suspended 2nd', shortSuffix: 'sus2', isSeventh: false },
  sus4: { quality: 'sus4', tonalSuffix: 'sus4', label: 'Suspended 4th', shortSuffix: 'sus4', isSeventh: false },
  maj7: { quality: 'maj7', tonalSuffix: 'maj7', label: 'Major 7th', shortSuffix: 'maj7', isSeventh: true },
  dom7: { quality: 'dom7', tonalSuffix: '7', label: 'Dominant 7th', shortSuffix: '7', isSeventh: true },
  min7: { quality: 'min7', tonalSuffix: 'm7', label: 'Minor 7th', shortSuffix: 'm7', isSeventh: true },
  m7b5: { quality: 'm7b5', tonalSuffix: 'm7b5', label: 'Half-Diminished 7th', shortSuffix: 'm7♭5', isSeventh: true },
  dim7: { quality: 'dim7', tonalSuffix: 'dim7', label: 'Diminished 7th', shortSuffix: 'dim7', isSeventh: true },
};

export const INVERSION_LABELS: Record<Inversion, string> = {
  0: 'Root Position',
  1: '1st Inversion',
  2: '2nd Inversion',
  3: '3rd Inversion',
};

export function getChordSymbol(root: string, quality: ChordQuality): string {
  return `${root}${CHORD_QUALITY_META[quality].tonalSuffix}`;
}

export function getChordPitchClasses(root: string, quality: ChordQuality): string[] {
  const symbol = getChordSymbol(root, quality);
  const chord = Chord.get(symbol);
  if (chord.notes.length >= 3) {
    return chord.notes;
  }
  return Chord.get(`${root}M`).notes;
}

export function buildChordNotes(
  root: string,
  quality: ChordQuality,
  inversion: Inversion,
  baseOctave: number,
  clef: SingleClef,
): NoteEvent[] {
  const pcs = getChordPitchClasses(root, quality);
  const effectiveInv = (inversion % pcs.length) as Inversion;
  const rotated = [...pcs.slice(effectiveInv), ...pcs.slice(0, effectiveInv)];

  const events: NoteEvent[] = [];
  let currentOctave = baseOctave;
  let prevMidi = -1;

  for (const pc of rotated) {
    let candidate = `${pc}${currentOctave}`;
    let midi = Note.midi(candidate);
    if (midi === null) continue;

    while (midi <= prevMidi) {
      currentOctave += 1;
      candidate = `${pc}${currentOctave}`;
      midi = Note.midi(candidate) ?? midi + 12;
    }

    prevMidi = midi;
    events.push({
      midi,
      spelled: candidate,
      clef,
      duration: 'w',
    });
  }

  return events;
}

export interface VoiceLeadingResult {
  voicingMidis: number[];
  voicingSpelled: string[];
  inversionIndex: Inversion;
  totalDistance: number;
  voiceDeltas: number[];
}

function buildCloseVoicingInOctave(
  pitchClasses: number[],
  inversionIdx: number,
  startOctave: number,
): number[] {
  const n = pitchClasses.length;
  const rotated = [
    ...pitchClasses.slice(inversionIdx),
    ...pitchClasses.slice(0, inversionIdx),
  ];
  const midis: number[] = [];
  let prev = -1;
  for (let i = 0; i < n; i++) {
    const pc = ((rotated[i] % 12) + 12) % 12;
    let m = (startOctave + 1) * 12 + pc;
    while (m <= prev) {
      m += 12;
    }
    prev = m;
    midis.push(m);
  }
  return midis;
}

function computeVoiceDistance(
  prevMidis: number[],
  candidateMidis: number[],
): { totalDistance: number; commonTones: number; deltas: number[] } {
  const a = [...prevMidis].sort((x, y) => x - y);
  const b = [...candidateMidis].sort((x, y) => x - y);
  const len = Math.max(a.length, b.length);
  let total = 0;
  let common = 0;
  const deltas: number[] = [];

  for (let i = 0; i < len; i++) {
    const va = a[Math.min(i, a.length - 1)];
    const vb = b[Math.min(i, b.length - 1)];
    const diff = vb - va;
    deltas.push(diff);
    total += Math.abs(diff);
    if (diff === 0) common += 1;
  }

  return { totalDistance: total, commonTones: common, deltas };
}

/**
 * Computes the close-position chord inversion with minimal total semitone movement
 * from `prevMidis`, staying inside keyboard register `bounds`.
 */
export function findBestVoiceLeading(
  prevMidis: number[],
  targetPitchClasses: number[],
  keySignature = 'C',
  bounds: { minMidi: number; maxMidi: number } = { minMidi: 45, maxMidi: 69 },
): VoiceLeadingResult {
  const uniquePcs = Array.from(
    new Set(targetPitchClasses.map((pc) => ((pc % 12) + 12) % 12)),
  );
  if (uniquePcs.length === 0) {
    return {
      voicingMidis: [],
      voicingSpelled: [],
      inversionIndex: 0,
      totalDistance: 0,
      voiceDeltas: [],
    };
  }

  const midBounds = (bounds.minMidi + bounds.maxMidi) / 2;
  const refPrev =
    prevMidis.length > 0
      ? prevMidis
      : buildCloseVoicingInOctave(uniquePcs, 0, Math.floor(bounds.minMidi / 12));

  let best: VoiceLeadingResult | null = null;
  let bestScore = Infinity;

  for (let inv = 0; inv < uniquePcs.length; inv++) {
    for (let oct = 1; oct <= 5; oct++) {
      const candidate = buildCloseVoicingInOctave(uniquePcs, inv, oct);
      const low = candidate[0];
      const high = candidate[candidate.length - 1];
      if (low < bounds.minMidi - 2 || high > bounds.maxMidi + 2) continue;

      const { totalDistance, commonTones, deltas } = computeVoiceDistance(
        refPrev,
        candidate,
      );
      const centerDist = Math.abs((low + high) / 2 - midBounds);
      // Primary: total semitones; secondary: reward common tones; tertiary: register centrality
      const score = totalDistance * 100 - commonTones * 5 + centerDist * 0.25;

      if (score < bestScore) {
        bestScore = score;
        best = {
          voicingMidis: candidate,
          voicingSpelled: candidate.map((m) => midiToSpelled(m, keySignature)),
          inversionIndex: (inv % 4) as Inversion,
          totalDistance,
          voiceDeltas: deltas,
        };
      }
    }
  }

  if (!best) {
    const fallback = buildCloseVoicingInOctave(uniquePcs, 0, 3);
    return {
      voicingMidis: fallback,
      voicingSpelled: fallback.map((m) => midiToSpelled(m, keySignature)),
      inversionIndex: 0,
      totalDistance: 0,
      voiceDeltas: fallback.map(() => 0),
    };
  }

  return best;
}
