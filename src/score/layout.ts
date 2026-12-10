import { roundBeat } from '../dsp/segment';
import { spellMidi } from '../dsp/theory';
import type { ScoreEvent } from '../dsp/types';

export interface Glyph {
  eventId: string;
  midi: number;
  beats: number;
  vexDuration: string;
  /** Pitch string understood by VexFlow, such as `f#/4`. */
  vexKey: string;
  tie: 'start' | 'stop' | 'both' | null;
}

const LADDER = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25] as const;

const VEX_DURATION: Record<string, string> = {
  '4': 'w',
  '3': 'hd',
  '2': 'h',
  '1.5': 'qd',
  '1': 'q',
  '0.75': '8d',
  '0.5': '8',
  '0.25': '16',
};

export function layoutMeasures(events: readonly ScoreEvent[], fifths: number, beatsPerBar = 4): Glyph[][] {
  const pieces = splitEvents(events);
  const measures: Glyph[][] = [];
  let measure: Glyph[] = [];
  let filled = 0;

  for (const piece of pieces) {
    const durations = splitDuration(piece.beats);
    durations.forEach((beats, index) => {
      const continues = piece.midi > 0 && (index < durations.length - 1 || piece.tieToNext);
      const continuesFromBefore = piece.midi > 0 && (index > 0 || piece.tieFromPrev);
      let tie: Glyph['tie'] = null;
      if (continuesFromBefore && continues) tie = 'both';
      else if (continues) tie = 'start';
      else if (continuesFromBefore) tie = 'stop';

      measure.push({
        eventId: piece.eventId,
        midi: piece.midi,
        beats,
        vexDuration: vexDuration(beats, piece.midi <= 0),
        vexKey: piece.midi > 0 ? spellMidi(piece.midi, fifths).vexKey : 'b/4',
        tie,
      });
      filled = roundBeat(filled + beats);
      if (filled >= beatsPerBar - 1e-6) {
        measures.push(measure);
        measure = [];
        filled = 0;
      }
    });
  }
  if (measure.length > 0) measures.push(measure);
  return measures;
}

interface Piece {
  eventId: string;
  midi: number;
  beats: number;
  tieFromPrev: boolean;
  tieToNext: boolean;
}

function splitEvents(events: readonly ScoreEvent[], beatsPerBar = 4): Piece[] {
  const pieces: Piece[] = [];
  let position = 0;
  for (const event of events) {
    let remaining = roundBeat(event.beats);
    let first = true;
    while (remaining > 1e-6) {
      const room = roundBeat(beatsPerBar - (position % beatsPerBar));
      const take = roundBeat(Math.min(remaining, room));
      const leftover = roundBeat(remaining - take);
      pieces.push({
        eventId: event.id,
        midi: event.midi,
        beats: take,
        tieFromPrev: event.midi > 0 && !first,
        tieToNext: event.midi > 0 && leftover > 0,
      });
      remaining = leftover;
      position = roundBeat(position + take);
      first = false;
    }
  }
  return pieces;
}

export function splitDuration(beats: number): number[] {
  const parts: number[] = [];
  let left = roundBeat(beats);
  while (left > 1e-6) {
    const part = LADDER.find((value) => value <= left + 1e-6);
    if (!part) break;
    parts.push(part);
    left = roundBeat(left - part);
  }
  return parts;
}

function vexDuration(beats: number, rest: boolean): string {
  const base = VEX_DURATION[String(roundBeat(beats))] ?? 'q';
  return rest ? `${base}r` : base;
}

export function measureBeatSum(measure: readonly Glyph[]): number {
  return roundBeat(measure.reduce((sum, glyph) => sum + glyph.beats, 0));
}
