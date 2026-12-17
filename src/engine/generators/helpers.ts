import { KEY_SIGNATURES, parseKeySig } from '../pitch';
import type { ClefMode, PracticeSettings, SingleClef } from '../types';

export function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function pickWeighted<T>(items: readonly T[], weights: number[]): T {
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (total <= 0) return pickRandom(items);
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= Math.max(0, weights[i]);
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

export function resolveSingleClef(clefMode: ClefMode): SingleClef {
  if (clefMode === 'treble' || clefMode === 'bass') return clefMode;
  return Math.random() < 0.5 ? 'treble' : 'bass';
}

export function resolveKeySignature(
  configured: string,
  includeMinor = false,
  maxAccidentals = 4,
): string {
  if (configured !== 'Random') {
    const parsed = parseKeySig(configured);
    return parsed.mode === 'minor' ? parsed.meta.minorKey : parsed.meta.majorKey;
  }
  const pool = KEY_SIGNATURES.filter((k) => k.accidentalsCount <= maxAccidentals);
  const chosen = pickRandom(pool.length > 0 ? pool : KEY_SIGNATURES);
  if (includeMinor && Math.random() < 0.35) {
    return chosen.minorKey;
  }
  return chosen.majorKey;
}

export function resolveChoiceClef(settings: PracticeSettings): {
  clefMode: ClefMode;
  singleClef: SingleClef;
} {
  return {
    clefMode: settings.clef,
    singleClef: resolveSingleClef(settings.clef),
  };
}
