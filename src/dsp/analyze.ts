import type { PitchFrame } from './types';
import { detectPitchYin, rmsOf } from './yin';

export interface AnalyzeOptions {
  windowSize?: number;
  hopSize?: number;
}

/** Run YIN across a mono buffer. Frames are timed at the window center. */
export function analyzePcm(
  samples: ArrayLike<number>,
  sampleRate: number,
  options: AnalyzeOptions = {},
): PitchFrame[] {
  const windowSize = options.windowSize ?? 2048;
  const hopSize = options.hopSize ?? 512;
  const frames: PitchFrame[] = [];
  if (samples.length < windowSize || sampleRate <= 0) return frames;

  for (let start = 0; start + windowSize <= samples.length; start += hopSize) {
    const window = sliceWindow(samples, start, start + windowSize);
    const center = start + Math.floor(windowSize / 2);
    const energy = sliceWindow(samples, Math.max(0, center - Math.floor(hopSize / 2)), center + Math.floor(hopSize / 2));
    const estimate = detectPitchYin(window, sampleRate);
    frames.push({
      time: center / sampleRate,
      frequency: estimate.frequency,
      probability: estimate.probability,
      rms: rmsOf(energy),
    });
  }
  return frames;
}

function sliceWindow(samples: ArrayLike<number>, start: number, end: number): ArrayLike<number> {
  const from = Math.max(0, start);
  const to = Math.min(samples.length, end);
  if (samples instanceof Float32Array) return samples.subarray(from, to);
  const window = new Float32Array(Math.max(0, to - from));
  for (let index = 0; index < window.length; index += 1) window[index] = samples[from + index] ?? 0;
  return window;
}

export { rmsOf };
