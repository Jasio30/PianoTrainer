import * as Tone from 'tone';
import { normalizeSynthVoice } from '../engine/moduleCatalog';
import type { NoteDuration, SightReadingMeasure, SynthVoice } from '../engine/types';
import {
  type ActiveVoice,
  type InstrumentAudioGraph,
  createInstrumentAudioGraph,
  disposeInstrumentAudioGraph,
  setGraphReverbWet,
  spawnVoice,
} from './voiceSynthesizer';

const MAX_POLYPHONY = 24;

function durationToBeats(dur: NoteDuration): number {
  switch (dur) {
    case 'w':
      return 4;
    case 'hd':
      return 3;
    case 'h':
      return 2;
    case 'qd':
      return 1.5;
    case 'q':
      return 1;
    case '8d':
      return 0.75;
    case '8':
      return 0.5;
    case '16':
      return 0.25;
  }
}

function createNativeAudioContext(): AudioContext {
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) {
    throw new Error('Web Audio API is not supported in this browser.');
  }
  return new Ctor({ latencyHint: 'interactive' });
}

interface HeldNoteToken {
  midi: number;
  released: boolean;
  superseded: boolean;
  voice: ActiveVoice | null;
}

export class LocalAudioEngine {
  private readonly createAudioCtx?: () => AudioContext;
  private graph: InstrumentAudioGraph | null = null;
  private initPromise: Promise<boolean> | null = null;

  private metroHigh: Tone.MembraneSynth | null = null;
  private metroLow: Tone.MembraneSynth | null = null;
  private metroStarted = false;
  private metroLoopId: number | null = null;
  private scheduledEventIds: number[] = [];

  private nextVoiceId = 1;
  private activeVoices = new Map<number, ActiveVoice>();
  private scheduledVoices = new Set<ActiveVoice>();
  private heldTokens = new Map<number, HeldNoteToken>();

  private muted = false;
  private autoMutedForMic = false;
  private synthVoice: SynthVoice = 'grand-piano';
  private playbackTimers: ReturnType<typeof globalThis.setTimeout>[] = [];
  private playbackEpoch = 0;

  constructor(createAudioCtx?: () => AudioContext) {
    this.createAudioCtx = createAudioCtx;
  }

