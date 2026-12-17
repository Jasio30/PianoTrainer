import type { ChoiceOption } from '../../engine/types';

export interface ChoicePadProps {
  choices: ChoiceOption[];
  selectedId: string | null;
  correctId: string;
  revealState: 'idle' | 'correct' | 'wrong';
  disabled?: boolean;
  onSelect: (choiceId: string) => void;
}

export function ChoicePad({
  choices,
  selectedId,
  correctId,
  revealState,
  disabled = false,
  onSelect,
}: ChoicePadProps) {
  if (choices.length === 0) return null;

  return (
    <div
      data-testid="choice-pad"
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
    >
      {choices.map((opt, idx) => {
        const isChosen = selectedId === opt.id;
        const isCorrect = opt.id === correctId;

        let styleClass =
          'border-[#232933] bg-[#14181F] text-slate-100 hover:border-amber-500/60 hover:bg-[#1B2029]';
        if (revealState !== 'idle') {
          if (isCorrect) {
            styleClass =
              'border-emerald-500 bg-emerald-500/20 text-emerald-200';
          } else if (isChosen && !isCorrect) {
            styleClass = 'border-rose-500 bg-rose-500/20 text-rose-200';
          } else {
            styleClass = 'border-[#232933] bg-[#14181F]/60 text-slate-500';
          }
        }

        return (
          <button
            key={opt.id}
            type="button"
            data-testid={`choice-option-${opt.id}`}
            disabled={disabled}
            onClick={() => onSelect(opt.id)}
            className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition ${styleClass}`}
          >
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-slate-700 bg-[#0B0D10] text-[10px] font-bold text-slate-400">
              {idx + 1}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold">{opt.label}</div>
              {opt.sublabel && (
                <div className="mt-0.5 line-clamp-2 text-[11px] opacity-80">
                  {opt.sublabel}
                </div>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
