export type CategoryId =
  | 'staff-identify'
  | 'staff-construct'
  | 'keyboard-topography'
  | 'harmony-matching'
  | 'rhythm-fluency'
  | 'ear-training';

export type ModuleId =
  // A. Staff Identification
  | 'staff-note'
  | 'staff-keysig'
  | 'staff-scale'
  | 'staff-interval'
  | 'staff-chord'
  // B. Staff Construction
  | 'construct-note'
  | 'construct-keysig'
  | 'construct-interval'
  | 'construct-scale'
  | 'construct-chord'
  // C. Keyboard & Topography
  | 'kb-note'
  | 'kb-reverse-note'
  | 'kb-interval'
  | 'kb-scale'
  | 'kb-chord'
  // D. Harmony & Chord Matching
  | 'harmony-diatonic'
  | 'harmony-progression'
  | 'harmony-melody-chord'
  | 'harmony-lead-sheet'
  // E. Rhythm, Notation Traps & Sight-Reading Fluency
  | 'rhythm-tap'
  | 'accidental-carryover'
  | 'time-sig-bar'
  | 'broken-chords'
  | 'markings-roadmaps'
  | 'sight-reading-flow'
  // F. Ear Training & Audiation
  | 'ear-spot-mistake'
  | 'ear-dictation';

export type GeneratorKind =
  | 'note'
  | 'keySignature'
  | 'interval'
  | 'scale'
  | 'chord'
  | 'diatonicHarmony'
  | 'progression'
  | 'rhythm'
  | 'accidentalPassage'
  | 'brokenChord'
  | 'sightReadingPassage'
  | 'marking';

export type InteractionMode =
  | 'StaffIdentify'
  | 'StaffConstruct'
  | 'KeyboardIdentify'
  | 'KeyboardPlay'
  | 'RhythmTap'
  | 'EarIdentify';

export type ClefMode = 'treble' | 'bass' | 'grand';
export type SingleClef = 'treble' | 'bass';

export type InputSource = 'mouse' | 'qwerty' | 'midi' | 'mic';
export type NotationSystem = 'english' | 'german-polish' | 'solfege';
export type AccidentalPreference = 'key' | 'sharps' | 'flats';
export type StaffTheme = 'paper' | 'dark';
export type MatchStrictness = 'octave' | 'pitchClass';
export type PacingMode = 'wait' | 'tempo';
export type HintMode = 'off' | 'afterWrong' | 'afterTimeout' | 'always';
export type SynthVoice =
  | 'grand-piano'
  | 'synthesizer'
  | 'organ'
  | 'electric-piano';
export type PianoOctaveSpan = 'full' | 'auto' | 2 | 3 | 4;

export type AccidentalGlyph = '' | '#' | 'b' | 'n' | '##' | 'bb';

export type ChordQuality =
  | 'maj'
  | 'min'
  | 'dim'
  | 'aug'
  | 'sus2'
  | 'sus4'
  | 'maj7'
  | 'dom7'
  | 'min7'
  | 'm7b5'
  | 'dim7';

export type Inversion = 0 | 1 | 2 | 3;

export type ScaleKind =
  | 'major'
  | 'natural minor'
  | 'harmonic minor'
  | 'melodic minor'
  | 'major pentatonic'
  | 'minor pentatonic'
  | 'ionian'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'aeolian'
  | 'locrian';

export type HarmonicFunction = 'Tonic' | 'Subdominant' | 'Dominant';

export type NoteDuration = 'w' | 'h' | 'q' | '8' | '16' | 'hd' | 'qd' | '8d';

export type TimeSignatureStr = '2/4' | '3/4' | '4/4' | '6/8' | '9/8' | '12/8';

export type ModuleIconKind =
  | 'staff-note'
  | 'staff-keysig'
  | 'staff-scale'
  | 'staff-interval'
  | 'staff-chord'
  | 'construct-note'
  | 'construct-keysig'
  | 'construct-interval'
  | 'construct-scale'
  | 'construct-chord'
  | 'kb-note'
  | 'kb-reverse'
  | 'kb-interval'
  | 'kb-scale'
  | 'kb-chord'
  | 'harmony-diatonic'
  | 'harmony-progression'
  | 'harmony-melody'
  | 'harmony-leadsheet'
  | 'rhythm-tap'
  | 'accidental-trap'
  | 'time-sig'
  | 'broken-chord'
  | 'markings'
  | 'sight-reading'
  | 'ear-mistake'
  | 'ear-dictation';

