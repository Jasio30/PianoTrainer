import { useEffect, useRef } from 'react';
import { ChordWindowAccumulator } from '../../engine/chordWindow';
import { evaluateChordPitchClasses, evaluatePitchMatch } from '../../engine/evaluator';
import { inputBus } from '../../engine/inputBus';
import type { MatchStrictness } from '../../engine/types';

export interface UsePlayableMatcherOptions {
  enabled: boolean;
  targetMidis: number[];
  targetPitchClasses?: number[];
  strictness: MatchStrictness;
  windowMs: number;
  resetKey: string;
  onMatch: (playedMidis: number[]) => void;
  onMiss: (detail: { playedMidis: number[]; missingMidis: number[]; extraMidis: number[] }) => void;
}

export function usePlayableMatcher({
  enabled,
  targetMidis,
  targetPitchClasses,
  strictness,
  windowMs,
  resetKey,
  onMatch,
  onMiss,
}: UsePlayableMatcherOptions) {
  const windowRef = useRef<ChordWindowAccumulator>(new ChordWindowAccumulator(windowMs));
  const callbacksRef = useRef({ onMatch, onMiss, targetMidis, targetPitchClasses, strictness, enabled });
  callbacksRef.current = {
    onMatch,
    onMiss,
    targetMidis,
    targetPitchClasses,
    strictness,
    enabled,
  };

  useEffect(() => {
    windowRef.current.setWindowMs(windowMs);
  }, [windowMs]);

  useEffect(() => {
    windowRef.current.setTarget(targetMidis, strictness);
  }, [targetMidis, strictness, resetKey]);

  useEffect(() => {
    if (!enabled) return;

    const unsub = inputBus.subscribe((ev) => {
      const cb = callbacksRef.current;
      if (!cb.enabled) return;

      if (ev.type === 'chordSubmit') {
        windowRef.current.clearAttempt();
        if (ev.pitchClassOnly && ev.pitchClasses && cb.targetPitchClasses) {
          const ok = evaluateChordPitchClasses(ev.pitchClasses, cb.targetPitchClasses);
          if (ok) cb.onMatch(ev.midis);
          else cb.onMiss({ playedMidis: ev.midis, missingMidis: [], extraMidis: [] });
          return;
        }
        const res = evaluatePitchMatch(ev.midis, cb.targetMidis, cb.strictness);
        if (res.correct) cb.onMatch(ev.midis);
        else cb.onMiss({ playedMidis: ev.midis, missingMidis: res.missingMidis, extraMidis: res.extraMidis });
        return;
      }

      if (ev.type === 'noteOn') {
        const res = windowRef.current.noteOn(ev.midi, ev.velocity, ev.timestampMs);
        if (res.status === 'correct') {
          cb.onMatch(res.playedMidis);
        } else if (res.status === 'wrong') {
          cb.onMiss({
            playedMidis: res.playedMidis,
            missingMidis: res.missingMidis,
            extraMidis: res.extraMidis,
          });
        }
      } else if (ev.type === 'noteOff') {
        windowRef.current.noteOff(ev.midi);
      }
    });

    const intervalId = window.setInterval(() => {
      const cb = callbacksRef.current;
      if (!cb.enabled || !windowRef.current.hasPendingAttempt()) return;
      const res = windowRef.current.tick(performance.now());
      if (res.status === 'correct') {
        cb.onMatch(res.playedMidis);
      } else if (res.status === 'wrong') {
        cb.onMiss({
          playedMidis: res.playedMidis,
          missingMidis: res.missingMidis,
          extraMidis: res.extraMidis,
        });
      }
    }, 24);

    return () => {
      unsub();
      window.clearInterval(intervalId);
    };
  }, [enabled]);
}
