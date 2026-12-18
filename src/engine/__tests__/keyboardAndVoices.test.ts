import { describe, expect, it } from 'vitest';
import {
  buildPianoKeys,
  computeKeyboardRange,
} from '../../components/piano/PianoKeyboard';
import {
  DEFAULT_SETTINGS,
  FULL_PIANO_END_MIDI,
  FULL_PIANO_START_MIDI,
  SYNTH_VOICE_OPTIONS,
  normalizePianoOctaveSpan,
  normalizeSynthVoice,
} from '../moduleCatalog';

describe('Full 88-key piano configuration & voice normalization', () => {
  it('defaults to full 88-key span and grand-piano voice', () => {
    expect(DEFAULT_SETTINGS.pianoOctaveSpan).toBe('full');
    expect(DEFAULT_SETTINGS.synthVoice).toBe('grand-piano');
    expect(SYNTH_VOICE_OPTIONS.map((v) => v.id)).toEqual([
      'grand-piano',
      'synthesizer',
      'organ',
      'electric-piano',
    ]);
  });

  it('normalizes legacy and invalid synthVoice / pianoOctaveSpan values', () => {
    expect(normalizeSynthVoice('studio-piano')).toBe('grand-piano');
    expect(normalizeSynthVoice('unknown')).toBe('grand-piano');
    expect(normalizeSynthVoice('grand-piano')).toBe('grand-piano');
    expect(normalizeSynthVoice('synthesizer')).toBe('synthesizer');
    expect(normalizeSynthVoice('organ')).toBe('organ');
    expect(normalizeSynthVoice('electric-piano')).toBe('electric-piano');

    expect(normalizePianoOctaveSpan('full')).toBe('full');
    expect(normalizePianoOctaveSpan('auto')).toBe('auto');
    expect(normalizePianoOctaveSpan(2)).toBe(2);
    expect(normalizePianoOctaveSpan(3)).toBe(3);
    expect(normalizePianoOctaveSpan(4)).toBe(4);
    expect(normalizePianoOctaveSpan(99)).toBe('full');
  });

  it('computes exact 88-key range (A0..C8: 52 white + 36 black = 88 keys)', () => {
    const range = computeKeyboardRange([60, 64, 67], 'full');
    expect(range.startMidi).toBe(FULL_PIANO_START_MIDI); // 21 (A0)
    expect(range.endMidi).toBe(FULL_PIANO_END_MIDI); // 108 (C8)
    expect(range.isFullSize).toBe(true);

    const { whiteKeys, blackKeys } = buildPianoKeys(range.startMidi, range.endMidi);
    expect(whiteKeys.length).toBe(52);
    expect(blackKeys.length).toBe(36);
    expect(whiteKeys.length + blackKeys.length).toBe(88);
    expect(whiteKeys[0]).toBe(21);
    expect(whiteKeys[whiteKeys.length - 1]).toBe(108);
  });

  it('still supports zoomed auto/2/3/4 octave spans cleanly', () => {
    const zoomed = computeKeyboardRange([60, 64, 67], 'auto');
    expect(zoomed.isFullSize).toBe(false);
    expect(zoomed.startMidi).toBeLessThanOrEqual(60);
    expect(zoomed.endMidi).toBeGreaterThanOrEqual(67);
  });
});
