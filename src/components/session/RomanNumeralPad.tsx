import { useMemo } from 'react';
import { getDiatonicChordTable } from '../../engine/generators/diatonicHarmony';
import { formatChordSymbol } from '../../engine/notationFormat';
import type { HarmonicFunction, NotationSystem } from '../../engine/types';

export interface RomanNumeralPadProps {
  keySignature: string;
  useHarmonicMinor?: boolean;
  notationSystem: NotationSystem;
  activeRoman?: string | null;
  correctRoman?: string | null;
  wrongRoman?: string | null;
  showChordSymbols?: boolean;
  disabled?: boolean;
  onSelectRoman: (roman: string) => void;
}

const FUNCTION_STYLES: Record<HarmonicFunction, string> = {
  Tonic: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  Subdominant: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  Dominant: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
};

const FUNCTION_BADGE: Record<HarmonicFunction, string> = {
  Tonic: 'bg-sky-500/20 text-sky-300',
  Subdominant: 'bg-amber-500/20 text-amber-300',
  Dominant: 'bg-rose-500/20 text-rose-300',
};

export function RomanNumeralPad({
  keySignature,
  useHarmonicMinor = false,
  notationSystem,
  activeRoman = null,
  correctRoman = null,
  wrongRoman = null,
  showChordSymbols = false,
  disabled = false,
  onSelectRoman,
}: RomanNumeralPadProps) {
  const table = useMemo(
    () => getDiatonicChordTable(keySignature, useHarmonicMinor),
    [keySignature, useHarmonicMinor],
  );

  return (
    <div data-testid="roman-numeral-pad" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-bold uppercase tracking-wider text-slate-400">
          Diatonic Roman Numerals ({keySignature})
        </span>
        <div className="flex items-center gap-2">
          <span className="rounded px-1.5 py-0.5 bg-sky-500/20 text-sky-300 font-semibold">
            Tonic
          </span>
          <span className="rounded px-1.5 py-0.5 bg-amber-500/20 text-amber-300 font-semibold">
            Subdominant
          </span>
          <span className="rounded px-1.5 py-0.5 bg-rose-500/20 text-rose-300 font-semibold">
            Dominant
          </span>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
        {table.map((entry) => {
          const isCorrect = correctRoman === entry.romanNumeral;
          const isWrong = wrongRoman === entry.romanNumeral;
          const isActive = activeRoman === entry.romanNumeral;

          let cardClass = `${FUNCTION_STYLES[entry.harmonicFunction]} hover:brightness-125`;
          if (isCorrect) {
            cardClass = 'border-emerald-500 bg-emerald-500/25 text-emerald-200';
          } else if (isWrong) {
            cardClass = 'border-rose-500 bg-rose-500/25 text-rose-200';
          } else if (isActive) {
            cardClass = 'border-amber-400 bg-amber-500/25 text-amber-200 ring-1 ring-amber-400';
          }

          return (
            <button
              key={entry.degree}
              type="button"
              data-testid={`roman-btn-${entry.degree}`}
              disabled={disabled}
              onClick={() => onSelectRoman(entry.romanNumeral)}
              className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 transition disabled:opacity-50 ${cardClass}`}
            >
              <span className="text-base font-black">{entry.romanNumeral}</span>
              <span
                className={`mt-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  FUNCTION_BADGE[entry.harmonicFunction]
                }`}
              >
                {entry.harmonicFunction === 'Subdominant'
                  ? 'Subdom'
                  : entry.harmonicFunction}
              </span>
              {showChordSymbols && (
                <span className="mt-1 text-[11px] font-semibold text-slate-300">
                  {formatChordSymbol(entry.chordSymbol, notationSystem)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
