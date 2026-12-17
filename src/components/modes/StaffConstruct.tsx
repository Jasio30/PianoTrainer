import { CheckCircle2, RotateCcw, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  evaluateKeySignatureConstruction,
  evaluateStrictCollection,
  evaluateStrictNoteSpelling,
} from '../../engine/evaluator';
import { formatNoteName } from '../../engine/notationFormat';
import type { AccidentalGlyph, StaffPlacement } from '../../engine/types';
import {
  type ConstructLayoutMode,
  StaffConstructOverlay,
} from '../notation/StaffConstructOverlay';
import { type FeedbackTone, VexScore, type VexScoreGeometry } from '../notation/VexScore';
import type { ModeViewProps } from './modeTypes';

const ACCIDENTAL_PALETTE: Array<{
  glyph: AccidentalGlyph;
  label: string;
  symbol: string;
}> = [
  { glyph: '', label: 'None', symbol: '○' },
  { glyph: '#', label: 'Sharp', symbol: '♯' },
  { glyph: 'b', label: 'Flat', symbol: '♭' },
  { glyph: 'n', label: 'Natural', symbol: '♮' },
  { glyph: '##', label: 'Double Sharp', symbol: '𝄪' },
  { glyph: 'bb', label: 'Double Flat', symbol: '𝄫' },
];

