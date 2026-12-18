import { afterEach, describe, expect, it } from 'vitest';
import { LocalAudioEngine } from '../audioEngine';

interface MockAudioParam {
  value: number;
  events: Array<{ op: string; val?: number; time: number }>;
  setValueAtTime(val: number, time: number): void;
  linearRampToValueAtTime(val: number, time: number): void;
  exponentialRampToValueAtTime(val: number, time: number): void;
  setTargetAtTime(val: number, time: number, tc: number): void;
  cancelScheduledValues(time: number): void;
  cancelAndHoldAtTime(time: number): void;
}

function createMockParam(initial = 0): MockAudioParam {
  const param: MockAudioParam = {
    value: initial,
    events: [],
    setValueAtTime(val, time) {
      param.value = val;
      param.events.push({ op: 'setValueAtTime', val, time });
    },
    linearRampToValueAtTime(val, time) {
      param.value = val;
      param.events.push({ op: 'linearRamp', val, time });
    },
    exponentialRampToValueAtTime(val, time) {
      if (val <= 0) {
        throw new RangeError(`exponentialRampToValueAtTime requires positive value, got ${val}`);
      }
      param.value = val;
      param.events.push({ op: 'expRamp', val, time });
    },
    setTargetAtTime(val, time) {
      param.events.push({ op: 'setTarget', val, time });
    },
    cancelScheduledValues(time) {
      param.events = param.events.filter((e) => e.time < time);
    },
    cancelAndHoldAtTime(time) {
      param.events = param.events.filter((e) => e.time <= time);
    },
  };
  return param;
}

interface MockSourceRecord {
  kind: 'osc' | 'buffer';
  startedAt: number | null;
  stoppedAt: number | null;
  stopCalls: number;
  disconnected: boolean;
  onended: (() => void) | null;
}

function createMockAudioContext(initialState: 'suspended' | 'running' = 'running') {
  let state: 'suspended' | 'running' = initialState;
  let resumeResolver: (() => void) | null = null;
  const sources: MockSourceRecord[] = [];
  const gains: Array<{ gain: MockAudioParam }> = [];

  const mockCtx = {
    get state() {
      return state;
    },
    currentTime: 10.0,
    sampleRate: 44100,
    destination: { connect() {}, disconnect() {} },
    resume() {
      if (state === 'running') return Promise.resolve();
      return new Promise<void>((resolve) => {
        resumeResolver = () => {
          state = 'running';
          resolve();
        };
      });
    },
    createGain() {
      const gainNode = {
        gain: createMockParam(1),
        connect() {
          return this;
        },
        disconnect() {},
      };
      gains.push(gainNode);
      return gainNode;
    },
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: createMockParam(350),
        Q: createMockParam(1),
        gain: createMockParam(0),
        connect() {
          return this;
        },
        disconnect() {},
      };
    },
    createDynamicsCompressor() {
      return {
        threshold: createMockParam(-24),
        knee: createMockParam(30),
        ratio: createMockParam(12),
        attack: createMockParam(0.003),
        release: createMockParam(0.25),
        connect() {
          return this;
        },
        disconnect() {},
      };
    },
    createConvolver() {
      return {
        buffer: null,
        connect() {
          return this;
        },
        disconnect() {},
      };
    },
    createStereoPanner() {
      return {
        pan: createMockParam(0),
        connect() {
          return this;
        },
        disconnect() {},
      };
    },
    createPeriodicWave(real: Float32Array, imag: Float32Array) {
      return { real, imag };
    },
    createBuffer(channels: number, length: number, sampleRate: number) {
      const channelArrays = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData(ch: number) {
          return channelArrays[ch];
        },
      };
    },
    createOscillator() {
      const rec: MockSourceRecord = {
        kind: 'osc',
        startedAt: null,
        stoppedAt: null,
        stopCalls: 0,
        disconnected: false,
        onended: null,
      };
      sources.push(rec);
      const osc = {
        type: 'sine',
        frequency: createMockParam(440),
        detune: createMockParam(0),
        setPeriodicWave() {},
        connect() {
          return this;
        },
        disconnect() {
          rec.disconnected = true;
        },
        start(when = mockCtx.currentTime) {
          rec.startedAt = when;
        },
        stop(when = mockCtx.currentTime) {
          rec.stopCalls += 1;
          if (rec.stopCalls > 1) {
            throw new Error('InvalidStateError: stop() called more than once');
          }
          rec.stoppedAt = when;
        },
        set onended(fn: (() => void) | null) {
          rec.onended = fn;
        },
        get onended() {
          return rec.onended;
        },
      };
      return osc;
    },
    createBufferSource() {
      const rec: MockSourceRecord = {
        kind: 'buffer',
        startedAt: null,
        stoppedAt: null,
        stopCalls: 0,
        disconnected: false,
        onended: null,
      };
      sources.push(rec);
      return {
        buffer: null,
        connect() {
          return this;
        },
        disconnect() {
          rec.disconnected = true;
        },
        start(when = mockCtx.currentTime) {
          rec.startedAt = when;
        },
        stop(when = mockCtx.currentTime) {
          rec.stopCalls += 1;
          if (rec.stopCalls > 1) {
            throw new Error('InvalidStateError: stop() called more than once');
          }
          rec.stoppedAt = when;
        },
      };
    },
  };

  return {
    ctx: mockCtx as unknown as AudioContext,
    raw: mockCtx,
    sources,
    gains,
    resolveResume: () => {
      if (resumeResolver) {
        const fn = resumeResolver;
        resumeResolver = null;
        fn();
      } else {
        state = 'running';
      }
    },
  };
}

