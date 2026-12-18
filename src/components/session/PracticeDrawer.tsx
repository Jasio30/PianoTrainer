import {
  Cable,
  Keyboard,
  Mic,
  MicOff,
  MousePointerClick,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { audioEngine } from '../../audio/audioEngine';
import type { MicTelemetry } from '../../audio/micDetector';
import type { MidiConnectionStatus, MidiDeviceInfo } from '../../audio/midiManager';
import {
  SYNTH_VOICE_OPTIONS,
  normalizePianoOctaveSpan,
  normalizeSynthVoice,
} from '../../engine/moduleCatalog';
import { KEY_SIGNATURES } from '../../engine/pitch';
import type {
  ClefMode,
  HintMode,
  InputSource,
  ModuleId,
  NotationSystem,
  PacingMode,
  PianoOctaveSpan,
} from '../../engine/types';
import { useAppStore } from '../../store/useAppStore';

export interface PracticeDrawerProps {
  activeModuleId: ModuleId;
  midiStatus: MidiConnectionStatus;
  midiDevices: MidiDeviceInfo[];
  selectedMidiDeviceId: string;
  onSelectMidiDevice: (id: string) => void;
  onConnectMidi: () => void;
  onDisconnectMidi: () => void;
  micTelemetry: MicTelemetry;
  onArmMic: () => void;
  onDisarmMic: () => void;
  onRegenerateDrill: () => void;
}

export function PracticeDrawer({
  activeModuleId,
  midiStatus,
  midiDevices,
  selectedMidiDeviceId,
  onSelectMidiDevice,
  onConnectMidi,
  onDisconnectMidi,
  micTelemetry,
  onArmMic,
  onDisarmMic,
  onRegenerateDrill,
}: PracticeDrawerProps) {
  const isOpen = useAppStore((s) => s.drawerOpen);
  const setDrawerOpen = useAppStore((s) => s.setDrawerOpen);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);

  if (!isOpen) return null;

  const activeVoice = normalizeSynthVoice(settings.synthVoice);
  const activeVoiceLabel =
    SYNTH_VOICE_OPTIONS.find((v) => v.id === activeVoice)?.label ?? 'Grand Piano';
  const activeSpan = normalizePianoOctaveSpan(settings.pianoOctaveSpan);

  const setSource = (src: InputSource) => {
    updateSettings({ inputSource: src });
    if (src !== 'mic' && micTelemetry.armed) {
      onDisarmMic();
    }
  };

  return (
    <aside
      data-testid="practice-drawer"
      aria-label="Drill and input settings"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col border-l border-[#232933] bg-[#14181F] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-[#232933] px-4 py-3.5">
        <div>
          <h2 className="text-sm font-bold text-white">Studio Settings</h2>
          <p className="text-[11px] text-slate-400">
            Adjust input hardware, theory range &amp; audio live
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="rounded-lg border border-[#232933] bg-[#0B0D10] p-1.5 text-slate-400 hover:text-white"
          aria-label="Close settings drawer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
        {/* Input Source Switcher */}
        <section className="space-y-2.5">
          <h3 className="font-bold uppercase tracking-wider text-slate-400">
            Input Source
          </h3>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'mouse', label: 'Mouse', icon: MousePointerClick },
                { id: 'qwerty', label: 'QWERTY', icon: Keyboard },
                { id: 'midi', label: 'MIDI', icon: Cable },
                { id: 'mic', label: 'Mic', icon: Mic },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`input-source-${id}`}
                onClick={() => setSource(id)}
                className={`flex flex-col items-center gap-1 rounded-xl border py-2 font-semibold transition ${
                  settings.inputSource === id
                    ? 'border-cyan-500 bg-cyan-500/15 text-cyan-300'
                    : 'border-[#232933] bg-[#0B0D10] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Silent Opt-In Web MIDI Panel */}
          <div className="rounded-xl border border-[#232933] bg-[#0B0D10] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-200">
                Web MIDI Hardware
              </span>
              {midiStatus === 'connected' ? (
                <button
                  type="button"
                  onClick={onDisconnectMidi}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300"
                >
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="connect-midi-btn"
                  disabled={midiStatus === 'unsupported'}
                  onClick={onConnectMidi}
                  className="rounded-lg bg-slate-200 px-2.5 py-1 text-[11px] font-bold text-[#0B0D10] hover:bg-white disabled:opacity-40"
                >
                  {midiStatus === 'unsupported'
                    ? 'MIDI Unavailable'
                    : midiStatus === 'connecting'
                      ? 'Connecting...'
                      : 'Connect MIDI'}
                </button>
              )}
            </div>

            {midiStatus === 'connected' && midiDevices.length > 0 && (
              <select
                value={selectedMidiDeviceId}
                onChange={(e) => onSelectMidiDevice(e.target.value)}
                className="mt-2 w-full rounded-lg border border-[#232933] bg-[#14181F] px-2 py-1.5 text-slate-200 outline-none"
              >
                <option value="all">All Devices ({midiDevices.length})</option>
                {midiDevices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
            {midiStatus === 'no-devices' && (
              <p className="mt-1.5 text-[11px] text-amber-400">
                No MIDI devices detected. QWERTY &amp; Mouse remain ready.
              </p>
            )}

            <div className="mt-2.5 flex items-center justify-between border-t border-[#232933] pt-2">
              <span className="text-slate-400">Pitch Matching</span>
              <div className="flex rounded-lg border border-[#232933] bg-[#14181F] p-0.5">
                {(['octave', 'pitchClass'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => updateSettings({ matchStrictness: m })}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      settings.matchStrictness === m
                        ? 'bg-amber-500 text-[#0B0D10]'
                        : 'text-slate-400'
                    }`}
                  >
                    {m === 'octave' ? 'Octave-Exact' : 'Pitch-Class'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Acoustic Mic DSP Panel */}
          <div className="rounded-xl border border-[#232933] bg-[#0B0D10] p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">
                Acoustic Piano Mic Mode
              </span>
              {micTelemetry.armed ? (
                <button
                  type="button"
                  onClick={onDisarmMic}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  <MicOff className="h-3 w-3" />
                  <span>Disarm Mic</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="arm-mic-btn"
                  onClick={() => {
                    updateSettings({ inputSource: 'mic' });
                    onArmMic();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-2.5 py-1 text-[11px] font-bold text-[#0B0D10]"
                >
                  <Mic className="h-3 w-3" />
                  <span>Arm Mic</span>
                </button>
              )}
            </div>

            <p className="mt-1.5 text-[11px] text-slate-400">
              Auto-mutes synth playback to prevent feedback. Mic Chord Mode checks{' '}
              <span className="font-semibold text-cyan-300">pitch classes</span>{' '}
              rather than exact bass inversions.
            </p>

            {micTelemetry.error && (
              <p className="mt-1.5 text-[11px] text-rose-400">
                {micTelemetry.error}
              </p>
            )}

            <div className="mt-2.5 space-y-2 border-t border-[#232933] pt-2">
              <div>
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Noise Gate</span>
                  <span>{settings.micNoiseGate.toFixed(3)}</span>
                </div>
                <input
                  type="range"
                  min={0.005}
                  max={0.08}
                  step={0.003}
                  value={settings.micNoiseGate}
                  onChange={(e) =>
                    updateSettings({ micNoiseGate: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Clarity Threshold</span>
                  <span>{settings.micClarity.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.78}
                  max={0.98}
                  step={0.01}
                  value={settings.micClarity}
                  onChange={(e) =>
                    updateSettings({ micClarity: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-500"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Drill Parameters */}
        <section className="space-y-3 rounded-xl border border-[#232933] bg-[#0B0D10] p-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold uppercase tracking-wider text-slate-400">
              Drill Parameters
            </h3>
            <button
              type="button"
              onClick={onRegenerateDrill}
              className="text-[11px] font-semibold text-amber-400 hover:underline"
            >
              New Prompt
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(['treble', 'bass', 'grand'] as ClefMode[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => updateSettings({ clef: c })}
                className={`rounded-lg border py-1.5 font-semibold capitalize ${
                  settings.clef === c
                    ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                    : 'border-[#232933] bg-[#14181F] text-slate-400'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-slate-400">Key Signature</label>
            <select
              value={settings.keySignature}
              onChange={(e) => updateSettings({ keySignature: e.target.value })}
              className="w-full rounded-lg border border-[#232933] bg-[#14181F] px-2.5 py-1.5 text-slate-200 outline-none"
            >
              <option value="Random">Random Keys</option>
              {KEY_SIGNATURES.map((k) => (
                <option key={k.majorKey} value={k.majorKey}>
                  {k.majorKey} Major / {k.minorKey} ({k.accidentalsCount})
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center justify-between">
            <span className="text-slate-300">Landmark Helper (F3 / C4 / G4)</span>
            <input
              type="checkbox"
              checked={settings.landmarkHelper}
              onChange={(e) =>
                updateSettings({ landmarkHelper: e.target.checked })
              }
              className="h-4 w-4 accent-amber-500"
            />
          </label>

          <label className="flex items-center justify-between">
            <span className="text-slate-300">Include Accidentals</span>
            <input
              type="checkbox"
              checked={settings.includeAccidentals}
              onChange={(e) =>
                updateSettings({ includeAccidentals: e.target.checked })
              }
              className="h-4 w-4 accent-amber-500"
            />
          </label>

          <label className="flex items-center justify-between">
            <span className="text-slate-300">Allow Chord Inversions</span>
            <input
              type="checkbox"
              checked={settings.allowInversions}
              onChange={(e) =>
                updateSettings({ allowInversions: e.target.checked })
              }
              className="h-4 w-4 accent-amber-500"
            />
          </label>

          <label className="flex items-center justify-between">
            <span className="text-slate-300">Voice-Leading Hints</span>
            <input
              type="checkbox"
              checked={settings.voiceLeadingHint}
              onChange={(e) =>
                updateSettings({ voiceLeadingHint: e.target.checked })
              }
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <label className="flex items-center justify-between">
            <span className="text-slate-300">Disappearing Bar Look-Ahead</span>
            <input
              type="checkbox"
              checked={settings.disappearingBar}
              onChange={(e) =>
                updateSettings({ disappearingBar: e.target.checked })
              }
              className="h-4 w-4 accent-rose-500"
            />
          </label>

          <label className="flex items-center justify-between">
            <span className="text-slate-300">Two-Hand Rhythm (F + J)</span>
            <input
              type="checkbox"
              checked={settings.rhythmTwoHand}
              onChange={(e) =>
                updateSettings({ rhythmTwoHand: e.target.checked })
              }
              className="h-4 w-4 accent-rose-500"
            />
          </label>

          {/* Module-specific advanced presets */}
          {(activeModuleId === 'harmony-lead-sheet' ||
            activeModuleId === 'harmony-diatonic' ||
            activeModuleId === 'harmony-progression') && (
            <div className="space-y-2 border-t border-[#232933] pt-2">
              <label className="flex items-center justify-between">
                <span className="text-slate-300">Include Minor Keys</span>
                <input
                  type="checkbox"
                  checked={settings.harmonyIncludeMinor}
                  onChange={(e) =>
                    updateSettings({ harmonyIncludeMinor: e.target.checked })
                  }
                  className="h-4 w-4 accent-violet-500"
                />
              </label>
              {activeModuleId === 'harmony-lead-sheet' && (
                <div>
                  <span className="mb-1 block text-slate-400">Lead Sheet Hand</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(['rh', 'lh', 'both'] as const).map((hm) => (
                      <button
                        key={hm}
                        type="button"
                        onClick={() => updateSettings({ leadSheetHandMode: hm })}
                        className={`rounded-lg border py-1 font-semibold uppercase ${
                          settings.leadSheetHandMode === hm
                            ? 'border-violet-500 bg-violet-500/20 text-violet-200'
                            : 'border-[#232933] bg-[#14181F] text-slate-400'
                        }`}
                      >
                        {hm}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeModuleId === 'sight-reading-flow' && (
            <div className="space-y-2 border-t border-[#232933] pt-2">
              <div>
                <span className="mb-1 block text-slate-400">Hands</span>
                <div className="grid grid-cols-3 gap-1">
                  {(['rh', 'lh', 'both'] as const).map((fh) => (
                    <button
                      key={fh}
                      type="button"
                      onClick={() => updateSettings({ flowHands: fh })}
                      className={`rounded-lg border py-1 font-semibold uppercase ${
                        settings.flowHands === fh
                          ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                          : 'border-[#232933] bg-[#14181F] text-slate-400'
                      }`}
                    >
                      {fh}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="mb-1 block text-slate-400">Passage Length</span>
                <div className="grid grid-cols-2 gap-1">
                  {([4, 8] as const).map((bars) => (
                    <button
                      key={bars}
                      type="button"
                      onClick={() => updateSettings({ flowBars: bars })}
                      className={`rounded-lg border py-1 font-semibold ${
                        settings.flowBars === bars
                          ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                          : 'border-[#232933] bg-[#14181F] text-slate-400'
                      }`}
                    >
                      {bars} Bars
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeModuleId === 'rhythm-tap' && (
            <div className="border-t border-[#232933] pt-2">
              <span className="mb-1 block text-slate-400">Rhythm Difficulty</span>
              <select
                value={settings.rhythmDifficulty}
                onChange={(e) =>
                  updateSettings({
                    rhythmDifficulty: e.target.value as typeof settings.rhythmDifficulty,
                  })
                }
                className="w-full rounded-lg border border-[#232933] bg-[#14181F] px-2 py-1.5 text-slate-200 outline-none"
              >
                <option value="basic">Basic (Whole / Half / Quarter / Eighth)</option>
                <option value="dotted-ties">Dotted Notes, Ties &amp; Rests</option>
                <option value="triplets-syncopation">Triplets &amp; Syncopation</option>
              </select>
            </div>
          )}

          {activeModuleId === 'ear-dictation' && (
            <div className="space-y-2 border-t border-[#232933] pt-2">
              <div>
                <span className="mb-1 block text-slate-400">Dictation Focus</span>
                <select
                  value={settings.dictationKind}
                  onChange={(e) =>
                    updateSettings({
                      dictationKind: e.target.value as typeof settings.dictationKind,
                    })
                  }
                  className="w-full rounded-lg border border-[#232933] bg-[#14181F] px-2 py-1.5 text-slate-200 outline-none"
                >
                  <option value="mixed">Mixed (Interval, Chord, Melody)</option>
                  <option value="interval">Intervals Only</option>
                  <option value="chord">Chords Only</option>
                  <option value="melody">3–5 Note Melodies</option>
                </select>
              </div>
            </div>
          )}
        </section>

        {/* Pacing, Notation & Audio */}
        <section className="space-y-3 rounded-xl border border-[#232933] bg-[#0B0D10] p-3">
          <h3 className="font-bold uppercase tracking-wider text-slate-400">
            Notation, Pacing &amp; Audio
          </h3>

          <div className="grid grid-cols-2 gap-1.5">
            {(['wait', 'tempo'] as PacingMode[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => updateSettings({ pacingMode: p })}
                className={`rounded-lg border py-1.5 font-semibold capitalize ${
                  settings.pacingMode === p
                    ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                    : 'border-[#232933] bg-[#14181F] text-slate-400'
                }`}
              >
                {p} Mode
              </button>
            ))}
          </div>

          <div>
            <div className="flex justify-between text-slate-300">
              <span>Tempo</span>
              <span className="font-bold text-amber-300">{settings.bpm} BPM</span>
            </div>
            <input
              type="range"
              min={45}
              max={160}
              value={settings.bpm}
              onChange={(e) => updateSettings({ bpm: Number(e.target.value) })}
              className="w-full accent-amber-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-slate-400">
              Progressive Scaffolding Hints
            </label>
            <select
              value={settings.hintMode}
              onChange={(e) =>
                updateSettings({ hintMode: e.target.value as HintMode })
              }
              className="w-full rounded-lg border border-[#232933] bg-[#14181F] px-2.5 py-1.5 text-slate-200 outline-none"
            >
              <option value="afterWrong">Reveal after 2 misses</option>
              <option value="afterTimeout">
                Reveal after {settings.hintTimeoutSec}s timeout
              </option>
              <option value="always">Always show hints</option>
              <option value="off">Off</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-slate-400">
              Note Naming Convention
            </label>
            <select
              value={settings.notationSystem}
              onChange={(e) =>
                updateSettings({
                  notationSystem: e.target.value as NotationSystem,
                })
              }
              className="w-full rounded-lg border border-[#232933] bg-[#14181F] px-2.5 py-1.5 text-slate-200 outline-none"
            >
              <option value="english">English (C D E F G A B)</option>
              <option value="german-polish">
                German / Polish (C D E F G A H)
              </option>
              <option value="solfege">Solfège (Do Re Mi Fa Sol La Si)</option>
            </select>
          </div>

          <div className="space-y-1.5 pt-1">
            <span className="block text-slate-300">Instrument Sound</span>
            <div className="grid grid-cols-2 gap-1.5">
              {SYNTH_VOICE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`drawer-voice-${opt.id}`}
                  onClick={() => {
                    audioEngine.setSynthVoice(opt.id);
                    updateSettings({ synthVoice: opt.id });
                  }}
                  className={`rounded-lg border px-2 py-1.5 text-left font-semibold transition ${
                    activeVoice === opt.id
                      ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                      : 'border-[#232933] bg-[#14181F] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-slate-300">Keyboard Size</span>
            <select
              data-testid="drawer-keyboard-size"
              value={String(activeSpan)}
              onChange={(e) => {
                const raw = e.target.value;
                const nextSpan: PianoOctaveSpan =
                  raw === 'full' || raw === 'auto'
                    ? raw
                    : (Number(raw) as 2 | 3 | 4);
                updateSettings({ pianoOctaveSpan: nextSpan });
              }}
              className="rounded-lg border border-[#232933] bg-[#14181F] px-2 py-1 text-slate-200 outline-none"
            >
              <option value="full">Full 88-Key (A0–C8)</option>
              <option value="auto">Auto Fit</option>
              <option value="2">2 Octaves</option>
              <option value="3">3 Octaves</option>
              <option value="4">4 Octaves</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-300">Show QWERTY Keycaps</span>
            <input
              type="checkbox"
              checked={settings.showQwertyLabels}
              onChange={(e) =>
                updateSettings({ showQwertyLabels: e.target.checked })
              }
              className="h-4 w-4 accent-amber-500"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-300">Show Piano Note Labels</span>
            <input
              type="checkbox"
              checked={settings.showKeyNoteLabels}
              onChange={(e) =>
                updateSettings({ showKeyNoteLabels: e.target.checked })
              }
              className="h-4 w-4 accent-amber-500"
            />
          </div>

          <button
            type="button"
            onClick={() => updateSettings({ muted: !settings.muted })}
            className={`flex w-full items-center justify-center gap-2 rounded-xl border py-2 font-semibold ${
              settings.muted
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                : 'border-[#232933] bg-[#14181F] text-slate-200'
            }`}
          >
            {settings.muted ? (
              <>
                <VolumeX className="h-4 w-4" />
                <span>Audio Muted</span>
              </>
            ) : (
              <>
                <Volume2 className="h-4 w-4 text-emerald-400" />
                <span>Audio Active ({activeVoiceLabel})</span>
              </>
            )}
          </button>
        </section>
      </div>
    </aside>
  );
}
