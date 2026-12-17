/**
 * Pure 12-bin Chroma chord matcher & acoustic onset debouncer (zero Web Audio/DOM imports).
 */

export function computeChromaVector(
  spectrum: Float32Array,
  sampleRate: number,
  fftSize: number,
  isDecibels = true,
): Float32Array {
  const chroma = new Float32Array(12);
  const binHz = sampleRate / fftSize;
  const minFreq = 55; // A1
  const maxFreq = 2093; // C7

  const minBin = Math.max(1, Math.floor(minFreq / binHz));
  const maxBin = Math.min(spectrum.length - 1, Math.ceil(maxFreq / binHz));

  for (let i = minBin; i <= maxBin; i++) {
    const val = spectrum[i];
    const linear = isDecibels
      ? val > -110
        ? Math.pow(10, val / 20)
        : 0
      : Math.max(0, val);
    if (linear <= 1e-6) continue;

    // Log compression reduces fundamental vs upper-partial dynamic disparity
    const mag = Math.log1p(linear * 1000);
    const freq = i * binHz;
    const midiFloat = 69 + 12 * Math.log2(freq / 440);
    const nearestMidi = Math.round(midiFloat);
    const dist = Math.abs(midiFloat - nearestMidi);

    if (dist > 0.48) continue;

    const weight = Math.exp(-(dist * dist) / (2 * 0.35 * 0.35));
    const pc = ((nearestMidi % 12) + 12) % 12;
    chroma[pc] += mag * weight;
  }

  let total = 0;
  for (let i = 0; i < 12; i++) total += chroma[i];
  if (total > 0) {
    for (let i = 0; i < 12; i++) chroma[i] /= total;
  }

  return chroma;
}

export interface ChromaMatchResult {
  matched: boolean;
  detectedPitchClasses: number[];
  confidence: number;
}

export function matchChordFromChroma(
  chroma: Float32Array,
  expectedPitchClasses: number[],
  options?: {
    noiseFloorRatio?: number;
    minTargetEnergy?: number;
    maxUnexpectedRatio?: number;
  },
): ChromaMatchResult {
  const noiseFloorRatio = options?.noiseFloorRatio ?? 1.65;
  const minTargetEnergy = options?.minTargetEnergy ?? 0.065;
  const maxUnexpectedRatio = options?.maxUnexpectedRatio ?? 0.85;

  const expectedSet = new Set(
    expectedPitchClasses.map((pc) => ((pc % 12) + 12) % 12),
  );
  if (expectedSet.size === 0) {
    return { matched: false, detectedPitchClasses: [], confidence: 0 };
  }

  const nonExpectedVals: number[] = [];
  for (let pc = 0; pc < 12; pc++) {
    if (!expectedSet.has(pc)) {
      nonExpectedVals.push(chroma[pc]);
    }
  }
  nonExpectedVals.sort((a, b) => a - b);
  const medianNoise =
    nonExpectedVals.length > 0
      ? nonExpectedVals[Math.floor(nonExpectedVals.length / 2)]
      : 0.01;
  const adaptiveFloor = Math.max(minTargetEnergy, medianNoise * noiseFloorRatio);

  // Account for subtle 3rd-harmonic (+7 semitones) / 5th-harmonic (+4 semitones) leakage from target notes
  const harmonicTolerance = new Float32Array(12);
  for (const pc of expectedSet) {
    const fifthPc = (pc + 7) % 12;
    const majThirdPc = (pc + 4) % 12;
    harmonicTolerance[fifthPc] = Math.max(harmonicTolerance[fifthPc], chroma[pc] * 0.26);
    harmonicTolerance[majThirdPc] = Math.max(harmonicTolerance[majThirdPc], chroma[pc] * 0.16);
  }

  let minExpectedEnergy = Infinity;
  let sumExpectedEnergy = 0;
  const detectedPitchClasses: number[] = [];

  for (let pc = 0; pc < 12; pc++) {
    if (chroma[pc] >= adaptiveFloor) {
      detectedPitchClasses.push(pc);
    }
  }

  for (const pc of expectedSet) {
    const val = chroma[pc];
    sumExpectedEnergy += val;
    if (val < minExpectedEnergy) {
      minExpectedEnergy = val;
    }
  }

  const allTargetsPresent = minExpectedEnergy >= adaptiveFloor;

  let maxUnexpectedExcess = 0;
  for (let pc = 0; pc < 12; pc++) {
    if (!expectedSet.has(pc)) {
      const excess = Math.max(0, chroma[pc] - harmonicTolerance[pc]);
      if (excess > maxUnexpectedExcess) {
        maxUnexpectedExcess = excess;
      }
    }
  }

  const noStrongWrongTone =
    maxUnexpectedExcess <= minExpectedEnergy * maxUnexpectedRatio;

  const matched = allTargetsPresent && noStrongWrongTone;
  const confidence = Math.max(0, Math.min(1, sumExpectedEnergy));

  return {
    matched,
    detectedPitchClasses,
    confidence,
  };
}

