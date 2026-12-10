import { getKey } from '../dsp/theory';
import { midiToHz } from '../dsp/theory';
import type { ScoreEvent } from '../dsp/types';

const PPQ = 480;

export interface MidiExportOptions {
  tempo: number;
  keyId: string;
  title?: string;
}

/** Write a one-track Standard MIDI File. Program 78 is the General MIDI whistle. */
export function encodeMidi(events: readonly ScoreEvent[], options: MidiExportOptions): Uint8Array {
  const key = getKey(options.keyId);
  const track: number[] = [];
  pushMeta(track, 0x03, bytesOf(options.title ?? '휘파람 악보'));
  const microseconds = Math.round(60_000_000 / Math.max(1, options.tempo));
  pushMeta(track, 0x51, [(microseconds >> 16) & 0xff, (microseconds >> 8) & 0xff, microseconds & 0xff]);
  pushMeta(track, 0x58, [4, 2, 24, 8]);
  const fifths = key.fifths < 0 ? 256 + key.fifths : key.fifths;
  pushMeta(track, 0x59, [fifths & 0xff, key.mode === 'minor' ? 1 : 0]);
  track.push(0x00, 0xc0, 78);

  let lastTick = 0;
  let tick = 0;
  for (const event of events) {
    const duration = Math.max(0, Math.round(event.beats * PPQ));
    if (event.midi > 0) {
      pushVarLen(track, tick - lastTick);
      track.push(0x90, event.midi & 0x7f, 78);
      pushVarLen(track, duration);
      track.push(0x80, event.midi & 0x7f, 0);
      lastTick = tick + duration;
    }
    tick += duration;
  }
  pushVarLen(track, 0);
  track.push(0xff, 0x2f, 0x00);

  const header = bytesOf('MThd');
  header.push(...uint32(6), 0x00, 0x00, 0x00, 0x01, (PPQ >> 8) & 0xff, PPQ & 0xff);
  const body = bytesOf('MTrk');
  body.push(...uint32(track.length), ...track);
  return Uint8Array.from([...header, ...body]);
}

export interface MidiNote {
  midi: number;
  ticks: number;
}

/** Note-on events, for tests and a quick sanity check of the file. */
export function readMidiNotes(bytes: Uint8Array): { notes: MidiNote[]; tempo?: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (ascii(view, 0, 4) !== 'MThd') throw new Error('MIDI 헤더가 없어요.');
  let offset = 14;
  if (ascii(view, offset, 4) !== 'MTrk') throw new Error('MIDI 트랙이 없어요.');
  offset += 8;
  const end = bytes.length;
  let tick = 0;
  let status = 0;
  const notes: MidiNote[] = [];
  const pending = new Map<number, number>();
  let tempo: number | undefined;

  while (offset < end) {
    const delta = readVarLen(view, offset);
    offset = delta.offset;
    tick += delta.value;
    let command = view.getUint8(offset);
    if (command < 0x80) {
      command = status;
    } else {
      status = command;
      offset += 1;
    }
    if (command === 0xff) {
      const type = view.getUint8(offset);
      offset += 1;
      const length = readVarLen(view, offset);
      offset = length.offset;
      if (type === 0x51 && length.value === 3) {
        const microseconds = (view.getUint8(offset) << 16) | (view.getUint8(offset + 1) << 8) | view.getUint8(offset + 2);
        tempo = Math.round(60_000_000 / microseconds);
      }
      if (type === 0x2f) break;
      offset += length.value;
      continue;
    }
    if ((command & 0xf0) === 0xc0 || (command & 0xf0) === 0xd0) {
      offset += 1;
      continue;
    }
    const data0 = view.getUint8(offset);
    const data1 = view.getUint8(offset + 1);
    offset += 2;
    if ((command & 0xf0) === 0x90 && data1 > 0) pending.set(data0, tick);
    if ((command & 0xf0) === 0x80 || ((command & 0xf0) === 0x90 && data1 === 0)) {
      const started = pending.get(data0);
      if (started !== undefined) {
        notes.push({ midi: data0, ticks: tick - started });
        pending.delete(data0);
      }
    }
  }
  return { notes, tempo };
}

export function midiHz(midi: number): number {
  return midiToHz(midi);
}

function pushMeta(track: number[], type: number, data: number[]): void {
  track.push(0x00, 0xff, type, ...writeVarLen(data.length), ...data);
}

function pushVarLen(track: number[], value: number): void {
  track.push(...writeVarLen(value));
}

function writeVarLen(value: number): number[] {
  let remaining = value >>> 0;
  const bytes = [remaining & 0x7f];
  remaining >>= 7;
  while (remaining > 0) {
    bytes.push((remaining & 0x7f) | 0x80);
    remaining >>= 7;
  }
  return bytes.reverse();
}

function readVarLen(view: DataView, start: number): { value: number; offset: number } {
  let value = 0;
  let offset = start;
  for (let guard = 0; guard < 4; guard += 1) {
    const byte = view.getUint8(offset);
    offset += 1;
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) break;
  }
  return { value, offset };
}

function uint32(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function bytesOf(text: string): number[] {
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return bytes;
}

function ascii(view: DataView, offset: number, length: number): string {
  let text = '';
  for (let index = 0; index < length; index += 1) text += String.fromCharCode(view.getUint8(offset + index));
  return text;
}
