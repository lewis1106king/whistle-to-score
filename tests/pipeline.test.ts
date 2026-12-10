import { describe, expect, it } from 'vitest';
import { analyzePcm } from '../src/dsp/analyze';
import { renderMelody } from '../src/dsp/melody';
import { transcribe } from '../src/dsp/segment';
import { NABOYA, SCALE, SCHOOL_SONG } from '../src/dsp/songs';
import { centsBetween, getKey, hzToMidi, snapMidi, spellMidi } from '../src/dsp/theory';
import type { ScoreEvent, Tone } from '../src/dsp/types';
import { decodeWav, encodeWav } from '../src/dsp/wav';
import { detectPitchYin } from '../src/dsp/yin';
import { encodeMidi, readMidiNotes } from '../src/export/midi';
import { encodeMusicXml } from '../src/export/musicxml';
import { canLengthen, nudgeDuration, nudgePitch, toggleRest } from '../src/score/edit';
import { layoutMeasures, measureBeatSum } from '../src/score/layout';

const SAMPLE_RATE = 44100;

function sine(frequency: number, seconds = 1, amplitude = 0.8): Float32Array {
  const length = Math.floor(SAMPLE_RATE * seconds);
  const samples = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    samples[index] = amplitude * Math.sin((2 * Math.PI * frequency * index) / SAMPLE_RATE);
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

function addNoise(samples: Float32Array, snrDb: number, seed: number): Float32Array {
  const random = mulberry32(seed);
  let signalEnergy = 0;
  for (const sample of samples) signalEnergy += sample * sample;
  const signalRms = Math.sqrt(signalEnergy / samples.length);
  const noiseRms = signalRms / 10 ** (snrDb / 20);
  const mixed = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    const gaussian = Math.sqrt(-2 * Math.log(Math.max(1e-9, random()))) * Math.cos(2 * Math.PI * random());
    mixed[index] = samples[index] + gaussian * noiseRms;
  }
  return mixed;
}

function pitchAtCenter(samples: Float32Array): number {
  const start = Math.floor(samples.length / 2) - 1024;
  return detectPitchYin(samples.subarray(start, start + 2048), SAMPLE_RATE).frequency;
}

function sounding(events: readonly ScoreEvent[]): Tone[] {
  return events.filter((event) => event.midi > 0).map((event) => ({ midi: event.midi, beats: event.beats }));
}

describe('YIN pitch detection', () => {
  const frequencies = [82.41, 110, 146.83, 196, 220, 261.63, 329.63, 392, 440, 523.25, 659.25, 880, 1174.66, 1567.98];

  it('measures clean sine waves to within a few cents', () => {
    const errors = frequencies.map((frequency) => {
      const detected = pitchAtCenter(sine(frequency));
      return Math.abs(centsBetween(detected, frequency));
    });
    const sorted = [...errors].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 999;
    const max = sorted[sorted.length - 1] ?? 999;
    console.log(`clean cents median=${median.toFixed(2)} max=${max.toFixed(2)}`);
    expect(median).toBeLessThan(2);
    expect(max).toBeLessThan(8);
  });

  it('stays near the fundamental when a little noise is added', () => {
    const errors: number[] = [];
    for (const frequency of [196, 440, 880, 1174.66]) {
      for (const snr of [30, 20, 10]) {
        const detected = pitchAtCenter(addNoise(sine(frequency), snr, Math.round(frequency + snr)));
        errors.push(Math.abs(centsBetween(detected, frequency)));
      }
    }
    const sorted = [...errors].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 999;
    console.log(`noisy cents median=${median.toFixed(2)} max=${(sorted.at(-1) ?? 0).toFixed(2)}`);
    expect(median).toBeLessThan(15);
    expect(sorted.filter((error) => error < 40).length).toBeGreaterThan(errors.length * 0.8);
  });

  it('does not pick the octave below a pure tone', () => {
    const detected = pitchAtCenter(sine(440));
    expect(Math.abs(centsBetween(detected, 440))).toBeLessThan(20);
    expect(Math.abs(centsBetween(detected, 220))).toBeGreaterThan(900);
    expect(Math.abs(centsBetween(detected, 880))).toBeGreaterThan(900);
  });

  it('rejects silence and white noise', () => {
    expect(detectPitchYin(new Float32Array(2048), SAMPLE_RATE).frequency).toBe(0);
    const random = mulberry32(99);
    let voiced = 0;
    for (let trial = 0; trial < 12; trial += 1) {
      const noise = new Float32Array(4096);
      for (let index = 0; index < noise.length; index += 1) noise[index] = random() * 2 - 1;
      const frame = noise.subarray(1000, 3048);
      if (detectPitchYin(frame, SAMPLE_RATE).frequency > 0) voiced += 1;
    }
    expect(voiced).toBeLessThan(3);
  });
});

