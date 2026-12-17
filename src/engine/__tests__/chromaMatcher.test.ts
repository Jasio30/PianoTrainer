import { describe, expect, it } from 'vitest';
import {
  OnsetDebouncer,
  computeChromaVector,
  matchChordFromChroma,
} from '../chromaMatcher';

function makeSyntheticSpectrum(
  midis: number[],
  sampleRate = 48000,
  fftSize = 4096,
): Float32Array {
  const bins = new Float32Array(fftSize / 2).fill(-96);
  const binHz = sampleRate / fftSize;

  for (const midi of midis) {
    const f0 = 440 * Math.pow(2, (midi - 69) / 12);
    const harmonics = [
      { freq: f0, db: -12 },
      { freq: f0 * 2, db: -20 },
      { freq: f0 * 3, db: -28 },
    ];
    for (const h of harmonics) {
      const idx = Math.round(h.freq / binHz);
      if (idx > 0 && idx < bins.length) {
        bins[idx] = Math.max(bins[idx], h.db);
      }
    }
  }
  return bins;
}

describe('Chroma chord matcher & onset debouncer', () => {
  it('detects C major and G7 from synthetic piano FFT spectra and rejects wrong chords', () => {
    const cMajSpec = makeSyntheticSpectrum([60, 64, 67]); // C4-E4-G4
    const cMajChroma = computeChromaVector(cMajSpec, 48000, 4096, true);

    expect(matchChordFromChroma(cMajChroma, [0, 4, 7]).matched).toBe(true);
    expect(matchChordFromChroma(cMajChroma, [0, 3, 7]).matched).toBe(false); // Not C minor
    expect(matchChordFromChroma(cMajChroma, [5, 9, 0]).matched).toBe(false); // Not F major

    const g7Spec = makeSyntheticSpectrum([55, 59, 62, 65]); // G3-B3-D4-F4
    const g7Chroma = computeChromaVector(g7Spec, 48000, 4096, true);
    expect(matchChordFromChroma(g7Chroma, [7, 11, 2, 5]).matched).toBe(true);
    expect(matchChordFromChroma(g7Chroma, [0, 4, 7]).matched).toBe(false);
  });

  it('prevents ringing sustained piano strings from re-triggering identical consecutive prompts', () => {
    const debouncer = new OnsetDebouncer({
      noiseGate: 0.02,
      clarityThreshold: 0.9,
      stableFramesRequired: 2,
    });

    // Fresh C4 attack
    expect(debouncer.processFrame(0.08, 60, 0.96, 100).type).toBe('none');
    expect(debouncer.processFrame(0.085, 60, 0.96, 120)).toEqual({
      type: 'noteOn',
      midi: 60,
    });

    // Ringing decay on same pitch should NOT re-trigger
    expect(debouncer.processFrame(0.06, 60, 0.95, 200).type).toBe('none');
    expect(debouncer.processFrame(0.04, 60, 0.94, 300).type).toBe('none');
    expect(debouncer.processFrame(0.03, 60, 0.94, 420).type).toBe('none');

    // Fresh pitch change (E4) triggers immediately after stability
    expect(debouncer.processFrame(0.07, 64, 0.95, 500).type).toBe('none');
    expect(debouncer.processFrame(0.075, 64, 0.95, 520)).toEqual({
      type: 'noteOn',
      midi: 64,
    });
  });
});
