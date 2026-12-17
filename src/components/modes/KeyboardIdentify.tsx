import { Volume2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { audioEngine } from '../../audio/audioEngine';
import { formatChordSymbol, formatNoteName } from '../../engine/notationFormat';
import { PianoKeyboard } from '../piano/PianoKeyboard';
import { ChoicePad } from '../session/ChoicePad';
import { type ModeViewProps, formatLocalizedChoice } from './modeTypes';

export function KeyboardIdentify({
  prompt,
  settings,
  activeNotes,
  showHint,
  disabled,
  onResult,
}: ModeViewProps) {
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [revealState, setRevealState] = useState<'idle' | 'correct' | 'wrong'>('idle');

  useEffect(() => {
    setSelectedChoiceId(null);
    setRevealState('idle');
  }, [prompt.id]);

  const highlightedPromptNotes = useMemo(() => {
    if (prompt.generatorKind === 'note') return [prompt.targetMidi];
    if (prompt.generatorKind === 'interval') return prompt.notes.map((n) => n.midi);
    if (prompt.generatorKind === 'scale') return prompt.notes.map((n) => n.midi);
    if (prompt.generatorKind === 'chord') return prompt.notes.map((n) => n.midi);
    return prompt.focusMidis;
  }, [prompt]);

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
        highlightCorrectMidis: ok ? highlightedPromptNotes : undefined,
        midis: highlightedPromptNotes,
        feedbackMessage: ok ? 'Correct!' : 'Try again — inspect the key spacing.',
      });
    },
    [correctChoiceId, disabled, highlightedPromptNotes, onResult, revealState],
  );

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

  const handleHearKeys = () => {
    if (prompt.generatorKind === 'scale') {
      void audioEngine.playMelodicSequence(highlightedPromptNotes, 0.25);
    } else if (highlightedPromptNotes.length > 1) {
      void audioEngine.playChord(highlightedPromptNotes);
    } else if (highlightedPromptNotes.length === 1) {
      void audioEngine.playNote(highlightedPromptNotes[0]);
    }
  };

  const hintText = useMemo(() => {
    if (!showHint) return null;
    if (prompt.generatorKind === 'note') {
      return `Hint: ${formatNoteName(prompt.targetSpelled, settings.notationSystem, { includeOctave: true })}`;
    }
    if (prompt.generatorKind === 'interval') {
      return `Hint: ${prompt.shortName} (${prompt.semitones} semitones)`;
    }
    if (prompt.generatorKind === 'scale') {
      return `Hint: ${prompt.scaleLabel}`;
    }
    if (prompt.generatorKind === 'chord') {
      return `Hint: ${formatChordSymbol(prompt.symbol, settings.notationSystem)} (${prompt.inversionLabel})`;
    }
    return null;
  }, [prompt, settings.notationSystem, showHint]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white sm:text-lg">
            {prompt.promptTitle}
          </h2>
          <p className="text-xs text-slate-400">{prompt.promptSubtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          {hintText && (
            <span className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs font-semibold text-violet-300">
              {hintText}
            </span>
          )}
          <button
            type="button"
            onClick={handleHearKeys}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#232933] bg-[#14181F] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500/60"
          >
            <Volume2 className="h-3.5 w-3.5 text-amber-400" />
            <span>Hear Keys</span>
          </button>
        </div>
      </div>

      {/* Top Highlighted Keyboard Topography Card */}
      <div className="rounded-2xl border border-[#232933] bg-[#14181F] p-4">
        <PianoKeyboard
          focusMidis={prompt.focusMidis}
          octaveSpan={settings.pianoOctaveSpan}
          activeNotes={activeNotes}
          highlightedPromptNotes={highlightedPromptNotes}
          correctNotes={revealState === 'correct' ? highlightedPromptNotes : []}
          showQwertyLabels={false}
          qwertyBaseOctave={settings.qwertyBaseOctave}
          showKeyNoteLabels={settings.showKeyNoteLabels || showHint}
          notationSystem={settings.notationSystem}
          resetToken={prompt.id}
        />
      </div>

      {/* Bottom Choice Pad */}
      <ChoicePad
        choices={localizedChoices}
        selectedId={selectedChoiceId}
        correctId={correctChoiceId}
        revealState={revealState}
        disabled={disabled || revealState === 'correct'}
        onSelect={handleSelectChoice}
      />
    </div>
  );
}
