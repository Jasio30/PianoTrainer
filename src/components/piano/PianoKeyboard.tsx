import { useCallback, useEffect, useMemo, useState } from 'react';
import { Note } from 'tonal';
import { audioEngine } from '../../audio/audioEngine';
import { OFFSET_TO_QWERTY_LABEL } from '../../audio/qwertyMapper';
import { inputBus } from '../../engine/inputBus';
import { formatNoteName } from '../../engine/notationFormat';
import type { NotationSystem } from '../../engine/types';

export interface PianoKeyboardProps {
  focusMidis: number[];
  octaveSpan: 'auto' | 2 | 3 | 4;
  activeNotes: number[];
  /** Highlighted keys shown as the prompt in KeyboardIdentify */
  highlightedPromptNotes?: number[];
  correctNotes?: number[];
  wrongNotes?: number[];
  hintNotes?: number[];
  voiceLeadingNotes?: number[];
  /** Automatically enabled during chord / harmonic-interval drills in Mouse mode */
  chordToggleMode?: boolean;
  expectedChordCount?: number;
  autoSubmitOnCount?: boolean;
  showQwertyLabels: boolean;
  qwertyBaseOctave: number;
  showKeyNoteLabels?: boolean;
  notationSystem: NotationSystem;
  disabled?: boolean;
  resetToken?: string;
}

const BLACK_CHROMAS = new Set([1, 3, 6, 8, 10]);

function computeKeyboardRange(
  focusMidis: number[],
  octaveSpan: 'auto' | 2 | 3 | 4,
): { startMidi: number; endMidi: number; octaves: number } {
  const valid = focusMidis.filter((m) => Number.isFinite(m));
  const minTarget = valid.length > 0 ? Math.min(...valid) : 60;
  const maxTarget = valid.length > 0 ? Math.max(...valid) : 72;

  let octaves: 2 | 3 | 4;
  if (octaveSpan !== 'auto') {
    octaves = octaveSpan;
  } else {
    const spanSemis = maxTarget - minTarget;
    if (spanSemis > 26) octaves = 4;
    else if (spanSemis > 14 || (minTarget < 60 && maxTarget >= 60)) octaves = 3;
    else octaves = 2;
  }

  const totalSemis = octaves * 12;
  const midTarget = (minTarget + maxTarget) / 2;
  let startC = Math.floor((midTarget - totalSemis / 2) / 12) * 12;
  startC = Math.max(36, Math.min(72, startC));

  while (minTarget < startC && startC > 36) {
    startC -= 12;
  }
  while (maxTarget > startC + totalSemis && startC + totalSemis < 96) {
    if (minTarget >= startC + 12) {
      startC += 12;
    } else if (octaves < 4) {
      octaves = (octaves + 1) as 2 | 3 | 4;
      break;
    } else {
      break;
    }
  }

  const finalEnd = Math.min(96, startC + octaves * 12);
  return { startMidi: startC, endMidi: finalEnd, octaves };
}

const EMPTY_MIDIS: number[] = [];

