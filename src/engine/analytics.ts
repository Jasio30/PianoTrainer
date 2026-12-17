import type {
  AnalyticsMeta,
  AnalyticsStore,
  CategoryId,
  ItemStat,
  ModuleId,
  PracticeSettings,
} from './types';

export function createEmptyAnalytics(): AnalyticsStore {
  return {
    stats: {},
    pitchStats: {},
    totalAttempts: 0,
    totalCorrect: 0,
    currentStreak: 0,
    bestStreak: 0,
    dailyStreak: 0,
    lastPracticeDate: null,
  };
}

function getLocalDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isYesterday(prevDateKey: string, todayDateKey: string): boolean {
  const prev = new Date(`${prevDateKey}T00:00:00Z`).getTime();
  const today = new Date(`${todayDateKey}T00:00:00Z`).getTime();
  return Math.round((today - prev) / 86_400_000) === 1;
}

export interface RecordAttemptInput {
  key: string;
  label: string;
  meta: AnalyticsMeta;
  correct: boolean;
  latencyMs: number;
  midis?: number[];
  nowMs?: number;
}

export function recordAttempt(
  store: AnalyticsStore,
  input: RecordAttemptInput,
): AnalyticsStore {
  const now = input.nowMs ?? Date.now();
  const prevStat = store.stats[input.key];
  const clampedLatency = Math.max(80, Math.min(25_000, Math.round(input.latencyMs)));
  const prevLatencies = prevStat?.latenciesMs ?? [];
  const nextLatencies = [...prevLatencies, clampedLatency].slice(-30);

  const nextStat: ItemStat = {
    key: input.key,
    label: input.label,
    moduleId: input.meta.moduleId,
    category: input.meta.category,
    clef: input.meta.clef,
    keySignature: input.meta.keySignature,
    subTag: input.meta.subTag,
    attempts: (prevStat?.attempts ?? 0) + 1,
    correct: (prevStat?.correct ?? 0) + (input.correct ? 1 : 0),
    latenciesMs: nextLatencies,
    lastPracticedAt: now,
  };

  const nextPitchStats = { ...store.pitchStats };
  for (const midi of input.midis ?? []) {
    if (!Number.isFinite(midi)) continue;
    const prevPitch = nextPitchStats[midi];
    const nextAttempts = (prevPitch?.attempts ?? 0) + 1;
    const prevAvg = prevPitch?.avgLatencyMs ?? clampedLatency;
    const nextAvg = Math.round(
      (prevAvg * (nextAttempts - 1) + clampedLatency) / nextAttempts,
    );
    nextPitchStats[midi] = {
      midi,
      attempts: nextAttempts,
      correct: (prevPitch?.correct ?? 0) + (input.correct ? 1 : 0),
      avgLatencyMs: nextAvg,
    };
  }

  const nextStreak = input.correct ? store.currentStreak + 1 : 0;
  const nextBest = Math.max(store.bestStreak, nextStreak);
  const todayKey = getLocalDateKey(now);

  let nextDailyStreak = store.dailyStreak;
  if (!store.lastPracticeDate) {
    nextDailyStreak = 1;
  } else if (store.lastPracticeDate !== todayKey) {
    nextDailyStreak = isYesterday(store.lastPracticeDate, todayKey)
      ? store.dailyStreak + 1
      : 1;
  }

  return {
    stats: {
      ...store.stats,
      [input.key]: nextStat,
    },
    pitchStats: nextPitchStats,
    totalAttempts: store.totalAttempts + 1,
    totalCorrect: store.totalCorrect + (input.correct ? 1 : 0),
    currentStreak: nextStreak,
    bestStreak: nextBest,
    dailyStreak: nextDailyStreak,
    lastPracticeDate: todayKey,
  };
}

export function getStatAccuracy(stat: ItemStat): number {
  if (stat.attempts === 0) return 1;
  return stat.correct / stat.attempts;
}

export function getStatMedianLatency(stat: ItemStat): number {
  if (stat.latenciesMs.length === 0) return 0;
  const sorted = [...stat.latenciesMs].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Higher weight = weaker / slower item needing targeted reinforcement.
 */
export function computeWeakSpotWeight(stat: ItemStat | undefined): number {
  if (!stat || stat.attempts === 0) return 1.25;
  const acc = getStatAccuracy(stat);
  const latency = getStatMedianLatency(stat);
  const errorFactor = (1 - acc) * 4.5;
  const latencyFactor = Math.min(2.2, latency / 2200);
  return 0.65 + errorFactor + latencyFactor;
}

export function getWeakestItems(
  store: AnalyticsStore,
  limit = 8,
): Array<ItemStat & { accuracy: number; medianLatencyMs: number; weaknessScore: number }> {
  return Object.values(store.stats)
    .filter((s) => s.attempts >= 1)
    .map((s) => ({
      ...s,
      accuracy: getStatAccuracy(s),
      medianLatencyMs: getStatMedianLatency(s),
      weaknessScore: computeWeakSpotWeight(s),
    }))
    .sort((a, b) => b.weaknessScore - a.weaknessScore)
    .slice(0, limit);
}

export function getCategorySummary(
  store: AnalyticsStore,
  category: CategoryId,
): { attempts: number; correct: number; accuracy: number } {
  let attempts = 0;
  let correct = 0;
  for (const s of Object.values(store.stats)) {
    if (s.category === category) {
      attempts += s.attempts;
      correct += s.correct;
    }
  }
  return {
    attempts,
    correct,
    accuracy: attempts > 0 ? correct / attempts : 0,
  };
}

export function getModuleMastery(
  store: AnalyticsStore,
  moduleId: ModuleId,
): { attempts: number; accuracy: number | null } {
  let attempts = 0;
  let correct = 0;
  for (const s of Object.values(store.stats)) {
    if (s.moduleId === moduleId) {
      attempts += s.attempts;
      correct += s.correct;
    }
  }
  return {
    attempts,
    accuracy: attempts > 0 ? Math.round((correct / attempts) * 100) : null,
  };
}

export interface WeakSpotLaunchPlan {
  playlist: ModuleId[];
  settingsOverrides: Partial<PracticeSettings>;
}

/**
 * Builds a smart playlist prioritizing the user's lowest-accuracy and slowest modules/keys.
 */
export function buildWeakSpotSession(
  store: AnalyticsStore,
  fallbackModules: ModuleId[] = ['staff-note', 'staff-interval', 'staff-chord', 'harmony-diatonic'],
): WeakSpotLaunchPlan {
  const weakest = getWeakestItems(store, 6);
  if (weakest.length === 0) {
    return {
      playlist: fallbackModules,
      settingsOverrides: {},
    };
  }

  const modules: ModuleId[] = [];
  for (const item of weakest) {
    if (!modules.includes(item.moduleId)) {
      modules.push(item.moduleId);
    }
  }

  const topWeak = weakest[0];
  const overrides: Partial<PracticeSettings> = {};
  if (topWeak.clef && topWeak.clef !== 'grand') {
    overrides.clef = topWeak.clef;
  }

  return {
    playlist: modules.length > 0 ? modules : fallbackModules,
    settingsOverrides: overrides,
  };
}
