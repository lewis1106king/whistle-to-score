import { centsBetween } from '../src/dsp/theory.ts';
import { detectPitchYin } from '../src/dsp/yin.ts';

const sampleRate = 44100;
const frequencies = [82.41, 110, 146.83, 196, 220, 261.63, 329.63, 392, 440, 523.25, 659.25, 880, 1174.66, 1567.98];

function sine(frequency: number): Float32Array {
  const samples = new Float32Array(sampleRate);
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = 0.8 * Math.sin((2 * Math.PI * frequency * index) / sampleRate);
  }
  return samples;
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

function mix(samples: Float32Array, snrDb: number, seed: number): Float32Array {
  const random = mulberry32(seed);
  let energy = 0;
  for (const sample of samples) energy += sample * sample;
  const noiseRms = Math.sqrt(energy / samples.length) / 10 ** (snrDb / 20);
  const mixed = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    const gaussian = Math.sqrt(-2 * Math.log(Math.max(1e-9, random()))) * Math.cos(2 * Math.PI * random());
    mixed[index] = samples[index] + gaussian * noiseRms;
  }
  return mixed;
}

function detect(samples: Float32Array): number {
  return detectPitchYin(samples.subarray(20000, 22048), sampleRate).frequency;
}

function summarize(errors: number[]): string {
  const sorted = [...errors].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const max = sorted.at(-1) ?? 0;
  return `median ${median.toFixed(2)} max ${max.toFixed(2)}`;
}

const clean = frequencies.map((frequency) => Math.abs(centsBetween(detect(sine(frequency)), frequency)));
console.log('clean', summarize(clean));
for (const snr of [30, 20, 10]) {
  const errors = [196, 440, 880, 1174.66].map((frequency) =>
    Math.abs(centsBetween(detect(mix(sine(frequency), snr, Math.round(frequency + snr))), frequency)),
  );
  console.log(`snr ${snr}`, summarize(errors), errors.map((error) => error.toFixed(1)).join(', '));
}