export interface NoteEvent {
  midi: number;
  /** Scientific pitch spelling, e.g. "C#4", "Bb3", "F##4" */
  spelled: string;
  clef: SingleClef;
  duration: NoteDuration;
  isRest?: boolean;
  tieStart?: boolean;
  tieEnd?: boolean;
  tuplet?: 3;
  explicitAccidental?: AccidentalGlyph | null;
  chordSymbol?: string;
  articulation?: 'staccato' | 'tenuto' | 'accent' | 'marcato' | 'fermata';
  dynamic?: string;
  ornament?: 'trill' | 'mordent' | 'turn';
}

export interface ChoiceOption {
  id: string;
  label: string;
  sublabel?: string;
  /** Optional localized pitch token for dynamic formatting */
  spelledRoot?: string;
  qualitySuffix?: string;
  keySigToken?: string;
  durationToken?: NoteDuration;
  isRestToken?: boolean;
}

export interface AnalyticsMeta {
  moduleId: ModuleId;
  category: CategoryId;
  clef: ClefMode;
  keySignature: string;
  subTag: string;
}

export interface BasePrompt {
  id: string;
  moduleId: ModuleId;
  generatorKind: GeneratorKind;
  interactionMode: InteractionMode;
  clef: ClefMode;
  singleClef: SingleClef;
  keySignature: string;
  focusMidis: number[];
  promptTitle: string;
  promptSubtitle: string;
  analyticsKey: string;
  analyticsLabel: string;
  analyticsMeta: AnalyticsMeta;
}

export interface NotePrompt extends BasePrompt {
  generatorKind: 'note';
  targetMidi: number;
  targetSpelled: string;
  isLandmark: boolean;
  landmarkLabel?: string;
  ledgerDepth: number;
  /** For kb-reverse-note: show staff notation or note name prompt */
  displayFormat: 'staff' | 'name';
  choices: ChoiceOption[];
  correctChoiceId: string;
}

export interface KeySignaturePrompt extends BasePrompt {
  generatorKind: 'keySignature';
  targetKeySig: string;
  tonic: string;
  mode: 'major' | 'minor';
  accidentalsCount: number;
  accidentalType: 'sharp' | 'flat' | 'none';
  relativeKey: string;
  expectedPlacements: Array<{
    letter: string;
    acc: '#' | 'b';
    octave: number;
    spelled: string;
  }>;
  choices: ChoiceOption[];
  correctChoiceId: string;
}

export interface IntervalPrompt extends BasePrompt {
  generatorKind: 'interval';
  mode: 'melodic' | 'harmonic';
  direction: 'asc' | 'desc';
  notes: [NoteEvent, NoteEvent];
  anchorNote: NoteEvent;
  targetNote: NoteEvent;
  semitones: number;
  tonalInterval: string; // e.g. '4A', '5d', '3M'
  shortName: string; // e.g. 'A4', 'd5', 'M3'
  fullName: string; // e.g. 'Augmented 4th'
  isCompound: boolean;
  choices: ChoiceOption[];
  correctChoiceId: string;
}

export interface ScalePrompt extends BasePrompt {
  generatorKind: 'scale';
  tonic: string;
  scaleKind: ScaleKind;
  scaleLabel: string;
  notes: NoteEvent[];
  choices: ChoiceOption[];
  correctChoiceId: string;
}

export interface ChordPrompt extends BasePrompt {
  generatorKind: 'chord';
  root: string;
  quality: ChordQuality;
  qualityLabel: string;
  symbol: string;
  inversion: Inversion;
  inversionLabel: string;
  notes: NoteEvent[];
  targetPitchClasses: number[];
  choices: ChoiceOption[];
  correctChoiceId: string;
}

export interface DiatonicHarmonyPrompt extends BasePrompt {
  generatorKind: 'diatonicHarmony';
  tonic: string;
  mode: 'major' | 'harmonic-minor' | 'natural-minor';
  degree: number;
  romanNumeral: string;
  harmonicFunction: HarmonicFunction;
  chordSymbol: string;
  targetPitchClasses: number[];
  notes: NoteEvent[];
  answerStyle: 'play' | 'identify';
}

export interface ProgressionStep {
  stepIndex: number;
  barIndex: number;
  degree: number;
  romanNumeral: string;
  harmonicFunction: HarmonicFunction;
  chordSymbol: string;
  targetPitchClasses: number[];
  melodyNotes: NoteEvent[];
  defaultVoicingMidis: number[];
  defaultVoicingSpelled: string[];
  closestInversionMidis: number[];
  closestInversionSpelled: string[];
  closestInversionIndex: Inversion;
  voiceLeadingDistance: number;
}

