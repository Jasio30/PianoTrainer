import {
  BarChart3,
  Flame,
  Layers,
  Moon,
  Piano,
  Play,
  Settings2,
  Sparkles,
  Sun,
} from 'lucide-react';
import { getModuleMastery } from '../../engine/analytics';
import { CATEGORY_LIST, MODULE_CATALOG } from '../../engine/moduleCatalog';
import type { NotationSystem } from '../../engine/types';
import { useAppStore } from '../../store/useAppStore';
import { ModuleMiniSvg } from './ModuleMiniSvg';

const NOTATION_LABELS: Array<{ id: NotationSystem; label: string }> = [
  { id: 'english', label: 'EN (C D B)' },
  { id: 'german-polish', label: 'DE/PL (C D H)' },
  { id: 'solfege', label: 'Solfège (Do Re Si)' },
];

export function HomeHub() {
  const settings = useAppStore((s) => s.settings);
  const analytics = useAppStore((s) => s.analytics);
  const startModule = useAppStore((s) => s.startModule);
  const startWeakSpotSession = useAppStore((s) => s.startWeakSpotSession);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setBuilderOpen = useAppStore((s) => s.setBuilderOpen);
  const setAnalyticsOpen = useAppStore((s) => s.setAnalyticsOpen);

  const overallAccuracy =
    analytics.totalAttempts > 0
      ? Math.round((analytics.totalCorrect / analytics.totalAttempts) * 100)
      : null;

  return (
    <div
      data-testid="home-hub"
      className="min-h-screen overflow-x-hidden bg-[#0B0D10] text-slate-100"
    >
      {/* Studio Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[#232933] bg-[#0B0D10]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-[#0B0D10] shadow-md shadow-amber-500/20">
              <Piano className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-white">
                PianoTrainer
              </h1>
              <p className="text-xs text-slate-400">
                Local-first Sight-Reading, Harmony, Rhythm &amp; Ear Studio
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Notation System Quick Selector */}
            <div
              role="group"
              aria-label="Notation system"
              className="hidden items-center rounded-xl border border-[#232933] bg-[#14181F] p-0.5 text-xs lg:flex"
            >
              {NOTATION_LABELS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSettings({ notationSystem: opt.id })}
                  className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                    settings.notationSystem === opt.id
                      ? 'bg-slate-200 text-[#0B0D10]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Paper vs Dark Staff Toggle */}
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  staffTheme:
                    settings.staffTheme === 'paper' ? 'dark' : 'paper',
                })
              }
              title="Toggle Staff Paper / High-Contrast Dark Mode"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#232933] bg-[#14181F] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500"
            >
              {settings.staffTheme === 'paper' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Paper Staff</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-sky-400" />
                  <span className="hidden sm:inline">Dark Staff</span>
                </>
              )}
            </button>

            {/* Weak Spots CTA */}
            <button
              type="button"
              data-testid="hub-weak-spots-btn"
              onClick={startWeakSpotSession}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Practice Weak Spots</span>
            </button>

            {/* Analytics Button */}
            <button
              type="button"
              data-testid="hub-analytics-btn"
              onClick={() => setAnalyticsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#232933] bg-[#14181F] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500"
            >
              <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Analytics</span>
              {overallAccuracy !== null && (
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                  {overallAccuracy}%
                </span>
              )}
            </button>

            {/* Custom Session Builder CTA */}
            <button
              type="button"
              data-testid="hub-custom-builder-btn"
              onClick={() => setBuilderOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-[#0B0D10] shadow-md shadow-amber-500/15 transition hover:bg-amber-400"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Mix &amp; Match Builder</span>
            </button>
          </div>
        </div>
      </header>

      {/* Hero Summary Strip */}
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#232933] bg-[#14181F] px-5 py-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
              <span>27 COMPOSABLE STUDIO MODULES</span>
              <span>•</span>
              <span>ZERO MIDI REQUIRED</span>
            </div>
            <p className="text-sm text-slate-300">
              Click any card to jump straight into practice with Mouse, QWERTY piano, opt-in MIDI, or Acoustic Mic.
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <div className="rounded-xl border border-[#232933] bg-[#0B0D10] px-3 py-2 text-center">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                Streak
              </div>
              <div className="mt-0.5 flex items-center justify-center gap-1 font-bold text-amber-400">
                <Flame className="h-3.5 w-3.5" />
                {analytics.currentStreak}
              </div>
            </div>
            <div className="rounded-xl border border-[#232933] bg-[#0B0D10] px-3 py-2 text-center">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                Daily
              </div>
              <div className="mt-0.5 font-bold text-sky-400">
                {analytics.dailyStreak}d
              </div>
            </div>
            <div className="rounded-xl border border-[#232933] bg-[#0B0D10] px-3 py-2 text-center">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                Attempts
              </div>
              <div className="mt-0.5 font-bold text-slate-200">
                {analytics.totalAttempts}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Categorized 6-Section Module Grid */}
      <main className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6">
        {CATEGORY_LIST.map((cat) => {
          const modules = MODULE_CATALOG.filter((m) => m.category === cat.id);

          return (
            <section key={cat.id} aria-labelledby={`cat-${cat.id}`}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    id={`cat-${cat.id}`}
                    className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-extrabold tracking-widest ${cat.pillBgClass} ${cat.pillTextClass}`}
                  >
                    {cat.pillLabel}
                  </span>
                  <p className="text-xs text-slate-400">{cat.description}</p>
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {modules.length} modules
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {modules.map((mod) => {
                  const mastery = getModuleMastery(analytics, mod.id);

                  return (
                    <div
                      key={mod.id}
                      data-testid={`module-card-${mod.id}`}
                      onClick={() => startModule(mod.id, false)}
                      className={`group relative flex cursor-pointer flex-col justify-between rounded-2xl border border-[#232933] bg-[#14181F] p-4 transition-colors hover:bg-[#181D26] ${cat.borderHoverClass}`}
                    >
                      <div>
                        <div className="mb-3 flex items-start justify-between gap-2">
                          <ModuleMiniSvg
                            kind={mod.iconKind}
                            accentHex={cat.accentHex}
                          />
                          <div className="flex items-center gap-1.5">
                            {mastery.accuracy !== null && (
                              <span className="rounded-md bg-[#0B0D10] px-2 py-0.5 text-[11px] font-bold text-emerald-400">
                                {mastery.accuracy}%
                              </span>
                            )}
                            <span className="rounded-md bg-[#0B0D10] px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                              #{mod.number}
                            </span>
                          </div>
                        </div>

                        <h2 className="text-sm font-bold text-slate-100 group-hover:text-white">
                          {mod.title}
                        </h2>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400">
                          {mod.shortDesc}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[#232933]/80 pt-3">
                        <button
                          type="button"
                          data-testid={`practice-btn-${mod.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            startModule(mod.id, false);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-bold transition hover:brightness-125"
                          style={{ color: cat.accentHex }}
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          <span>Practice</span>
                        </button>

                        <button
                          type="button"
                          data-testid={`preset-btn-${mod.id}`}
                          aria-label={`Configure ${mod.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            startModule(mod.id, true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#232933] bg-[#0B0D10] px-2 py-1 text-[11px] font-medium text-slate-400 transition hover:border-slate-500 hover:text-slate-200"
                        >
                          <Settings2 className="h-3 w-3" />
                          <span>Preset</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}
