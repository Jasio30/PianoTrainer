import * as Tone from 'tone';
import { Note } from 'tonal';
import type { NoteDuration, SightReadingMeasure, SynthVoice } from '../engine/types';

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

class LocalAudioEngine {
  private limiter: Tone.Limiter | null = null;
  private filter: Tone.Filter | null = null;
  private reverb: Tone.Reverb | null = null;
  private studioSynth: Tone.PolySynth | null = null;
  private electricSynth: Tone.PolySynth | null = null;
  private metroHigh: Tone.MembraneSynth | null = null;
  private metroLow: Tone.MembraneSynth | null = null;

  private metroLoopId: number | null = null;
  private scheduledEventIds: number[] = [];
  private activeHeldNotes = new Map<number, { name: string; synth: Tone.PolySynth }>();

  private started = false;
  private muted = false;
  private autoMutedForMic = false;
  private synthVoice: SynthVoice = 'studio-piano';
  private playbackTimers: number[] = [];

  async ensureStarted(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    try {
      if (Tone.getContext().state !== 'running') {
        await Tone.start();
      }
      if (!this.started) {
        this.initAudioGraph();
        this.started = true;
      }
      return true;
    } catch {
      return false;
    }
  }

  private initAudioGraph(): void {
    this.limiter = new Tone.Limiter(-2).toDestination();

    this.reverb = new Tone.Reverb({
      decay: 1.5,
      wet: 0.16,
    }).connect(this.limiter);

    this.filter = new Tone.Filter({
      type: 'lowpass',
      frequency: 4200,
      rolloff: -12,
    }).connect(this.reverb);

    this.studioSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: {
        type: 'custom',
        partials: [1, 0.5, 0.28, 0.16, 0.08, 0.04],
      },
      envelope: {
        attack: 0.005,
        decay: 1.35,
        sustain: 0.14,
        release: 0.95,
      },
      volume: -8,
    });
    this.studioSynth.maxPolyphony = 16;
    this.studioSynth.connect(this.filter);

    this.electricSynth = new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 2,
      modulationIndex: 2.2,
      oscillator: { type: 'sine' },
      envelope: {
        attack: 0.004,
        decay: 0.9,
        sustain: 0.2,
        release: 0.75,
      },
      modulation: { type: 'triangle' },
      modulationEnvelope: {
        attack: 0.002,
        decay: 0.35,
        sustain: 0.05,
        release: 0.3,
      },
      volume: -9,
    });
    this.electricSynth.maxPolyphony = 16;
    this.electricSynth.connect(this.filter);

    this.metroHigh = new Tone.MembraneSynth({
      pitchDecay: 0.014,
      octaves: 3,
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.001, decay: 0.055, sustain: 0, release: 0.03 },
      volume: -7,
    }).connect(this.limiter);

    this.metroLow = new Tone.MembraneSynth({
      pitchDecay: 0.014,
      octaves: 2,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.045, sustain: 0, release: 0.03 },
      volume: -12,
    }).connect(this.limiter);
  }

  private getActiveSynth(): Tone.PolySynth | null {
    return this.synthVoice === 'electric-piano'
      ? this.electricSynth
      : this.studioSynth;
  }

  setSynthVoice(voice: SynthVoice): void {
    if (this.synthVoice === voice) return;
    this.releaseAll();
    this.synthVoice = voice;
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

  private midiToName(midi: number): string {
    return Note.fromMidi(midi) || 'C4';
  }

  async playNote(midi: number, durationSec = 0.55, bypassMicMute = false): Promise<void> {
    if (this.muted || (!bypassMicMute && this.autoMutedForMic)) return;
    const ok = await this.ensureStarted();
    const synth = this.getActiveSynth();
    if (!ok || !synth) return;
    synth.triggerAttackRelease(this.midiToName(midi), durationSec, Tone.now(), 0.78);
  }

  async playChord(midis: number[], durationSec = 0.9, bypassMicMute = false): Promise<void> {
    if (this.muted || (!bypassMicMute && this.autoMutedForMic) || midis.length === 0) return;
    const ok = await this.ensureStarted();
    const synth = this.getActiveSynth();
    if (!ok || !synth) return;
    const names = midis.map((m) => this.midiToName(m));
    synth.triggerAttackRelease(names, durationSec, Tone.now(), 0.72);
  }

  async playMelodicSequence(
    midis: number[],
    stepSec = 0.44,
    bypassMicMute = false,
    onStep?: (index: number) => void,
  ): Promise<void> {
    this.clearScheduledPlayback();
    if (this.muted || (!bypassMicMute && this.autoMutedForMic) || midis.length === 0) return;
    const ok = await this.ensureStarted();
    const synth = this.getActiveSynth();
    if (!ok || !synth) return;

    const now = Tone.now() + 0.04;
    midis.forEach((m, idx) => {
      const t = now + idx * stepSec;
      synth.triggerAttackRelease(this.midiToName(m), stepSec * 0.85, t, 0.78);
      if (onStep) {
        const timer = window.setTimeout(() => onStep(idx), Math.round((idx * stepSec + 0.04) * 1000));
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
    const ok = await this.ensureStarted();
    const synth = this.getActiveSynth();
    if (!ok || !synth) return;

    const secPerBeat = 60 / Math.max(40, Math.min(200, bpm));
    const startSec = Tone.now() + 0.06;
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
          synth.triggerAttackRelease(
            this.midiToName(ev.midi),
            Math.max(0.12, durSec * 0.88),
            whenSec,
            0.78,
          );
        }
        const idxSnapshot = globalIdx;
        if (options?.onNoteStep) {
          const msDelay = Math.max(0, Math.round((whenSec - Tone.now()) * 1000));
          const timer = window.setTimeout(() => options.onNoteStep?.(idxSnapshot), msDelay);
          this.playbackTimers.push(timer);
        }
        beatCursor += durBeats;
        globalIdx += 1;
      }
    }

    if (options?.onDone) {
      const totalMs = Math.round((beatCursor * secPerBeat + 0.15) * 1000);
      const doneTimer = window.setTimeout(() => options.onDone?.(), totalMs);
      this.playbackTimers.push(doneTimer);
    }
  }

  clearScheduledPlayback(): void {
    for (const id of this.playbackTimers) {
      window.clearTimeout(id);
    }
    this.playbackTimers = [];
  }

  async noteOn(midi: number, velocity = 90): Promise<void> {
    if (this.isEffectivelyMuted()) return;
    const ok = await this.ensureStarted();
    const synth = this.getActiveSynth();
    if (!ok || !synth) return;

    const name = this.midiToName(midi);
    const prev = this.activeHeldNotes.get(midi);
    if (prev) {
      prev.synth.triggerRelease(prev.name, Tone.now());
    }
    this.activeHeldNotes.set(midi, { name, synth });
    const normVel = Math.max(0.15, Math.min(1, velocity / 127));
    synth.triggerAttack(name, Tone.now(), normVel);
  }

  noteOff(midi: number): void {
    const held = this.activeHeldNotes.get(midi);
    if (!held) return;
    this.activeHeldNotes.delete(midi);
    held.synth.triggerRelease(held.name, Tone.now());
  }

  releaseAll(): void {
    this.activeHeldNotes.clear();
    this.studioSynth?.releaseAll();
    this.electricSynth?.releaseAll();
  }

  playMetronomeClick(accent: boolean): void {
    if (this.muted) return;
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
    const ok = await this.ensureStarted();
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