export interface ProgressionPrompt extends BasePrompt {
  generatorKind: 'progression';
  subkind: 'progression' | 'cadence' | 'melody-chord' | 'lead-sheet';
  tonic: string;
  mode: 'major' | 'minor';
  progressionName: string;
  cadenceType?: 'Authentic' | 'Plagal' | 'Half' | 'Deceptive';
  timeSignature: TimeSignatureStr;
  leadSheetHandMode?: 'rh' | 'lh' | 'both';
  steps: ProgressionStep[];
  choices: ChoiceOption[];
  correctChoiceId: string;
}

export interface RhythmBeatEvent {
  index: number;
  barIndex: number;
  beatOffset: number;
  durationBeats: number;
  duration: NoteDuration;
  hand: 'any' | 'lh' | 'rh';
  isRest: boolean;
  isTiedContinuation: boolean;
  tuplet?: 3;
}

export interface RhythmPrompt extends BasePrompt {
  generatorKind: 'rhythm';
  subkind: 'tap' | 'time-signature' | 'bar-completion';
  twoHandMode: boolean;
  timeSignature: TimeSignatureStr;
  beatsPerBar: number;
  beatValue: number;
  barsCount: number;
  events: RhythmBeatEvent[];
  /** For bar-completion: index of missing slot */
  missingSlotBeat?: number;
  choices: ChoiceOption[];
  correctChoiceId: string;
}

export interface AccidentalTrapNote {
  barIndex: number;
  beatIndex: number;
  writtenSpelled: string;
  effectiveSpelled: string;
  effectiveMidi: number;
  displayedAccidental: AccidentalGlyph | null;
  isCourtesy: boolean;
  ruleTag:
    | 'keySig'
    | 'explicit'
    | 'carryOver'
    | 'barReset'
    | 'octaveIndependent'
    | 'courtesy';
  explanation: string;
  isTargetTrap: boolean;
}

export interface AccidentalPassagePrompt extends BasePrompt {
  generatorKind: 'accidentalPassage';
  timeSignature: TimeSignatureStr;
  notes: AccidentalTrapNote[];
  targetIndex: number;
  targetMidi: number;
  targetSpelled: string;
  ruleSummary: string;
  choices: ChoiceOption[];
  correctChoiceId: string;
}

export interface BrokenChordPrompt extends BasePrompt {
  generatorKind: 'brokenChord';
  patternType: 'alberti' | 'waltz' | 'arpeggio';
  patternLabel: string;
  root: string;
  quality: ChordQuality;
  symbol: string;
  targetPitchClasses: number[];
  figureNotes: NoteEvent[];
  choices: ChoiceOption[];
  correctChoiceId: string;
}

export interface SightReadingMeasure {
  measureIndex: number;
  trebleEvents: NoteEvent[];
  bassEvents: NoteEvent[];
}

export interface SightReadingStep {
  stepIndex: number;
  measureIndex: number;
  beatInMeasure: number;
  globalBeat: number;
  trebleEventIndex: number | null;
  bassEventIndex: number | null;
  targetMidis: number[];
  targetSpelled: string[];
}

export interface SightReadingPassagePrompt extends BasePrompt {
  generatorKind: 'sightReadingPassage';
  subkind: 'flow' | 'spot-mistake' | 'dictation';
  hands: 'rh' | 'lh' | 'both';
  rhythmLevel: 'whole-half' | 'quarter' | 'eighth';
  timeSignature: TimeSignatureStr;
  measures: SightReadingMeasure[];
  steps: SightReadingStep[];
  /** For spot-mistake */
  mistakeInfo?: {
    errorKind: 'pitch' | 'rhythm';
    errorMeasureIndex: number;
    errorStepIndex: number;
    errorNoteIndex: number;
    writtenLabel: string;
    playedLabel: string;
    playedMeasures: SightReadingMeasure[];
  };
  /** For dictation */
  dictationKind?: 'interval' | 'chord' | 'melody';
  tonicReferenceMidi?: number;
  choices: ChoiceOption[];
  correctChoiceId: string;
}

export interface MarkingPrompt extends BasePrompt {
  generatorKind: 'marking';
  markingCategory: 'dynamic' | 'articulation' | 'ornament' | 'roadmap';
  markingSymbol: string;
  markingName: string;
  measures: SightReadingMeasure[];
  roadmapLabel?: string;
  repeatType?: 'repeat-both' | 'dc-al-fine' | 'ds-al-coda' | 'volta';
  choices: ChoiceOption[];
  correctChoiceId: string;
}

