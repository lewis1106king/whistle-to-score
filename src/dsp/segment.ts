import { centsBetween, getKey, gridBeats, hzToMidi, snapMidi } from './theory';
import type { PitchFrame, ScoreEvent, TranscribeSettings } from './types';

export function transcribe(frames: readonly PitchFrame[], settings: TranscribeSettings): ScoreEvent[] {
  if (frames.length === 0) return [];
  const smoothed = smoothFrequencies(frames);
  const gate = levelGate(smoothed);
  const hop = medianDelta(smoothed.map((frame) => frame.time));
  const frequencies = smoothed.map((frame) =>
    frame.frequency > 0 && frame.probability >= 0.72 && frame.rms >= gate ? frame.frequency : 0,
  );
  bridgeShortGaps(frequencies, hop);

  const grid = gridBeats(settings.grid);
  const secPerBeat = 60 / Math.max(1, settings.tempo);
  const key = getKey(settings.keyId);
  const minDuration = 0.09;
  const notes: RawNote[] = [];

  let index = 0;
  while (index < frequencies.length) {
    if (frequencies[index] <= 0) {
      index += 1;
      continue;
    }
    let end = index + 1;
    while (end < frequencies.length && frequencies[end] > 0) {
      if (Math.abs(centsBetween(frequencies[end], frequencies[end - 1])) > 90) break;
      end += 1;
    }
    const group = smoothed.slice(index, end);
    const startTime = Math.max(0, group[0].time - hop / 2);
    const endTime = group[group.length - 1].time + hop / 2;
    if (endTime - startTime >= minDuration) {
      const heardHz = median(innerFrequencies(group));
      if (heardHz > 0) {
        const startBeat = snap(startTime / secPerBeat, grid);
        let endBeat = snap(endTime / secPerBeat, grid);
        if (endBeat <= startBeat) endBeat = startBeat + grid;
        notes.push({
          midi: snapMidi(hzToMidi(heardHz), key),
          startBeat,
          endBeat,
          heardHz,
        });
      }
    }
    index = end;
  }

  return tileNotes(notes, grid);
}

interface RawNote {
  midi: number;
  startBeat: number;
  endBeat: number;
  heardHz: number;
}

function tileNotes(notes: RawNote[], grid: number): ScoreEvent[] {
  if (notes.length === 0) return [];
  const ordered = [...notes].sort((a, b) => a.startBeat - b.startBeat || a.endBeat - b.endBeat);
  const shift = ordered[0]?.startBeat ?? 0;
  const events: ScoreEvent[] = [];
  let cursor = 0;
  let serial = 1;

  for (const note of ordered) {
    const start = roundBeat((note.startBeat - shift));
    const end = roundBeat(note.endBeat - shift);
    const alignedStart = Math.max(cursor, start);
    const alignedEnd = Math.max(alignedStart + grid, end);
    if (alignedStart - cursor >= grid / 2) {
      events.push(restEvent(`e${serial}`, roundBeat(alignedStart - cursor), note.midi));
      serial += 1;
    }
    const beats = roundBeat(alignedEnd - Math.max(cursor, alignedStart));
    if (beats <= 0) continue;
    events.push({
      id: `e${serial}`,
      midi: note.midi,
      beats,
      heardHz: note.heardHz,
      soundingMidi: note.midi,
    });
    serial += 1;
    cursor = roundBeat(Math.max(cursor, alignedStart) + beats);
  }

  const intoBar = roundBeat((4 - (cursor % 4)) % 4);
  if (intoBar >= grid / 2) {
    events.push(restEvent(`e${serial}`, intoBar, 60));
  }
  return mergeRests(events);
}

function restEvent(id: string, beats: number, soundingMidi: number): ScoreEvent {
  return { id, midi: 0, beats, heardHz: null, soundingMidi };
}

export function mergeRests(events: readonly ScoreEvent[]): ScoreEvent[] {
  const merged: ScoreEvent[] = [];
  for (const event of events) {
    if (event.beats <= 0) continue;
    const previous = merged[merged.length - 1];
    if (previous && previous.midi === 0 && event.midi === 0) {
      previous.beats = roundBeat(previous.beats + event.beats);
      continue;
    }
    merged.push({ ...event });
  }
  return merged;
}

export function roundBeat(beats: number): number {
  return Math.round(beats * 4) / 4;
}

function snap(value: number, grid: number): number {
  return roundBeat(Math.round(value / grid) * grid);
}

function smoothFrequencies(frames: readonly PitchFrame[], radius = 2): PitchFrame[] {
  return frames.map((frame, index) => {
    const window = frames.slice(Math.max(0, index - radius), Math.min(frames.length, index + radius + 1));
    const voiced = window.map((item) => item.frequency).filter((frequency) => frequency > 0);
    if (voiced.length * 2 < window.length) return { ...frame, frequency: 0 };
    return { ...frame, frequency: median(voiced) };
  });
}

function bridgeShortGaps(frequencies: number[], hop: number): void {
  const maxFrames = Math.max(1, Math.round(0.04 / Math.max(hop, 0.005)));
  let index = 0;
  while (index < frequencies.length) {
    if (frequencies[index] > 0) {
      index += 1;
      continue;
    }
    let end = index;
    while (end < frequencies.length && frequencies[end] <= 0) end += 1;
    const left = index > 0 ? frequencies[index - 1] : 0;
    const right = end < frequencies.length ? frequencies[end] : 0;
    if (end - index <= maxFrames && left > 0 && right > 0 && Math.abs(centsBetween(left, right)) < 70) {
      const fill = Math.sqrt(left * right);
      for (let cursor = index; cursor < end; cursor += 1) frequencies[cursor] = fill;
    }
    index = end;
  }
}

function levelGate(frames: readonly PitchFrame[]): number {
  const levels = frames.map((frame) => frame.rms).sort((a, b) => a - b);
  if (levels.length === 0) return 1;
  const loud = levels[Math.min(levels.length - 1, Math.floor(levels.length * 0.9))] ?? 0;
  return Math.max(0.008, loud * 0.2);
}

function innerFrequencies(frames: readonly PitchFrame[]): number[] {
  const from = Math.floor(frames.length * 0.15);
  const to = Math.max(from + 1, Math.ceil(frames.length * 0.85));
  return frames.slice(from, to).map((frame) => frame.frequency).filter((frequency) => frequency > 0);
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function medianDelta(times: readonly number[]): number {
  const deltas: number[] = [];
  for (let index = 1; index < times.length; index += 1) {
    deltas.push(times[index] - times[index - 1]);
  }
  return median(deltas) || 0.012;
}