describe('transcription', () => {
  it('writes 학교종 as the sung rhythm', () => {
    const events = transcribe(analyzePcm(renderMelody(SCHOOL_SONG), SAMPLE_RATE), {
      tempo: 120,
      keyId: 'C',
      grid: 8,
    });
    expect(sounding(events)).toEqual(SCHOOL_SONG);
  });

  it('writes 나비야 and keeps a rest in the scale', () => {
    const naboya = transcribe(analyzePcm(renderMelody(NABOYA), SAMPLE_RATE), {
      tempo: 120,
      keyId: 'C',
      grid: 8,
    });
    expect(sounding(naboya)).toEqual(NABOYA);

    const scale = transcribe(analyzePcm(renderMelody(SCALE), SAMPLE_RATE), {
      tempo: 120,
      keyId: 'C',
      grid: 8,
    });
    expect(sounding(scale)).toEqual(SCALE.filter((tone) => tone.midi > 0));
    const rests = scale.filter((event) => event.midi === 0);
    expect(rests.reduce((sum, event) => sum + event.beats, 0)).toBe(1);
  });

  it('snaps F♯ to the written key', () => {
    expect(snapMidi(66, getKey('C'))).toBe(65);
    expect(snapMidi(66, getKey('G'))).toBe(66);
    expect(snapMidi(hzToMidi(466.16), getKey('C'))).toBe(69);
    expect(snapMidi(70, getKey('F'))).toBe(70);
  });

  it('spells flat keys with 내림 and ♭', () => {
    const spelled = spellMidi(70, -1);
    expect(spelled.letter).toBe('B♭4');
    expect(spelled.solfege).toBe('내림시');
    expect(spelled.vexKey).toBe('bb/4');
    expect(spellMidi(66, 1).label).toBe('올림파 · F♯4');
  });
});

describe('notation export and editing', () => {
  const settings = { tempo: 100, keyId: 'G', grid: 8 as const };

  it('fills every measure and round-trips MIDI', () => {
    const events = transcribe(analyzePcm(renderMelody(SCHOOL_SONG, { tempo: 100 }), SAMPLE_RATE), settings);
    for (const measure of layoutMeasures(events, 1)) {
      expect(measureBeatSum(measure)).toBe(4);
    }
    const midi = encodeMidi(events, { tempo: 100, keyId: 'G', title: '학교종' });
    const parsed = readMidiNotes(midi);
    expect(parsed.tempo).toBe(100);
    expect(parsed.notes.map((note) => note.midi)).toEqual(sounding(events).map((note) => note.midi));
    expect(parsed.notes[0]?.ticks).toBe(480);
  });

  it('writes MusicXML pitches and rests', () => {
    const events = transcribe(analyzePcm(renderMelody(SCALE), SAMPLE_RATE), {
      tempo: 120,
      keyId: 'C',
      grid: 8,
    });
    const xml = encodeMusicXml(events, { tempo: 120, keyId: 'C', clef: 'treble', title: '다장조 음계' });
    expect(xml).toContain('<step>C</step>');
    expect(xml).toContain('<rest/>');
    expect(xml).toContain('<fifths>0</fifths>');
    expect(xml).toContain('다장조 음계');
  });

  it('edits pitch, duration, and rests without breaking the bar', () => {
    const events = transcribe(analyzePcm(renderMelody(SCALE), SAMPLE_RATE), {
      tempo: 120,
      keyId: 'C',
      grid: 8,
    });
    const first = events.find((event) => event.midi > 0);
    expect(first).toBeTruthy();
    const raised = nudgePitch(events, first!.id, 1);
    expect(raised.find((event) => event.id === first!.id)?.midi).toBe(first!.midi + 1);
    const rest = events.find((event) => event.midi === 0);
    expect(rest).toBeTruthy();
    expect(canLengthen(events, first!.id, 0.5)).toBe(false);
    const shortened = nudgeDuration(events, first!.id, -1, 0.5);
    expect(shortened.find((event) => event.id === first!.id)?.beats).toBe(0.5);
    expect(layoutMeasures(shortened, 0).every((measure) => measureBeatSum(measure) === 4)).toBe(true);
    const restored = toggleRest(toggleRest(events, rest!.id), rest!.id);
    expect(restored.find((event) => event.id === rest!.id)?.midi).toBe(0);
  });

  it('round-trips a wav file', () => {
    const original = renderMelody([{ midi: 69, beats: 2 }], { seed: 3 });
    const decoded = decodeWav(encodeWav(original, SAMPLE_RATE));
    expect(decoded.sampleRate).toBe(SAMPLE_RATE);
    let energy = 0;
    let error = 0;
    for (let index = 0; index < original.length; index += 1) {
      const delta = original[index] - (decoded.samples[index] ?? 0);
      energy += original[index] ** 2;
      error += delta * delta;
    }
    expect(error / energy).toBeLessThan(1e-4);
  });
});