export type DrillPrompt =
  | NotePrompt
  | KeySignaturePrompt
  | IntervalPrompt
  | ScalePrompt
  | ChordPrompt
  | DiatonicHarmonyPrompt
  | ProgressionPrompt
  | RhythmPrompt
  | AccidentalPassagePrompt
  | BrokenChordPrompt
  | SightReadingPassagePrompt
  | MarkingPrompt;

export interface PracticeSettings {
  clef: ClefMode;
  keySignature: string; // 'Random' or any 15 major/minor keys
  minOctave: number;
  maxOctave: number;
  maxLedgerLines: number; // 0..4
  includeAccidentals: boolean;
  landmarkHelper: boolean;
  includeMinorKeys: boolean;
  maxKeyAccidentals: number; // 0..7
  intervalMode: 'melodic' | 'harmonic' | 'both';
  intervalDirection: 'asc' | 'desc' | 'both';
  minIntervalSize: number; // 2..8
  maxIntervalSize: number; // 2..8
  includeCompoundIntervals: boolean;
  scaleKinds: ScaleKind[];
  chordQualities: ChordQuality[];
  allowInversions: boolean;
  allowedInversions: Inversion[];
  harmonyIncludeMinor: boolean;
  leadSheetHandMode: 'rh' | 'lh' | 'both';
  voiceLeadingHint: boolean;
  rhythmTwoHand: boolean;
  rhythmDifficulty: 'basic' | 'dotted-ties' | 'triplets-syncopation';
  flowHands: 'rh' | 'lh' | 'both';
  flowBars: 4 | 8;
  flowRhythmLevel: 'whole-half' | 'quarter' | 'eighth';
  disappearingBar: boolean;
  dictationKind: 'interval' | 'chord' | 'melody' | 'mixed';
  dictationAnswerMode: 'choice' | 'play' | 'staff';
  pacingMode: PacingMode;
  bpm: number;
  hintMode: HintMode;
  hintTimeoutSec: number;
  inputSource: InputSource;
  matchStrictness: MatchStrictness;
  midiWindowMs: number;
  mouseAutoSubmitChord: boolean;
  pianoOctaveSpan: PianoOctaveSpan;
  showQwertyLabels: boolean;
  showKeyNoteLabels: boolean;
  qwertyBaseOctave: number;
  staffTheme: StaffTheme;
  notationSystem: NotationSystem;
  accidentalPreference: AccidentalPreference;
  synthVoice: SynthVoice;
  muted: boolean;
  micNoiseGate: number;
  micClarity: number;
}

export interface ModuleDefinition {
  id: ModuleId;
  category: CategoryId;
  number: number;
  title: string;
  shortDesc: string;
  generatorKind: GeneratorKind;
  interactionMode: InteractionMode;
  iconKind: ModuleIconKind;
  supportsPianoPlay: boolean;
  supportsChoice: boolean;
  supportsVoiceLeading?: boolean;
  supportsDisappearingBar?: boolean;
  supportsTwoHandRhythm?: boolean;
  requiresChordSubmit?: boolean;
  defaultOverrides?: Partial<PracticeSettings>;
}

export interface CategoryMeta {
  id: CategoryId;
  pillLabel: string;
  title: string;
  description: string;
  accentHex: string;
  pillBgClass: string;
  pillTextClass: string;
  borderHoverClass: string;
}

export interface ItemStat {
  key: string;
  label: string;
  moduleId: ModuleId;
  category: CategoryId;
  clef: ClefMode;
  keySignature: string;
  subTag: string;
  attempts: number;
  correct: number;
  latenciesMs: number[];
  lastPracticedAt: number;
}

export interface PitchStat {
  midi: number;
  attempts: number;
  correct: number;
  avgLatencyMs: number;
}

export interface AnalyticsStore {
  stats: Record<string, ItemStat>;
  pitchStats: Record<number, PitchStat>;
  totalAttempts: number;
  totalCorrect: number;
  currentStreak: number;
  bestStreak: number;
  dailyStreak: number;
  lastPracticeDate: string | null;
}

export interface StaffPlacement {
  id: string;
  letter: string;
  acc: AccidentalGlyph;
  octave: number;
  spelled: string;
  midi: number;
  slotIndex: number;
  line: number;
}
