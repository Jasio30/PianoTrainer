import type { InputSource } from './types';

export type InputEvent =
  | {
      type: 'noteOn';
      midi: number;
      velocity: number;
      source: InputSource;
      timestampMs: number;
    }
  | {
      type: 'noteOff';
      midi: number;
      source: InputSource;
      timestampMs: number;
    }
  | {
      type: 'chordSubmit';
      midis: number[];
      pitchClasses?: number[];
      pitchClassOnly?: boolean;
      source: InputSource;
      timestampMs: number;
    }
  | {
      type: 'tap';
      hand: 'any' | 'lh' | 'rh';
      source: InputSource;
      timestampMs: number;
    };

export type InputListener = (event: InputEvent) => void;

export class InputBus {
  private listeners = new Set<InputListener>();

  subscribe(listener: InputListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(event: InputEvent): void {
    for (const listener of Array.from(this.listeners)) {
      listener(event);
    }
  }

  clear(): void {
    this.listeners.clear();
  }

  listenerCount(): number {
    return this.listeners.size;
  }
}

export const inputBus = new InputBus();
