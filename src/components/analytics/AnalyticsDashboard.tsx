import { BarChart3, Flame, Sparkles, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Note } from 'tonal';
import { getCategorySummary, getWeakestItems } from '../../engine/analytics';
import { CATEGORY_LIST } from '../../engine/moduleCatalog';
import { formatNoteName } from '../../engine/notationFormat';
import { useAppStore } from '../../store/useAppStore';

// Bass C2 (36) .. Treble C6 (84) white-key heatmap range
const HEATMAP_MIDIS = (() => {
  const list: number[] = [];
  const whiteChromas = new Set([0, 2, 4, 5, 7, 9, 11]);
  for (let m = 36; m <= 84; m++) {
    if (whiteChromas.has(m % 12)) list.push(m);
  }
  return list;
})();

export function AnalyticsDashboard() {
  const isOpen = useAppStore((s) => s.analyticsOpen);
  const setAnalyticsOpen = useAppStore((s) => s.setAnalyticsOpen);
  const analytics = useAppStore((s) => s.analytics);
  const settings = useAppStore((s) => s.settings);
  const startWeakSpotSession = useAppStore((s) => s.startWeakSpotSession);
  const resetAnalytics = useAppStore((s) => s.resetAnalytics);

  const [confirmReset, setConfirmReset] = useState(false);

  const weakest = useMemo(() => getWeakestItems(analytics, 8), [analytics]);

  const chordQualityStats = useMemo(() => {
    const map = new Map<string, { attempts: number; correct: number }>();
    for (const s of Object.values(analytics.stats)) {
      if (s.moduleId === 'staff-chord' || s.moduleId === 'construct-chord' || s.moduleId === 'kb-chord') {
        const cur = map.get(s.subTag) ?? { attempts: 0, correct: 0 };
        cur.attempts += s.attempts;
        cur.correct += s.correct;
        map.set(s.subTag, cur);
      }
    }
    return Array.from(map.entries());
  }, [analytics.stats]);

  if (!isOpen) return null;

  const overallAcc =
    analytics.totalAttempts > 0
      ? Math.round((analytics.totalCorrect / analytics.totalAttempts) * 100)
      : 0;

  return (
    <div
      data-testid="analytics-dashboard"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#232933] bg-[#14181F] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#232933] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-extrabold text-white">
                Practice Analytics &amp; Weak-Spot Heatmap
              </h2>
              <p className="text-xs text-slate-400">
                Accuracy &amp; reaction latency indexed locally in browser storage
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmReset(false);
              setAnalyticsOpen(false);
            }}
            className="rounded-lg border border-[#232933] bg-[#0B0D10] p-1.5 text-slate-400 hover:text-white"
            aria-label="Close analytics"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="space-y-6 overflow-y-auto p-5 text-xs">
          {/* Top KPI Row */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#232933] bg-[#0B0D10] p-3.5">
              <div className="text-slate-500">Overall Accuracy</div>
              <div className="mt-1 text-2xl font-black text-emerald-400">
                {analytics.totalAttempts > 0 ? `${overallAcc}%` : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-[#232933] bg-[#0B0D10] p-3.5">
              <div className="text-slate-500">Total Attempts</div>
              <div className="mt-1 text-2xl font-black text-white">
                {analytics.totalAttempts}
              </div>
            </div>
            <div className="rounded-xl border border-[#232933] bg-[#0B0D10] p-3.5">
              <div className="text-slate-500">Current / Best Streak</div>
              <div className="mt-1 flex items-center gap-1.5 text-2xl font-black text-amber-400">
                <Flame className="h-5 w-5" />
                <span>
                  {analytics.currentStreak} / {analytics.bestStreak}
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-[#232933] bg-[#0B0D10] p-3.5">
              <div className="text-slate-500">Daily Practice Streak</div>
              <div className="mt-1 text-2xl font-black text-sky-400">
                {analytics.dailyStreak}d
              </div>
            </div>
          </div>

          {/* Staff Pitch Range Accuracy Heatmap (C2..C6) */}
          <div
            data-testid="analytics-pitch-heatmap"
            className="rounded-xl border border-[#232933] bg-[#0B0D10] p-4"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold uppercase tracking-wider text-slate-300">
                Staff Pitch Range Heatmap (C2 – C6)
              </h3>
              <div className="flex items-center gap-2 text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded bg-[#1B2029]" /> Untested
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded bg-rose-500/70" /> &lt;65%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded bg-amber-500/70" /> 65–84%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded bg-emerald-500/70" /> ≥85%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:grid-cols-15">
              {HEATMAP_MIDIS.map((midi) => {
                const stat = analytics.pitchStats[midi];
                const rawName = Note.fromMidi(midi) || 'C4';
                const label = formatNoteName(rawName, settings.notationSystem, {
                  includeOctave: true,
                });
                const acc =
                  stat && stat.attempts > 0
                    ? Math.round((stat.correct / stat.attempts) * 100)
                    : null;

                let cellClass = 'border-[#232933] bg-[#14181F] text-slate-500';
                if (acc !== null) {
                  if (acc >= 85) {
                    cellClass =
                      'border-emerald-500/50 bg-emerald-500/20 text-emerald-200';
                  } else if (acc >= 65) {
                    cellClass =
                      'border-amber-500/50 bg-amber-500/20 text-amber-200';
                  } else {
                    cellClass =
                      'border-rose-500/50 bg-rose-500/25 text-rose-200';
                  }
                }

                return (
                  <div
                    key={midi}
                    data-testid={`heatmap-cell-${midi}`}
                    title={
                      stat
                        ? `${label}: ${acc}% (${stat.correct}/${stat.attempts}, ~${stat.avgLatencyMs}ms)`
                        : `${label}: not yet practiced`
                    }
                    className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-[10px] font-bold ${cellClass}`}
                  >
                    <span>{label}</span>
                    <span className="text-[9px] opacity-80">
                      {acc !== null ? `${acc}%` : '·'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Category Mastery & Chord Quality Breakdown */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[#232933] bg-[#0B0D10] p-4">
              <h3 className="mb-3 font-bold uppercase tracking-wider text-slate-300">
                Category Mastery
              </h3>
              <div className="space-y-2.5">
                {CATEGORY_LIST.map((cat) => {
                  const summary = getCategorySummary(analytics, cat.id);
                  const pct =
                    summary.attempts > 0
                      ? Math.round(summary.accuracy * 100)
                      : null;
                  return (
                    <div key={cat.id} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-200">
                          {cat.title}
                        </span>
                        <span className="text-slate-400">
                          {pct !== null
                            ? `${pct}% (${summary.attempts})`
                            : 'No attempts'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#14181F]">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct ?? 0}%`,
                            backgroundColor: cat.accentHex,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[#232933] bg-[#0B0D10] p-4">
              <h3 className="mb-3 font-bold uppercase tracking-wider text-slate-300">
                Chord Types Practiced
              </h3>
              {chordQualityStats.length === 0 ? (
                <p className="text-slate-500">
                  Practice Chord Identification or Construction to track per-quality accuracy.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {chordQualityStats.map(([q, st]) => {
                    const pct = Math.round((st.correct / st.attempts) * 100);
                    return (
                      <div
                        key={q}
                        className="rounded-xl border border-[#232933] bg-[#14181F] px-3 py-2"
                      >
                        <div className="font-bold uppercase text-white">{q}</div>
                        <div
                          className={`text-[11px] font-semibold ${
                            pct >= 80
                              ? 'text-emerald-400'
                              : pct >= 60
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }`}
                        >
                          {pct}% ({st.correct}/{st.attempts})
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Weakest Items Ranking */}
          <div>
            <h3 className="mb-2 font-bold uppercase tracking-wider text-slate-400">
              Slowest &amp; Lowest-Accuracy Weak Spots
            </h3>
            {weakest.length === 0 ? (
              <div className="rounded-xl border border-[#232933] bg-[#0B0D10] p-4 text-center text-slate-400">
                Complete a few drills to populate your personalized weak-spot queue.
              </div>
            ) : (
              <div className="space-y-1.5">
                {weakest.map((w) => (
                  <div
                    key={w.key}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#232933] bg-[#0B0D10] px-3.5 py-2.5"
                  >
                    <div>
                      <span className="font-bold text-slate-100">{w.label}</span>
                      <span className="ml-2 text-slate-500">
                        {w.moduleId} • Key {w.keySignature}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-400">
                        {w.medianLatencyMs} ms
                      </span>
                      <span
                        className={`font-bold ${
                          w.accuracy >= 0.8
                            ? 'text-emerald-400'
                            : w.accuracy >= 0.6
                              ? 'text-amber-300'
                              : 'text-rose-400'
                        }`}
                      >
                        {Math.round(w.accuracy * 100)}% ({w.correct}/{w.attempts})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#232933] bg-[#0B0D10] px-5 py-3">
          {confirmReset ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-rose-300">Clear all history?</span>
              <button
                type="button"
                onClick={() => {
                  resetAnalytics();
                  setConfirmReset(false);
                }}
                className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-bold text-white"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg border border-[#232933] px-2.5 py-1.5 text-xs text-slate-300"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#232933] px-3 py-2 text-xs font-semibold text-rose-400 hover:border-rose-500/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Reset Stats</span>
            </button>
          )}

          <button
            type="button"
            data-testid="analytics-weak-spots-launch-btn"
            onClick={startWeakSpotSession}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-[#0B0D10] hover:bg-amber-400"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Practice My Weak Spots</span>
          </button>
        </div>
      </div>
    </div>
  );
}