export interface OnsetDebouncerOptions {
  noiseGate: number;
  clarityThreshold: number;
  attackFactor?: number;
  retriggerCooldownMs?: number;
  stableFramesRequired?: number;
}

export type OnsetEvent =
  | { type: 'none' }
  | { type: 'noteOn'; midi: number }
  | { type: 'noteOff'; midi: number };

/**
 * Pure onset + hysteresis debouncer preventing sustained / ringing acoustic strings
 * from auto-completing subsequent prompts without a fresh attack or pitch change.
 */
export class OnsetDebouncer {
  private noiseGate: number;
  private clarityThreshold: number;
  private attackFactor: number;
  private retriggerCooldownMs: number;
  private stableFramesRequired: number;

  private activeMidi: number | null = null;
  private candidateMidi: number | null = null;
  private candidateFrames = 0;
  private prevRms = 0;
  private minRmsSinceLastTrigger = 1;
  private lastTriggerMs = -Infinity;

  constructor(options: OnsetDebouncerOptions) {
    this.noiseGate = options.noiseGate;
    this.clarityThreshold = options.clarityThreshold;
    this.attackFactor = options.attackFactor ?? 1.45;
    this.retriggerCooldownMs = options.retriggerCooldownMs ?? 240;
    this.stableFramesRequired = options.stableFramesRequired ?? 2;
  }

  updateConfig(options: Partial<OnsetDebouncerOptions>): void {
    if (options.noiseGate !== undefined) this.noiseGate = options.noiseGate;
    if (options.clarityThreshold !== undefined) {
      this.clarityThreshold = options.clarityThreshold;
    }
  }

  reset(): void {
    this.activeMidi = null;
    this.candidateMidi = null;
    this.candidateFrames = 0;
    this.prevRms = 0;
    this.minRmsSinceLastTrigger = 1;
    this.lastTriggerMs = -Infinity;
  }

  processFrame(
    rms: number,
    detectedMidi: number | null,
    clarity: number,
    nowMs: number,
  ): OnsetEvent {
    this.minRmsSinceLastTrigger = Math.min(this.minRmsSinceLastTrigger, rms);

    if (rms < this.noiseGate || detectedMidi === null || clarity < this.clarityThreshold) {
      this.prevRms = rms;
      this.candidateMidi = null;
      this.candidateFrames = 0;

      if (this.activeMidi !== null && rms < this.noiseGate * 0.75) {
        const offMidi = this.activeMidi;
        this.activeMidi = null;
        return { type: 'noteOff', midi: offMidi };
      }
      return { type: 'none' };
    }

    if (this.candidateMidi === detectedMidi) {
      this.candidateFrames += 1;
    } else {
      this.candidateMidi = detectedMidi;
      this.candidateFrames = 1;
    }

    const isFreshPitch = this.activeMidi === null || detectedMidi !== this.activeMidi;
    const hasAttackTransient =
      rms >= Math.max(this.noiseGate * 1.2, this.minRmsSinceLastTrigger * this.attackFactor) &&
      rms > this.prevRms * 1.12;
    const cooldownOk = nowMs - this.lastTriggerMs >= this.retriggerCooldownMs;

    this.prevRms = rms;

    if (this.candidateFrames < this.stableFramesRequired) {
      return { type: 'none' };
    }

    if (isFreshPitch || (hasAttackTransient && cooldownOk)) {
      this.activeMidi = detectedMidi;
      this.lastTriggerMs = nowMs;
      this.minRmsSinceLastTrigger = rms;
      return { type: 'noteOn', midi: detectedMidi };
    }

    return { type: 'none' };
  }
}
