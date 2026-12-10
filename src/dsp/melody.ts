import { midiToHz } from './theory.ts';
import type { Tone } from './types.ts';

export interface RenderOptions {
  sampleRate?: number;
  tempo?: number;
  /** Silence cut from the end of each note so repeated pitches separate. */
  gapSec?: number; // default leaves a gap long enough that repeated notes stay separate
  gain?: number;
  seed?: number;
}

export function renderMelody(tones: readonly Tone[], options: RenderOptions = {}): Float32Array {
  const sampleRate = options.sampleRate ?? 44100;
  const tempo = options.tempo ?? 120;
  const gapSec = options.gapSec ?? 0.09;
  const gain = options.gain ?? 0.72;
  const random = mulberry32(options.seed ?? 7);
  const beatSec = 60 / tempo;
  const totalBeats = tones.reduce((sum, tone) => sum + tone.beats, 0);
  const leadSec = 0.05;
  const tailSec = 0.2;
  const total = Math.ceil((leadSec + tailSec + totalBeats * beatSec) * sampleRate);
  const output = new Float32Array(total);

  let cursor = leadSec;
  for (const tone of tones) {
    const slot = tone.beats * beatSec;
    if (tone.midi > 0) {
      writeTone(output, sampleRate, cursor, Math.max(0.06, slot - gapSec), midiToHz(tone.midi), gain, random);
    }
    cursor += slot;
  }
  return output;
}

function writeTone(
  output: Float32Array,
  sampleRate: number,
  startSec: number,
  sustainSec: number,
  frequency: number,
  gain: number,
  random: () => number,
): void {
  const start = Math.max(0, Math.floor(startSec * sampleRate));
  const attack = Math.floor(0.012 * sampleRate);
  const release = Math.floor(0.028 * sampleRate);
  const sustainSamples = Math.floor(sustainSec * sampleRate);
  const total = Math.min(output.length - start, sustainSamples + release);
  const vibrato = sustainSec > 0.34;
  let phase = 0;

  for (let index = 0; index < total; index += 1) {
    const time = index / sampleRate;
    let envelope = 1;
    if (index < attack) envelope = index / Math.max(1, attack);
    else if (index > sustainSamples) {
      envelope = 1 - (index - sustainSamples) / Math.max(1, release);
    }
    if (envelope < 0) envelope = 0;

    let vibratoRatio = 1;
    if (vibrato) {
      const depth = Math.min(1, time / 0.12) * 10;
      vibratoRatio = 2 ** ((Math.sin(2 * Math.PI * 5.1 * time) * depth) / 1200);
    }
    phase += (2 * Math.PI * frequency * vibratoRatio) / sampleRate;
    const noise = (random() * 2 - 1) * 0.004 * envelope;
    output[start + index] += (Math.sin(phase) * envelope * gain + noise);
  }
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let next = state;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}
