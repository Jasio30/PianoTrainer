import { useEffect, useRef } from 'react';
import { inputBus } from '../engine/inputBus';
import { FULL_PIANO_END_MIDI, FULL_PIANO_START_MIDI } from '../engine/moduleCatalog';
import { audioEngine } from './audioEngine';

export const QWERTY_CODE_OFFSETS: Record<string, number> = {
  // Lower octave (C..B + C)
  KeyZ: 0,
  KeyS: 1,
  KeyX: 2,
  KeyD: 3,
  KeyC: 4,
  KeyV: 5,
  KeyG: 6,
  KeyB: 7,
  KeyH: 8,
  KeyN: 9,
  KeyJ: 10,
  KeyM: 11,
  Comma: 12,
  // Upper octave (C..E)
  KeyQ: 12,
  Digit2: 13,
  KeyW: 14,
  Digit3: 15,
  KeyE: 16,
  KeyR: 17,
  Digit5: 18,
  KeyT: 19,
  Digit6: 20,
  KeyY: 21,
  Digit7: 22,
  KeyU: 23,
  KeyI: 24,
  Digit9: 25,
  KeyO: 26,
  Digit0: 27,
  KeyP: 28,
};

export const QWERTY_KEY_OFFSETS: Record<string, number> = {
  // Lower octave (C..B + C)
  z: 0,
  s: 1,
  x: 2,
  d: 3,
  c: 4,
  v: 5,
  g: 6,
  b: 7,
  h: 8,
  n: 9,
  j: 10,
  m: 11,
  ',': 12,
  // Upper octave (C..E)
  q: 12,
  '2': 13,
  w: 14,
  '3': 15,
  e: 16,
  r: 17,
  '5': 18,
  t: 19,
  '6': 20,
  y: 21,
  '7': 22,
  u: 23,
  i: 24,
  '9': 25,
  o: 26,
  '0': 27,
  p: 28,
};

export const OFFSET_TO_QWERTY_LABEL: Record<number, string> = {
  0: 'Z',
  1: 'S',
  2: 'X',
  3: 'D',
  4: 'C',
  5: 'V',
  6: 'G',
  7: 'B',
  8: 'H',
  9: 'N',
  10: 'J',
  11: 'M',
  12: 'Q',
  13: '2',
  14: 'W',
  15: '3',
  16: 'E',
  17: 'R',
  18: '5',
  19: 'T',
  20: '6',
  21: 'Y',
  22: '7',
  23: 'U',
  24: 'I',
  25: '9',
  26: 'O',
  27: '0',
  28: 'P',
};

export interface UseQwertyInputOptions {
  enabled: boolean;
  rhythmMode: boolean;
  twoHandRhythm: boolean;
  baseOctave: number;
  onBaseOctaveChange: (nextOctave: number) => void;
  onActiveNotesChange?: (midis: number[]) => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'SELECT' ||
    tag === 'TEXTAREA' ||
    target.isContentEditable
  );
}

export function useQwertyInput({
  enabled,
  rhythmMode,
  twoHandRhythm,
  baseOctave,
  onBaseOctaveChange,
  onActiveNotesChange,
}: UseQwertyInputOptions) {
  const heldKeysRef = useRef<Map<string, number>>(new Map());
  const optionsRef = useRef({
    enabled,
    rhythmMode,
    twoHandRhythm,
    baseOctave,
    onBaseOctaveChange,
    onActiveNotesChange,
  });
  optionsRef.current = {
    enabled,
    rhythmMode,
    twoHandRhythm,
    baseOctave,
    onBaseOctaveChange,
    onActiveNotesChange,
  };

  useEffect(() => {
    const syncHeld = () => {
      optionsRef.current.onActiveNotesChange?.(
        Array.from(new Set(heldKeysRef.current.values())),
      );
    };

    const releaseAllHeld = () => {
      if (heldKeysRef.current.size === 0) return;
      const now = performance.now();
      for (const midi of heldKeysRef.current.values()) {
        audioEngine.noteOff(midi);
        inputBus.emit({
          type: 'noteOff',
          midi,
          source: 'qwerty',
          timestampMs: now,
        });
      }
      heldKeysRef.current.clear();
      syncHeld();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const opts = optionsRef.current;
      if (!opts.enabled || e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (isEditableTarget(e.target)) return;

      // Rhythm Tapper keys
      if (opts.rhythmMode) {
        if (e.code === 'Space') {
          e.preventDefault();
          inputBus.emit({
            type: 'tap',
            hand: 'any',
            source: 'qwerty',
            timestampMs: performance.now(),
          });
          return;
        }
        if (opts.twoHandRhythm && (e.code === 'KeyF' || e.code === 'KeyJ')) {
          e.preventDefault();
          inputBus.emit({
            type: 'tap',
            hand: e.code === 'KeyF' ? 'lh' : 'rh',
            source: 'qwerty',
            timestampMs: performance.now(),
          });
          return;
        }
      }

      // Octave shift shortcuts
      if (e.key === '-' || e.key === '_' || e.key === 'ArrowLeft') {
        e.preventDefault();
        opts.onBaseOctaveChange(Math.max(1, opts.baseOctave - 1));
        return;
      }
      if (e.key === '=' || e.key === '+' || e.key === 'ArrowRight') {
        e.preventDefault();
        opts.onBaseOctaveChange(Math.min(6, opts.baseOctave + 1));
        return;
      }

      const lowerKey = e.key.toLowerCase();
      const offset = QWERTY_CODE_OFFSETS[e.code] ?? QWERTY_KEY_OFFSETS[lowerKey];
      if (offset === undefined) return;

      const trackId = e.code || lowerKey;
      e.preventDefault();
      if (heldKeysRef.current.has(trackId)) return;

      const baseMidi = (opts.baseOctave + 1) * 12; // C3 = 48, C4 = 60
      const midi = baseMidi + offset;
      if (midi < FULL_PIANO_START_MIDI || midi > FULL_PIANO_END_MIDI) return;

      heldKeysRef.current.set(trackId, midi);
      syncHeld();

      void audioEngine.noteOn(midi, 96);
      inputBus.emit({
        type: 'noteOn',
        midi,
        velocity: 96,
        source: 'qwerty',
        timestampMs: performance.now(),
      });
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const lowerKey = e.key.toLowerCase();
      const trackId = e.code || lowerKey;
      let midi = heldKeysRef.current.get(trackId);
      let matchedKey = trackId;
      if (midi === undefined && lowerKey !== trackId) {
        midi = heldKeysRef.current.get(lowerKey);
        matchedKey = lowerKey;
      }
      if (midi === undefined) return;

      heldKeysRef.current.delete(matchedKey);
      syncHeld();
      audioEngine.noteOff(midi);
      inputBus.emit({
        type: 'noteOff',
        midi,
        source: 'qwerty',
        timestampMs: performance.now(),
      });
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        releaseAllHeld();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', releaseAllHeld);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', releaseAllHeld);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      releaseAllHeld();
    };
  }, []);

  useEffect(() => {
    if (!enabled && heldKeysRef.current.size > 0) {
      const now = performance.now();
      for (const midi of heldKeysRef.current.values()) {
        audioEngine.noteOff(midi);
        inputBus.emit({
          type: 'noteOff',
          midi,
          source: 'qwerty',
          timestampMs: now,
        });
      }
      heldKeysRef.current.clear();
      optionsRef.current.onActiveNotesChange?.([]);
    }
  }, [enabled]);
}