export function StaffConstruct({
  prompt,
  settings,
  showHint,
  disabled,
  onResult,
}: ModeViewProps) {
  const [placed, setPlaced] = useState<StaffPlacement[]>([]);
  const [selectedAcc, setSelectedAcc] = useState<AccidentalGlyph>('');
  const [geometry, setGeometry] = useState<VexScoreGeometry | null>(null);
  const [feedbackTone, setFeedbackTone] = useState<FeedbackTone>('neutral');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setPlaced([]);
    setFeedbackTone('neutral');
    setStatusMessage(null);
    if (prompt.generatorKind === 'keySignature') {
      setSelectedAcc(prompt.accidentalType === 'flat' ? 'b' : '#');
    } else {
      setSelectedAcc('');
    }
  }, [prompt.id, prompt.generatorKind]);

  const layoutMode: ConstructLayoutMode = useMemo(() => {
    switch (prompt.generatorKind) {
      case 'keySignature':
        return 'keySig';
      case 'interval':
        return 'interval';
      case 'scale':
        return 'scale';
      case 'chord':
        return 'chord';
      default:
        return 'single';
    }
  }, [prompt.generatorKind]);

  const expectedCount = useMemo(() => {
    if (prompt.generatorKind === 'keySignature') {
      return prompt.expectedPlacements.length;
    }
    if (prompt.generatorKind === 'scale') {
      return prompt.notes.length;
    }
    if (prompt.generatorKind === 'chord') {
      return prompt.notes.length;
    }
    return 1;
  }, [prompt]);

  const handleAddOrToggle = (placement: StaffPlacement) => {
    if (disabled || feedbackTone === 'correct') return;
    setFeedbackTone('neutral');
    setStatusMessage(null);

    if (layoutMode === 'single' || layoutMode === 'interval') {
      setPlaced([placement]);
      return;
    }

    if (layoutMode === 'chord') {
      setPlaced((prev) => {
        if (prev.length >= expectedCount) {
          return [...prev.slice(1), placement];
        }
        return [...prev, placement];
      });
      return;
    }

    // Key signature or Scale: replace slot if already occupied, otherwise append
    setPlaced((prev) => {
      const idx = prev.findIndex((p) => p.slotIndex === placement.slotIndex);
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = placement;
        return next;
      }
      if (prev.length >= expectedCount) {
        const next = [...prev];
        next[next.length - 1] = placement;
        return next;
      }
      return [...prev, placement];
    });
  };

  const handleRemoveAtIndex = (index: number) => {
    if (disabled || feedbackTone === 'correct') return;
    setPlaced((prev) => prev.filter((_, i) => i !== index));
    setFeedbackTone('neutral');
    setStatusMessage(null);
  };

  const handleCheck = () => {
    if (disabled || feedbackTone === 'correct') return;

    if (prompt.generatorKind === 'note') {
      if (placed.length !== 1) {
        setStatusMessage('Click a line or space on the staff to place the note.');
        return;
      }
      const ok = evaluateStrictNoteSpelling(placed[0].spelled, prompt.targetSpelled);
      setFeedbackTone(ok ? 'correct' : 'wrong');
      setStatusMessage(
        ok
          ? `Exact placement: ${prompt.targetSpelled}!`
          : `Placed ${placed[0].spelled}, expected ${prompt.targetSpelled}.`,
      );
      onResult({
        correct: ok,
        midis: [prompt.targetMidi],
        feedbackMessage: ok ? 'Exact placement!' : 'Check pitch or accidental.',
      });
      return;
    }

    if (prompt.generatorKind === 'keySignature') {
      const res = evaluateKeySignatureConstruction(
        placed.map((p) => ({
          letter: p.letter,
          acc: p.acc,
          octave: p.octave,
        })),
        prompt.targetKeySig,
        prompt.singleClef,
      );
      setFeedbackTone(res.correct ? 'correct' : 'wrong');
      setStatusMessage(
        res.correct ? 'Key signature constructed cleanly!' : (res.reason ?? 'Check accidental order or octave.'),
      );
      onResult({
        correct: res.correct,
        midis: prompt.focusMidis,
        feedbackMessage: res.correct ? 'Correct!' : res.reason,
      });
      return;
    }

    if (prompt.generatorKind === 'interval') {
      if (placed.length !== 1) {
        setStatusMessage('Click on the staff to place the target interval note.');
        return;
      }
      const ok = evaluateStrictNoteSpelling(
        placed[0].spelled,
        prompt.targetNote.spelled,
      );
      const enharmonicOnly = !ok && placed[0].midi === prompt.targetNote.midi;
      setFeedbackTone(ok ? 'correct' : 'wrong');
      const msg = ok
        ? `Correct ${prompt.shortName}: ${prompt.targetNote.spelled}!`
        : enharmonicOnly
          ? `Sounded pitch matches, but strict spelling requires ${prompt.targetNote.spelled} (not ${placed[0].spelled}) for ${prompt.fullName}.`
          : `Placed ${placed[0].spelled}, expected ${prompt.targetNote.spelled}.`;
      setStatusMessage(msg);
      onResult({
        correct: ok,
        midis: prompt.focusMidis,
        feedbackMessage: msg,
      });
      return;
    }

    if (prompt.generatorKind === 'scale') {
      const expected = prompt.notes.map((n) => n.spelled);
      const res = evaluateStrictCollection(
        placed.map((p) => p.spelled),
        expected,
        true,
      );
      setFeedbackTone(res.correct ? 'correct' : 'wrong');
      const msg = res.correct
        ? `Scale ${prompt.scaleLabel} built cleanly!`
        : res.pitchCorrectButWrongSpelling
          ? 'Pitches match, check enharmonic scale letter spelling!'
          : `Placed ${placed.length}/${expected.length} notes. Check step sequence and accidentals.`;
      setStatusMessage(msg);
      onResult({
        correct: res.correct,
        midis: prompt.focusMidis,
        feedbackMessage: msg,
      });
      return;
    }

    if (prompt.generatorKind === 'chord') {
      const expected = prompt.notes.map((n) => n.spelled);
      const res = evaluateStrictCollection(
        placed.map((p) => p.spelled),
        expected,
        false,
      );
      setFeedbackTone(res.correct ? 'correct' : 'wrong');
      const msg = res.correct
        ? `${prompt.symbol} (${prompt.inversionLabel}) constructed cleanly!`
        : res.pitchCorrectButWrongSpelling
          ? 'Chord tones sound right, check strict triad/7th letter spelling!'
          : `Placed ${placed.length}/${expected.length} notes. Expected ${expected.join(', ')}.`;
      setStatusMessage(msg);
      onResult({
        correct: res.correct,
        midis: prompt.focusMidis,
        feedbackMessage: msg,
      });
    }
  };

  const hintText = useMemo(() => {
    if (!showHint) return null;
    if (prompt.generatorKind === 'note') return `Target: ${prompt.targetSpelled}`;
    if (prompt.generatorKind === 'interval') return `Target: ${prompt.targetNote.spelled}`;
    if (prompt.generatorKind === 'keySignature') {
      return `Order: ${prompt.expectedPlacements.map((p) => p.spelled).join(' ')}`;
    }
    if (prompt.generatorKind === 'scale' || prompt.generatorKind === 'chord') {
      return `Notes: ${prompt.notes.map((n) => n.spelled).join(' ')}`;
    }
    return null;
  }, [prompt, showHint]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white sm:text-lg">
            {prompt.promptTitle}
          </h2>
          <p className="text-xs text-slate-400">{prompt.promptSubtitle}</p>
        </div>

        {hintText && (
          <span className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs font-semibold text-violet-300">
            Hint: {hintText}
          </span>
        )}
      </div>

      {/* Interactive Staff + Precise VexFlow Overlay */}
      <div className="relative">
        <VexScore
          prompt={prompt}
          staffTheme={settings.staffTheme}
          notationSystem={settings.notationSystem}
          feedbackTone={feedbackTone}
          placedNotes={placed}
          onGeometryReady={setGeometry}
        />

        {geometry && (
          <StaffConstructOverlay
            geometry={geometry}
            clef={prompt.singleClef}
            layoutMode={layoutMode}
            expectedCount={expectedCount}
            selectedAccidental={selectedAcc}
            placedNotes={placed}
            staffTheme={settings.staffTheme}
            lockedFirstNoteSpelled={
              prompt.generatorKind === 'interval'
                ? prompt.anchorNote.spelled
                : undefined
            }
            onAddOrToggleNote={handleAddOrToggle}
            onRemoveAtIndex={handleRemoveAtIndex}
          />
        )}
      </div>

      {/* Accidental Toolbar + Placed Notes Preview + Check Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#232933] bg-[#14181F] p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-slate-400">
            Accidental:
          </span>
          {ACCIDENTAL_PALETTE.filter((item) =>
            layoutMode === 'keySig'
              ? item.glyph === '#' || item.glyph === 'b'
              : true,
          ).map((item) => (
            <button
              key={item.label}
              type="button"
              data-testid={`acc-btn-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
              onClick={() => setSelectedAcc(item.glyph)}
              title={item.label}
              className={`inline-flex h-9 min-w-[38px] items-center justify-center rounded-xl border px-2.5 text-sm font-bold transition ${
                selectedAcc === item.glyph
                  ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                  : 'border-[#232933] bg-[#0B0D10] text-slate-300 hover:border-slate-500'
              }`}
            >
              {item.symbol}
            </button>
          ))}
        </div>

        {/* Placed summary pills */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-400">Placed ({placed.length}/{expectedCount}):</span>
          {placed.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleRemoveAtIndex(idx)}
              title="Click to remove"
              className="rounded-lg border border-[#232933] bg-[#0B0D10] px-2 py-1 font-bold text-emerald-300 hover:border-rose-500/50 hover:text-rose-300"
            >
              {formatNoteName(p.spelled, settings.notationSystem, {
                includeOctave: true,
              })}{' '}
              ×
            </button>
          ))}
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaced((p) => p.slice(0, -1))}
            disabled={placed.length === 0 || feedbackTone === 'correct'}
            className="inline-flex items-center gap-1 rounded-xl border border-[#232933] bg-[#0B0D10] px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaced([]);
              setFeedbackTone('neutral');
              setStatusMessage(null);
            }}
            disabled={placed.length === 0 || feedbackTone === 'correct'}
            className="inline-flex items-center gap-1 rounded-xl border border-[#232933] bg-[#0B0D10] px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500 disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
          <button
            type="button"
            data-testid="construct-check-btn"
            onClick={handleCheck}
            disabled={disabled || feedbackTone === 'correct'}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-[#0B0D10] transition hover:bg-emerald-400 disabled:opacity-40"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Check Placement</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          data-testid="construct-status-msg"
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedbackTone === 'correct'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : feedbackTone === 'wrong'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                : 'border-[#232933] bg-[#14181F] text-slate-300'
          }`}
        >
          {statusMessage}
        </div>
      )}
    </div>
  );
}
