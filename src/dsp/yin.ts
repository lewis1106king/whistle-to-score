/**
 * YIN fundamental-frequency estimator.
 *
 * de Cheveigné, A. & Kawahara, H. (2002). YIN, a fundamental frequency
 * estimator for speech and music. Journal of the Acoustical Society of America.
 *
 * Steps implemented here:
 * 1. Difference function
 * 2. Cumulative mean normalized difference (CMNDF)
 * 3. Absolute threshold, then the bottom of that dip
 * 4. Parabolic interpolation of the CMNDF
 */

export interface YinEstimate {
  frequency: number;
  probability: number;
  period: number;
}

export interface YinOptions {
  /** CMNDF dip must fall below this. The paper suggests 0.10–0.15. */
  threshold?: number;
  minFrequency?: number;
  maxFrequency?: number;
}

export function detectPitchYin(
  buffer: ArrayLike<number>,
  sampleRate: number,
  options: YinOptions = {},
): YinEstimate {
  const threshold = options.threshold ?? 0.15;
  const minFrequency = options.minFrequency ?? 65;
  const maxFrequency = options.maxFrequency ?? 2200;
  const silent: YinEstimate = { frequency: 0, probability: 0, period: 0 };

  const half = Math.floor(buffer.length / 2);
  if (half < 8 || sampleRate <= 0) return silent;

  const tauMin = Math.max(2, Math.floor(sampleRate / maxFrequency));
  const tauMax = Math.min(half - 2, Math.ceil(sampleRate / minFrequency));
  if (tauMax <= tauMin + 1) return silent;

  const diff = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau += 1) {
    let sum = 0;
    for (let index = 0; index < half; index += 1) {
      const delta = buffer[index] - buffer[index + tau];
      sum += delta * delta;
    }
    diff[tau] = sum;
  }

  const cmndf = new Float32Array(tauMax + 1);
  cmndf[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau += 1) {
    running += diff[tau];
    cmndf[tau] = running > 0 ? (diff[tau] * tau) / running : 1;
  }

  let tau = tauMin;
  let chosen = -1;
  while (tau <= tauMax) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= tauMax && cmndf[tau + 1] < cmndf[tau]) tau += 1;
      chosen = tau;
      break;
    }
    tau += 1;
  }
  if (chosen < 0) return silent;

  const probability = clamp01(1 - cmndf[chosen]);
  const period = parabolic(cmndf, chosen);
  if (!Number.isFinite(period) || period <= 1) return silent;
  const frequency = sampleRate / period;
  if (!Number.isFinite(frequency) || frequency < minFrequency * 0.5 || frequency > maxFrequency * 1.5) {
    return silent;
  }
  return { frequency, probability, period };
}

function parabolic(values: ArrayLike<number>, index: number): number {
  const left = index > 0 ? values[index - 1] : values[index];
  const center = values[index];
  const right = index + 1 < values.length ? values[index + 1] : values[index];
  const denominator = left - 2 * center + right;
  if (!Number.isFinite(denominator) || Math.abs(denominator) < 1e-12) return index;
  const shift = (left - right) / (2 * denominator);
  if (!Number.isFinite(shift)) return index;
  return index + Math.max(-0.5, Math.min(0.5, shift));
}

function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function rmsOf(buffer: ArrayLike<number>): number {
  let sum = 0;
  for (let index = 0; index < buffer.length; index += 1) {
    const sample = buffer[index] ?? 0;
    sum += sample * sample;
  }
  return Math.sqrt(sum / Math.max(1, buffer.length));
}
