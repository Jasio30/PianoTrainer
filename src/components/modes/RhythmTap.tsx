import { Play, Square } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../../audio/audioEngine';
import { evaluateRhythmTap, type RhythmTapEvaluation } from '../../engine/evaluator';
import { inputBus } from '../../engine/inputBus';
import type { RhythmBeatEvent, RhythmPrompt } from '../../engine/types';
import { useAppStore } from '../../store/useAppStore';
import { VexScore } from '../notation/VexScore';
import type { ModeViewProps } from './modeTypes';

interface GradedTap {
  eventIndex: number;
  hand: RhythmBeatEvent['hand'];
  evalResult: RhythmTapEvaluation;
}

export function RhythmTap({
  prompt,
  settings,
  disabled,
  onResult,
}: ModeViewProps) {
  const updateSettings = useAppStore((s) => s.updateSettings);
  const rhythmPrompt = prompt as RhythmPrompt;

  const [running, setRunning] = useState(false);
  const [countInBeat, setCountInBeat] = useState<number | null>(null);
  const [activeBeat, setActiveBeat] = useState<number>(-1);
  const [lastTapFeedback, setLastTapFeedback] = useState<RhythmTapEvaluation | null>(null);
  const [gradedTaps, setGradedTaps] = useState<Record<number, GradedTap>>({});

  const playableEvents = useMemo(
    () =>
      rhythmPrompt.events.filter(
        (ev) => !ev.isRest && !ev.isTiedContinuation,
      ),
    [rhythmPrompt.events],
  );

  const measureStartMsRef = useRef<number | null>(null);
  const gradedRef = useRef<Record<number, GradedTap>>({});
  const finishedRef = useRef(false);

  const stopRun = useCallback(() => {
    audioEngine.stopMetronome();
    setRunning(false);
    setCountInBeat(null);
    setActiveBeat(-1);
    measureStartMsRef.current = null;
  }, []);

  useEffect(() => {
    stopRun();
    setLastTapFeedback(null);
    setGradedTaps({});
    gradedRef.current = {};
    finishedRef.current = false;
  }, [prompt.id, stopRun]);

  useEffect(() => () => audioEngine.stopMetronome(), []);

  const finishPassage = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    stopRun();

    const totalPlayable = playableEvents.length;
    const hitCount = Object.values(gradedRef.current).filter(
      (g) => g.evalResult.grade !== 'miss',
    ).length;
    const acc = totalPlayable > 0 ? hitCount / totalPlayable : 1;
    const ok = acc >= 0.7;

    onResult({
      correct: ok,
      advanceDelayMs: 900,
      feedbackMessage: ok
        ? `Rhythm locked! ${hitCount}/${totalPlayable} beats on target (${Math.round(acc * 100)}%).`
        : `${hitCount}/${totalPlayable} beats matched — keep counting with the click and retry.`,
    });
  }, [onResult, playableEvents.length, stopRun]);

  const startCountIn = async () => {
    if (disabled) return;
    setGradedTaps({});
    gradedRef.current = {};
    setLastTapFeedback(null);
    finishedRef.current = false;
    measureStartMsRef.current = null;
    setRunning(true);
    setCountInBeat(1);

    const totalPassageBeats = rhythmPrompt.barsCount * rhythmPrompt.beatsPerBar;

    await audioEngine.startMetronome(
      settings.bpm,
      rhythmPrompt.beatsPerBar,
      (beatIdx, nowPerfMs) => {
        if (beatIdx < 4) {
          setCountInBeat(beatIdx + 1);
          setActiveBeat(-1);
          return;
        }
        if (beatIdx === 4) {
          setCountInBeat(null);
          measureStartMsRef.current = nowPerfMs;
        }
        const passageBeat = beatIdx - 4;
        setActiveBeat(passageBeat);

        if (passageBeat >= totalPassageBeats) {
          finishPassage();
        }
      },
    );
  };

  const handleTapInput = useCallback(
    (hand: 'any' | 'lh' | 'rh', timestampMs: number) => {
      if (disabled || finishedRef.current) return;

      // Play subtle percussion feedback
      audioEngine.playMetronomeClick(hand === 'rh');

      const startMs = measureStartMsRef.current;
      if (startMs === null) {
        // If user taps before starting count-in, give instant tactile feedback
        setLastTapFeedback({ grade: 'perfect', deltaMs: 0 });
        return;
      }

      const msPerBeat = 60000 / Math.max(40, Math.min(200, settings.bpm));
      let bestEvent: RhythmBeatEvent | null = null;
      let bestAbsDiff = Infinity;

      for (const ev of playableEvents) {
        if (gradedRef.current[ev.index]) continue;
        if (rhythmPrompt.twoHandMode && hand !== 'any' && ev.hand !== hand) {
          continue;
        }
        const expectedMs = startMs + ev.beatOffset * msPerBeat;
        const absDiff = Math.abs(timestampMs - expectedMs);
        if (absDiff < bestAbsDiff) {
          bestAbsDiff = absDiff;
          bestEvent = ev;
        }
      }

      if (!bestEvent) return;

      const expectedMs = startMs + bestEvent.beatOffset * msPerBeat;
      const evalResult = evaluateRhythmTap(timestampMs, expectedMs, {
        perfectMs: 65,
        goodMs: 175,
      });

      const entry: GradedTap = {
        eventIndex: bestEvent.index,
        hand: bestEvent.hand,
        evalResult,
      };
      gradedRef.current = { ...gradedRef.current, [bestEvent.index]: entry };
      setGradedTaps({ ...gradedRef.current });
      setLastTapFeedback(evalResult);

      if (Object.keys(gradedRef.current).length >= playableEvents.length) {
        window.setTimeout(() => finishPassage(), 300);
      }
    },
    [disabled, finishPassage, playableEvents, rhythmPrompt.twoHandMode, settings.bpm],
  );

  useEffect(() => {
    const unsub = inputBus.subscribe((ev) => {
      if (ev.type === 'tap') {
        handleTapInput(ev.hand, ev.timestampMs);
      } else if (ev.type === 'noteOn' && ev.source === 'midi') {
        const hand = rhythmPrompt.twoHandMode
          ? ev.midi < 60
            ? 'lh'
            : 'rh'
          : 'any';
        handleTapInput(hand, ev.timestampMs);
      }
    });
    return unsub;
  }, [handleTapInput, rhythmPrompt.twoHandMode]);

  const activeStepEventIndex = useMemo(() => {
    if (activeBeat < 0) return -1;
    const found = rhythmPrompt.events.find(
      (e) => e.beatOffset >= activeBeat && e.beatOffset < activeBeat + 1,
    );
    return found ? found.index : -1;
  }, [activeBeat, rhythmPrompt.events]);

  return (
    <div className="space-y-4">
      {/* Header + Inline Mode & Difficulty Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white sm:text-lg">
            {rhythmPrompt.promptTitle}
          </h2>
          <p className="text-xs text-slate-400">{rhythmPrompt.promptSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-[#232933] bg-[#14181F] p-0.5 text-xs">
            <button
              type="button"
              data-testid="rhythm-1hand-btn"
              onClick={() => updateSettings({ rhythmTwoHand: false })}
              className={`rounded-lg px-2.5 py-1 font-semibold ${
                !settings.rhythmTwoHand
                  ? 'bg-rose-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              1-Hand (Space)
            </button>
            <button
              type="button"
              data-testid="rhythm-2hand-btn"
              onClick={() => updateSettings({ rhythmTwoHand: true })}
              className={`rounded-lg px-2.5 py-1 font-semibold ${
                settings.rhythmTwoHand
                  ? 'bg-rose-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              2-Hand (F + J)
            </button>
          </div>

          <select
            value={settings.rhythmDifficulty}
            onChange={(e) =>
              updateSettings({
                rhythmDifficulty: e.target.value as typeof settings.rhythmDifficulty,
              })
            }
            className="rounded-xl border border-[#232933] bg-[#14181F] px-2.5 py-1.5 text-xs font-semibold text-slate-200 outline-none"
          >
            <option value="basic">Basic</option>
            <option value="dotted-ties">Dotted &amp; Ties</option>
            <option value="triplets-syncopation">Triplets &amp; Syncopation</option>
          </select>

          {running ? (
            <button
              type="button"
              onClick={stopRun}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-1.5 text-xs font-bold text-white"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="rhythm-start-btn"
              onClick={() => void startCountIn()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-extrabold text-[#0B0D10] hover:bg-amber-400"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Start Count-In ({settings.bpm} BPM)</span>
            </button>
          )}
        </div>
      </div>

      {/* Count-In & Live Millisecond Accuracy Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#232933] bg-[#14181F] px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          {countInBeat !== null ? (
            <span className="rounded-lg bg-amber-500/20 px-2.5 py-1 font-extrabold text-amber-300">
              Count-In: {countInBeat} / 4
            </span>
          ) : running ? (
            <span className="rounded-lg bg-emerald-500/20 px-2.5 py-1 font-extrabold text-emerald-300">
              Beat {Math.max(1, activeBeat + 1)} / {rhythmPrompt.barsCount * 4}
            </span>
          ) : (
            <span className="text-slate-400">
              Press Start Count-In or tap below to test timing
            </span>
          )}
        </div>

        <div data-testid="rhythm-ms-feedback" className="flex items-center gap-2">
          {lastTapFeedback ? (
            <span
              className={`rounded-lg px-2.5 py-1 font-bold ${
                lastTapFeedback.grade === 'perfect'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : lastTapFeedback.grade === 'miss'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {lastTapFeedback.grade.toUpperCase()} (
              {lastTapFeedback.deltaMs >= 0 ? '+' : ''}
              {lastTapFeedback.deltaMs} ms)
            </span>
          ) : (
            <span className="text-slate-500">Timing delta: — ms</span>
          )}
        </div>
      </div>

      {/* VexFlow Rhythm Staff */}
      <VexScore
        prompt={rhythmPrompt}
        staffTheme={settings.staffTheme}
        notationSystem={settings.notationSystem}
        stepIndex={activeStepEventIndex}
      />

      {/* Per-beat Graded Pills */}
      <div className="flex flex-wrap gap-1.5">
        {playableEvents.map((ev, i) => {
          const g = gradedTaps[ev.index];
          return (
            <span
              key={ev.index}
              className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${
                !g
                  ? 'border-[#232933] bg-[#14181F] text-slate-400'
                  : g.evalResult.grade === 'perfect'
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                    : g.evalResult.grade === 'miss'
                      ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                      : 'border-amber-500/50 bg-amber-500/15 text-amber-300'
              }`}
            >
              {rhythmPrompt.twoHandMode ? `${ev.hand.toUpperCase()} ` : ''}#
              {i + 1}
              {g ? ` (${g.evalResult.deltaMs >= 0 ? '+' : ''}${g.evalResult.deltaMs}ms)` : ''}
            </span>
          );
        })}
      </div>

      {/* Tap Pads (Mouse / Touch / Visual Cue for Space or F+J) */}
      {rhythmPrompt.twoHandMode ? (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            data-testid="rhythm-tap-lh-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              handleTapInput('lh', performance.now());
            }}
            className="flex h-24 flex-col items-center justify-center rounded-2xl border border-rose-500/40 bg-[#14181F] text-white transition active:scale-[0.99] active:bg-rose-500/20"
          >
            <span className="text-lg font-black text-rose-300">LEFT HAND</span>
            <span className="mt-1 text-xs text-slate-400">
              Press <kbd className="rounded bg-[#0B0D10] px-1.5 py-0.5 font-bold">F</kbd> or Tap Here
            </span>
          </button>

          <button
            type="button"
            data-testid="rhythm-tap-rh-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              handleTapInput('rh', performance.now());
            }}
            className="flex h-24 flex-col items-center justify-center rounded-2xl border border-sky-500/40 bg-[#14181F] text-white transition active:scale-[0.99] active:bg-sky-500/20"
          >
            <span className="text-lg font-black text-sky-300">RIGHT HAND</span>
            <span className="mt-1 text-xs text-slate-400">
              Press <kbd className="rounded bg-[#0B0D10] px-1.5 py-0.5 font-bold">J</kbd> or Tap Here
            </span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          data-testid="rhythm-tap-btn"
          onPointerDown={(e) => {
            e.preventDefault();
            handleTapInput('any', performance.now());
          }}
          className="flex h-24 w-full flex-col items-center justify-center rounded-2xl border border-amber-500/40 bg-[#14181F] text-white transition active:scale-[0.99] active:bg-amber-500/20"
        >
          <span className="text-lg font-black text-amber-300">TAP BEAT</span>
          <span className="mt-1 text-xs text-slate-400">
            Press <kbd className="rounded bg-[#0B0D10] px-1.5 py-0.5 font-bold">Space</kbd>, MIDI key, or Click Here
          </span>
        </button>
      )}
    </div>
  );
}
