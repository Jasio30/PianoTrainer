import { CheckCircle2, Ear, Music2, RotateCcw, Undo2, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { audioEngine } from '../../audio/audioEngine';
import {
  evaluateStrictCollection,
  evaluateStrictNoteSpelling,
} from '../../engine/evaluator';
import { formatChordSymbol, formatNoteName } from '../../engine/notationFormat';
import type { AccidentalGlyph, StaffPlacement } from '../../engine/types';
import { useAppStore } from '../../store/useAppStore';
import {
  type ConstructLayoutMode,
  StaffConstructOverlay,
} from '../notation/StaffConstructOverlay';
import { type FeedbackTone, VexScore, type VexScoreGeometry } from '../notation/VexScore';
import { PianoKeyboard } from '../piano/PianoKeyboard';
import { ChoicePad } from '../session/ChoicePad';
import { usePlayableMatcher } from '../session/usePlayableMatcher';
import { type ModeViewProps, formatLocalizedChoice } from './modeTypes';

const ACCIDENTAL_PALETTE: Array<{
  glyph: AccidentalGlyph;
  label: string;
  symbol: string;
}> = [
  { glyph: '', label: 'None', symbol: '○' },
  { glyph: '#', label: 'Sharp', symbol: '♯' },
  { glyph: 'b', label: 'Flat', symbol: '♭' },
  { glyph: 'n', label: 'Natural', symbol: '♮' },
];

export function EarIdentify({
  prompt,
  settings,
  activeNotes,
  showHint,
  disabled,
  onResult,
}: ModeViewProps) {
  const updateSettings = useAppStore((s) => s.updateSettings);

  const [playingNoteIdx, setPlayingNoteIdx] = useState<number | null>(null);
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [revealState, setRevealState] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [revealErrorNoteIdx, setRevealErrorNoteIdx] = useState<number | null>(null);
  const [detailMsg, setDetailMsg] = useState<string | null>(null);

  // Melody play-back step state
  const [melodyStepIdx, setMelodyStepIdx] = useState(0);
  // Staff dictation construction state
  const [placed, setPlaced] = useState<StaffPlacement[]>([]);
  const [selectedAcc, setSelectedAcc] = useState<AccidentalGlyph>('');
  const [geometry, setGeometry] = useState<VexScoreGeometry | null>(null);

  const isSpotMistake =
    prompt.generatorKind === 'sightReadingPassage' &&
    prompt.subkind === 'spot-mistake';

  const answerMode = isSpotMistake ? 'spot' : settings.dictationAnswerMode;

  useEffect(() => {
    audioEngine.clearScheduledPlayback();
    setPlayingNoteIdx(null);
    setSelectedChoiceId(null);
    setRevealState('idle');
    setRevealErrorNoteIdx(null);
    setDetailMsg(null);
    setMelodyStepIdx(0);
    setPlaced([]);
    setSelectedAcc('');
  }, [prompt.id]);

  useEffect(() => () => audioEngine.clearScheduledPlayback(), []);

  const playAudio = useCallback(
    (slow = false) => {
      const rate = slow ? 0.72 : 1;
      if (isSpotMistake && prompt.mistakeInfo) {
        void audioEngine.playMeasures(
          prompt.mistakeInfo.playedMeasures,
          Math.round(settings.bpm * rate),
          {
            bypassMicMute: true,
            onNoteStep: (idx) => setPlayingNoteIdx(idx),
            onDone: () => setPlayingNoteIdx(null),
          },
        );
        return;
      }

      if (prompt.generatorKind === 'interval') {
        if (prompt.mode === 'melodic') {
          void audioEngine.playMelodicSequence(
            prompt.notes.map((n) => n.midi),
            0.48 / rate,
            true,
          );
        } else {
          void audioEngine.playChord(
            prompt.notes.map((n) => n.midi),
            1.0,
            true,
          );
        }
        return;
      }

      if (prompt.generatorKind === 'chord') {
        void audioEngine.playChord(
          prompt.notes.map((n) => n.midi),
          1.05,
          true,
        );
        return;
      }

      if (prompt.generatorKind === 'sightReadingPassage') {
        void audioEngine.playMelodicSequence(
          prompt.steps.flatMap((s) => s.targetMidis),
          0.46 / rate,
          true,
          (idx) => setPlayingNoteIdx(idx),
        );
      }
    },
    [isSpotMistake, prompt, settings.bpm],
  );

  // Listen to global 'R' replay shortcut
  useEffect(() => {
    const onReplay = () => playAudio(false);
    window.addEventListener('pianotrainer:replay', onReplay);
    return () => window.removeEventListener('pianotrainer:replay', onReplay);
  }, [playAudio]);

  // Spot the Mistake click handler
  const handleNoteClick = (clickedIdx: number) => {
    if (!isSpotMistake || !prompt.mistakeInfo || disabled || revealState === 'correct') {
      return;
    }
    const errIdx = prompt.mistakeInfo.errorNoteIndex;
    const ok = clickedIdx === errIdx;
    setRevealState(ok ? 'correct' : 'wrong');
    if (ok) {
      setRevealErrorNoteIdx(errIdx);
    }
    const info = prompt.mistakeInfo;
    const msg = ok
      ? `Spotted! Beat #${errIdx + 1}: Written ${info.writtenLabel} → Played ${info.playedLabel}`
      : `Note #${clickedIdx + 1} matched the score. Keep listening closely or try Slow (75%).`;
    setDetailMsg(null);
    onResult({
      correct: ok,
      advanceDelayMs: ok ? 1200 : undefined,
      feedbackMessage: msg,
    });
  };

  // Choice mode handling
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
    if (disabled || revealState === 'correct') return;
    setSelectedChoiceId(choiceId);
    const ok = choiceId === correctChoiceId;
    setRevealState(ok ? 'correct' : 'wrong');
    onResult({
      correct: ok,
      feedbackMessage: ok ? 'Correct ear identification!' : 'Listen again and compare.',
    });
  };

  // Play Back mode matcher
  const playableSpec = useMemo(() => {
    if (prompt.generatorKind === 'interval') {
      return {
        midis: prompt.notes.map((n) => n.midi),
        pcs: prompt.notes.map((n) => ((n.midi % 12) + 12) % 12),
        sequential: prompt.mode === 'melodic',
      };
    }
    if (prompt.generatorKind === 'chord') {
      return {
        midis: prompt.notes.map((n) => n.midi),
        pcs: prompt.targetPitchClasses,
        sequential: false,
      };
    }
    if (prompt.generatorKind === 'sightReadingPassage') {
      const seq = prompt.steps.flatMap((s) => s.targetMidis);
      return {
        midis: seq,
        pcs: seq.map((m) => ((m % 12) + 12) % 12),
        sequential: true,
      };
    }
    return { midis: [], pcs: [], sequential: false };
  }, [prompt]);

  const currentPlayStepTarget = useMemo(() => {
    if (!playableSpec.sequential) {
      return { midis: playableSpec.midis, pcs: playableSpec.pcs };
    }
    const target = playableSpec.midis[melodyStepIdx] ?? playableSpec.midis[0];
    return {
      midis: target !== undefined ? [target] : [],
      pcs: target !== undefined ? [((target % 12) + 12) % 12] : [],
    };
  }, [playableSpec, melodyStepIdx]);

  const handlePlayMatch = useCallback(() => {
    if (
      playableSpec.sequential &&
      melodyStepIdx + 1 < playableSpec.midis.length
    ) {
      setMelodyStepIdx((i) => i + 1);
      return;
    }
    setRevealState('correct');
    onResult({
      correct: true,
      midis: playableSpec.midis,
      feedbackMessage: 'Dictation played back accurately!',
    });
  }, [melodyStepIdx, onResult, playableSpec]);

  const handlePlayMiss = useCallback(() => {
    setRevealState('wrong');
    onResult({
      correct: false,
      midis: playableSpec.midis,
      feedbackMessage: 'Pitch mismatch — replay audio and try again.',
    });
  }, [onResult, playableSpec.midis]);

  usePlayableMatcher({
    enabled:
      !isSpotMistake &&
      answerMode === 'play' &&
      !disabled &&
      revealState !== 'correct',
    targetMidis: currentPlayStepTarget.midis,
    targetPitchClasses: currentPlayStepTarget.pcs,
    strictness:
      settings.inputSource === 'mic' && !playableSpec.sequential
        ? 'pitchClass'
        : settings.matchStrictness,
    windowMs: settings.midiWindowMs,
    resetKey: `${prompt.id}-${melodyStepIdx}`,
    onMatch: handlePlayMatch,
    onMiss: handlePlayMiss,
  });

  // Staff Construct Dictation evaluation
  const constructLayout: ConstructLayoutMode =
    prompt.generatorKind === 'chord'
      ? 'chord'
      : prompt.generatorKind === 'interval'
        ? 'interval'
        : 'scale';

  const expectedNotesForStaff = useMemo(() => {
    if (prompt.generatorKind === 'interval') return [prompt.targetNote.spelled];
    if (prompt.generatorKind === 'chord') return prompt.notes.map((n) => n.spelled);
    if (prompt.generatorKind === 'sightReadingPassage') {
      return prompt.steps.flatMap((s) => s.targetSpelled);
    }
    return [];
  }, [prompt]);

  const handleCheckDictationStaff = () => {
    if (disabled || revealState === 'correct') return;
    if (prompt.generatorKind === 'interval') {
      if (placed.length !== 1) return;
      const ok = evaluateStrictNoteSpelling(
        placed[0].spelled,
        prompt.targetNote.spelled,
      );
      setRevealState(ok ? 'correct' : 'wrong');
      onResult({
        correct: ok,
        feedbackMessage: ok
          ? `Exact dictation: ${prompt.targetNote.spelled}!`
          : `Expected ${prompt.targetNote.spelled}.`,
      });
      return;
    }

    const res = evaluateStrictCollection(
      placed.map((p) => p.spelled),
      expectedNotesForStaff,
      prompt.generatorKind === 'sightReadingPassage',
    );
    setRevealState(res.correct ? 'correct' : 'wrong');
    onResult({
      correct: res.correct,
      feedbackMessage: res.correct
        ? 'Staff dictation verified!'
        : `Placed ${placed.length}/${expectedNotesForStaff.length} notes — check pitches.`,
    });
  };

  const feedbackTone: FeedbackTone =
    revealState === 'correct'
      ? 'correct'
      : revealState === 'wrong'
        ? 'wrong'
        : 'neutral';

  const tonicMidi =
    prompt.generatorKind === 'sightReadingPassage'
      ? prompt.tonicReferenceMidi
      : prompt.focusMidis[0];

  const hintText = useMemo(() => {
    if (!showHint) return null;
    if (isSpotMistake && prompt.mistakeInfo) {
      return `Hint: Listen closely to bar ${prompt.mistakeInfo.errorMeasureIndex + 1}`;
    }
    if (prompt.generatorKind === 'interval') {
      return `Hint: Starts on ${formatNoteName(prompt.anchorNote.spelled, settings.notationSystem, { includeOctave: true })}`;
    }
    if (prompt.generatorKind === 'chord') {
      return `Hint: ${formatChordSymbol(prompt.symbol, settings.notationSystem)}`;
    }
    if (prompt.generatorKind === 'sightReadingPassage') {
      return `Hint: First note is ${formatNoteName(prompt.steps[0]?.targetSpelled[0] ?? 'C4', settings.notationSystem, { includeOctave: true })}`;
    }
    return null;
  }, [isSpotMistake, prompt, settings.notationSystem, showHint]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white sm:text-lg">
            {prompt.promptTitle}
          </h2>
          <p className="text-xs text-slate-400">{prompt.promptSubtitle}</p>
        </div>

        {/* Dictation Type & Answer Mode selectors */}
        {!isSpotMistake && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={settings.dictationKind}
              onChange={(e) =>
                updateSettings({
                  dictationKind: e.target.value as typeof settings.dictationKind,
                })
              }
              className="rounded-xl border border-[#232933] bg-[#14181F] px-2.5 py-1.5 text-xs font-semibold text-slate-200 outline-none"
            >
              <option value="mixed">Mixed Dictation</option>
              <option value="interval">Intervals</option>
              <option value="chord">Chords</option>
              <option value="melody">3–5 Note Melody</option>
            </select>

            <div className="flex rounded-xl border border-[#232933] bg-[#14181F] p-0.5 text-xs">
              {(
                [
                  { id: 'choice', label: 'Identify' },
                  { id: 'play', label: 'Play Back' },
                  { id: 'staff', label: 'Notate' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`dictation-mode-${m.id}`}
                  onClick={() => updateSettings({ dictationAnswerMode: m.id })}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    settings.dictationAnswerMode === m.id
                      ? 'bg-cyan-500 text-[#0B0D10]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Audio Playback Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#232933] bg-[#14181F] p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="ear-play-btn"
            onClick={() => playAudio(false)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-extrabold text-[#0B0D10] hover:bg-cyan-400"
          >
            <Volume2 className="h-4 w-4" />
            <span>Play Audio (R)</span>
          </button>
          <button
            type="button"
            data-testid="ear-slow-btn"
            onClick={() => playAudio(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#232933] bg-[#0B0D10] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-500/60"
          >
            <Ear className="h-3.5 w-3.5 text-cyan-400" />
            <span>Slow (75%)</span>
          </button>
          {tonicMidi !== undefined && (
            <button
              type="button"
              onClick={() => void audioEngine.playNote(tonicMidi, 0.7, true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#232933] bg-[#0B0D10] px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500"
            >
              <Music2 className="h-3.5 w-3.5 text-amber-400" />
              <span>Reference Pitch</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          {hintText && (
            <span className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 font-semibold text-violet-300">
              {hintText}
            </span>
          )}
          {answerMode === 'play' && playableSpec.sequential && (
            <span className="rounded-lg border border-[#232933] bg-[#0B0D10] px-2.5 py-1 font-semibold text-cyan-300">
              Note {melodyStepIdx + 1} / {playableSpec.midis.length}
            </span>
          )}
        </div>
      </div>

      {/* Staff / Score Area */}
      {isSpotMistake ? (
        <VexScore
          prompt={prompt}
          staffTheme={settings.staffTheme}
          notationSystem={settings.notationSystem}
          feedbackTone={feedbackTone}
          highlightedNoteIndex={playingNoteIdx}
          revealErrorNoteIndex={revealErrorNoteIdx}
          onNoteClick={handleNoteClick}
        />
      ) : answerMode === 'staff' ? (
        <div className="space-y-3">
          <div className="relative">
            <VexScore
              prompt={prompt}
              staffTheme={settings.staffTheme}
              notationSystem={settings.notationSystem}
              feedbackTone={feedbackTone}
              hideTargetNotes={revealState !== 'correct'}
              placedNotes={placed}
              onGeometryReady={setGeometry}
            />
            {geometry && (
              <StaffConstructOverlay
                geometry={geometry}
                clef={prompt.singleClef}
                layoutMode={constructLayout}
                expectedCount={expectedNotesForStaff.length}
                selectedAccidental={selectedAcc}
                placedNotes={placed}
                staffTheme={settings.staffTheme}
                lockedFirstNoteSpelled={
                  prompt.generatorKind === 'interval'
                    ? prompt.anchorNote.spelled
                    : undefined
                }
                onAddOrToggleNote={(p) => {
                  if (constructLayout === 'interval') {
                    setPlaced([p]);
                  } else if (constructLayout === 'chord') {
                    setPlaced((prev) =>
                      prev.length >= expectedNotesForStaff.length
                        ? [...prev.slice(1), p]
                        : [...prev, p],
                    );
                  } else {
                    setPlaced((prev) =>
                      prev.length >= expectedNotesForStaff.length
                        ? [...prev.slice(0, -1), p]
                        : [...prev, p],
                    );
                  }
                }}
                onRemoveAtIndex={(idx) =>
                  setPlaced((prev) => prev.filter((_, i) => i !== idx))
                }
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#232933] bg-[#14181F] p-3 text-xs">
            <div className="flex items-center gap-1.5">
              {ACCIDENTAL_PALETTE.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setSelectedAcc(item.glyph)}
                  className={`h-8 min-w-[34px] rounded-lg border px-2 font-bold ${
                    selectedAcc === item.glyph
                      ? 'border-cyan-500 bg-cyan-500/20 text-cyan-300'
                      : 'border-[#232933] bg-[#0B0D10] text-slate-300'
                  }`}
                >
                  {item.symbol}
                </button>
              ))}
              <span className="ml-2 text-slate-400">
                Placed {placed.length}/{expectedNotesForStaff.length}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPlaced((p) => p.slice(0, -1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[#232933] bg-[#0B0D10] px-2.5 py-1.5 text-slate-300"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo
              </button>
              <button
                type="button"
                onClick={() => setPlaced([])}
                className="inline-flex items-center gap-1 rounded-xl border border-[#232933] bg-[#0B0D10] px-2.5 py-1.5 text-slate-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear
              </button>
              <button
                type="button"
                onClick={handleCheckDictationStaff}
                className="inline-flex items-center gap-1 rounded-xl bg-cyan-500 px-3.5 py-1.5 font-bold text-[#0B0D10]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Check
              </button>
            </div>
          </div>
        </div>
      ) : (
        <VexScore
          prompt={prompt}
          staffTheme={settings.staffTheme}
          notationSystem={settings.notationSystem}
          feedbackTone={feedbackTone}
          hideTargetNotes={revealState !== 'correct'}
        />
      )}

      {detailMsg && (
        <div
          data-testid="ear-detail-msg"
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            revealState === 'correct'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
          }`}
        >
          {detailMsg}
        </div>
      )}

      {/* Choice Pad or Play Back Piano */}
      {!isSpotMistake && answerMode === 'choice' && (
        <ChoicePad
          choices={localizedChoices}
          selectedId={selectedChoiceId}
          correctId={correctChoiceId}
          revealState={revealState}
          disabled={disabled || revealState === 'correct'}
          onSelect={handleSelectChoice}
        />
      )}

      {!isSpotMistake && answerMode === 'play' && (
        <PianoKeyboard
          focusMidis={prompt.focusMidis}
          octaveSpan={settings.pianoOctaveSpan}
          activeNotes={activeNotes}
          correctNotes={revealState === 'correct' ? playableSpec.midis : []}
          chordToggleMode={settings.inputSource === 'mouse' && !playableSpec.sequential}
          expectedChordCount={Math.max(2, playableSpec.midis.length)}
          autoSubmitOnCount={settings.mouseAutoSubmitChord}
          showQwertyLabels={settings.showQwertyLabels}
          qwertyBaseOctave={settings.qwertyBaseOctave}
          showKeyNoteLabels={settings.showKeyNoteLabels}
          notationSystem={settings.notationSystem}
          disabled={disabled || revealState === 'correct'}
          resetToken={`${prompt.id}-${melodyStepIdx}`}
        />
      )}
    </div>
  );
}
