import { describe, expect, it } from 'vitest';
import { ChordWindowAccumulator } from '../chordWindow';
import { InputBus, type InputEvent } from '../inputBus';

describe('ChordWindowAccumulator & InputBus', () => {
  it('evaluates single-note targets immediately with zero window wait', () => {
    const win = new ChordWindowAccumulator(80);
    win.setTarget([60], 'octave');
    expect(win.noteOn(60, 90, 1000)).toEqual({
      status: 'correct',
      playedMidis: [60],
    });
    expect(win.noteOn(62, 90, 1010).status).toBe('wrong');
  });

  it('accepts multi-note chords played within 80ms and rejects staggered notes past window', () => {
    const win = new ChordWindowAccumulator(80);
    win.setTarget([60, 64, 67], 'octave');

    expect(win.noteOn(60, 80, 1000).status).toBe('pending');
    expect(win.noteOn(64, 82, 1030).status).toBe('pending');
    expect(win.noteOn(67, 85, 1060)).toEqual({
      status: 'correct',
      playedMidis: [60, 64, 67],
    });

    // Incomplete chord past 80ms fails on tick
    win.setTarget([60, 64, 67], 'octave');
    win.noteOn(60, 80, 2000);
    win.noteOn(64, 80, 2020);
    expect(win.tick(2050).status).toBe('pending');
    const expired = win.tick(2095);
    expect(expired.status).toBe('wrong');
    if (expired.status === 'wrong') {
      expect(expired.missingMidis).toEqual([67]);
    }
  });

  it('isolates held keys across prompt changes and respects pitchClass mode', () => {
    const win = new ChordWindowAccumulator(80);
    win.setTarget([60, 64, 67], 'octave');
    win.noteOn(60, 80, 1000);
    win.noteOn(64, 80, 1010);
    win.noteOn(67, 80, 1020);
    expect(win.getHeldNotes()).toEqual([60, 64, 67]);

    // Advance to next prompt while user still holds C4/E4/G4
    win.setTarget([65, 69, 72], 'pitchClass');
    expect(win.getAttemptNotes()).toEqual([]);
    expect(win.tick(1150).status).toBe('idle');

    // Play F3-A3-C4 in lower octave (matches pitchClass)
    expect(win.noteOn(53, 85, 1200).status).toBe('pending');
    expect(win.noteOn(57, 85, 1220).status).toBe('pending');
    expect(win.noteOn(60, 85, 1235).status).toBe('correct');
  });

  it('routes unified InputEvents through InputBus', () => {
    const bus = new InputBus();
    const received: InputEvent[] = [];
    const unsub = bus.subscribe((ev) => received.push(ev));

    bus.emit({ type: 'noteOn', midi: 60, velocity: 100, source: 'qwerty', timestampMs: 10 });
    bus.emit({ type: 'tap', hand: 'lh', source: 'qwerty', timestampMs: 20 });
    bus.emit({
      type: 'chordSubmit',
      midis: [60, 64, 67],
      source: 'mouse',
      timestampMs: 30,
    });

    expect(received).toHaveLength(3);
    unsub();
    expect(bus.listenerCount()).toBe(0);
  });
});
