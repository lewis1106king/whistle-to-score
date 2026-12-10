import { mergeRests, roundBeat } from '../dsp/segment';
import type { ScoreEvent } from '../dsp/types';

export function nudgePitch(events: readonly ScoreEvent[], id: string, delta: number): ScoreEvent[] {
  return events.map((event) => {
    if (event.id !== id || event.midi <= 0) return event;
    const midi = Math.min(96, Math.max(36, event.midi + delta));
    return { ...event, midi, soundingMidi: midi };
  });
}

export function toggleRest(events: readonly ScoreEvent[], id: string): ScoreEvent[] {
  const next = events.map((event) => {
    if (event.id !== id) return event;
    if (event.midi <= 0) return { ...event, midi: event.soundingMidi || 60 };
    return { ...event, midi: 0, soundingMidi: event.midi };
  });
  return mergeRests(next);
}

export function nudgeDuration(
  events: readonly ScoreEvent[],
  id: string,
  direction: -1 | 1,
  grid: number,
): ScoreEvent[] {
  const index = events.findIndex((event) => event.id === id);
  if (index < 0) return [...events];
  const copy = events.map((event) => ({ ...event }));
  const current = copy[index];
  if (!current) return [...events];

  if (direction > 0) {
    const next = copy[index + 1];
    if (!next || next.midi !== 0 || next.beats < grid - 1e-6) return [...events];
    current.beats = roundBeat(current.beats + grid);
    next.beats = roundBeat(next.beats - grid);
    if (next.beats <= 0) copy.splice(index + 1, 1);
    return mergeRests(copy);
  }

  if (current.beats <= grid + 1e-6) return [...events];
  current.beats = roundBeat(current.beats - grid);
  const next = copy[index + 1];
  if (next && next.midi === 0) {
    next.beats = roundBeat(next.beats + grid);
  } else {
    copy.splice(index + 1, 0, {
      id: nextEventId(copy),
      midi: 0,
      beats: grid,
      heardHz: null,
      soundingMidi: current.soundingMidi,
    });
  }
  return mergeRests(copy);
}

export function canLengthen(events: readonly ScoreEvent[], id: string, grid: number): boolean {
  const index = events.findIndex((event) => event.id === id);
  const next = events[index + 1];
  return Boolean(next && next.midi === 0 && next.beats >= grid - 1e-6);
}

export function canShorten(events: readonly ScoreEvent[], id: string, grid: number): boolean {
  const event = events.find((item) => item.id === id);
  return Boolean(event && event.beats > grid + 1e-6);
}

function nextEventId(events: readonly ScoreEvent[]): string {
  let max = 0;
  for (const event of events) {
    const value = Number(event.id.replace(/\D/g, ''));
    if (Number.isFinite(value) && value > max) max = value;
  }
  return `e${max + 1}`;
}
