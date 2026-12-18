import { useCallback, useEffect, useRef, useState } from 'react';
import { inputBus } from '../engine/inputBus';
import { audioEngine } from './audioEngine';

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
}

export type MidiConnectionStatus =
  | 'idle'
  | 'unsupported'
  | 'connecting'
  | 'connected'
  | 'no-devices'
  | 'denied';

/**
 * Silent opt-in Web MIDI manager: NEVER requests MIDI access automatically on mount.
 * Only calls navigator.requestMIDIAccess() when user explicitly invokes connectMidi().
 */
export function useMidiManager() {
  const [status, setStatus] = useState<MidiConnectionStatus>(() =>
    typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator
      ? 'idle'
      : 'unsupported',
  );
  const [devices, setDevices] = useState<MidiDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('all');
  const [activeMidiNotes, setActiveMidiNotes] = useState<number[]>([]);

  const selectedRef = useRef(selectedDeviceId);
  selectedRef.current = selectedDeviceId;

  const activeSetRef = useRef(new Set<number>());
  const accessRef = useRef<MIDIAccess | null>(null);

  const releaseAllMidiNotes = useCallback(() => {
    if (activeSetRef.current.size === 0) return;
    const now = performance.now();
    for (const note of activeSetRef.current) {
      audioEngine.noteOff(note);
      inputBus.emit({
        type: 'noteOff',
        midi: note,
        source: 'midi',
        timestampMs: now,
      });
    }
    activeSetRef.current.clear();
    setActiveMidiNotes([]);
  }, []);

  const handleMidiMessage = useCallback(
    (inputId: string, event: MIDIMessageEvent) => {
      if (selectedRef.current !== 'all' && selectedRef.current !== inputId) {
        return;
      }
      const data = event.data;
      if (!data || data.length < 2) return;

      const statusByte = data[0];
      if (statusByte >= 0xf0) return;

      const command = statusByte & 0xf0;
      const note = data[1];
      const velocity = data.length > 2 ? data[2] : 0;
      const timestampMs = performance.now();

      if (command === 0x90 && velocity > 0) {
        activeSetRef.current.add(note);
        setActiveMidiNotes(Array.from(activeSetRef.current));
        void audioEngine.noteOn(note, velocity);
        inputBus.emit({
          type: 'noteOn',
          midi: note,
          velocity,
          source: 'midi',
          timestampMs,
        });
      } else if (command === 0x80 || (command === 0x90 && velocity === 0)) {
        activeSetRef.current.delete(note);
        setActiveMidiNotes(Array.from(activeSetRef.current));
        audioEngine.noteOff(note);
        inputBus.emit({
          type: 'noteOff',
          midi: note,
          source: 'midi',
          timestampMs,
        });
      } else if (command === 0xb0 && (note === 120 || note === 123)) {
        // CC 120 (All Sound Off) / CC 123 (All Notes Off)
        releaseAllMidiNotes();
        audioEngine.releaseAll();
      }
    },
    [releaseAllMidiNotes],
  );

  const syncInputs = useCallback(
    (access: MIDIAccess) => {
      const list: MidiDeviceInfo[] = [];
      access.inputs.forEach((input) => {
        list.push({
          id: input.id,
          name: input.name || 'MIDI Device',
          manufacturer: input.manufacturer || '',
        });
        input.onmidimessage = (ev) => handleMidiMessage(input.id, ev);
      });
      setDevices(list);
      setStatus(list.length > 0 ? 'connected' : 'no-devices');
    },
    [handleMidiMessage],
  );

  const connectMidi = useCallback(async () => {
    if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) {
      setStatus('unsupported');
      return;
    }
    setStatus('connecting');
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      accessRef.current = access;
      syncInputs(access);
      access.onstatechange = () => syncInputs(access);
    } catch {
      setStatus('denied');
    }
  }, [syncInputs]);

  const disconnectMidi = useCallback(() => {
    releaseAllMidiNotes();
    if (accessRef.current) {
      accessRef.current.onstatechange = null;
      accessRef.current.inputs.forEach((input) => {
        input.onmidimessage = null;
      });
      accessRef.current = null;
    }
    setDevices([]);
    setStatus(
      typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator
        ? 'idle'
        : 'unsupported',
    );
  }, [releaseAllMidiNotes]);

  useEffect(() => {
    return () => {
      releaseAllMidiNotes();
      if (accessRef.current) {
        accessRef.current.onstatechange = null;
        accessRef.current.inputs.forEach((input) => {
          input.onmidimessage = null;
        });
      }
    };
  }, [releaseAllMidiNotes]);

  return {
    status,
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    activeMidiNotes,
    connectMidi,
    disconnectMidi,
  };
}
