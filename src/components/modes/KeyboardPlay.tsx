import { EyeOff, Play, Sparkles, Square, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../../audio/audioEngine';
import { evaluateRhythmTap } from '../../engine/evaluator';
import { formatChordSymbol, formatNoteName } from '../../engine/notationFormat';
import { INVERSION_LABELS } from '../../engine/voiceLeading';
import { useAppStore } from '../../store/useAppStore';
import { type FeedbackTone, VexScore } from '../notation/VexScore';
import { PianoKeyboard } from '../piano/PianoKeyboard';
import { ChoicePad } from '../session/ChoicePad';
import { RomanNumeralPad } from '../session/RomanNumeralPad';
import { usePlayableMatcher } from '../session/usePlayableMatcher';
import { type ModeViewProps, formatLocalizedChoice } from './modeTypes';

interface PlayableStep {
  barIndex: number;
  progressionStepIndex: number;
  midis: number[];
  pcs: number[];
  isChord: boolean;
  voiceLeadingMidis: number[];
  voiceLeadingDelta: number | null;
}

export function KeyboardPlay({
  prompt,
  settings,
  activeNotes,
  showHint,
  disabled,
  onResult,
}: ModeViewProps) {
  const updateSettings = useAppStore((s) => s.updateSettings);

  const [stepIndex, setStepIndex] = useState(0);
  const [feedbackTone, setFeedbackTone] = useState<FeedbackTone>('neutral');
  const [correctFlashMidis, setCorrectFlashMidis] = useState<number[]>([]);
  const [wrongFlashMidis, setWrongFlashMidis] = useState<number[]>([]);
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [blurredUpToMeasure, setBlurredUpToMeasure] = useState(-1);
  const [tempoRunning, setTempoRunning] = useState(false);
  const [tempoBeat, setTempoBeat] = useState<number>(-1);
  const [tempoDeltaMsg, setTempoDeltaMsg] = useState<string | null>(null);
  const tempoStartMsRef = useRef<number | null>(null);

  useEffect(() => {
    audioEngine.stopMetronome();
    setStepIndex(0);
    setFeedbackTone('neutral');
    setCorrectFlashMidis([]);
    setWrongFlashMidis([]);
    setSelectedChoiceId(null);
    setBlurredUpToMeasure(-1);
    setTempoRunning(false);
    setTempoBeat(-1);
    setTempoDeltaMsg(null);
    tempoStartMsRef.current = null;
  }, [prompt.id]);

  useEffect(() => () => audioEngine.stopMetronome(), []);

  // Flatten steps cleanly (including multi-note Lead Sheet melodies)
  const playableSteps = useMemo<PlayableStep[]>(() => {
    if (prompt.generatorKind === 'note') {
      return [
        {
          barIndex: 0,
          progressionStepIndex: 0,
          midis: [prompt.targetMidi],
          pcs: [((prompt.targetMidi % 12) + 12) % 12],
          isChord: false,
          voiceLeadingMidis: [],
          voiceLeadingDelta: null,
        },
      ];
    }

    if (prompt.generatorKind === 'accidentalPassage') {
      return [
        {
          barIndex: 0,
          progressionStepIndex: 0,
          midis: [prompt.targetMidi],
          pcs: [((prompt.targetMidi % 12) + 12) % 12],
          isChord: false,
          voiceLeadingMidis: [],
          voiceLeadingDelta: null,
        },
      ];
    }

    if (prompt.generatorKind === 'diatonicHarmony') {
      return [
        {
          barIndex: 0,
          progressionStepIndex: 0,
          midis: prompt.notes.map((n) => n.midi),
          pcs: prompt.targetPitchClasses,
          isChord: true,
          voiceLeadingMidis: [],
          voiceLeadingDelta: null,
        },
      ];
    }

    if (prompt.generatorKind === 'progression') {
      const handMode = prompt.leadSheetHandMode ?? 'lh';
      if (prompt.subkind === 'lead-sheet' && (handMode === 'rh' || handMode === 'both')) {
        const list: PlayableStep[] = [];
        prompt.steps.forEach((step, sIdx) => {
          step.melodyNotes.forEach((mel, mIdx) => {
            if (handMode === 'rh') {
              list.push({
                barIndex: step.barIndex,
                progressionStepIndex: sIdx,
                midis: [mel.midi],
                pcs: [((mel.midi % 12) + 12) % 12],
                isChord: false,
                voiceLeadingMidis: [],
                voiceLeadingDelta: null,
              });
            } else {
              // On beat 1 of bar: chord + melody; subsequent beats: melody
              const midis =
                mIdx === 0 ? [...step.closestInversionMidis, mel.midi] : [mel.midi];
              const pcs = Array.from(
                new Set(midis.map((m) => ((m % 12) + 12) % 12)),
              );
              list.push({
                barIndex: step.barIndex,
                progressionStepIndex: sIdx,
                midis,
                pcs,
                isChord: midis.length >= 2,
                voiceLeadingMidis: mIdx === 0 ? step.closestInversionMidis : [],
                voiceLeadingDelta:
                  mIdx === 0 && sIdx > 0 ? step.voiceLeadingDistance : null,
              });
            }
          });
        });
        return list;
      }

      return prompt.steps.map((step, sIdx) => ({
        barIndex: step.barIndex,
        progressionStepIndex: sIdx,
        midis: step.closestInversionMidis,
        pcs: step.targetPitchClasses,
        isChord: true,
        voiceLeadingMidis: step.closestInversionMidis,
        voiceLeadingDelta: sIdx > 0 ? step.voiceLeadingDistance : null,
      }));
    }

    if (prompt.generatorKind === 'sightReadingPassage') {
      return prompt.steps.map((step) => ({
        barIndex: step.measureIndex,
        progressionStepIndex: step.stepIndex,
        midis: step.targetMidis,
        pcs: step.targetMidis.map((m) => ((m % 12) + 12) % 12),
        isChord: step.targetMidis.length >= 2,
        voiceLeadingMidis: [],
        voiceLeadingDelta: null,
      }));
    }

    return [
      {
        barIndex: 0,
        progressionStepIndex: 0,
        midis: prompt.focusMidis,
        pcs: prompt.focusMidis.map((m) => ((m % 12) + 12) % 12),
        isChord: prompt.focusMidis.length >= 2,
        voiceLeadingMidis: [],
        voiceLeadingDelta: null,
      },
    ];
  }, [prompt]);

  const activeStep = playableSteps[stepIndex] ?? playableSteps[0];

  const handleMatch = useCallback(
    (playedMidis: number[]) => {
      setWrongFlashMidis([]);
      setCorrectFlashMidis(
        playedMidis.length > 0 ? playedMidis : activeStep.midis,
      );

      if (
        settings.pacingMode === 'tempo' &&
        tempoStartMsRef.current !== null &&
        prompt.generatorKind === 'sightReadingPassage'
      ) {
        const srStep = prompt.steps[stepIndex];
        if (srStep) {
          const expectedMs =
            tempoStartMsRef.current +
            srStep.globalBeat * (60000 / Math.max(40, settings.bpm));
          const ev = evaluateRhythmTap(performance.now(), expectedMs, {
            perfectMs: 75,
            goodMs: 185,
          });
          setTempoDeltaMsg(
            `${ev.grade.toUpperCase()} (${ev.deltaMs >= 0 ? '+' : ''}${ev.deltaMs}ms)`,
          );
        }
      }

      if (prompt.generatorKind === 'sightReadingPassage') {
        const srStep = prompt.steps[stepIndex];
        if (
          settings.disappearingBar &&
          srStep &&
          srStep.beatInMeasure <= 0.5
        ) {
          setBlurredUpToMeasure((prev) => Math.max(prev, srStep.measureIndex));
        }
      }

      if (stepIndex + 1 < playableSteps.length) {
        setFeedbackTone('correct');
        setStepIndex((i) => i + 1);
        window.setTimeout(() => {
          setFeedbackTone('neutral');
          setCorrectFlashMidis([]);
        }, 180);
        return;
      }

      audioEngine.stopMetronome();
      setTempoRunning(false);
      setFeedbackTone('correct');
      onResult({
        correct: true,
        highlightCorrectMidis: activeStep.midis,
        midis: activeStep.midis,
        feedbackMessage:
          prompt.generatorKind === 'accidentalPassage'
            ? prompt.ruleSummary
            : 'Completed!',
        advanceDelayMs:
          prompt.generatorKind === 'accidentalPassage' ? 1150 : 520,
      });
    },
    [
      activeStep.midis,
      onResult,
      playableSteps.length,
      prompt,
      settings.bpm,
      settings.disappearingBar,
      settings.pacingMode,
      stepIndex,
    ],
  );

  const handleMiss = useCallback(
    (detail: { playedMidis: number[] }) => {
      setFeedbackTone('wrong');
      setWrongFlashMidis(detail.playedMidis);
      onResult({
        correct: false,
        highlightWrongMidis: detail.playedMidis,
        midis: activeStep.midis,
        feedbackMessage: 'Check note / voicing and try again.',
      });
    },
    [activeStep.midis, onResult],
  );

  const effectiveStrictness =
    (activeStep.isChord &&
      (prompt.generatorKind === 'progression' ||
        prompt.generatorKind === 'diatonicHarmony')) ||
    (settings.inputSource === 'mic' && activeStep.isChord)
      ? 'pitchClass'
      : settings.matchStrictness;

  usePlayableMatcher({
    enabled: !disabled && feedbackTone !== 'correct',
    targetMidis: activeStep.midis,
    targetPitchClasses: activeStep.pcs,
    strictness: effectiveStrictness,
    windowMs: settings.midiWindowMs,
    resetKey: `${prompt.id}-${stepIndex}`,
    onMatch: handleMatch,
    onMiss: handleMiss,
  });

  const rawChoices =
    'choices' in prompt && Array.isArray(prompt.choices) ? prompt.choices : [];
  const localizedChoices = useMemo(
    () =>
      rawChoices.map((c) => formatLocalizedChoice(c, settings.notationSystem)),
    [rawChoices, settings.notationSystem],
  );
  const correctChoiceId =
    'correctChoiceId' in prompt ? prompt.correctChoiceId : '';

  const handleSelectChoice = (choiceId: string) => {
    if (disabled) return;
    setSelectedChoiceId(choiceId);
    const ok = choiceId === correctChoiceId;
    setFeedbackTone(ok ? 'correct' : 'wrong');
    onResult({
      correct: ok,
      midis: activeStep.midis,
      feedbackMessage:
        ok && prompt.generatorKind === 'accidentalPassage'
          ? prompt.ruleSummary
          : ok
            ? 'Correct!'
            : 'Incorrect — try again.',
      advanceDelayMs:
        ok && prompt.generatorKind === 'accidentalPassage' ? 1150 : 550,
    });
  };

  const handleHearTarget = useCallback(() => {
    if (activeStep.midis.length > 1) {
      void audioEngine.playChord(activeStep.midis);
    } else if (activeStep.midis.length === 1) {
      void audioEngine.playNote(activeStep.midis[0]);
    }
  }, [activeStep.midis]);

  useEffect(() => {
    const onReplay = () => handleHearTarget();
    window.addEventListener('pianotrainer:replay', onReplay);
    return () => window.removeEventListener('pianotrainer:replay', onReplay);
  }, [handleHearTarget]);

  const mouseChordToggle =
    settings.inputSource === 'mouse' && activeStep.isChord;
  const isNameOnlyReverse =
    prompt.generatorKind === 'note' && prompt.displayFormat === 'name';

  const scoreStepIndex =
    prompt.generatorKind === 'progression'
      ? activeStep.progressionStepIndex
      : stepIndex;

  return (
    <div className="space-y-4">
      {/* Prompt Header + Inline Harmony / Flow Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white sm:text-lg">
            {prompt.promptTitle}
          </h2>
          <p className="text-xs text-slate-400">{prompt.promptSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {playableSteps.length > 1 && (
            <span className="rounded-lg border border-[#232933] bg-[#14181F] px-2.5 py-1 text-xs font-semibold text-slate-300">
              Step {stepIndex + 1} / {playableSteps.length}
            </span>
          )}

          {/* Voice-Leading Toggle on Harmony Melody-Chord & Lead Sheet */}
          {(prompt.moduleId === 'harmony-melody-chord' ||
            prompt.moduleId === 'harmony-lead-sheet') && (
            <button
              type="button"
              data-testid="toggle-voice-leading-btn"
              onClick={() =>
                updateSettings({ voiceLeadingHint: !settings.voiceLeadingHint })
              }
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                settings.voiceLeadingHint
                  ? 'border-violet-500/60 bg-violet-500/20 text-violet-200'
                  : 'border-[#232933] bg-[#14181F] text-slate-400'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Voice-Leading Hint</span>
            </button>
          )}

          {/* Lead Sheet Hand Separation Pills */}
          {prompt.moduleId === 'harmony-lead-sheet' && (
            <div className="flex rounded-xl border border-[#232933] bg-[#14181F] p-0.5 text-xs">
              {(
                [
                  { id: 'rh', label: 'RH' },
                  { id: 'lh', label: 'LH' },
                  { id: 'both', label: 'Both' },
                ] as const
              ).map((hm) => (
                <button
                  key={hm.id}
                  type="button"
                  data-testid={`leadsheet-hand-${hm.id}`}
                  onClick={() => updateSettings({ leadSheetHandMode: hm.id })}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    settings.leadSheetHandMode === hm.id
                      ? 'bg-violet-500 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {hm.label}
                </button>
              ))}
            </div>
          )}

          {/* Sight-Reading Flow & Disappearing Bar Inline Controls */}
          {prompt.moduleId === 'sight-reading-flow' && (
            <>
              <div className="flex rounded-xl border border-[#232933] bg-[#14181F] p-0.5 text-xs">
                {(['rh', 'lh', 'both'] as const).map((fh) => (
                  <button
                    key={fh}
                    type="button"
                    onClick={() => updateSettings({ flowHands: fh })}
                    className={`rounded-lg px-2 py-1 font-semibold uppercase ${
                      settings.flowHands === fh
                        ? 'bg-rose-500 text-white'
                        : 'text-slate-400'
                    }`}
                  >
                    {fh}
                  </button>
                ))}
              </div>
              <div className="flex rounded-xl border border-[#232933] bg-[#14181F] p-0.5 text-xs">
                {([4, 8] as const).map((bars) => (
                  <button
                    key={bars}
                    type="button"
                    onClick={() => updateSettings({ flowBars: bars })}
                    className={`rounded-lg px-2 py-1 font-semibold ${
                      settings.flowBars === bars
                        ? 'bg-rose-500 text-white'
                        : 'text-slate-400'
                    }`}
                  >
                    {bars}B
                  </button>
                ))}
              </div>
              <button
                type="button"
                data-testid="toggle-disappearing-bar-btn"
                onClick={() =>
                  updateSettings({ disappearingBar: !settings.disappearingBar })
                }
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                  settings.disappearingBar
                    ? 'border-rose-500/60 bg-rose-500/20 text-rose-200'
                    : 'border-[#232933] bg-[#14181F] text-slate-400'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>Disappearing Bar</span>
              </button>
            </>
          )}

          {/* Tempo Mode Metronome Start/Stop */}
          {settings.pacingMode === 'tempo' && playableSteps.length > 1 && (
            <button
              type="button"
              onClick={() => {
                if (tempoRunning) {
                  audioEngine.stopMetronome();
                  setTempoRunning(false);
                  setTempoBeat(-1);
                } else {
                  setTempoRunning(true);
                  setTempoDeltaMsg('Count-in...');
                  void audioEngine.startMetronome(settings.bpm, 4, (b, nowPerf) => {
                    if (b < 4) {
                      setTempoDeltaMsg(`Count-in ${b + 1}/4`);
                      return;
                    }
                    if (b === 4) {
                      tempoStartMsRef.current = nowPerf;
                      setTempoDeltaMsg('Go!');
                    }
                    setTempoBeat(b - 4);
                  });
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
                tempoRunning
                  ? 'bg-rose-500 text-white'
                  : 'bg-emerald-500 text-[#0B0D10]'
              }`}
            >
              {tempoRunning ? (
                <>
                  <Square className="h-3 w-3 fill-current" />
                  <span>
                    Stop ({tempoBeat >= 0 ? `Beat ${tempoBeat + 1}` : 'Count'})
                  </span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-current" />
                  <span>Tempo Flow</span>
                </>
              )}
            </button>
          )}
          {tempoDeltaMsg && (
            <span className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-xs font-bold text-emerald-300">
              {tempoDeltaMsg}
            </span>
          )}

          {settings.voiceLeadingHint &&
            activeStep.voiceLeadingDelta !== null && (
              <span
                data-testid="voice-leading-delta-badge"
                className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs font-semibold text-violet-300"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Δ {activeStep.voiceLeadingDelta} semitones</span>
              </span>
            )}

          <button
            type="button"
            onClick={handleHearTarget}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#232933] bg-[#14181F] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500/60"
          >
            <Volume2 className="h-3.5 w-3.5 text-amber-400" />
            <span>Hear Target</span>
          </button>
        </div>
      </div>

      {/* Progression / Lead Sheet Step Progress Cards */}
      {prompt.generatorKind === 'progression' && (
        <div
          data-testid="progression-step-strip"
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {prompt.steps.map((st, idx) => {
            const isCurrent = idx === activeStep.progressionStepIndex;
            const isDone = idx < activeStep.progressionStepIndex;
            const hideRoman =
              prompt.subkind === 'cadence' && !isDone && !showHint && idx >= prompt.steps.length - 1;

            return (
              <div
                key={`prog-step-${st.stepIndex}`}
                className={`rounded-xl border px-3 py-2 text-xs transition ${
                  isCurrent
                    ? 'border-amber-500 bg-amber-500/15 text-white'
                    : isDone
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                      : 'border-[#232933] bg-[#14181F] text-slate-400'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-black text-sm">
                    {hideRoman ? '?' : st.romanNumeral}
                  </span>
                  <span className="rounded bg-[#0B0D10] px-1.5 py-0.5 text-[10px] font-semibold">
                    {st.harmonicFunction}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-200">
                    {hideRoman
                      ? 'Play or ID'
                      : formatChordSymbol(st.chordSymbol, settings.notationSystem)}
                  </span>
                  {settings.voiceLeadingHint && !hideRoman && (
                    <span className="text-violet-300">
                      {INVERSION_LABELS[st.closestInversionIndex].replace(' Position', '')}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Top Stage */}
      {isNameOnlyReverse ? (
        <div
          data-testid="reverse-note-name-card"
          className="flex min-h-[160px] flex-col items-center justify-center rounded-2xl border border-[#232933] bg-[#14181F] p-6 text-center"
        >
          <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">
            Play Exact Pitch
          </span>
          <div className="mt-2 text-5xl font-black tracking-tight text-white">
            {formatNoteName(prompt.targetSpelled, settings.notationSystem, {
              includeOctave: true,
            })}
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Find and press this key on the keyboard below
          </p>
        </div>
      ) : (
        <VexScore
          prompt={prompt}
          staffTheme={settings.staffTheme}
          notationSystem={settings.notationSystem}
          stepIndex={scoreStepIndex}
          feedbackTone={feedbackTone}
          landmarkHelper={settings.landmarkHelper}
          showHint={showHint}
          disappearingBar={settings.disappearingBar}
          blurredUpToMeasure={blurredUpToMeasure}
        />
      )}

      {/* Diatonic Key Builder Roman Numeral Reference / Pad */}
      {prompt.generatorKind === 'diatonicHarmony' && (
        <RomanNumeralPad
          keySignature={prompt.keySignature}
          useHarmonicMinor={prompt.mode === 'harmonic-minor'}
          notationSystem={settings.notationSystem}
          activeRoman={prompt.romanNumeral}
          correctRoman={feedbackTone === 'correct' ? prompt.romanNumeral : null}
          showChordSymbols={showHint || feedbackTone === 'correct'}
          disabled={true}
          onSelectRoman={() => {}}
        />
      )}

      {/* Optional Choices (for Accidental Carry-Over or Cadence ID) */}
      {localizedChoices.length > 0 && (
        <ChoicePad
          choices={localizedChoices}
          selectedId={selectedChoiceId}
          correctId={correctChoiceId}
          revealState={
            feedbackTone === 'correct'
              ? 'correct'
              : feedbackTone === 'wrong'
                ? 'wrong'
                : 'idle'
          }
          disabled={disabled}
          onSelect={handleSelectChoice}
        />
      )}

      {/* Bottom Stage: Interactive Piano Keyboard */}
      <PianoKeyboard
        focusMidis={
          activeStep.midis.length > 0 ? activeStep.midis : prompt.focusMidis
        }
        octaveSpan={settings.pianoOctaveSpan}
        activeNotes={activeNotes}
        correctNotes={correctFlashMidis}
        wrongNotes={wrongFlashMidis}
        hintNotes={showHint ? activeStep.midis : []}
        voiceLeadingNotes={
          settings.voiceLeadingHint ? activeStep.voiceLeadingMidis : []
        }
        chordToggleMode={mouseChordToggle}
        expectedChordCount={Math.max(2, activeStep.midis.length)}
        autoSubmitOnCount={settings.mouseAutoSubmitChord}
        showQwertyLabels={settings.showQwertyLabels}
        qwertyBaseOctave={settings.qwertyBaseOctave}
        showKeyNoteLabels={settings.showKeyNoteLabels}
        notationSystem={settings.notationSystem}
        disabled={disabled}
        resetToken={`${prompt.id}-${stepIndex}`}
      />
    </div>
  );
}
