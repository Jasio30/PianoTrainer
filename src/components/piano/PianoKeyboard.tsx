import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Note } from 'tonal';
import { audioEngine } from '../../audio/audioEngine';
import { OFFSET_TO_QWERTY_LABEL } from '../../audio/qwertyMapper';
import { inputBus } from '../../engine/inputBus';
import {
  FULL_PIANO_END_MIDI,
  FULL_PIANO_START_MIDI,
  SYNTH_VOICE_OPTIONS,
  normalizeSynthVoice,
} from '../../engine/moduleCatalog';
import { formatNoteName } from '../../engine/notationFormat';
import type { NotationSystem, PianoOctaveSpan } from '../../engine/types';
import { useAppStore } from '../../store/useAppStore';

export interface PianoKeyboardProps {
  focusMidis: number[];
  octaveSpan: PianoOctaveSpan;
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

export interface KeyboardRange {
  startMidi: number;
  endMidi: number;
  octaves: number;
  isFullSize: boolean;
}

const BLACK_CHROMAS = new Set([1, 3, 6, 8, 10]);

// Realistic asymmetric piano black-key alignment relative to white key boundaries
const BLACK_KEY_SHIFT_RATIO: Record<number, number> = {
  1: -0.08, // C#
  3: 0.08, // D#
  6: -0.1, // F#
  8: 0, // G#
  10: 0.1, // A#
};

export function computeKeyboardRange(
  focusMidis: number[],
  octaveSpan: PianoOctaveSpan,
): KeyboardRange {
  if (octaveSpan === 'full') {
    return {
      startMidi: FULL_PIANO_START_MIDI,
      endMidi: FULL_PIANO_END_MIDI,
      octaves: 7.25,
      isFullSize: true,
    };
  }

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
  return { startMidi: startC, endMidi: finalEnd, octaves, isFullSize: false };
}

export function buildPianoKeys(
  startMidi: number,
  endMidi: number,
): {
  whiteKeys: number[];
  blackKeys: Array<{ midi: number; leftPercent: number }>;
} {
  const whiteKeys: number[] = [];
  for (let m = startMidi; m <= endMidi; m++) {
    if (!BLACK_CHROMAS.has(((m % 12) + 12) % 12)) {
      whiteKeys.push(m);
    }
  }

  const totalWhites = whiteKeys.length;
  const blackKeys: Array<{ midi: number; leftPercent: number }> = [];
  let whiteIdx = -1;
  for (let m = startMidi; m <= endMidi; m++) {
    const chroma = ((m % 12) + 12) % 12;
    if (!BLACK_CHROMAS.has(chroma)) {
      whiteIdx++;
    } else if (whiteIdx >= 0 && whiteIdx < totalWhites - 1) {
      const shift = BLACK_KEY_SHIFT_RATIO[chroma] ?? 0;
      const leftPercent = ((whiteIdx + 1 + shift) / totalWhites) * 100;
      blackKeys.push({ midi: m, leftPercent });
    }
  }

  return { whiteKeys, blackKeys };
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
  const rawSynthVoice = useAppStore((s) => s.settings.synthVoice);
  const synthVoice = normalizeSynthVoice(rawSynthVoice);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const [toggledMidis, setToggledMidis] = useState<number[]>([]);
  const heldPointersRef = useRef<Map<number, number>>(new Map());
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const releasePointer = useCallback((pointerId: number) => {
    const midi = heldPointersRef.current.get(pointerId);
    if (midi === undefined) return;
    heldPointersRef.current.delete(pointerId);

    const stillHeldByAnother = Array.from(
      heldPointersRef.current.values(),
    ).includes(midi);
    if (!stillHeldByAnother) {
      audioEngine.noteOff(midi);
      inputBus.emit({
        type: 'noteOff',
        midi,
        source: 'mouse',
        timestampMs: performance.now(),
      });
    }
  }, []);

  const releaseAllPointers = useCallback(() => {
    if (heldPointersRef.current.size === 0) return;
    const midis = new Set(heldPointersRef.current.values());
    heldPointersRef.current.clear();
    const now = performance.now();
    for (const midi of midis) {
      audioEngine.noteOff(midi);
      inputBus.emit({
        type: 'noteOff',
        midi,
        source: 'mouse',
        timestampMs: now,
      });
    }
  }, []);

  // Global failsafe so pointerup outside keys, tab switch, or synchronous disabled transitions NEVER stick notes
  useEffect(() => {
    const onPointerUp = (e: PointerEvent) => releasePointer(e.pointerId);
    const onPointerCancel = (e: PointerEvent) => releasePointer(e.pointerId);
    const onBlur = () => releaseAllPointers();
    const onVisibilityChange = () => {
      if (document.hidden) releaseAllPointers();
    };

    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      releaseAllPointers();
    };
  }, [releasePointer, releaseAllPointers]);

