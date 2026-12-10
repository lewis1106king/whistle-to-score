import type { Tone } from './types.ts';

/** 학교종, first phrase. Quarters, with the two held notes as halves. */
export const SCHOOL_SONG: readonly Tone[] = [
  { midi: 60, beats: 1 },
  { midi: 60, beats: 1 },
  { midi: 67, beats: 1 },
  { midi: 67, beats: 1 },
  { midi: 69, beats: 1 },
  { midi: 69, beats: 1 },
  { midi: 67, beats: 2 },
  { midi: 65, beats: 1 },
  { midi: 65, beats: 1 },
  { midi: 64, beats: 1 },
  { midi: 64, beats: 1 },
  { midi: 62, beats: 1 },
  { midi: 62, beats: 1 },
  { midi: 60, beats: 2 },
];

/** 나비야, a common 4/4 reading: three notes, then a held note. */
export const NABOYA: readonly Tone[] = [
  { midi: 64, beats: 1 },
  { midi: 62, beats: 1 },
  { midi: 60, beats: 1 },
  { midi: 62, beats: 1 },
  { midi: 64, beats: 1 },
  { midi: 64, beats: 1 },
  { midi: 64, beats: 2 },
  { midi: 62, beats: 1 },
  { midi: 62, beats: 1 },
  { midi: 62, beats: 2 },
  { midi: 64, beats: 1 },
  { midi: 67, beats: 1 },
  { midi: 67, beats: 2 },
];

/** C major up to C5, a quarter rest, then back down to C4. */
export const SCALE: readonly Tone[] = [
  { midi: 60, beats: 1 },
  { midi: 62, beats: 1 },
  { midi: 64, beats: 1 },
  { midi: 65, beats: 1 },
  { midi: 67, beats: 1 },
  { midi: 69, beats: 1 },
  { midi: 71, beats: 1 },
  { midi: 72, beats: 1 },
  { midi: 0, beats: 1 },
  { midi: 71, beats: 1 },
  { midi: 69, beats: 1 },
  { midi: 67, beats: 1 },
  { midi: 65, beats: 1 },
  { midi: 64, beats: 1 },
  { midi: 62, beats: 1 },
  { midi: 60, beats: 1 },
];