  private async ensureInstrumentReady(): Promise<boolean> {
    if (!this.createAudioCtx && typeof window === 'undefined') return false;
    if (this.graph && this.graph.ctx.state === 'running') {
      return true;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      try {
        if (!this.graph) {
          const ctx = this.createAudioCtx
            ? this.createAudioCtx()
            : createNativeAudioContext();
          this.graph = createInstrumentAudioGraph(ctx);
          setGraphReverbWet(this.graph, this.synthVoice);
        }
        if (this.graph.ctx.state !== 'running') {
          await this.graph.ctx.resume();
        }
        return this.graph.ctx.state === 'running';
      } catch {
        return false;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  private async ensureMetronomeReady(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    try {
      if (Tone.getContext().state !== 'running') {
        await Tone.start();
      }
      if (!this.metroStarted) {
        this.metroHigh = new Tone.MembraneSynth({
          pitchDecay: 0.014,
          octaves: 3,
          oscillator: { type: 'triangle' },
          envelope: { attack: 0.001, decay: 0.055, sustain: 0, release: 0.03 },
          volume: -7,
        }).toDestination();

        this.metroLow = new Tone.MembraneSynth({
          pitchDecay: 0.014,
          octaves: 2,
          oscillator: { type: 'sine' },
          envelope: { attack: 0.001, decay: 0.045, sustain: 0, release: 0.03 },
          volume: -12,
        }).toDestination();
        this.metroStarted = true;
      }
      return true;
    } catch {
      return false;
    }
  }

  async ensureStarted(): Promise<boolean> {
    const instOk = await this.ensureInstrumentReady();
    if (!instOk) return false;
    if (typeof window !== 'undefined') {
      void this.ensureMetronomeReady();
    }
    return true;
  }

  private spawnManagedVoice(opts: {
    voiceType: SynthVoice;
    midi: number;
    gainVel: number;
    startTime: number;
    durationSec?: number;
    isScheduled?: boolean;
  }): ActiveVoice | null {
    if (!this.graph) return null;

    // Steal oldest voice when at polyphony limit (preferring voices already in release)
    while (this.activeVoices.size >= MAX_POLYPHONY) {
      let victim: ActiveVoice | undefined;
      for (const v of this.activeVoices.values()) {
        if (v.isReleased) {
          victim = v;
          break;
        }
      }
      if (!victim) {
        victim = this.activeVoices.values().next().value;
      }
      if (!victim) break;
      this.activeVoices.delete(victim.id);
      this.scheduledVoices.delete(victim);
      victim.forceStop(0.015);
    }

    const id = this.nextVoiceId++;
    const voice = spawnVoice(this.graph, {
      id,
      voiceType: opts.voiceType,
      midi: opts.midi,
      gainVel: opts.gainVel,
      startTime: opts.startTime,
      durationSec: opts.durationSec,
      onEnded: () => {
        this.activeVoices.delete(id);
        this.scheduledVoices.delete(voice);
      },
    });

    this.activeVoices.set(id, voice);
    if (opts.isScheduled) {
      this.scheduledVoices.add(voice);
    }
    return voice;
  }

  private dampSamePitchVoices(midi: number): void {
    for (const voice of Array.from(this.activeVoices.values())) {
      if (voice.midi === midi) {
        this.activeVoices.delete(voice.id);
        this.scheduledVoices.delete(voice);
        voice.forceStop(0.025);
      }
    }
  }

  setSynthVoice(voice: SynthVoice): void {
    const normalized = normalizeSynthVoice(voice);
    if (this.synthVoice === normalized) return;
    this.releaseAll();
    this.synthVoice = normalized;
    if (this.graph) {
      setGraphReverbWet(this.graph, normalized);
    }
  }

  getSynthVoice(): SynthVoice {
    return this.synthVoice;
  }

  getActiveHeldCount(): number {
    return this.heldTokens.size;
  }

  getActiveVoiceCount(): number {
    return this.activeVoices.size;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.isEffectivelyMuted()) {
      this.releaseAll();
    }
  }

  setAutoMutedForMic(muted: boolean): void {
    this.autoMutedForMic = muted;
    if (this.isEffectivelyMuted()) {
      this.releaseAll();
    }
  }

  isEffectivelyMuted(): boolean {
    return this.muted || this.autoMutedForMic;
  }

  async playNote(
    midi: number,
    durationSec = 0.55,
    bypassMicMute = false,
  ): Promise<void> {
    if (this.muted || (!bypassMicMute && this.autoMutedForMic)) return;
    const ok = await this.ensureInstrumentReady();
    if (!ok || !this.graph) return;
    this.dampSamePitchVoices(midi);
    this.spawnManagedVoice({
      voiceType: this.synthVoice,
      midi,
      gainVel: 0.78,
      startTime: this.graph.ctx.currentTime,
      durationSec,
    });
  }

  async playChord(
    midis: number[],
    durationSec = 0.9,
    bypassMicMute = false,
  ): Promise<void> {
    if (
      this.muted ||
      (!bypassMicMute && this.autoMutedForMic) ||
      midis.length === 0
    ) {
      return;
    }
    const ok = await this.ensureInstrumentReady();
    if (!ok || !this.graph) return;
    const now = this.graph.ctx.currentTime;
    const uniqueMidis = Array.from(new Set(midis));
    for (const midi of uniqueMidis) {
      this.dampSamePitchVoices(midi);
      this.spawnManagedVoice({
        voiceType: this.synthVoice,
        midi,
        gainVel: 0.72,
        startTime: now,
        durationSec,
      });
    }
  }

  async playMelodicSequence(
    midis: number[],
    stepSec = 0.44,
    bypassMicMute = false,
    onStep?: (index: number) => void,
  ): Promise<void> {
    this.clearScheduledPlayback();
    if (
      this.muted ||
      (!bypassMicMute && this.autoMutedForMic) ||
      midis.length === 0
    ) {
      return;
    }
    const epoch = this.playbackEpoch;
    const ok = await this.ensureInstrumentReady();
    if (!ok || !this.graph || epoch !== this.playbackEpoch) return;

    const now = this.graph.ctx.currentTime + 0.04;
    midis.forEach((midi, idx) => {
      if (!this.graph) return;
      const when = now + idx * stepSec;
      this.spawnManagedVoice({
        voiceType: this.synthVoice,
        midi,
        gainVel: 0.78,
        startTime: when,
        durationSec: Math.max(0.12, stepSec * 0.85),
        isScheduled: true,
      });
      if (onStep) {
        const timer = globalThis.setTimeout(
          () => onStep(idx),
          Math.round((idx * stepSec + 0.04) * 1000),
        );
        this.playbackTimers.push(timer);
      }
    });
  }

  async playMeasures(
    measures: SightReadingMeasure[],
    bpm: number,
    options?: {
      bypassMicMute?: boolean;
      onNoteStep?: (globalIndex: number) => void;
      onDone?: () => void;
    },
  ): Promise<void> {
    this.clearScheduledPlayback();
    if (this.muted || (!options?.bypassMicMute && this.autoMutedForMic)) return;
    const epoch = this.playbackEpoch;
    const ok = await this.ensureInstrumentReady();
    if (!ok || !this.graph || epoch !== this.playbackEpoch) return;

    const secPerBeat = 60 / Math.max(40, Math.min(200, bpm));
    const startSec = this.graph.ctx.currentTime + 0.06;
    let beatCursor = 0;
    let globalIdx = 0;

    for (const measure of measures) {
      const events =
        measure.trebleEvents.length > 0 ? measure.trebleEvents : measure.bassEvents;
      for (const ev of events) {
        const durBeats = durationToBeats(ev.duration);
        const durSec = durBeats * secPerBeat;
        const whenSec = startSec + beatCursor * secPerBeat;
        if (!ev.isRest) {
          this.spawnManagedVoice({
            voiceType: this.synthVoice,
            midi: ev.midi,
            gainVel: 0.78,
            startTime: whenSec,
            durationSec: Math.max(0.12, durSec * 0.88),
            isScheduled: true,
          });
        }
        const idxSnapshot = globalIdx;
        if (options?.onNoteStep) {
          const msDelay = Math.max(
            0,
            Math.round((whenSec - this.graph.ctx.currentTime) * 1000),
          );
          const timer = globalThis.setTimeout(
            () => options.onNoteStep?.(idxSnapshot),
            msDelay,
          );
          this.playbackTimers.push(timer);
        }
        beatCursor += durBeats;
        globalIdx += 1;
      }
    }

    if (options?.onDone) {
      const totalMs = Math.round((beatCursor * secPerBeat + 0.15) * 1000);
      const doneTimer = globalThis.setTimeout(() => options.onDone?.(), totalMs);
      this.playbackTimers.push(doneTimer);
    }
  }

  clearScheduledPlayback(): void {
    this.playbackEpoch += 1;
    for (const id of this.playbackTimers) {
      globalThis.clearTimeout(id);
    }
    this.playbackTimers = [];

    for (const voice of Array.from(this.scheduledVoices)) {
      this.scheduledVoices.delete(voice);
      this.activeVoices.delete(voice.id);
      voice.forceStop(0.02);
    }
  }

  async noteOn(midi: number, velocity = 90): Promise<void> {
    if (this.isEffectivelyMuted()) return;

    const gainVel = Math.max(0.15, Math.min(1, velocity / 127));

    // Register token synchronously BEFORE awaiting resume() so a fast noteOff is never missed
    const prevToken = this.heldTokens.get(midi);
    if (prevToken) {
      prevToken.released = true;
      prevToken.superseded = true;
      if (prevToken.voice) {
        this.activeVoices.delete(prevToken.voice.id);
        prevToken.voice.forceStop(0.025);
      }
    }

    const token: HeldNoteToken = {
      midi,
      released: false,
      superseded: false,
      voice: null,
    };
    this.heldTokens.set(midi, token);

    // Fast synchronous path when context is already running
    if (this.graph && this.graph.ctx.state === 'running') {
      this.dampSamePitchVoices(midi);
      const voice = this.spawnManagedVoice({
        voiceType: this.synthVoice,
        midi,
        gainVel,
        startTime: this.graph.ctx.currentTime,
      });
      token.voice = voice;
      return;
    }

    const ok = await this.ensureInstrumentReady();
    if (!ok || !this.graph) {
      if (this.heldTokens.get(midi) === token) {
        this.heldTokens.delete(midi);
      }
      return;
    }

    if (token.superseded || this.isEffectivelyMuted()) {
      if (this.heldTokens.get(midi) === token) {
        this.heldTokens.delete(midi);
      }
      return;
    }

    this.dampSamePitchVoices(midi);

    if (token.released) {
      // User already released key while context was resuming: play brief finite pluck, never stick
      this.spawnManagedVoice({
        voiceType: this.synthVoice,
        midi,
        gainVel,
        startTime: this.graph.ctx.currentTime,
        durationSec: 0.18,
      });
      return;
    }

    const voice = this.spawnManagedVoice({
      voiceType: this.synthVoice,
      midi,
      gainVel,
      startTime: this.graph.ctx.currentTime,
    });
    token.voice = voice;
  }

  noteOff(midi: number): void {
    const token = this.heldTokens.get(midi);
    if (!token) return;
    this.heldTokens.delete(midi);
    token.released = true;
    if (token.voice) {
      token.voice.release();
    }
  }

  releaseAll(): void {
    for (const token of this.heldTokens.values()) {
      token.released = true;
      token.superseded = true;
    }
    this.heldTokens.clear();
    this.clearScheduledPlayback();

    for (const voice of Array.from(this.activeVoices.values())) {
      this.activeVoices.delete(voice.id);
      voice.forceStop(0.03);
    }
  }

  dispose(): void {
    this.releaseAll();
    this.stopMetronome();
    if (this.graph) {
      disposeInstrumentAudioGraph(this.graph);
      this.graph = null;
    }
  }

  playMetronomeClick(accent: boolean): void {
    if (this.muted) return;
    if (!this.metroStarted) {
      void this.ensureMetronomeReady();
      return;
    }
    if (accent) {
      this.metroHigh?.triggerAttackRelease('C5', '32n', Tone.now(), 0.9);
    } else {
      this.metroLow?.triggerAttackRelease('G4', '32n', Tone.now(), 0.65);
    }
  }

  async startMetronome(
    bpm: number,
    beatsPerBar: number,
    onBeat: (beatIndex: number, nowPerfMs: number) => void,
  ): Promise<void> {
    const ok = await this.ensureMetronomeReady();
    if (!ok) return;
    this.stopMetronome();

    const transport = Tone.getTransport();
    transport.bpm.value = Math.max(40, Math.min(200, bpm));

    let beatIndex = 0;
    this.metroLoopId = transport.scheduleRepeat((time) => {
      const isBeatOne = beatIndex % beatsPerBar === 0;
      if (!this.muted) {
        if (isBeatOne) {
          this.metroHigh?.triggerAttackRelease('C5', '32n', time, 0.9);
        } else {
          this.metroLow?.triggerAttackRelease('G4', '32n', time, 0.65);
        }
      }
      const currentBeat = beatIndex;
      beatIndex += 1;
      Tone.getDraw().schedule(() => {
        onBeat(currentBeat, performance.now());
      }, time);
    }, '4n');

    transport.start('+0.05');
  }

  stopMetronome(): void {
    if (typeof window === 'undefined' || !this.metroStarted) return;
    const transport = Tone.getTransport();
    if (this.metroLoopId !== null) {
      transport.clear(this.metroLoopId);
      this.metroLoopId = null;
    }
    for (const id of this.scheduledEventIds) {
      transport.clear(id);
    }
    this.scheduledEventIds = [];
    transport.stop();
    transport.cancel(0);
  }
}

export const audioEngine = new LocalAudioEngine();