describe('LocalAudioEngine stuck-note prevention & multi-voice synthesis', () => {
  let engine: LocalAudioEngine | null = null;

  afterEach(() => {
    engine?.dispose();
    engine = null;
  });

  it('prevents stuck notes when noteOff arrives before suspended AudioContext finishes resuming', async () => {
    const mock = createMockAudioContext('suspended');
    engine = new LocalAudioEngine(() => mock.ctx);

    const pOn = engine.noteOn(60, 96);
    expect(engine.getActiveHeldCount()).toBe(1);

    // User releases mouse quickly while AudioContext.resume() is still pending
    engine.noteOff(60);
    expect(engine.getActiveHeldCount()).toBe(0);

    mock.resolveResume();
    await pOn;

    expect(engine.getActiveHeldCount()).toBe(0);
    expect(mock.sources.length).toBeGreaterThan(0);
    for (const src of mock.sources) {
      expect(src.stopCalls).toBe(1);
      expect(src.stoppedAt).not.toBeNull();
      expect(src.stoppedAt!).toBeGreaterThan(src.startedAt!);
    }
  });

  it('stops all oscillators cleanly on zero-delta fast clicks without double-stop errors', async () => {
    const mock = createMockAudioContext('running');
    engine = new LocalAudioEngine(() => mock.ctx);

    await engine.noteOn(64, 96);
    expect(engine.getActiveHeldCount()).toBe(1);

    // Immediate noteOff at exact same currentTime
    engine.noteOff(64);
    expect(engine.getActiveHeldCount()).toBe(0);

    expect(mock.sources.length).toBeGreaterThan(0);
    for (const src of mock.sources) {
      expect(src.stopCalls).toBe(1);
      expect(src.stoppedAt).not.toBeNull();
      expect(src.stoppedAt!).toBeGreaterThan(src.startedAt!);
    }
  });

  it('caps polyphony at 24 voices under rapid stress and stops everything on releaseAll()', async () => {
    const mock = createMockAudioContext('running');
    engine = new LocalAudioEngine(() => mock.ctx);

    for (let i = 0; i < 40; i++) {
      await engine.noteOn(36 + i, 100);
      mock.raw.currentTime += 0.01;
    }

    expect(engine.getActiveVoiceCount()).toBeLessThanOrEqual(24);

    engine.releaseAll();
    expect(engine.getActiveHeldCount()).toBe(0);
    expect(engine.getActiveVoiceCount()).toBe(0);

    for (const src of mock.sources) {
      expect(src.stopCalls).toBe(1);
      expect(src.stoppedAt).not.toBeNull();
    }
  });

  it('damps same-pitch retriggering cleanly instead of stacking indefinitely', async () => {
    const mock = createMockAudioContext('running');
    engine = new LocalAudioEngine(() => mock.ctx);

    await engine.noteOn(60, 96);
    const firstVoiceCount = engine.getActiveVoiceCount();
    expect(firstVoiceCount).toBe(1);

    mock.raw.currentTime += 0.03;
    await engine.noteOn(60, 96);
    mock.raw.currentTime += 0.03;
    await engine.noteOn(60, 96);

    expect(engine.getActiveVoiceCount()).toBe(1);
    expect(engine.getActiveHeldCount()).toBe(1);

    engine.noteOff(60);
    expect(engine.getActiveHeldCount()).toBe(0);
    for (const src of mock.sources) {
      expect(src.stopCalls).toBe(1);
    }
  });

  it('switches cleanly across grand-piano, synthesizer, organ, electric-piano, and legacy studio-piano', async () => {
    const mock = createMockAudioContext('running');
    engine = new LocalAudioEngine(() => mock.ctx);

    engine.setSynthVoice('studio-piano' as never);
    expect(engine.getSynthVoice()).toBe('grand-piano');

    const voices = ['grand-piano', 'synthesizer', 'organ', 'electric-piano'] as const;
    for (const voice of voices) {
      engine.setSynthVoice(voice);
      expect(engine.getSynthVoice()).toBe(voice);
      await engine.noteOn(60, 100);
      await engine.noteOn(64, 100);
      await engine.noteOn(67, 100);
      expect(engine.getActiveHeldCount()).toBe(3);

      // Switching or releasing clears held notes
      engine.noteOff(60);
      engine.noteOff(64);
      engine.noteOff(67);
      expect(engine.getActiveHeldCount()).toBe(0);
    }

    for (const src of mock.sources) {
      expect(src.stopCalls).toBe(1);
    }
  });

  it('cancels pending and future melodic sequence playback on clearScheduledPlayback()', async () => {
    const mock = createMockAudioContext('running');
    engine = new LocalAudioEngine(() => mock.ctx);

    await engine.playMelodicSequence([60, 62, 64, 65, 67], 0.5);
    expect(engine.getActiveVoiceCount()).toBe(5);

    engine.clearScheduledPlayback();
    expect(engine.getActiveVoiceCount()).toBe(0);

    for (const src of mock.sources) {
      expect(src.stopCalls).toBe(1);
    }
  });
});
