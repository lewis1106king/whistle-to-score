import { mkdirSync, writeFileSync } from 'node:fs';
import { renderMelody } from '../src/dsp/melody.ts';
import { NABOYA, SCALE, SCHOOL_SONG } from '../src/dsp/songs.ts';
import { encodeWav } from '../src/dsp/wav.ts';

mkdirSync('public/demos', { recursive: true });

const songs = [
  ['school.wav', SCHOOL_SONG],
  ['naboya.wav', NABOYA],
  ['scale.wav', SCALE],
] as const;

for (const [name, tones] of songs) {
  const pcm = renderMelody(tones, { tempo: 120, sampleRate: 44100, seed: 7 });
  writeFileSync(`public/demos/${name}`, encodeWav(pcm, 44100));
  console.log(`${name} ${(pcm.length / 44100).toFixed(2)}s`);
}
