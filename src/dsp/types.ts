export interface PitchFrame {
  /** Seconds from the start of the recording, at the center of the analysis window. */
  time: number;
  /** Hertz. Zero when the frame is unvoiced. */
  frequency: number;
  /** 1 means a clear period. 0 means none was found. */
  probability: number;
  rms: number;
}

export interface ScoreEvent {
  id: string;
  /** 0 is a rest. */
  midi: number;
  /** Length in quarter notes. */
  beats: number;
  /** Fundamental frequency before it was snapped to a scale step. */
  heardHz: number | null;
  /** Pitch used when a rest is turned back into a note. */
  soundingMidi: number;
}

export interface TranscribeSettings {
  tempo: number;
  keyId: string;
  /** 8 quantizes to eighth notes. 16 quantizes to sixteenth notes. */
  grid: 8 | 16;
}

export type Clef = 'treble' | 'bass';

export interface Tone {
  midi: number;
  beats: number;
}
