import type { SynthVoice } from '../engine/types';

export interface ActiveVoice {
  readonly id: number;
  readonly midi: number;
  readonly voiceType: SynthVoice;
  readonly startTime: number;
  readonly isReleased: boolean;
  release(releaseSecOverride?: number): void;
  forceStop(fadeSec?: number): void;
}

export const VOICE_REVERB_WET: Record<SynthVoice, number> = {
  'grand-piano': 0.18,
  synthesizer: 0.14,
  organ: 0.24,
  'electric-piano': 0.16,
};

export interface InstrumentAudioGraph {
  ctx: AudioContext;
  dryBus: GainNode;
  reverbSend: GainNode;
  convolver: ConvolverNode | null;
  warmthEQ: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  masterGain: GainNode;
  hammerNoiseBuffer: AudioBuffer;
  grandBassWave: PeriodicWave;
  grandLowMidWave: PeriodicWave;
  grandMidWave: PeriodicWave;
  grandTrebleWave: PeriodicWave;
  organDrawbarWave: PeriodicWave;
}

export interface SpawnVoiceOptions {
  id: number;
  voiceType: SynthVoice;
  midi: number;
  /** Normalized velocity in [0.15, 1] */
  gainVel: number;
  startTime: number;
  durationSec?: number;
  onEnded: () => void;
}

interface TrackedSource {
  node: OscillatorNode | AudioBufferSourceNode;
  stopScheduled: boolean;
}

const GRAND_BASS_IMAG = [0, 0.48, 1.0, 0.86, 0.72, 0.56, 0.42, 0.3, 0.21, 0.14, 0.09, 0.055, 0.03];
const GRAND_LOW_MID_IMAG = [0, 0.88, 1.0, 0.62, 0.39, 0.25, 0.15, 0.09, 0.05, 0.028, 0.015];
const GRAND_MID_IMAG = [0, 1.0, 0.65, 0.34, 0.18, 0.1, 0.05, 0.025, 0.012];
const GRAND_TREBLE_IMAG = [0, 1.0, 0.38, 0.14, 0.05, 0.018];
const ORGAN_DRAWBAR_IMAG = [0, 1.0, 0.72, 0.42, 0.5, 0.14, 0.26, 0.05, 0.22];

function createWaveFromImag(ctx: AudioContext, imagValues: number[]): PeriodicWave {
  const real = new Float32Array(imagValues.length);
  const imag = new Float32Array(imagValues);
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

function createImpulseResponse(ctx: AudioContext, durationSec = 1.45): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const preDelaySamples = Math.floor(0.012 * sampleRate);

  let seed = 0x12345678;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      if (i < preDelaySamples) {
        data[i] = 0;
        continue;
      }
      const t = (i - preDelaySamples) / sampleRate;
      const decay = Math.exp((-5.2 * t) / durationSec);
      const noise = nextRand();
      lp = lp * 0.72 + noise * 0.28;
      data[i] = lp * decay * 0.48;
    }
  }
  return buffer;
}

function createHammerNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const durationSec = 0.035;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  let seed = 0x9e3779b9;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const white = (seed / 0xffffffff) * 2 - 1;
    const t = i / sampleRate;
    data[i] = white * Math.exp(-t / 0.006);
  }
  return buffer;
}

