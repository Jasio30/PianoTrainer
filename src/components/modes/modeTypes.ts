import { formatChordSymbol, formatKeySignatureName, formatNoteName } from '../../engine/notationFormat';
import type { ChoiceOption, DrillPrompt, NotationSystem, PracticeSettings } from '../../engine/types';

export interface ModeResultPayload {
  correct: boolean;
  advanceDelayMs?: number;
  feedbackMessage?: string;
  highlightCorrectMidis?: number[];
  highlightWrongMidis?: number[];
  /** Override analytics key when recording multi-step items */
  customAnalyticsKey?: string;
  customAnalyticsLabel?: string;
  midis?: number[];
}

export interface ModeViewProps {
  prompt: DrillPrompt;
  settings: PracticeSettings;
  activeNotes: number[];
  showHint: boolean;
  disabled: boolean;
  onResult: (result: ModeResultPayload) => void;
  onSkip: () => void;
  onRequestHint: () => void;
}

export function formatLocalizedChoice(
  opt: ChoiceOption,
  notationSystem: NotationSystem,
): ChoiceOption {
  if (opt.keySigToken) {
    return {
      ...opt,
      label: formatKeySignatureName(opt.keySigToken, notationSystem),
    };
  }
  if (opt.spelledRoot && opt.qualitySuffix !== undefined) {
    return {
      ...opt,
      label: formatChordSymbol(`${opt.spelledRoot}${opt.qualitySuffix}`, notationSystem),
    };
  }
  if (opt.spelledRoot) {
    const hasOctave = /\d$/.test(opt.spelledRoot);
    return {
      ...opt,
      label: formatNoteName(opt.spelledRoot, notationSystem, {
        includeOctave: hasOctave,
      }),
    };
  }
  return opt;
}