  useEffect(() => {
    setToggledMidis([]);
    releaseAllPointers();
  }, [resetToken, chordToggleMode, releaseAllPointers]);

  const { startMidi, endMidi, isFullSize } = useMemo(
    () => computeKeyboardRange(focusMidis, octaveSpan),
    [focusMidis, octaveSpan],
  );

  const qwertyBaseMidi = (qwertyBaseOctave + 1) * 12;

  const { whiteKeys, blackKeys } = useMemo(
    () => buildPianoKeys(startMidi, endMidi),
    [startMidi, endMidi],
  );

  // On narrow/tablet viewports, smoothly center full 88-key keyboard on active prompt range
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !isFullSize) return;
    if (container.scrollWidth <= container.clientWidth) return;

    const validFocus = focusMidis.filter((m) => Number.isFinite(m));
    const targetMidi =
      validFocus.length > 0
        ? Math.round((Math.min(...validFocus) + Math.max(...validFocus)) / 2)
        : 60;
    const clampedTarget = Math.max(startMidi, Math.min(endMidi, targetMidi));
    const ratio = (clampedTarget - startMidi) / Math.max(1, endMidi - startMidi);
    const centerX = ratio * container.scrollWidth;
    const targetScrollLeft = Math.max(
      0,
      Math.min(
        container.scrollWidth - container.clientWidth,
        centerX - container.clientWidth / 2,
      ),
    );
    container.scrollTo({ left: targetScrollLeft, behavior: 'smooth' });
  }, [isFullSize, startMidi, endMidi, resetToken, focusMidis]);

  const submitToggledChord = useCallback((midis: number[]) => {
    if (midis.length === 0) return;
    inputBus.emit({
      type: 'chordSubmit',
      midis: [...midis].sort((a, b) => a - b),
      source: 'mouse',
      timestampMs: performance.now(),
    });
    setToggledMidis([]);
  }, []);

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

  const handlePointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    midi: number,
  ) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();

    if (chordToggleMode) {
      void audioEngine.playNote(midi, 0.45);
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

    if (heldPointersRef.current.has(e.pointerId)) {
      releasePointer(e.pointerId);
    }
    heldPointersRef.current.set(e.pointerId, midi);

    void audioEngine.noteOn(midi, 96);
    inputBus.emit({
      type: 'noteOn',
      midi,
      velocity: 96,
      source: 'mouse',
      timestampMs: performance.now(),
    });
  };

  const activeSet = useMemo(() => new Set(activeNotes), [activeNotes]);
  const promptSet = useMemo(
    () => new Set(highlightedPromptNotes),
    [highlightedPromptNotes],
  );
  const toggledSet = useMemo(() => new Set(toggledMidis), [toggledMidis]);
  const correctSet = useMemo(() => new Set(correctNotes), [correctNotes]);
  const wrongSet = useMemo(() => new Set(wrongNotes), [wrongNotes]);
  const hintSet = useMemo(() => new Set(hintNotes), [hintNotes]);
  const vlSet = useMemo(() => new Set(voiceLeadingNotes), [voiceLeadingNotes]);

  const whiteWidthPct = 100 / Math.max(1, whiteKeys.length);
  const blackWidthPct = whiteWidthPct * 0.62;

  const getDisplayForMidi = useCallback(
    (midi: number, includeOctave = false) => {
      const raw = Note.fromMidi(midi) || 'C4';
      return formatNoteName(raw, notationSystem, { includeOctave });
    },
    [notationSystem],
  );

  const totalKeyCount = whiteKeys.length + blackKeys.length;
  const rangeLabel = isFullSize
    ? 'A0–C8 · 88 keys'
    : `${getDisplayForMidi(startMidi, true)}–${getDisplayForMidi(endMidi, true)} · ${totalKeyCount} keys`;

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

      {/* Piano Frame with Integrated Instrument & Size Rail */}
      <div className="overflow-hidden rounded-2xl border border-[#232933] bg-[#0E1116] shadow-xl">
        {/* Top Control Rail */}
        <div
          data-testid="piano-control-rail"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232933] bg-[#14181F]/90 px-3 py-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Sound
            </span>
            <div
              role="group"
              aria-label="Instrument sound"
              className="flex flex-wrap items-center rounded-xl border border-[#232933] bg-[#0B0D10] p-0.5"
            >
              {SYNTH_VOICE_OPTIONS.map((opt) => {
                const isSelected = synthVoice === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`voice-btn-${opt.id}`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      audioEngine.setSynthVoice(opt.id);
                      updateSettings({ synthVoice: opt.id });
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      isSelected
                        ? 'bg-amber-500 text-[#0B0D10] shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              data-testid="keyboard-range-label"
              className="hidden text-[11px] font-medium text-slate-400 sm:inline"
            >
              {rangeLabel}
            </span>
            <div
              role="group"
              aria-label="Keyboard span"
              className="flex items-center rounded-xl border border-[#232933] bg-[#0B0D10] p-0.5"
            >
              <button
                type="button"
                data-testid="keyboard-span-full"
                aria-pressed={octaveSpan === 'full'}
                onClick={() => updateSettings({ pianoOctaveSpan: 'full' })}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  octaveSpan === 'full'
                    ? 'bg-slate-200 text-[#0B0D10]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                88 Keys
              </button>
              <button
                type="button"
                data-testid="keyboard-span-auto"
                aria-pressed={octaveSpan !== 'full'}
                onClick={() => updateSettings({ pianoOctaveSpan: 'auto' })}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  octaveSpan !== 'full'
                    ? 'bg-slate-200 text-[#0B0D10]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Zoom
              </button>
            </div>
          </div>
        </div>

        {/* Crimson Felt Strip */}
        <div className="h-1 w-full bg-gradient-to-r from-rose-950 via-rose-800 to-rose-950" />

        {/* Keys Container */}
        <div
          ref={scrollContainerRef}
          className="w-full overflow-x-auto bg-[#0B0D10] p-1.5"
        >
          <div
            className="relative h-48 w-full sm:h-52"
            style={{ minWidth: isFullSize ? '1144px' : undefined }}
          >
            {/* White Keys */}
            <div className="flex h-full w-full">
              {whiteKeys.map((midi) => {
                const chroma = ((midi % 12) + 12) % 12;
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
                const isOctaveC = isFullSize && chroma === 0;
                const noteLabel = getDisplayForMidi(
                  midi,
                  isMiddleC || isOctaveC || showKeyNoteLabels,
                );
                const showLabel =
                  showKeyNoteLabels ||
                  isToggled ||
                  ((isMiddleC || isOctaveC) && !isPrompt);

                let bgClass =
                  'bg-gradient-to-b from-zinc-50 to-zinc-200 text-zinc-700 hover:from-white hover:to-zinc-100';
                if (isCorrect) {
                  bgClass =
                    'bg-gradient-to-b from-emerald-300 to-emerald-500 text-emerald-950';
                } else if (isWrong) {
                  bgClass =
                    'bg-gradient-to-b from-rose-300 to-rose-500 text-rose-950';
                } else if (isToggled) {
                  bgClass =
                    'bg-gradient-to-b from-cyan-200 to-cyan-400 text-cyan-950 ring-2 ring-inset ring-cyan-600';
                } else if (isPrompt) {
                  bgClass =
                    'bg-gradient-to-b from-amber-200 to-amber-400 text-amber-950 ring-2 ring-inset ring-amber-500';
                } else if (isActive) {
                  bgClass =
                    'bg-gradient-to-b from-amber-300 to-amber-500 text-amber-950';
                } else if (isVl) {
                  bgClass =
                    'bg-gradient-to-b from-violet-200 to-violet-300 text-violet-950';
                } else if (isHint) {
                  bgClass =
                    'bg-gradient-to-b from-sky-100 to-sky-300 text-sky-950';
                }

                return (
                  <button
                    key={midi}
                    type="button"
                    data-midi={midi}
                    data-testid={`piano-key-${midi}`}
                    aria-label={`Piano key ${getDisplayForMidi(midi, true)}`}
                    aria-disabled={disabled}
                    tabIndex={disabled ? -1 : 0}
                    onPointerDown={(e) => handlePointerDown(e, midi)}
                    onPointerUp={(e) => releasePointer(e.pointerId)}
                    onPointerCancel={(e) => releasePointer(e.pointerId)}
                    onPointerLeave={(e) => {
                      if (heldPointersRef.current.get(e.pointerId) === midi) {
                        releasePointer(e.pointerId);
                      }
                    }}
                    style={{ width: `${whiteWidthPct}%` }}
                    className={`box-border relative flex h-full shrink-0 flex-col items-center justify-end rounded-b-md border-r border-b border-l border-zinc-400/75 pb-1.5 transition-colors active:translate-y-[1px] ${bgClass}`}
                  >
                    {isPrompt && (
                      <span className="mb-auto mt-2 h-2 w-2 rounded-full bg-amber-900 shadow-sm" />
                    )}
                    {(isVl || isHint) && !isActive && !isToggled && !isPrompt && (
                      <span
                        className={`mb-1 h-1.5 w-1.5 rounded-full ${
                          isVl ? 'bg-violet-600' : 'bg-sky-600'
                        }`}
                      />
                    )}
                    {qwertyLabel && (
                      <span
                        className={`mb-1 rounded bg-zinc-900/15 font-bold ${
                          isFullSize
                            ? 'px-0.5 py-0 text-[8px]'
                            : 'px-1.5 py-0.5 text-[10px]'
                        }`}
                      >
                        {qwertyLabel}
                      </span>
                    )}
                    {showLabel && (
                      <span
                        className={`font-bold leading-none ${
                          isFullSize ? 'text-[8px] sm:text-[9px]' : 'text-[10px]'
                        } ${isMiddleC ? 'text-amber-700' : 'opacity-80'}`}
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
                'bg-gradient-to-b from-zinc-700 via-zinc-900 to-zinc-950 text-zinc-300 border-zinc-950 hover:from-zinc-600';
              if (isCorrect) {
                bgClass =
                  'bg-gradient-to-b from-emerald-400 to-emerald-600 text-emerald-950 border-emerald-700';
              } else if (isWrong) {
                bgClass =
                  'bg-gradient-to-b from-rose-400 to-rose-600 text-rose-950 border-rose-700';
              } else if (isToggled) {
                bgClass =
                  'bg-gradient-to-b from-cyan-300 to-cyan-500 text-cyan-950 border-cyan-700';
              } else if (isPrompt) {
                bgClass =
                  'bg-gradient-to-b from-amber-300 to-amber-500 text-amber-950 border-amber-600 ring-1 ring-amber-200';
              } else if (isActive) {
                bgClass =
                  'bg-gradient-to-b from-amber-400 to-amber-600 text-amber-950 border-amber-700';
              } else if (isVl) {
                bgClass =
                  'bg-gradient-to-b from-violet-400 to-violet-600 text-violet-950 border-violet-700';
              } else if (isHint) {
                bgClass =
                  'bg-gradient-to-b from-sky-300 to-sky-500 text-sky-950 border-sky-700';
              }

              return (
                <button
                  key={midi}
                  type="button"
                  data-midi={midi}
                  data-testid={`piano-key-${midi}`}
                  aria-label={`Piano key ${getDisplayForMidi(midi, true)}`}
                  aria-disabled={disabled}
                  tabIndex={disabled ? -1 : 0}
                  onPointerDown={(e) => handlePointerDown(e, midi)}
                  onPointerUp={(e) => releasePointer(e.pointerId)}
                  onPointerCancel={(e) => releasePointer(e.pointerId)}
                  onPointerLeave={(e) => {
                    if (heldPointersRef.current.get(e.pointerId) === midi) {
                      releasePointer(e.pointerId);
                    }
                  }}
                  style={{
                    left: `calc(${leftPercent}% - ${blackWidthPct / 2}%)`,
                    width: `${blackWidthPct}%`,
                  }}
                  className={`absolute top-0 z-10 flex h-[62%] flex-col items-center justify-end rounded-b-md border pb-1.5 shadow-[0_4px_6px_rgba(0,0,0,0.55),inset_0_-2px_2px_rgba(255,255,255,0.12)] transition-colors active:translate-y-[1px] ${bgClass}`}
                >
                  {isPrompt && (
                    <span className="mb-auto mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-950 shadow-sm" />
                  )}
                  {(isVl || isHint) && !isActive && !isToggled && !isPrompt && (
                    <span
                      className={`mb-1 h-1.5 w-1.5 rounded-full ${
                        isVl ? 'bg-violet-100' : 'bg-sky-100'
                      }`}
                    />
                  )}
                  {qwertyLabel && (
                    <span
                      className={`rounded bg-white/15 font-bold ${
                        isFullSize
                          ? 'px-0.5 py-0 text-[7px]'
                          : 'px-1 py-0.5 text-[9px]'
                      }`}
                    >
                      {qwertyLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