export function createInstrumentAudioGraph(ctx: AudioContext): InstrumentAudioGraph {
  const dryBus = ctx.createGain();
  dryBus.gain.value = 1;

  const reverbSend = ctx.createGain();
  reverbSend.gain.value = VOICE_REVERB_WET['grand-piano'];

  const warmthEQ = ctx.createBiquadFilter();
  warmthEQ.type = 'peaking';
  warmthEQ.frequency.value = 220;
  warmthEQ.Q.value = 0.85;
  warmthEQ.gain.value = 2.0;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -8;
  compressor.knee.value = 12;
  compressor.ratio.value = 8;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.12;

  const masterGain = ctx.createGain();
  masterGain.gain.value = 0.85;

  dryBus.connect(warmthEQ);
  warmthEQ.connect(compressor);
  compressor.connect(masterGain);
  masterGain.connect(ctx.destination);

  let convolver: ConvolverNode | null = null;
  if (typeof ctx.createConvolver === 'function') {
    convolver = ctx.createConvolver();
    convolver.buffer = createImpulseResponse(ctx, 1.45);
    reverbSend.connect(convolver);
    convolver.connect(compressor);
  } else {
    reverbSend.connect(compressor);
  }

  return {
    ctx,
    dryBus,
    reverbSend,
    convolver,
    warmthEQ,
    compressor,
    masterGain,
    hammerNoiseBuffer: createHammerNoiseBuffer(ctx),
    grandBassWave: createWaveFromImag(ctx, GRAND_BASS_IMAG),
    grandLowMidWave: createWaveFromImag(ctx, GRAND_LOW_MID_IMAG),
    grandMidWave: createWaveFromImag(ctx, GRAND_MID_IMAG),
    grandTrebleWave: createWaveFromImag(ctx, GRAND_TREBLE_IMAG),
    organDrawbarWave: createWaveFromImag(ctx, ORGAN_DRAWBAR_IMAG),
  };
}

export function setGraphReverbWet(
  graph: InstrumentAudioGraph,
  voiceType: SynthVoice,
): void {
  const wet = VOICE_REVERB_WET[voiceType] ?? VOICE_REVERB_WET['grand-piano'];
  const now = graph.ctx.currentTime;
  if (typeof graph.reverbSend.gain.setTargetAtTime === 'function') {
    graph.reverbSend.gain.setTargetAtTime(wet, now, 0.02);
  } else {
    graph.reverbSend.gain.value = wet;
  }
}

export function disposeInstrumentAudioGraph(graph: InstrumentAudioGraph): void {
  const nodes: Array<AudioNode | null> = [
    graph.dryBus,
    graph.reverbSend,
    graph.convolver,
    graph.warmthEQ,
    graph.compressor,
    graph.masterGain,
  ];
  for (const node of nodes) {
    if (!node) continue;
    try {
      node.disconnect();
    } catch {
      // Ignore already disconnected nodes
    }
  }
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function cancelAndHold(param: AudioParam, time: number): void {
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(time);
    return;
  }
  const current = param.value;
  param.cancelScheduledValues(time);
  param.setValueAtTime(current, time);
}

function interpExponential(
  v0: number,
  v1: number,
  t0: number,
  t1: number,
  t: number,
): number {
  if (t <= t0) return v0;
  if (t >= t1 || t1 <= t0) return v1;
  const ratio = clamp((t - t0) / (t1 - t0), 0, 1);
  return Math.max(0.0001, v0 * Math.pow(Math.max(0.0001, v1) / Math.max(0.0001, v0), ratio));
}

function safeStopSource(tracked: TrackedSource, when: number): void {
  if (tracked.stopScheduled) return;
  tracked.stopScheduled = true;
  try {
    tracked.node.stop(when);
  } catch {
    // Ignore invalid state if node was already stopped
  }
}

function selectGrandWave(graph: InstrumentAudioGraph, midi: number): PeriodicWave {
  if (midi <= 43) return graph.grandBassWave;
  if (midi <= 59) return graph.grandLowMidWave;
  if (midi <= 77) return graph.grandMidWave;
  return graph.grandTrebleWave;
}

