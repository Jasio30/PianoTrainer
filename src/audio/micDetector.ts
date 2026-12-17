import { PitchDetector } from 'pitchy';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Note } from 'tonal';
import {
  OnsetDebouncer,
  computeChromaVector,
  matchChordFromChroma,
} from '../engine/chromaMatcher';
import { inputBus } from '../engine/inputBus';
import { audioEngine } from './audioEngine';

export interface MicTelemetry {
  armed: boolean;
  status: 'idle' | 'requesting' | 'active' | 'denied' | 'unsupported';
  error: string | null;
  rms: number;
  clarity: number;
  detectedMidi: number | null;
  detectedNote: string | null;
  centsOff: number;
  chromaBins: number[];
}

export interface UseMicDetectorOptions {
  noiseGate: number;
  clarityThreshold: number;
  mode: 'mono' | 'chord';
  expectedPitchClasses: number[];
  paused?: boolean;
}

const FFT_SIZE = 4096;

export function useMicDetector(options: UseMicDetectorOptions) {
  const [telemetry, setTelemetry] = useState<MicTelemetry>({
    armed: false,
    status:
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia)
        ? 'idle'
        : 'unsupported',
    error: null,
    rms: 0,
    clarity: 0,
    detectedMidi: null,
    detectedNote: null,
    centsOff: 0,
    chromaBins: new Array(12).fill(0),
  });

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const debouncerRef = useRef<OnsetDebouncer>(
    new OnsetDebouncer({
      noiseGate: options.noiseGate,
      clarityThreshold: options.clarityThreshold,
    }),
  );
  const lastChordSubmitMsRef = useRef<number>(0);

  useEffect(() => {
    debouncerRef.current.updateConfig({
      noiseGate: options.noiseGate,
      clarityThreshold: options.clarityThreshold,
    });
  }, [options.noiseGate, options.clarityThreshold]);

  const disarmMic = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    analyserRef.current = null;
    debouncerRef.current.reset();
    audioEngine.setAutoMutedForMic(false);

    setTelemetry((prev) => ({
      ...prev,
      armed: false,
      status:
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia)
          ? 'idle'
          : 'unsupported',
      rms: 0,
      clarity: 0,
      detectedMidi: null,
      detectedNote: null,
      centsOff: 0,
      chromaBins: new Array(12).fill(0),
    }));
  }, []);

  const armMic = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setTelemetry((prev) => ({
        ...prev,
        status: 'unsupported',
        error: 'Microphone API unavailable in this browser.',
      }));
      return;
    }

    disarmMic();
    setTelemetry((prev) => ({ ...prev, status: 'requesting', error: null }));

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const audioCtx = new AudioContext();
      ctxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = 0.25;
      source.connect(analyser);
      analyserRef.current = analyser;

      // Auto-mute synth playback while acoustic Mic Mode is active
      audioEngine.setAutoMutedForMic(true);

      const timeBuf = new Float32Array(FFT_SIZE);
      const freqBuf = new Float32Array(analyser.frequencyBinCount);
      const pitchDetector = PitchDetector.forFloat32Array(FFT_SIZE);
      let lastUiUpdateMs = 0;

      setTelemetry((prev) => ({
        ...prev,
        armed: true,
        status: 'active',
        error: null,
      }));

      const tick = () => {
        if (!analyserRef.current || !ctxRef.current) return;
        const nowMs = performance.now();

        analyserRef.current.getFloatTimeDomainData(timeBuf);
        let sumSq = 0;
        for (let i = 0; i < timeBuf.length; i++) {
          sumSq += timeBuf[i] * timeBuf[i];
        }
        const rms = Math.sqrt(sumSq / timeBuf.length);
        const curOpts = optionsRef.current;

        let detectedMidi: number | null = null;
        let detectedNote: string | null = null;
        let centsOff = 0;
        let clarity = 0;
        let chromaArr = new Array<number>(12).fill(0);

        if (!curOpts.paused) {
          const [freq, pitchClarity] = pitchDetector.findPitch(
            timeBuf,
            ctxRef.current.sampleRate,
          );
          clarity = pitchClarity;

          if (
            rms >= curOpts.noiseGate &&
            freq >= 27.5 &&
            freq <= 4186 &&
            pitchClarity >= 0.65
          ) {
            const midiFloat = 69 + 12 * Math.log2(freq / 440);
            detectedMidi = Math.round(midiFloat);
            centsOff = Math.round((midiFloat - detectedMidi) * 100);
            detectedNote = Note.fromMidi(detectedMidi) || null;
          }

          if (curOpts.mode === 'mono') {
            const onset = debouncerRef.current.processFrame(
              rms,
              detectedMidi,
              clarity,
              nowMs,
            );
            if (onset.type === 'noteOn') {
              inputBus.emit({
                type: 'noteOn',
                midi: onset.midi,
                velocity: 100,
                source: 'mic',
                timestampMs: nowMs,
              });
            } else if (onset.type === 'noteOff') {
              inputBus.emit({
                type: 'noteOff',
                midi: onset.midi,
                source: 'mic',
                timestampMs: nowMs,
              });
            }
          } else {
            analyserRef.current.getFloatFrequencyData(freqBuf);
            const chroma = computeChromaVector(
              freqBuf,
              ctxRef.current.sampleRate,
              FFT_SIZE,
              true,
            );
            chromaArr = Array.from(chroma);

            if (
              rms >= curOpts.noiseGate &&
              curOpts.expectedPitchClasses.length > 0 &&
              nowMs - lastChordSubmitMsRef.current > 450
            ) {
              const match = matchChordFromChroma(
                chroma,
                curOpts.expectedPitchClasses,
              );
              if (match.matched) {
                lastChordSubmitMsRef.current = nowMs;
                inputBus.emit({
                  type: 'chordSubmit',
                  midis: [],
                  pitchClasses: match.detectedPitchClasses,
                  pitchClassOnly: true,
                  source: 'mic',
                  timestampMs: nowMs,
                });
              }
            }
          }
        }

        if (nowMs - lastUiUpdateMs >= 50) {
          lastUiUpdateMs = nowMs;
          setTelemetry((prev) => ({
            ...prev,
            rms,
            clarity,
            detectedMidi,
            detectedNote,
            centsOff,
            chromaBins: chromaArr,
          }));
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      audioEngine.setAutoMutedForMic(false);
      setTelemetry((prev) => ({
        ...prev,
        armed: false,
        status: 'denied',
        error:
          err instanceof Error
            ? err.message
            : 'Microphone permission was denied.',
      }));
    }
  }, [disarmMic]);

  useEffect(() => {
    return () => {
      disarmMic();
    };
  }, [disarmMic]);

  return {
    telemetry,
    armMic,
    disarmMic,
  };
}
