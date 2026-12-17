import { Compass, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { audioEngine } from '../../audio/audioEngine';
import { MODULE_MAP } from '../../engine/moduleCatalog';
import { formatChordSymbol, formatNoteName } from '../../engine/notationFormat';
import { CircleOfFifths } from '../notation/CircleOfFifths';
import { type FeedbackTone, VexScore } from '../notation/VexScore';
import { PianoKeyboard } from '../piano/PianoKeyboard';
import { ChoicePad } from '../session/ChoicePad';
import { RomanNumeralPad } from '../session/RomanNumeralPad';
import { usePlayableMatcher } from '../session/usePlayableMatcher';
import { type ModeViewProps, formatLocalizedChoice } from './modeTypes';

export function StaffIdentify({
  prompt,
  settings,
  activeNotes,
  showHint,
  disabled,
  onResult,
}: ModeViewProps) {
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [revealState, setRevealState] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [showCircleHint, setShowCircleHint] = useState(false);

  useEffect(() => {
    setSelectedChoiceId(null);
    setRevealState('idle');
    setShowCircleHint(false);
  }, [prompt.id]);

  const moduleDef = MODULE_MAP[prompt.moduleId];
  const supportsPlay = Boolean(moduleDef?.supportsPianoPlay);

  const playableTargets = useMemo(() => {
    if (prompt.generatorKind === 'note') {
      return { midis: [prompt.targetMidi], pcs: [prompt.targetMidi % 12] };
    }
    if (prompt.generatorKind === 'interval') {
      return {
        midis: prompt.notes.map((n) => n.midi),
        pcs: prompt.notes.map((n) => ((n.midi % 12) + 12) % 12),
      };
    }
    if (prompt.generatorKind === 'chord') {
      return {
        midis: prompt.notes.map((n) => n.midi),
        pcs: prompt.targetPitchClasses,
      };
    }
    if (prompt.generatorKind === 'brokenChord') {
      return {
        midis: prompt.focusMidis,
        pcs: prompt.targetPitchClasses,
      };
    }
    return { midis: [] as number[], pcs: [] as number[] };
  }, [prompt]);

  const isMultiNoteChord =
    playableTargets.midis.length >= 2 &&
    !(prompt.generatorKind === 'interval' && prompt.mode === 'melodic');

  const handlePlayMatch = useCallback(
    (playedMidis: number[]) => {
      setRevealState('correct');
      onResult({
        correct: true,
        highlightCorrectMidis:
          playedMidis.length > 0 ? playedMidis : playableTargets.midis,
        midis: playableTargets.midis,
        feedbackMessage: 'Correct!',
      });
    },
    [onResult, playableTargets.midis],
  );

  const handlePlayMiss = useCallback(
    (detail: { playedMidis: number[] }) => {
      setRevealState('wrong');
      onResult({
        correct: false,
        highlightWrongMidis: detail.playedMidis,
        midis: playableTargets.midis,
        feedbackMessage: 'Not quite — check the staff and try again.',
      });
    },
    [onResult, playableTargets.midis],
  );

  usePlayableMatcher({
    enabled: supportsPlay && !disabled && revealState !== 'correct',
    targetMidis: playableTargets.midis,
    targetPitchClasses: playableTargets.pcs,
    strictness:
      settings.inputSource === 'mic' && isMultiNoteChord
        ? 'pitchClass'
        : settings.matchStrictness,
    windowMs: settings.midiWindowMs,
    resetKey: prompt.id,
    onMatch: handlePlayMatch,
    onMiss: handlePlayMiss,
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

  const handleSelectChoice = useCallback(
    (choiceId: string) => {
      if (disabled || revealState === 'correct') return;
      setSelectedChoiceId(choiceId);
      const ok = choiceId === correctChoiceId;
      setRevealState(ok ? 'correct' : 'wrong');
      onResult({
        correct: ok,
        highlightCorrectMidis: ok ? playableTargets.midis : undefined,
        midis: playableTargets.midis,
        feedbackMessage: ok ? 'Correct!' : 'Incorrect — try again.',
      });
    },
    [correctChoiceId, disabled, onResult, playableTargets.midis, revealState],
  );

  // Keyboard shortcuts 1..4 for multiple choice
  useEffect(() => {
    if (localizedChoices.length === 0 || disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)
      ) {
        return;
      }
      const num = Number(e.key);
      if (num >= 1 && num <= localizedChoices.length) {
        e.preventDefault();
        handleSelectChoice(localizedChoices[num - 1].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [localizedChoices, disabled, handleSelectChoice]);

  const handleHearPrompt = useCallback(() => {
    if (prompt.generatorKind === 'note') {
      void audioEngine.playNote(prompt.targetMidi, 0.7);
    } else if (prompt.generatorKind === 'interval') {
      if (prompt.mode === 'melodic') {
        void audioEngine.playMelodicSequence(prompt.notes.map((n) => n.midi));
      } else {
        void audioEngine.playChord(prompt.notes.map((n) => n.midi));
      }
    } else if (prompt.generatorKind === 'scale') {
      void audioEngine.playMelodicSequence(
        prompt.notes.map((n) => n.midi),
        0.26,
      );
    } else if (prompt.generatorKind === 'chord') {
      void audioEngine.playChord(prompt.notes.map((n) => n.midi));
    } else if (prompt.generatorKind === 'brokenChord') {
      void audioEngine.playMelodicSequence(
        prompt.figureNotes.map((n) => n.midi),
        0.22,
      );
    }
  }, [prompt]);

  useEffect(() => {
    const onReplay = () => handleHearPrompt();
    window.addEventListener('pianotrainer:replay', onReplay);
    return () => window.removeEventListener('pianotrainer:replay', onReplay);
  }, [handleHearPrompt]);

  const hintText = useMemo(() => {
    if (!showHint) return null;
    if (prompt.generatorKind === 'note') {
      return `Hint: ${formatNoteName(prompt.targetSpelled, settings.notationSystem, { includeOctave: true })}`;
    }
    if (prompt.generatorKind === 'chord') {
      return `Hint: ${formatChordSymbol(prompt.symbol, settings.notationSystem)} (${prompt.inversionLabel})`;
    }
    if (prompt.generatorKind === 'interval') {
      return `Hint: ${prompt.shortName} (${prompt.semitones} semitones)`;
    }
    if (prompt.generatorKind === 'keySignature') {
      return `Hint: ${prompt.accidentalsCount} ${prompt.accidentalType === 'none' ? 'accidentals' : `${prompt.accidentalType}s`} (Relative: ${prompt.relativeKey})`;
    }
    if (prompt.generatorKind === 'scale') {
      return `Hint: ${prompt.scaleLabel}`;
    }
    if (prompt.generatorKind === 'brokenChord') {
      return `Hint: ${formatChordSymbol(prompt.symbol, settings.notationSystem)}`;
    }
    return null;
  }, [prompt, settings.notationSystem, showHint]);

  const feedbackTone: FeedbackTone =
    revealState === 'correct'
      ? 'correct'
      : revealState === 'wrong'
        ? 'wrong'
        : 'neutral';

  const mouseChordToggle =
    supportsPlay && settings.inputSource === 'mouse' && isMultiNoteChord;

  return (
    <div className="space-y-4">
      {/* Prompt Header + Helper Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white sm:text-lg">
            {prompt.promptTitle}
          </h2>
          <p className="text-xs text-slate-400">{prompt.promptSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hintText && (
            <span className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs font-semibold text-violet-300">
              {hintText}
            </span>
          )}
          {prompt.generatorKind === 'keySignature' && (
            <button
              type="button"
              onClick={() => setShowCircleHint((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                showCircleHint
                  ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                  : 'border-[#232933] bg-[#14181F] text-slate-300 hover:border-slate-500'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Circle of Fifths</span>
            </button>
          )}
          {prompt.generatorKind !== 'keySignature' &&
            prompt.generatorKind !== 'rhythm' &&
            prompt.generatorKind !== 'marking' && (
              <button
                type="button"
                onClick={handleHearPrompt}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#232933] bg-[#14181F] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-500/60"
              >
                <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                <span>Hear</span>
              </button>
            )}
        </div>
      </div>

      {/* Top Notation Stage */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <VexScore
            prompt={prompt}
            staffTheme={settings.staffTheme}
            notationSystem={settings.notationSystem}
            feedbackTone={feedbackTone}
            landmarkHelper={settings.landmarkHelper}
            showHint={showHint}
          />
        </div>

        {prompt.generatorKind === 'keySignature' && showCircleHint && (
          <div className="shrink-0 rounded-2xl border border-[#232933] bg-[#14181F] p-3">
            <CircleOfFifths
              includeMinor={settings.includeMinorKeys}
              maxAccidentals={settings.maxKeyAccidentals}
              notationSystem={settings.notationSystem}
              highlightedKey={revealState === 'correct' ? prompt.targetKeySig : null}
              onSelectKey={(k) => handleSelectChoice(k)}
            />
          </div>
        )}
      </div>

      {/* Bottom Stage: Choice Buttons / Roman Numeral Pad + Optional Playable Piano */}
      {prompt.generatorKind === 'diatonicHarmony' ? (
        <RomanNumeralPad
          keySignature={prompt.keySignature}
          useHarmonicMinor={prompt.mode === 'harmonic-minor'}
          notationSystem={settings.notationSystem}
          correctRoman={revealState === 'correct' ? prompt.romanNumeral : null}
          wrongRoman={revealState === 'wrong' ? selectedChoiceId : null}
          showChordSymbols={showHint || revealState === 'correct'}
          disabled={disabled || revealState === 'correct'}
          onSelectRoman={(roman) => {
            if (disabled || revealState === 'correct') return;
            setSelectedChoiceId(roman);
            const ok = roman === prompt.romanNumeral;
            setRevealState(ok ? 'correct' : 'wrong');
            onResult({
              correct: ok,
              highlightCorrectMidis: ok ? prompt.notes.map((n) => n.midi) : undefined,
              midis: prompt.notes.map((n) => n.midi),
              feedbackMessage: ok
                ? `Correct! ${prompt.romanNumeral} (${prompt.harmonicFunction})`
                : 'Not quite — check the key signature and root pitch.',
            });
          }}
        />
      ) : (
        localizedChoices.length > 0 && (
          <ChoicePad
            choices={localizedChoices}
            selectedId={selectedChoiceId}
            correctId={correctChoiceId}
            revealState={revealState}
            disabled={disabled || revealState === 'correct'}
            onSelect={handleSelectChoice}
          />
        )
      )}

      {supportsPlay && (
        <PianoKeyboard
          focusMidis={prompt.focusMidis}
          octaveSpan={settings.pianoOctaveSpan}
          activeNotes={activeNotes}
          hintNotes={showHint ? playableTargets.midis : []}
          correctNotes={revealState === 'correct' ? playableTargets.midis : []}
          chordToggleMode={mouseChordToggle}
          expectedChordCount={playableTargets.midis.length}
          autoSubmitOnCount={settings.mouseAutoSubmitChord}
          showQwertyLabels={settings.showQwertyLabels}
          qwertyBaseOctave={settings.qwertyBaseOctave}
          showKeyNoteLabels={settings.showKeyNoteLabels}
          notationSystem={settings.notationSystem}
          disabled={disabled || revealState === 'correct'}
          resetToken={prompt.id}
        />
      )}
    </div>
  );
}