export function spawnVoice(
  graph: InstrumentAudioGraph,
  options: SpawnVoiceOptions,
): ActiveVoice {
  const { id, voiceType, midi, startTime, durationSec, onEnded } = options;
  const ctx = graph.ctx;
  const normVel = clamp(options.gainVel, 0.15, 1);
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  const pitchNorm = clamp((midi - 21) / 87, 0, 1);
  const sampleRate = ctx.sampleRate || 44100;
  const nyquistSafe = sampleRate * 0.45;
  const amp = 0.28 * Math.pow(normVel, 1.35) * (1.12 - 0.25 * pitchNorm);

  const voiceGain = ctx.createGain();
  voiceGain.gain.setValueAtTime(0.0001, startTime);

  const trackedSources: TrackedSource[] = [];
  const allNodes: AudioNode[] = [voiceGain];
  let primarySource: TrackedSource | null = null;

  let panner: StereoPannerNode | null = null;
  if (typeof ctx.createStereoPanner === 'function') {
    panner = ctx.createStereoPanner();
    panner.pan.value = clamp(((midi - 60) / 48) * 0.38, -0.38, 0.38);
    voiceGain.connect(panner);
    panner.connect(graph.dryBus);
    panner.connect(graph.reverbSend);
    allNodes.push(panner);
  } else {
    voiceGain.connect(graph.dryBus);
    voiceGain.connect(graph.reverbSend);
  }

  let defaultReleaseSec = 0.15;
  let maxLifetimeSec = 5.5;
  let safetyTimerId: ReturnType<typeof globalThis.setTimeout> | null = null;
  let released = false;
  let forceStopped = false;
  let cleanedUp = false;

  const clearSafetyTimer = () => {
    if (safetyTimerId !== null) {
      globalThis.clearTimeout(safetyTimerId);
      safetyTimerId = null;
    }
  };

  const cleanupNodes = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    clearSafetyTimer();
    for (const node of allNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    onEnded();
  };

  const registerOsc = (osc: OscillatorNode, isPrimary = false): TrackedSource => {
    const tracked: TrackedSource = { node: osc, stopScheduled: false };
    trackedSources.push(tracked);
    allNodes.push(osc);
    if (isPrimary) {
      primarySource = tracked;
      osc.onended = () => cleanupNodes();
    }
    osc.start(startTime);
    return tracked;
  };

  const registerTransientBuffer = (
    bufSrc: AudioBufferSourceNode,
    stopAt: number,
  ): TrackedSource => {
    const tracked: TrackedSource = { node: bufSrc, stopScheduled: true };
    trackedSources.push(tracked);
    allNodes.push(bufSrc);
    bufSrc.start(startTime);
    try {
      bufSrc.stop(stopAt);
    } catch {
      // Ignore stop errors
    }
    return tracked;
  };

  if (voiceType === 'grand-piano') {
    defaultReleaseSec = midi >= 89 ? 0.26 : 0.15;
    const promptDecay = 0.26 * Math.pow(0.45, pitchNorm);
    const bodyDecaySec = 5.4 * Math.pow(0.11, pitchNorm);
    maxLifetimeSec = bodyDecaySec + 0.04;

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.Q.value = 0.7;
    const startCutoff = Math.min(14000, freq * (3.5 + normVel * 9.5) + 500);
    const endCutoff = Math.max(120, Math.min(6500, freq * 2.1 + 220));
    toneFilter.frequency.setValueAtTime(startCutoff, startTime);
    toneFilter.frequency.exponentialRampToValueAtTime(
      endCutoff,
      startTime + Math.max(0.15, bodyDecaySec * 0.55),
    );
    toneFilter.connect(voiceGain);
    allNodes.push(toneFilter);

    const wave = selectGrandWave(graph, midi);

    const osc1 = ctx.createOscillator();
    osc1.setPeriodicWave(wave);
    osc1.frequency.setValueAtTime(freq, startTime);
    osc1.detune.setValueAtTime(-0.8, startTime);
    const g1 = ctx.createGain();
    g1.gain.value = 0.62;
    osc1.connect(g1);
    g1.connect(toneFilter);
    allNodes.push(g1);
    registerOsc(osc1, true);

    const osc2 = ctx.createOscillator();
    osc2.setPeriodicWave(wave);
    osc2.frequency.setValueAtTime(freq, startTime);
    osc2.detune.setValueAtTime(1.1, startTime);
    const g2 = ctx.createGain();
    g2.gain.value = 0.42;
    osc2.connect(g2);
    g2.connect(toneFilter);
    allNodes.push(g2);
    registerOsc(osc2);

    const inharm = 0.00012 * Math.pow(freq / 261.63, 1.2);
    const shimmerFreq = freq * 2 * Math.sqrt(1 + 4 * inharm);
    if (shimmerFreq < nyquistSafe) {
      const shimmerOsc = ctx.createOscillator();
      shimmerOsc.type = 'sine';
      shimmerOsc.frequency.setValueAtTime(shimmerFreq, startTime);
      const shimmerGain = ctx.createGain();
      shimmerGain.gain.setValueAtTime(0.11 * normVel, startTime);
      shimmerGain.gain.exponentialRampToValueAtTime(
        0.0001,
        startTime + Math.max(0.12, bodyDecaySec * 0.35),
      );
      shimmerOsc.connect(shimmerGain);
      shimmerGain.connect(toneFilter);
      allNodes.push(shimmerGain);
      registerOsc(shimmerOsc);
    }

    // Felt hammer strike transient
    const hammerSrc = ctx.createBufferSource();
    hammerSrc.buffer = graph.hammerNoiseBuffer;
    const hammerBP = ctx.createBiquadFilter();
    hammerBP.type = 'bandpass';
    hammerBP.frequency.value = clamp(freq * 3.2, 420, 3600);
    hammerBP.Q.value = 1.2;
    const hammerGain = ctx.createGain();
    hammerGain.gain.setValueAtTime(0.28 * normVel * normVel, startTime);
    hammerGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.028);
    hammerGain.gain.setValueAtTime(0, startTime + 0.032);
    hammerSrc.connect(hammerBP);
    hammerBP.connect(hammerGain);
    hammerGain.connect(voiceGain);
    allNodes.push(hammerBP, hammerGain);
    registerTransientBuffer(hammerSrc, startTime + 0.038);

    // Amplitude envelope
    const attackEnd = startTime + 0.004;
    const promptEnd = attackEnd + promptDecay;
    const sustainPeak = Math.max(0.0001, amp * 0.46);
    const bodyEnd = startTime + bodyDecaySec;

    if (durationSec !== undefined) {
      const effectiveDur = Math.max(0.04, durationSec);
      const releaseAt = startTime + effectiveDur;
      if (releaseAt <= attackEnd) {
        const peakAtRel = amp * clamp(effectiveDur / 0.004, 0.25, 1);
        voiceGain.gain.linearRampToValueAtTime(peakAtRel, releaseAt);
      } else if (releaseAt <= promptEnd) {
        voiceGain.gain.linearRampToValueAtTime(amp, attackEnd);
        const midVal = interpExponential(amp, sustainPeak, attackEnd, promptEnd, releaseAt);
        voiceGain.gain.exponentialRampToValueAtTime(midVal, releaseAt);
      } else if (releaseAt < bodyEnd) {
        voiceGain.gain.linearRampToValueAtTime(amp, attackEnd);
        voiceGain.gain.exponentialRampToValueAtTime(sustainPeak, promptEnd);
        const endVal = interpExponential(sustainPeak, 0.0001, promptEnd, bodyEnd, releaseAt);
        voiceGain.gain.exponentialRampToValueAtTime(endVal, releaseAt);
      } else {
        voiceGain.gain.linearRampToValueAtTime(amp, attackEnd);
        voiceGain.gain.exponentialRampToValueAtTime(sustainPeak, promptEnd);
        voiceGain.gain.exponentialRampToValueAtTime(0.0001, bodyEnd);
      }
      const stopAt =
        releaseAt < bodyEnd
          ? releaseAt + defaultReleaseSec + 0.04
          : bodyEnd + 0.04;
      if (releaseAt < bodyEnd) {
        voiceGain.gain.setTargetAtTime(0, releaseAt, defaultReleaseSec / 5);
        voiceGain.gain.setValueAtTime(0, releaseAt + defaultReleaseSec + 0.02);
      } else {
        voiceGain.gain.setValueAtTime(0, bodyEnd + 0.02);
      }
      for (const s of trackedSources) safeStopSource(s, stopAt);
      released = true;
    } else {
      voiceGain.gain.linearRampToValueAtTime(amp, attackEnd);
      voiceGain.gain.exponentialRampToValueAtTime(sustainPeak, promptEnd);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, bodyEnd);
      voiceGain.gain.setValueAtTime(0, bodyEnd + 0.02);
    }
  } else if (voiceType === 'synthesizer') {
    defaultReleaseSec = 0.18;
    maxLifetimeSec = 16.0;

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.Q.value = 2.6;
    const startCutoff = Math.min(11000, freq * (4.5 + normVel * 6) + 600);
    const endCutoff = Math.max(150, Math.min(3600, freq * 2.0 + 260));
    toneFilter.frequency.setValueAtTime(startCutoff, startTime);
    toneFilter.frequency.exponentialRampToValueAtTime(endCutoff, startTime + 0.3);
    toneFilter.connect(voiceGain);
    allNodes.push(toneFilter);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc1.detune.setValueAtTime(-6, startTime);
    const g1 = ctx.createGain();
    g1.gain.value = 0.36;
    osc1.connect(g1);
    g1.connect(toneFilter);
    allNodes.push(g1);
    registerOsc(osc1, true);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq, startTime);
    osc2.detune.setValueAtTime(6, startTime);
    const g2 = ctx.createGain();
    g2.gain.value = 0.36;
    osc2.connect(g2);
    g2.connect(toneFilter);
    allNodes.push(g2);
    registerOsc(osc2);

    if (midi >= 36) {
      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(freq * 0.5, startTime);
      const subGain = ctx.createGain();
      subGain.gain.value = 0.28;
      subOsc.connect(subGain);
      subGain.connect(toneFilter);
      allNodes.push(subGain);
      registerOsc(subOsc);
    }

    const attackEnd = startTime + 0.01;
    const decayEnd = startTime + 0.27;
    const sustainLvl = Math.max(0.0001, amp * 0.58);

    if (durationSec !== undefined) {
      const effectiveDur = Math.max(0.04, durationSec);
      const releaseAt = startTime + effectiveDur;
      if (releaseAt <= attackEnd) {
        voiceGain.gain.linearRampToValueAtTime(amp, releaseAt);
      } else if (releaseAt < decayEnd) {
        voiceGain.gain.linearRampToValueAtTime(amp, attackEnd);
        const valAtRel = interpExponential(amp, sustainLvl, attackEnd, decayEnd, releaseAt);
        voiceGain.gain.exponentialRampToValueAtTime(valAtRel, releaseAt);
      } else {
        voiceGain.gain.linearRampToValueAtTime(amp, attackEnd);
        voiceGain.gain.exponentialRampToValueAtTime(sustainLvl, decayEnd);
      }
      voiceGain.gain.setTargetAtTime(0, releaseAt, defaultReleaseSec / 5);
      voiceGain.gain.setValueAtTime(0, releaseAt + defaultReleaseSec + 0.02);
      const stopAt = releaseAt + defaultReleaseSec + 0.04;
      for (const s of trackedSources) safeStopSource(s, stopAt);
      released = true;
    } else {
      voiceGain.gain.linearRampToValueAtTime(amp, attackEnd);
      voiceGain.gain.exponentialRampToValueAtTime(sustainLvl, decayEnd);
    }
  } else if (voiceType === 'organ') {
    defaultReleaseSec = 0.065;
    maxLifetimeSec = 16.0;

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = 5200;
    toneFilter.Q.value = 0.5;
    toneFilter.connect(voiceGain);
    allNodes.push(toneFilter);

    const mainOsc = ctx.createOscillator();
    mainOsc.setPeriodicWave(graph.organDrawbarWave);
    mainOsc.frequency.setValueAtTime(freq, startTime);
    const mainGain = ctx.createGain();
    mainGain.gain.value = 0.72;
    mainOsc.connect(mainGain);
    mainGain.connect(toneFilter);
    allNodes.push(mainGain);
    registerOsc(mainOsc, true);

    let subOsc: OscillatorNode | null = null;
    if (midi >= 33) {
      subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(freq * 0.5, startTime);
      const subGain = ctx.createGain();
      subGain.gain.value = 0.38;
      subOsc.connect(subGain);
      subGain.connect(toneFilter);
      allNodes.push(subGain);
      registerOsc(subOsc);
    }

    // Subtle rotary vibrato LFO
    const lfoOsc = ctx.createOscillator();
    lfoOsc.type = 'sine';
    lfoOsc.frequency.setValueAtTime(5.6, startTime);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 4.5;
    lfoOsc.connect(lfoGain);
    lfoGain.connect(mainOsc.detune);
    if (subOsc) {
      lfoGain.connect(subOsc.detune);
    }
    allNodes.push(lfoGain);
    registerOsc(lfoOsc);

    // Subtle 7ms organ key click
    const clickSrc = ctx.createBufferSource();
    clickSrc.buffer = graph.hammerNoiseBuffer;
    const clickBP = ctx.createBiquadFilter();
    clickBP.type = 'bandpass';
    clickBP.frequency.value = 2400;
    clickBP.Q.value = 2.5;
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.2 * normVel, startTime);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.009);
    clickGain.gain.setValueAtTime(0, startTime + 0.012);
    clickSrc.connect(clickBP);
    clickBP.connect(clickGain);
    clickGain.connect(voiceGain);
    allNodes.push(clickBP, clickGain);
    registerTransientBuffer(clickSrc, startTime + 0.016);

    const attackEnd = startTime + 0.007;
    const organLvl = amp * 0.92;
    if (durationSec !== undefined) {
      const effectiveDur = Math.max(0.04, durationSec);
      const releaseAt = startTime + effectiveDur;
      voiceGain.gain.linearRampToValueAtTime(organLvl, Math.min(attackEnd, releaseAt));
      voiceGain.gain.setTargetAtTime(0, releaseAt, defaultReleaseSec / 5);
      voiceGain.gain.setValueAtTime(0, releaseAt + defaultReleaseSec + 0.02);
      const stopAt = releaseAt + defaultReleaseSec + 0.04;
      for (const s of trackedSources) safeStopSource(s, stopAt);
      released = true;
    } else {
      voiceGain.gain.linearRampToValueAtTime(organLvl, attackEnd);
    }
  } else {
    // electric-piano (Rhodes-style FM)
    defaultReleaseSec = 0.16;
    const bodyDecaySec = 3.2 * Math.pow(0.25, pitchNorm);
    maxLifetimeSec = bodyDecaySec + 0.04;

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = 6200;
    toneFilter.Q.value = 0.6;
    toneFilter.connect(voiceGain);
    allNodes.push(toneFilter);

    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, startTime);
    const carrierGain = ctx.createGain();
    carrierGain.gain.value = 0.82;
    carrier.connect(carrierGain);
    carrierGain.connect(toneFilter);
    allNodes.push(carrierGain);
    registerOsc(carrier, true);

    const modulator = ctx.createOscillator();
    modulator.type = 'sine';
    modulator.frequency.setValueAtTime(freq * 2, startTime);
    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(freq * (1.8 + normVel * 2.4), startTime);
    modGain.gain.exponentialRampToValueAtTime(
      Math.max(1, freq * 0.15),
      startTime + 0.35,
    );
    modulator.connect(modGain);
    modGain.connect(carrier.frequency);
    allNodes.push(modGain);
    registerOsc(modulator);

    const tineFreq = freq * 7;
    if (tineFreq < nyquistSafe) {
      const tineOsc = ctx.createOscillator();
      tineOsc.type = 'sine';
      tineOsc.frequency.setValueAtTime(tineFreq, startTime);
      const tineGain = ctx.createGain();
      tineGain.gain.setValueAtTime(0.12 * normVel, startTime);
      tineGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.09);
      tineOsc.connect(tineGain);
      tineGain.connect(voiceGain);
      allNodes.push(tineGain);
      registerOsc(tineOsc);
    }

    const attackEnd = startTime + 0.003;
    const promptEnd = startTime + 0.18;
    const sustainPeak = Math.max(0.0001, amp * 0.42);
    const bodyEnd = startTime + bodyDecaySec;

    if (durationSec !== undefined) {
      const effectiveDur = Math.max(0.04, durationSec);
      const releaseAt = startTime + effectiveDur;
      if (releaseAt <= attackEnd) {
        voiceGain.gain.linearRampToValueAtTime(amp, releaseAt);
      } else if (releaseAt <= promptEnd) {
        voiceGain.gain.linearRampToValueAtTime(amp, attackEnd);
        const midVal = interpExponential(amp, sustainPeak, attackEnd, promptEnd, releaseAt);
        voiceGain.gain.exponentialRampToValueAtTime(midVal, releaseAt);
      } else if (releaseAt < bodyEnd) {
        voiceGain.gain.linearRampToValueAtTime(amp, attackEnd);
        voiceGain.gain.exponentialRampToValueAtTime(sustainPeak, promptEnd);
        const endVal = interpExponential(sustainPeak, 0.0001, promptEnd, bodyEnd, releaseAt);
        voiceGain.gain.exponentialRampToValueAtTime(endVal, releaseAt);
      } else {
        voiceGain.gain.linearRampToValueAtTime(amp, attackEnd);
        voiceGain.gain.exponentialRampToValueAtTime(sustainPeak, promptEnd);
        voiceGain.gain.exponentialRampToValueAtTime(0.0001, bodyEnd);
      }
      const stopAt =
        releaseAt < bodyEnd
          ? releaseAt + defaultReleaseSec + 0.04
          : bodyEnd + 0.04;
      if (releaseAt < bodyEnd) {
        voiceGain.gain.setTargetAtTime(0, releaseAt, defaultReleaseSec / 5);
        voiceGain.gain.setValueAtTime(0, releaseAt + defaultReleaseSec + 0.02);
      } else {
        voiceGain.gain.setValueAtTime(0, bodyEnd + 0.02);
      }
      for (const s of trackedSources) safeStopSource(s, stopAt);
      released = true;
    } else {
      voiceGain.gain.linearRampToValueAtTime(amp, attackEnd);
      voiceGain.gain.exponentialRampToValueAtTime(sustainPeak, promptEnd);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, bodyEnd);
      voiceGain.gain.setValueAtTime(0, bodyEnd + 0.02);
    }
  }

  const release = (releaseSecOverride?: number) => {
    if (released || forceStopped || cleanedUp) return;
    released = true;
    clearSafetyTimer();

    const rel = Math.max(0.015, releaseSecOverride ?? defaultReleaseSec);
    const t = Math.max(ctx.currentTime, startTime + 0.02);
    cancelAndHold(voiceGain.gain, t);
    voiceGain.gain.setTargetAtTime(0, t, rel / 5);
    voiceGain.gain.setValueAtTime(0, t + rel + 0.02);

    const stopAt = t + rel + 0.04;
    for (const src of trackedSources) {
      safeStopSource(src, stopAt);
    }

    // Fallback cleanup in case onended does not fire in mock/offline environments
    if (!primarySource) {
      cleanupNodes();
    }
  };

  const forceStop = (fadeSec = 0.02) => {
    if (forceStopped || cleanedUp) return;
    forceStopped = true;
    released = true;
    clearSafetyTimer();

    const now = ctx.currentTime;
    const fade = Math.max(0.005, fadeSec);

    if (startTime > now) {
      // Scheduled future note cancelled before sounding: zero & disconnect immediately
      voiceGain.gain.cancelScheduledValues(0);
      voiceGain.gain.setValueAtTime(0, now);
      for (const src of trackedSources) {
        safeStopSource(src, now + 0.005);
      }
      cleanupNodes();
      return;
    }

    cancelAndHold(voiceGain.gain, now);
    voiceGain.gain.setTargetAtTime(0, now, fade / 4);
    voiceGain.gain.setValueAtTime(0, now + fade + 0.01);

    for (const src of trackedSources) {
      safeStopSource(src, now + fade + 0.015);
    }

    if (typeof window !== 'undefined') {
      window.setTimeout(() => cleanupNodes(), Math.ceil((fade + 0.04) * 1000));
    } else {
      cleanupNodes();
    }
  };

  // Safety auto-release ceiling for interactive held notes in case a keyup/pointerup is lost
  if (durationSec === undefined) {
    safetyTimerId = globalThis.setTimeout(
      () => release(defaultReleaseSec),
      Math.round(maxLifetimeSec * 1000),
    );
    const maybeUnref = safetyTimerId as unknown as { unref?: () => void };
    if (typeof maybeUnref?.unref === 'function') {
      maybeUnref.unref();
    }
  }

  return {
    id,
    midi,
    voiceType,
    startTime,
    get isReleased() {
      return released;
    },
    release,
    forceStop,
  };
}
