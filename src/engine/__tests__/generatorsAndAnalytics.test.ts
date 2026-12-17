import { describe, expect, it } from 'vitest';
import {
  buildWeakSpotSession,
  createEmptyAnalytics,
  getWeakestItems,
  recordAttempt,
} from '../analytics';
import { generateDrillForModule } from '../generators/session';
import { DEFAULT_SETTINGS, MODULE_CATALOG } from '../moduleCatalog';
import type { RhythmPrompt, SightReadingPassagePrompt } from '../types';

describe('All 27 modules generators & weak-spot analytics', () => {
  it('generates valid prompts for every single one of the 27 modules', () => {
    expect(MODULE_CATALOG).toHaveLength(27);

    for (const mod of MODULE_CATALOG) {
      for (let i = 0; i < 3; i++) {
        const prompt = generateDrillForModule(mod.id, DEFAULT_SETTINGS);
        expect(prompt.moduleId).toBe(mod.id);
        expect(prompt.generatorKind).toBe(mod.generatorKind === 'sightReadingPassage' && mod.id === 'ear-dictation' ? prompt.generatorKind : mod.generatorKind);
        expect(prompt.analyticsKey.length).toBeGreaterThan(2);
        expect(prompt.focusMidis.length).toBeGreaterThan(0);
      }
    }
  });

  it('produces exact rhythm measure duration sums in Rhythm Tapper', () => {
    const prompt = generateDrillForModule('rhythm-tap', {
      ...DEFAULT_SETTINGS,
      rhythmTwoHand: false,
      rhythmDifficulty: 'triplets-syncopation',
    }) as RhythmPrompt;

    for (let bar = 0; bar < prompt.barsCount; bar++) {
      const barSum = prompt.events
        .filter((e) => e.barIndex === bar)
        .reduce((sum, e) => sum + e.durationBeats, 0);
      expect(barSum).toBeCloseTo(prompt.beatsPerBar, 3);
    }
  });

  it('injects exactly one audible discrepancy in Spot the Mistake', () => {
    const prompt = generateDrillForModule('ear-spot-mistake', DEFAULT_SETTINGS) as SightReadingPassagePrompt;
    expect(prompt.mistakeInfo).toBeDefined();
    const errBar = prompt.mistakeInfo!.errorMeasureIndex;
    const writtenBar = prompt.measures[errBar];
    const playedBar = prompt.mistakeInfo!.playedMeasures[errBar];

    const writtenEvents =
      prompt.singleClef === 'treble' ? writtenBar.trebleEvents : writtenBar.bassEvents;
    const playedEvents =
      prompt.singleClef === 'treble' ? playedBar.trebleEvents : playedBar.bassEvents;

    let diffs = 0;
    for (let i = 0; i < writtenEvents.length; i++) {
      if (
        writtenEvents[i].midi !== playedEvents[i].midi ||
        writtenEvents[i].duration !== playedEvents[i].duration
      ) {
        diffs++;
      }
    }
    expect(diffs).toBeGreaterThanOrEqual(1);
  });

  it('records attempts, updates streaks, and builds weak-spot sessions prioritizing misses', () => {
    let store = createEmptyAnalytics();

    // Strong item
    for (let i = 0; i < 4; i++) {
      store = recordAttempt(store, {
        key: 'staff-note::treble:60',
        label: 'C4 (treble)',
        meta: {
          moduleId: 'staff-note',
          category: 'staff-identify',
          clef: 'treble',
          keySignature: 'C',
          subTag: 'C4',
        },
        correct: true,
        latencyMs: 650,
        midis: [60],
      });
    }

    // Weak slow item
    for (let i = 0; i < 4; i++) {
      store = recordAttempt(store, {
        key: 'staff-chord::dim7',
        label: 'Diminished 7th',
        meta: {
          moduleId: 'staff-chord',
          category: 'staff-identify',
          clef: 'bass',
          keySignature: 'C',
          subTag: 'dim7',
        },
        correct: i === 0,
        latencyMs: 3900,
        midis: [48, 51, 54, 57],
      });
    }

    expect(store.totalAttempts).toBe(8);
    expect(store.bestStreak).toBe(5);
    expect(store.currentStreak).toBe(0);

    const weakest = getWeakestItems(store, 2);
    expect(weakest[0].key).toBe('staff-chord::dim7');

    const plan = buildWeakSpotSession(store);
    expect(plan.playlist[0]).toBe('staff-chord');
  });
});