export function PianoKeyboard({
  focusMidis,
  octaveSpan,
  activeNotes,
  highlightedPromptNotes = EMPTY_MIDIS,
  correctNotes = EMPTY_MIDIS,
  wrongNotes = EMPTY_MIDIS,
  hintNotes = EMPTY_MIDIS,
  voiceLeadingNotes = EMPTY_MIDIS,
  chordToggleMode = false,
  expectedChordCount = 3,
  autoSubmitOnCount = true,
  showQwertyLabels,
  qwertyBaseOctave,
  showKeyNoteLabels = false,
  notationSystem,
  disabled = false,
  resetToken = '',
}: PianoKeyboardProps) {
  const [toggledMidis, setToggledMidis] = useState<number[]>([]);

  useEffect(() => {
    setToggledMidis([]);
  }, [resetToken, chordToggleMode]);

  const { startMidi, endMidi } = useMemo(
    () => computeKeyboardRange(focusMidis, octaveSpan),
    [focusMidis, octaveSpan],
  );

  const qwertyBaseMidi = (qwertyBaseOctave + 1) * 12;

  const whiteKeys = useMemo(() => {
    const keys: number[] = [];
    for (let m = startMidi; m <= endMidi; m++) {
      if (!BLACK_CHROMAS.has(((m % 12) + 12) % 12)) {
        keys.push(m);
      }
    }
    return keys;
  }, [startMidi, endMidi]);

  const blackKeys = useMemo(() => {
    const totalWhites = whiteKeys.length;
    const keys: Array<{ midi: number; leftPercent: number }> = [];
    let whiteIdx = -1;
    for (let m = startMidi; m <= endMidi; m++) {
      const chroma = ((m % 12) + 12) % 12;
      if (!BLACK_CHROMAS.has(chroma)) {
        whiteIdx++;
      } else if (whiteIdx >= 0 && whiteIdx < totalWhites - 1) {
        const leftPercent = ((whiteIdx + 1) / totalWhites) * 100;
        keys.push({ midi: m, leftPercent });
      }
    }
    return keys;
  }, [startMidi, endMidi, whiteKeys.length]);

  const submitToggledChord = useCallback(
    (midis: number[]) => {
      if (midis.length === 0) return;
      inputBus.emit({
        type: 'chordSubmit',
        midis: [...midis].sort((a, b) => a - b),
        source: 'mouse',
        timestampMs: performance.now(),
      });
      setToggledMidis([]);
    },
    [],
  );

  // Allow Enter or Space to submit toggled chord when in Mouse Chord-Toggle mode
  useEffect(() => {
    if (!chordToggleMode || disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)
      ) {
        return;
      }
      if ((e.key === 'Enter' || e.code === 'Space') && toggledMidis.length > 0) {
        e.preventDefault();
        submitToggledChord(toggledMidis);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chordToggleMode, disabled, toggledMidis, submitToggledChord]);

  const handlePointerDown = (midi: number) => {
    if (disabled) return;

    if (chordToggleMode) {
      void audioEngine.playNote(midi, 0.4);
      setToggledMidis((prev) => {
        const exists = prev.includes(midi);
        const next = exists ? prev.filter((m) => m !== midi) : [...prev, midi];
        if (
          !exists &&
          autoSubmitOnCount &&
          expectedChordCount >= 2 &&
          next.length >= expectedChordCount
        ) {
          queueMicrotask(() => submitToggledChord(next));
          return [];
        }
        return next;
      });
      return;
    }

    void audioEngine.noteOn(midi, 96);
    inputBus.emit({
      type: 'noteOn',
      midi,
      velocity: 96,
      source: 'mouse',
      timestampMs: performance.now(),
    });
  };

  const handlePointerUp = (midi: number) => {
    if (disabled || chordToggleMode) return;
    audioEngine.noteOff(midi);
    inputBus.emit({
      type: 'noteOff',
      midi,
      source: 'mouse',
      timestampMs: performance.now(),
    });
  };

  const activeSet = useMemo(() => new Set(activeNotes), [activeNotes]);
  const promptSet = useMemo(() => new Set(highlightedPromptNotes), [highlightedPromptNotes]);
  const toggledSet = useMemo(() => new Set(toggledMidis), [toggledMidis]);
  const correctSet = useMemo(() => new Set(correctNotes), [correctNotes]);
  const wrongSet = useMemo(() => new Set(wrongNotes), [wrongNotes]);
  const hintSet = useMemo(() => new Set(hintNotes), [hintNotes]);
  const vlSet = useMemo(() => new Set(voiceLeadingNotes), [voiceLeadingNotes]);

  const whiteWidthPct = 100 / Math.max(1, whiteKeys.length);
  const blackWidthPct = whiteWidthPct * 0.62;

  const getDisplayForMidi = (midi: number, includeOctave = false) => {
    const raw = Note.fromMidi(midi) || 'C4';
    return formatNoteName(raw, notationSystem, { includeOctave });
  };

  return (
    <div className="w-full select-none" data-testid="piano-keyboard">
      {/* Chord-Toggle Status Bar */}
      {chordToggleMode && (
        <div
          data-testid="mouse-chord-toggle-bar"
          className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-cyan-500/20 px-2 py-0.5 font-semibold text-cyan-300">
              Chord-Toggle Mode
            </span>
            <span className="text-slate-300">
              Click {expectedChordCount} keys to assemble chord
              {autoSubmitOnCount ? ' (auto-submits)' : ' then press Space/Enter'}:
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {toggledMidis.length === 0 ? (
                <span className="italic text-slate-400">none selected</span>
              ) : (
                [...toggledMidis]
                  .sort((a, b) => a - b)
                  .map((m) => (
                    <span
                      key={m}
                      className="rounded bg-amber-500/20 px-1.5 py-0.5 font-bold text-amber-300"
                    >
                      {getDisplayForMidi(m, true)}
                    </span>
                  ))
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setToggledMidis([])}
              disabled={toggledMidis.length === 0}
              className="rounded-lg border border-slate-700 bg-[#14181F] px-2.5 py-1 font-medium text-slate-300 transition hover:border-slate-500 disabled:opacity-40"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => submitToggledChord(toggledMidis)}
              disabled={toggledMidis.length === 0}
              className="rounded-lg bg-amber-500 px-3 py-1 font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-40"
            >
              Submit ({toggledMidis.length})
            </button>
          </div>
        </div>
      )}

      {/* Keys Container */}
      <div className="relative h-44 w-full overflow-hidden rounded-2xl border border-[#232933] bg-[#0B0D10] p-1.5 shadow-xl sm:h-48">
        <div className="relative h-full w-full">
          {/* White Keys */}
          <div className="flex h-full w-full">
            {whiteKeys.map((midi) => {
              const isCorrect = correctSet.has(midi);
              const isWrong = wrongSet.has(midi);
              const isActive = activeSet.has(midi);
              const isToggled = toggledSet.has(midi);
              const isPrompt = promptSet.has(midi);
              const isHint = hintSet.has(midi);
              const isVl = vlSet.has(midi);
              const qwertyLabel = showQwertyLabels
                ? OFFSET_TO_QWERTY_LABEL[midi - qwertyBaseMidi]
                : undefined;
              const isMiddleC = midi === 60;
              const noteLabel = getDisplayForMidi(midi, isMiddleC);

              let bgClass =
                'bg-gradient-to-b from-zinc-50 to-zinc-200 text-zinc-700 hover:from-white hover:to-zinc-100';
              if (isCorrect) {
                bgClass = 'bg-gradient-to-b from-emerald-300 to-emerald-500 text-emerald-950';
              } else if (isWrong) {
                bgClass = 'bg-gradient-to-b from-rose-300 to-rose-500 text-rose-950';
              } else if (isToggled) {
                bgClass = 'bg-gradient-to-b from-cyan-200 to-cyan-400 text-cyan-950 ring-2 ring-inset ring-cyan-600';
              } else if (isPrompt) {
                bgClass = 'bg-gradient-to-b from-amber-200 to-amber-400 text-amber-950';
              } else if (isActive) {
                bgClass = 'bg-gradient-to-b from-amber-300 to-amber-500 text-amber-950';
              } else if (isVl) {
                bgClass = 'bg-gradient-to-b from-violet-200 to-violet-300 text-violet-950';
              } else if (isHint) {
                bgClass = 'bg-gradient-to-b from-sky-100 to-sky-300 text-sky-950';
              }

              return (
                <button
                  key={midi}
                  type="button"
                  data-midi={midi}
                  data-testid={`piano-key-${midi}`}
                  aria-label={`Piano key ${getDisplayForMidi(midi, true)}`}
                  disabled={disabled}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handlePointerDown(midi);
                  }}
                  onPointerUp={() => handlePointerUp(midi)}
                  onPointerLeave={() => {
                    if (activeSet.has(midi)) handlePointerUp(midi);
                  }}
                  style={{ width: `${whiteWidthPct}%` }}
                  className={`relative mx-[1px] flex h-full flex-col items-center justify-end rounded-b-lg border border-zinc-400/70 pb-2 transition-colors active:translate-y-[1px] ${bgClass}`}
                >
                  {(isVl || isHint) && !isActive && !isToggled && (
                    <span
                      className={`mb-1 h-2 w-2 rounded-full ${
                        isVl ? 'bg-violet-600' : 'bg-sky-600'
                      }`}
                    />
                  )}
                  {qwertyLabel && (
                    <span className="mb-1 rounded bg-zinc-900/15 px-1.5 py-0.5 text-[10px] font-bold">
                      {qwertyLabel}
                    </span>
                  )}
                  {(showKeyNoteLabels || isMiddleC || isPrompt || isToggled) && (
                    <span
                      className={`text-[10px] font-bold ${
                        isMiddleC ? 'text-amber-700' : 'opacity-80'
                      }`}
                    >
                      {noteLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Black Keys */}
          {blackKeys.map(({ midi, leftPercent }) => {
            const isCorrect = correctSet.has(midi);
            const isWrong = wrongSet.has(midi);
            const isActive = activeSet.has(midi);
            const isToggled = toggledSet.has(midi);
            const isPrompt = promptSet.has(midi);
            const isHint = hintSet.has(midi);
            const isVl = vlSet.has(midi);
            const qwertyLabel = showQwertyLabels
              ? OFFSET_TO_QWERTY_LABEL[midi - qwertyBaseMidi]
              : undefined;

            let bgClass =
              'bg-gradient-to-b from-zinc-800 to-zinc-950 text-zinc-300 border-zinc-950 hover:from-zinc-700';
            if (isCorrect) {
              bgClass = 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-emerald-950 border-emerald-700';
            } else if (isWrong) {
              bgClass = 'bg-gradient-to-b from-rose-400 to-rose-600 text-rose-950 border-rose-700';
            } else if (isToggled) {
              bgClass = 'bg-gradient-to-b from-cyan-300 to-cyan-500 text-cyan-950 border-cyan-700';
            } else if (isPrompt) {
              bgClass = 'bg-gradient-to-b from-amber-300 to-amber-500 text-amber-950 border-amber-700';
            } else if (isActive) {
              bgClass = 'bg-gradient-to-b from-amber-400 to-amber-600 text-amber-950 border-amber-700';
            } else if (isVl) {
              bgClass = 'bg-gradient-to-b from-violet-400 to-violet-600 text-violet-950 border-violet-700';
            } else if (isHint) {
              bgClass = 'bg-gradient-to-b from-sky-300 to-sky-500 text-sky-950 border-sky-700';
            }

            return (
              <button
                key={midi}
                type="button"
                data-midi={midi}
                data-testid={`piano-key-${midi}`}
                aria-label={`Piano key ${getDisplayForMidi(midi, true)}`}
                disabled={disabled}
                onPointerDown={(e) => {
                  e.preventDefault();
                  handlePointerDown(midi);
                }}
                onPointerUp={() => handlePointerUp(midi)}
                onPointerLeave={() => {
                  if (activeSet.has(midi)) handlePointerUp(midi);
                }}
                style={{
                  left: `calc(${leftPercent}% - ${blackWidthPct / 2}%)`,
                  width: `${blackWidthPct}%`,
                }}
                className={`absolute top-0 z-10 flex h-[60%] flex-col items-center justify-end rounded-b-lg border pb-2 shadow-lg transition-colors active:translate-y-[1px] ${bgClass}`}
              >
                {(isVl || isHint) && !isActive && !isToggled && (
                  <span
                    className={`mb-1 h-1.5 w-1.5 rounded-full ${
                      isVl ? 'bg-violet-100' : 'bg-sky-100'
                    }`}
                  />
                )}
                {qwertyLabel && (
                  <span className="rounded bg-white/15 px-1 py-0.5 text-[9px] font-bold">
                    {qwertyLabel}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
