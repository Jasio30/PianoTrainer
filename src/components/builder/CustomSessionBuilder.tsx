import { Check, Layers, Play, X } from 'lucide-react';
import { useState } from 'react';
import { CATEGORY_LIST, MODULE_CATALOG } from '../../engine/moduleCatalog';
import { KEY_SIGNATURES } from '../../engine/pitch';
import type {
  ClefMode,
  InputSource,
  ModuleId,
  PacingMode,
  PracticeSettings,
} from '../../engine/types';
import { useAppStore } from '../../store/useAppStore';

export function CustomSessionBuilder() {
  const isOpen = useAppStore((s) => s.builderOpen);
  const setBuilderOpen = useAppStore((s) => s.setBuilderOpen);
  const settings = useAppStore((s) => s.settings);
  const activePlaylist = useAppStore((s) => s.activePlaylist);
  const startCustomSession = useAppStore((s) => s.startCustomSession);

  const [selectedModules, setSelectedModules] = useState<ModuleId[]>(
    activePlaylist.length > 0 ? activePlaylist : ['staff-note', 'staff-interval'],
  );
  const [draft, setDraft] = useState<PracticeSettings>(settings);

  if (!isOpen) return null;

  const toggleModule = (id: ModuleId) => {
    setSelectedModules((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((m) => m !== id)
          : prev
        : [...prev, id],
    );
  };

  const selectCategory = (catId: string) => {
    const catMods = MODULE_CATALOG.filter((m) => m.category === catId).map((m) => m.id);
    setSelectedModules((prev) => Array.from(new Set([...prev, ...catMods])));
  };

  const handleLaunch = () => {
    startCustomSession(selectedModules, draft);
  };

  return (
    <div
      data-testid="custom-session-builder"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#232933] bg-[#14181F] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#232933] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Layers className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-extrabold text-white">
                Mix &amp; Match Custom Session Builder
              </h2>
              <p className="text-xs text-slate-400">
                Combine any modules into a mixed playlist and tune theory parameters.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBuilderOpen(false)}
            className="rounded-lg border border-[#232933] bg-[#0B0D10] p-1.5 text-slate-400 hover:text-white"
            aria-label="Close builder"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="grid grid-cols-1 gap-6 overflow-y-auto p-5 lg:grid-cols-12">
          {/* Left: Module Checklist */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Select Modules ({selectedModules.length} active)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedModules(MODULE_CATALOG.map((m) => m.id))}
                  className="text-xs font-semibold text-amber-400 hover:underline"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedModules(['staff-note'])}
                  className="text-xs font-semibold text-slate-400 hover:underline"
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {CATEGORY_LIST.map((cat) => {
                const mods = MODULE_CATALOG.filter((m) => m.category === cat.id);
                return (
                  <div
                    key={cat.id}
                    className="rounded-xl border border-[#232933] bg-[#0B0D10] p-3"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${cat.pillBgClass} ${cat.pillTextClass}`}
                      >
                        {cat.pillLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => selectCategory(cat.id)}
                        className="text-[11px] font-medium text-slate-400 hover:text-white"
                      >
                        + Add category
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {mods.map((mod) => {
                        const checked = selectedModules.includes(mod.id);
                        return (
                          <button
                            key={mod.id}
                            type="button"
                            onClick={() => toggleModule(mod.id)}
                            className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                              checked
                                ? 'border-amber-500/60 bg-amber-500/10 text-white'
                                : 'border-[#232933] bg-[#14181F] text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? 'border-amber-500 bg-amber-500 text-[#0B0D10]'
                                  : 'border-slate-600'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3 stroke-[3]" />}
                            </span>
                            <span className="truncate font-medium">
                              {mod.title}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Session Parameters */}
          <div className="space-y-4 lg:col-span-5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Session Parameters
            </span>

            <div className="space-y-3 rounded-xl border border-[#232933] bg-[#0B0D10] p-4 text-xs">
              <div>
                <label className="mb-1.5 block font-semibold text-slate-300">
                  Clef
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['treble', 'bass', 'grand'] as ClefMode[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setDraft({ ...draft, clef: c })}
                      className={`rounded-lg border py-1.5 font-semibold capitalize ${
                        draft.clef === c
                          ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                          : 'border-[#232933] bg-[#14181F] text-slate-400'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-semibold text-slate-300">
                  Key Signature
                </label>
                <select
                  value={draft.keySignature}
                  onChange={(e) =>
                    setDraft({ ...draft, keySignature: e.target.value })
                  }
                  className="w-full rounded-lg border border-[#232933] bg-[#14181F] px-2.5 py-2 text-slate-100 outline-none"
                >
                  <option value="Random">Random (Mixed Keys)</option>
                  {KEY_SIGNATURES.map((k) => (
                    <option key={k.majorKey} value={k.majorKey}>
                      {k.majorKey} Major ({k.accidentalsCount}{' '}
                      {k.accidentalType === 'none'
                        ? 'acc'
                        : k.accidentalType === 'sharp'
                          ? '♯'
                          : '♭'}
                      )
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-300">
                    Octave Min ({draft.minOctave})
                  </label>
                  <input
                    type="range"
                    min={2}
                    max={4}
                    value={draft.minOctave}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        minOctave: Math.min(Number(e.target.value), draft.maxOctave),
                      })
                    }
                    className="w-full accent-amber-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-300">
                    Octave Max ({draft.maxOctave})
                  </label>
                  <input
                    type="range"
                    min={4}
                    max={6}
                    value={draft.maxOctave}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        maxOctave: Math.max(Number(e.target.value), draft.minOctave),
                      })
                    }
                    className="w-full accent-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-300">
                  Max Ledger Lines ({draft.maxLedgerLines})
                </label>
                <input
                  type="range"
                  min={0}
                  max={4}
                  value={draft.maxLedgerLines}
                  onChange={(e) =>
                    setDraft({ ...draft, maxLedgerLines: Number(e.target.value) })
                  }
                  className="w-full accent-amber-500"
                />
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center justify-between">
                  <span className="text-slate-300">Include Accidentals</span>
                  <input
                    type="checkbox"
                    checked={draft.includeAccidentals}
                    onChange={(e) =>
                      setDraft({ ...draft, includeAccidentals: e.target.checked })
                    }
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span className="text-slate-300">Allow Chord Inversions</span>
                  <input
                    type="checkbox"
                    checked={draft.allowInversions}
                    onChange={(e) =>
                      setDraft({ ...draft, allowInversions: e.target.checked })
                    }
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span className="text-slate-300">Landmark Helper (F3/C4/G4)</span>
                  <input
                    type="checkbox"
                    checked={draft.landmarkHelper}
                    onChange={(e) =>
                      setDraft({ ...draft, landmarkHelper: e.target.checked })
                    }
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>
              </div>

              <div>
                <label className="mb-1.5 block font-semibold text-slate-300">
                  Hand Separation (Flow / Sight-Reading)
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'rh', label: 'RH Only' },
                      { id: 'lh', label: 'LH Only' },
                      { id: 'both', label: 'Both Hands' },
                    ] as const
                  ).map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setDraft({ ...draft, flowHands: h.id })}
                      className={`rounded-lg border py-1.5 font-semibold ${
                        draft.flowHands === h.id
                          ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                          : 'border-[#232933] bg-[#14181F] text-slate-400'
                      }`}
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-semibold text-slate-300">
                  Input Mode &amp; Pacing
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['mouse', 'qwerty', 'midi', 'mic'] as InputSource[]).map(
                    (src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setDraft({ ...draft, inputSource: src })}
                        className={`rounded-lg border py-1.5 font-semibold uppercase ${
                          draft.inputSource === src
                            ? 'border-cyan-500 bg-cyan-500/20 text-cyan-300'
                            : 'border-[#232933] bg-[#14181F] text-slate-400'
                        }`}
                      >
                        {src}
                      </button>
                    ),
                  )}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {(['wait', 'tempo'] as PacingMode[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setDraft({ ...draft, pacingMode: p })}
                      className={`rounded-lg border py-1.5 font-semibold capitalize ${
                        draft.pacingMode === p
                          ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                          : 'border-[#232933] bg-[#14181F] text-slate-400'
                      }`}
                    >
                      {p} Mode
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#232933] bg-[#0B0D10] px-5 py-3.5">
          <span className="text-xs text-slate-400">
            Playlist includes {selectedModules.length}{' '}
            {selectedModules.length === 1 ? 'module' : 'modules'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBuilderOpen(false)}
              className="rounded-xl border border-[#232933] px-4 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="builder-launch-btn"
              onClick={handleLaunch}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-5 py-2 text-xs font-extrabold text-[#0B0D10] hover:bg-amber-400"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Start Custom Session</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
