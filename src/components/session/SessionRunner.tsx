import {
  ArrowLeft,
  Flame,
  Lightbulb,
  Mic,
  Moon,
  SkipForward,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../../audio/audioEngine';
import { useMicDetector } from '../../audio/micDetector';
import { useMidiManager } from '../../audio/midiManager';
import { useQwertyInput } from '../../audio/qwertyMapper';
import { generateNextSessionDrill } from '../../engine/generators/session';
import { inputBus } from '../../engine/inputBus';
import {
  CATEGORY_MAP,
  MODULE_MAP,
  SYNTH_VOICE_OPTIONS,
  normalizeSynthVoice,
} from '../../engine/moduleCatalog';
import type { DrillPrompt, SynthVoice } from '../../engine/types';
import { useAppStore } from '../../store/useAppStore';
import { EarIdentify } from '../modes/EarIdentify';
import { KeyboardIdentify } from '../modes/KeyboardIdentify';
import { KeyboardPlay } from '../modes/KeyboardPlay';
import { RhythmTap } from '../modes/RhythmTap';
import { StaffConstruct } from '../modes/StaffConstruct';
import { StaffIdentify } from '../modes/StaffIdentify';
import type { ModeResultPayload } from '../modes/modeTypes';
import { PracticeDrawer } from './PracticeDrawer';
import { useGlobalShortcuts } from './useGlobalShortcuts';

export function SessionRunner() {
  const activePlaylist = useAppStore((s) => s.activePlaylist);
  const weakSpotFocus = useAppStore((s) => s.weakSpotFocus);
  const settings = useAppStore((s) => s.settings);
  const moduleOverrides = useAppStore((s) => s.moduleOverrides);
  const analytics = useAppStore((s) => s.analytics);
  const drawerOpen = useAppStore((s) => s.drawerOpen);

  const returnToHub = useAppStore((s) => s.returnToHub);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const recordAttempt = useAppStore((s) => s.recordAttempt);
  const setDrawerOpen = useAppStore((s) => s.setDrawerOpen);

  const [prompt, setPrompt] = useState<DrillPrompt>(() =>
    generateNextSessionDrill(activePlaylist, settings, analytics, {
      weakSpotFocus,
      moduleOverrides,
    }),
  );

  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [manualHint, setManualHint] = useState(false);
  const [timeoutHint, setTimeoutHint] = useState(false);
  const [lockedAdvance, setLockedAdvance] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: 'correct' | 'wrong';
    message: string;
  } | null>(null);
  const [qwertyNotes, setQwertyNotes] = useState<number[]>([]);
  const [busActiveNotes, setBusActiveNotes] = useState<number[]>([]);

  const promptStartMsRef = useRef<number>(performance.now());
  const advanceTimerRef = useRef<number | null>(null);

  const clearAdvanceTimer = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  };

  const loadNextPrompt = useCallback(
    (avoidKey?: string) => {
      clearAdvanceTimer();
      audioEngine.clearScheduledPlayback();
      setWrongCount(0);
      setManualHint(false);
      setTimeoutHint(false);
      setLockedAdvance(false);
      setFeedbackBanner(null);
      promptStartMsRef.current = performance.now();
      setPrompt(
        generateNextSessionDrill(activePlaylist, settings, analytics, {
          avoidKey,
          weakSpotFocus,
          moduleOverrides,
        }),
      );
    },
    [activePlaylist, settings, analytics, weakSpotFocus, moduleOverrides],
  );

  // Sync audio mute & synth voice
  useEffect(() => {
    audioEngine.setMuted(settings.muted);
  }, [settings.muted]);

  useEffect(() => {
    audioEngine.setSynthVoice(settings.synthVoice);
  }, [settings.synthVoice]);

  // Regenerate drill if core playlist or clef/key settings change
  const sigRef = useRef('');
  useEffect(() => {
    const nextSig = JSON.stringify({
      p: activePlaylist,
      c: settings.clef,
      k: settings.keySignature,
      l: settings.landmarkHelper,
      a: settings.includeAccidentals,
      i: settings.allowInversions,
      rh: settings.rhythmTwoHand,
      fh: settings.flowHands,
      fb: settings.flowBars,
      db: settings.disappearingBar,
      lh: settings.leadSheetHandMode,
      rd: settings.rhythmDifficulty,
      dk: settings.dictationKind,
    });
    if (sigRef.current && sigRef.current !== nextSig) {
      loadNextPrompt(prompt.analyticsKey);
    }
    sigRef.current = nextSig;
  }, [
    activePlaylist,
    settings.clef,
    settings.keySignature,
    settings.landmarkHelper,
    settings.includeAccidentals,
    settings.allowInversions,
    settings.rhythmTwoHand,
    settings.flowHands,
    settings.flowBars,
    settings.disappearingBar,
    settings.leadSheetHandMode,
    settings.rhythmDifficulty,
    settings.dictationKind,
    loadNextPrompt,
    prompt.analyticsKey,
  ]);

  // Progressive timeout hint timer
  useEffect(() => {
    if (settings.hintMode !== 'afterTimeout' || lockedAdvance) return;
    const timer = window.setTimeout(() => {
      setTimeoutHint(true);
    }, Math.max(2, settings.hintTimeoutSec) * 1000);
    return () => window.clearTimeout(timer);
  }, [prompt.id, settings.hintMode, settings.hintTimeoutSec, lockedAdvance]);

  // Cleanup advance timer and audio on unmount
  useEffect(
    () => () => {
      clearAdvanceTimer();
      audioEngine.stopMetronome();
      audioEngine.clearScheduledPlayback();
      audioEngine.releaseAll();
    },
    [],
  );

  // Track active notes across InputBus & clear on blur/hidden
  useEffect(() => {
    const held = new Set<number>();
    const unsub = inputBus.subscribe((ev) => {
      if (ev.type === 'noteOn') {
        held.add(ev.midi);
        setBusActiveNotes(Array.from(held));
      } else if (ev.type === 'noteOff') {
        held.delete(ev.midi);
        setBusActiveNotes(Array.from(held));
      }
    });

    const clearHeldAndRelease = () => {
      if (held.size > 0) {
        held.clear();
        setBusActiveNotes([]);
      }
      audioEngine.releaseAll();
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearHeldAndRelease();
    };

    window.addEventListener('blur', clearHeldAndRelease);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      unsub();
      window.removeEventListener('blur', clearHeldAndRelease);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Hardware & Keyboard Inputs
  const midi = useMidiManager();

  useQwertyInput({
    enabled: !drawerOpen,
    rhythmMode: prompt.interactionMode === 'RhythmTap',
    twoHandRhythm: settings.rhythmTwoHand,
    baseOctave: settings.qwertyBaseOctave,
    onBaseOctaveChange: (oct) => updateSettings({ qwertyBaseOctave: oct }),
    onActiveNotesChange: setQwertyNotes,
  });

  const expectedMicChordPcs = useMemo(() => {
    if (prompt.generatorKind === 'chord') return prompt.targetPitchClasses;
    if (prompt.generatorKind === 'diatonicHarmony') return prompt.targetPitchClasses;
    if (prompt.generatorKind === 'brokenChord') return prompt.targetPitchClasses;
    if (prompt.generatorKind === 'progression') {
      return prompt.steps[0]?.targetPitchClasses ?? [];
    }
    return [];
  }, [prompt]);

  const isMicChordMode =
    prompt.generatorKind === 'chord' ||
    prompt.generatorKind === 'diatonicHarmony' ||
    prompt.generatorKind === 'progression' ||
    prompt.generatorKind === 'brokenChord' ||
    (prompt.generatorKind === 'interval' && prompt.mode === 'harmonic');

  const mic = useMicDetector({
    noiseGate: settings.micNoiseGate,
    clarityThreshold: settings.micClarity,
    mode: isMicChordMode ? 'chord' : 'mono',
    expectedPitchClasses: expectedMicChordPcs,
    paused: lockedAdvance,
  });

  const activeNotes = useMemo(
    () =>
      Array.from(
        new Set([...busActiveNotes, ...qwertyNotes, ...midi.activeMidiNotes]),
      ),
    [busActiveNotes, qwertyNotes, midi.activeMidiNotes],
  );

  const showHint =
    manualHint ||
    settings.hintMode === 'always' ||
    (settings.hintMode === 'afterWrong' && wrongCount >= 2) ||
    (settings.hintMode === 'afterTimeout' && timeoutHint);

  useGlobalShortcuts({
    view: 'practice',
    hasOpenOverlay: drawerOpen,
    onCloseOverlay: () => setDrawerOpen(false),
    onToggleHint: () => setManualHint((h) => !h),
    onReplayAudio: () => window.dispatchEvent(new CustomEvent('pianotrainer:replay')),
  });

  const handleModeResult = useCallback(
    (res: ModeResultPayload) => {
      const latencyMs = performance.now() - promptStartMsRef.current;
      setSessionTotal((t) => t + 1);
      if (res.correct) {
        setSessionCorrect((c) => c + 1);
      } else {
        setWrongCount((w) => w + 1);
      }

      recordAttempt({
        key: res.customAnalyticsKey ?? prompt.analyticsKey,
        label: res.customAnalyticsLabel ?? prompt.analyticsLabel,
        meta: prompt.analyticsMeta,
        correct: res.correct,
        latencyMs,
        midis: res.midis ?? prompt.focusMidis,
      });

      if (res.feedbackMessage) {
        setFeedbackBanner({
          tone: res.correct ? 'correct' : 'wrong',
          message: res.feedbackMessage,
        });
      }

      if (res.correct) {
        setLockedAdvance(true);
        const delay = res.advanceDelayMs ?? 550;
        clearAdvanceTimer();
        advanceTimerRef.current = window.setTimeout(() => {
          loadNextPrompt(prompt.analyticsKey);
        }, delay);
      }
    },
    [loadNextPrompt, prompt, recordAttempt],
  );

  const modDef = MODULE_MAP[prompt.moduleId];
  const catMeta = modDef ? CATEGORY_MAP[modDef.category] : CATEGORY_MAP['staff-identify'];
  const sessionAccuracy =
    sessionTotal > 0 ? Math.round((sessionCorrect / sessionTotal) * 100) : 100;

  return (
    <div
      data-testid="session-runner"
      className="flex min-h-screen flex-col bg-[#0B0D10] text-slate-100"
    >
      {/* Top Practice HUD */}
      <header className="sticky top-0 z-20 border-b border-[#232933] bg-[#14181F]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-3 py-2.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              data-testid="back-to-hub-btn"
              onClick={() => {
                audioEngine.stopMetronome();
                audioEngine.releaseAll();
                if (mic.telemetry.armed) mic.disarmMic();
                returnToHub();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#232933] bg-[#0B0D10] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Hub</span>
            </button>

            <span
              className={`hidden rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider sm:inline-flex ${catMeta.pillBgClass} ${catMeta.pillTextClass}`}
            >
              {catMeta.pillLabel}
            </span>

            <span className="text-sm font-bold text-white">
              {modDef?.title ?? prompt.moduleId}
            </span>

            {activePlaylist.length > 1 && (
              <span className="rounded-md bg-[#0B0D10] px-2 py-0.5 text-[11px] font-medium text-slate-400">
                Mix ({activePlaylist.length})
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Live Mic Tuner / Level Meter when armed */}
            {mic.telemetry.armed && (
              <div
                data-testid="mic-hud-meter"
                className="flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1"
              >
                <Mic className="h-3.5 w-3.5 text-cyan-300" />
                <div className="h-2 w-16 overflow-hidden rounded-full bg-[#0B0D10]">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-75"
                    style={{
                      width: `${Math.min(100, Math.round(mic.telemetry.rms * 900))}%`,
                    }}
                  />
                </div>
                <span className="min-w-[36px] font-bold text-cyan-200">
                  {mic.telemetry.detectedNote ?? '—'}
                </span>
                {mic.telemetry.detectedNote && (
                  <span className="text-[10px] text-cyan-300">
                    {mic.telemetry.centsOff >= 0 ? '+' : ''}
                    {mic.telemetry.centsOff}¢
                  </span>
                )}
              </div>
            )}

            {/* Live Accuracy, Streak, BPM */}
            <div className="flex items-center gap-3 rounded-xl border border-[#232933] bg-[#0B0D10] px-3 py-1.5">
              <div>
                <span className="text-slate-500">Acc </span>
                <span className="font-bold text-emerald-400">
                  {sessionTotal === 0 ? '—' : `${sessionAccuracy}%`}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                <span className="font-bold text-amber-300">
                  {analytics.currentStreak}
                </span>
              </div>
              <div>
                <span className="text-slate-500">BPM </span>
                <span className="font-bold text-slate-200">{settings.bpm}</span>
              </div>
              <div className="hidden sm:block">
                <span className="text-slate-500">Done </span>
                <span className="font-bold text-slate-200">{sessionCorrect}</span>
              </div>
            </div>

            {/* Hint */}
            <button
              type="button"
              onClick={() => setManualHint((h) => !h)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-semibold transition ${
                showHint
                  ? 'border-violet-500/60 bg-violet-500/20 text-violet-200'
                  : 'border-[#232933] bg-[#0B0D10] text-slate-300 hover:border-slate-500'
              }`}
              title="Toggle Hint"
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Hint</span>
            </button>

            {/* Staff Contrast Toggle */}
            <button
              type="button"
              data-testid="toggle-staff-theme-btn"
              onClick={() =>
                updateSettings({
                  staffTheme: settings.staffTheme === 'paper' ? 'dark' : 'paper',
                })
              }
              title="Toggle Paper vs Dark Staff"
              className="rounded-xl border border-[#232933] bg-[#0B0D10] p-1.5 text-slate-300 hover:border-slate-500"
            >
              {settings.staffTheme === 'paper' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-sky-400" />
              )}
            </button>

            {/* Instrument Sound Selector */}
            <select
              data-testid="hud-voice-select"
              aria-label="Instrument sound"
              value={normalizeSynthVoice(settings.synthVoice)}
              onChange={(e) => {
                const nextVoice = e.target.value as SynthVoice;
                audioEngine.setSynthVoice(nextVoice);
                updateSettings({ synthVoice: nextVoice });
              }}
              className="rounded-xl border border-[#232933] bg-[#0B0D10] px-2.5 py-1.5 text-xs font-semibold text-slate-200 outline-none hover:border-slate-500"
            >
              {SYNTH_VOICE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            {/* Mute Toggle */}
            <button
              type="button"
              onClick={() => updateSettings({ muted: !settings.muted })}
              aria-label="Toggle Mute"
              className="rounded-xl border border-[#232933] bg-[#0B0D10] p-1.5 text-slate-300 hover:border-slate-500"
            >
              {settings.muted ? (
                <VolumeX className="h-4 w-4 text-rose-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-emerald-400" />
              )}
            </button>

            {/* Next / Skip */}
            <button
              type="button"
              data-testid="skip-prompt-btn"
              onClick={() => loadNextPrompt(prompt.analyticsKey)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#232933] bg-[#0B0D10] px-2.5 py-1.5 font-semibold text-slate-200 hover:border-slate-500"
            >
              <span>Next</span>
              <SkipForward className="h-3.5 w-3.5" />
            </button>

            {/* Slide-Over Drawer Toggle */}
            <button
              type="button"
              data-testid="open-drawer-btn"
              onClick={() => setDrawerOpen(!drawerOpen)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold transition ${
                drawerOpen
                  ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                  : 'border-[#232933] bg-[#0B0D10] text-slate-200 hover:border-slate-500'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Stage */}
      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col justify-between gap-4 px-3 py-5 sm:px-5">
        <div className="space-y-4">
          {prompt.interactionMode === 'StaffIdentify' && (
            <StaffIdentify
              prompt={prompt}
              settings={settings}
              activeNotes={activeNotes}
              showHint={showHint}
              disabled={lockedAdvance}
              onResult={handleModeResult}
              onSkip={() => loadNextPrompt(prompt.analyticsKey)}
              onRequestHint={() => setManualHint(true)}
            />
          )}

          {prompt.interactionMode === 'StaffConstruct' && (
            <StaffConstruct
              prompt={prompt}
              settings={settings}
              activeNotes={activeNotes}
              showHint={showHint}
              disabled={lockedAdvance}
              onResult={handleModeResult}
              onSkip={() => loadNextPrompt(prompt.analyticsKey)}
              onRequestHint={() => setManualHint(true)}
            />
          )}

          {prompt.interactionMode === 'KeyboardIdentify' && (
            <KeyboardIdentify
              prompt={prompt}
              settings={settings}
              activeNotes={activeNotes}
              showHint={showHint}
              disabled={lockedAdvance}
              onResult={handleModeResult}
              onSkip={() => loadNextPrompt(prompt.analyticsKey)}
              onRequestHint={() => setManualHint(true)}
            />
          )}

          {prompt.interactionMode === 'KeyboardPlay' && (
            <KeyboardPlay
              prompt={prompt}
              settings={settings}
              activeNotes={activeNotes}
              showHint={showHint}
              disabled={lockedAdvance}
              onResult={handleModeResult}
              onSkip={() => loadNextPrompt(prompt.analyticsKey)}
              onRequestHint={() => setManualHint(true)}
            />
          )}

          {prompt.interactionMode === 'RhythmTap' && (
            <RhythmTap
              prompt={prompt}
              settings={settings}
              activeNotes={activeNotes}
              showHint={showHint}
              disabled={lockedAdvance}
              onResult={handleModeResult}
              onSkip={() => loadNextPrompt(prompt.analyticsKey)}
              onRequestHint={() => setManualHint(true)}
            />
          )}

          {prompt.interactionMode === 'EarIdentify' && (
            <EarIdentify
              prompt={prompt}
              settings={settings}
              activeNotes={activeNotes}
              showHint={showHint}
              disabled={lockedAdvance}
              onResult={handleModeResult}
              onSkip={() => loadNextPrompt(prompt.analyticsKey)}
              onRequestHint={() => setManualHint(true)}
            />
          )}
        </div>

        {/* Feedback Toast Bar */}
        {feedbackBanner && (
          <div
            data-testid="session-feedback-banner"
            className={`rounded-xl border px-4 py-2.5 text-xs font-bold ${
              feedbackBanner.tone === 'correct'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
            }`}
          >
            {feedbackBanner.message}
          </div>
        )}
      </main>

      {/* Right Slide-Over Drawer */}
      <PracticeDrawer
        activeModuleId={prompt.moduleId}
        midiStatus={midi.status}
        midiDevices={midi.devices}
        selectedMidiDeviceId={midi.selectedDeviceId}
        onSelectMidiDevice={midi.setSelectedDeviceId}
        onConnectMidi={() => void midi.connectMidi()}
        onDisconnectMidi={midi.disconnectMidi}
        micTelemetry={mic.telemetry}
        onArmMic={() => void mic.armMic()}
        onDisarmMic={mic.disarmMic}
        onRegenerateDrill={() => loadNextPrompt(prompt.analyticsKey)}
      />
    </div>
  );
}
