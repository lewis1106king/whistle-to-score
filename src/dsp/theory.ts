import type { Clef } from './types.ts';

export interface KeyInfo {
  id: string;
  label: string;
  fifths: number;
  mode: 'major' | 'minor';
  /** VexFlow and MusicXML key signature name. */
  vex: string;
  /** Pitch classes that belong to the scale. Empty means chromatic. */
  scale: readonly number[];
}

const MAJOR: readonly number[] = [0, 2, 4, 5, 7, 9, 11];
const NATURAL_MINOR: readonly number[] = [0, 2, 3, 5, 7, 8, 10];

function rotate(scale: readonly number[], tonic: number): number[] {
  return scale.map((step) => (step + tonic) % 12);
}

export const KEYS: readonly KeyInfo[] = [
  { id: 'C', label: '다장조', fifths: 0, mode: 'major', vex: 'C', scale: rotate(MAJOR, 0) },
  { id: 'G', label: '사장조', fifths: 1, mode: 'major', vex: 'G', scale: rotate(MAJOR, 7) },
  { id: 'D', label: '라장조', fifths: 2, mode: 'major', vex: 'D', scale: rotate(MAJOR, 2) },
  { id: 'F', label: '바장조', fifths: -1, mode: 'major', vex: 'F', scale: rotate(MAJOR, 5) },
  { id: 'Bb', label: '내림나장조', fifths: -2, mode: 'major', vex: 'Bb', scale: rotate(MAJOR, 10) },
  { id: 'Am', label: '가단조', fifths: 0, mode: 'minor', vex: 'Am', scale: rotate(NATURAL_MINOR, 9) },
  { id: 'Em', label: '마단조', fifths: 1, mode: 'minor', vex: 'Em', scale: rotate(NATURAL_MINOR, 4) },
  { id: 'Dm', label: '라단조', fifths: -1, mode: 'minor', vex: 'Dm', scale: rotate(NATURAL_MINOR, 2) },
  { id: 'chromatic', label: '반음계', fifths: 0, mode: 'major', vex: 'C', scale: [] },
];

const KEY_BY_ID = new Map(KEYS.map((key) => [key.id, key]));

export function getKey(id: string): KeyInfo {
  return KEY_BY_ID.get(id) ?? KEYS[0];
}

export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function hzToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

export function centsBetween(hz: number, referenceHz: number): number {
  return 1200 * Math.log2(hz / referenceHz);
}

export function clampMidi(midi: number): number {
  return Math.min(96, Math.max(36, Math.round(midi)));
}

/** Snap a fractional MIDI pitch to the key. Ties resolve downward. */
export function snapMidi(midiFloat: number, key: KeyInfo): number {
  if (key.scale.length === 0) return clampMidi(midiFloat);
  let best = clampMidi(midiFloat);
  let bestDistance = Infinity;
  const from = Math.floor(midiFloat) - 4;
  const to = Math.ceil(midiFloat) + 4;
  for (let midi = from; midi <= to; midi += 1) {
    const pitchClass = ((midi % 12) + 12) % 12;
    if (!key.scale.includes(pitchClass)) continue;
    const distance = Math.abs(midi - midiFloat);
    if (distance < bestDistance - 1e-6 || (Math.abs(distance - bestDistance) < 1e-6 && midi < best)) {
      best = midi;
      bestDistance = distance;
    }
  }
  return clampMidi(best);
}

interface Spelling {
  step: string;
  accidental: '' | '#' | 'b';
  octave: number;
  vexKey: string;
  letter: string;
  solfege: string;
  label: string;
}

const SHARP_SPELLING: readonly { step: string; accidental: '' | '#' | 'b' }[] = [
  { step: 'C', accidental: '' },
  { step: 'C', accidental: '#' },
  { step: 'D', accidental: '' },
  { step: 'D', accidental: '#' },
  { step: 'E', accidental: '' },
  { step: 'F', accidental: '' },
  { step: 'F', accidental: '#' },
  { step: 'G', accidental: '' },
  { step: 'G', accidental: '#' },
  { step: 'A', accidental: '' },
  { step: 'A', accidental: '#' },
  { step: 'B', accidental: '' },
];

const FLAT_SPELLING: readonly { step: string; accidental: '' | '#' | 'b' }[] = [
  { step: 'C', accidental: '' },
  { step: 'D', accidental: 'b' },
  { step: 'D', accidental: '' },
  { step: 'E', accidental: 'b' },
  { step: 'E', accidental: '' },
  { step: 'F', accidental: '' },
  { step: 'G', accidental: 'b' },
  { step: 'G', accidental: '' },
  { step: 'A', accidental: 'b' },
  { step: 'A', accidental: '' },
  { step: 'B', accidental: 'b' },
  { step: 'B', accidental: '' },
];

const SOLFEGE: Record<string, string> = {
  C: '도',
  D: '레',
  E: '미',
  F: '파',
  G: '솔',
  A: '라',
  B: '시',
};

export function spellMidi(midi: number, fifths: number): Spelling {
  const pitchClass = ((midi % 12) + 12) % 12;
  const table = fifths < 0 ? FLAT_SPELLING : SHARP_SPELLING;
  const spelled = table[pitchClass] ?? SHARP_SPELLING[0];
  const octave = Math.floor(midi / 12) - 1;
  const acc = spelled.accidental;
  const vexAcc = acc === '#' ? '#' : acc === 'b' ? 'b' : '';
  const prettyAcc = acc === '#' ? '♯' : acc === 'b' ? '♭' : '';
  const solfegeBase = SOLFEGE[spelled.step] ?? '도';
  const solfege = acc === '#' ? `올림${solfegeBase}` : acc === 'b' ? `내림${solfegeBase}` : solfegeBase;
  const letter = `${spelled.step}${prettyAcc}${octave}`;
  return {
    step: spelled.step,
    accidental: acc,
    octave,
    vexKey: `${spelled.step.toLowerCase()}${vexAcc}/${octave}`,
    letter,
    solfege,
    label: `${solfege} · ${letter}`,
  };
}

export function formatPitch(midi: number, fifths: number): string {
  if (midi <= 0) return '쉼표';
  return spellMidi(midi, fifths).label;
}

const BEAT_NAMES: Record<string, string> = {
  '4': '온음표',
  '3': '점2분음표',
  '2': '2분음표',
  '1.5': '점4분음표',
  '1': '4분음표',
  '0.75': '점8분음표',
  '0.5': '8분음표',
  '0.25': '16분음표',
};

export function formatBeats(beats: number): string {
  const rounded = Math.round(beats * 4) / 4;
  const key = String(rounded);
  return BEAT_NAMES[key] ?? `${rounded}박`;
}

export function clefLabel(clef: Clef): string {
  return clef === 'bass' ? '낮은음자리표' : '높은음자리표';
}

export function gridBeats(grid: 8 | 16): number {
  return grid === 16 ? 0.25 : 0.5;
}
