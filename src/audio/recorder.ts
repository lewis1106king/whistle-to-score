import { detectPitchYin, rmsOf } from '../dsp/yin';
import type { PitchFrame } from '../dsp/types';

export interface RecorderHandle {
  sampleRate: number;
  stop: () => Float32Array;
}

export interface RecorderSink {
  onFrame: (frame: PitchFrame) => void;
  onLevel: (rms: number) => void;
}

/** Capture the microphone with an AudioWorklet and estimate pitch on each hop. */
export async function openRecorder(sink: RecorderSink): Promise<RecorderHandle> {
  const stream = await openStream();
  const context = new AudioContext();
  await context.audioWorklet.addModule(`${import.meta.env.BASE_URL}pitch-worklet.js`);
  const source = context.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(context, 'pitch-capture');
  const mute = context.createGain();
  mute.gain.value = 0;
  source.connect(node);
  node.connect(mute);
  mute.connect(context.destination);

  const chunks: Float32Array[] = [];
  const ring = new Float32Array(2048);
  let filled = 0;
  let seen = 0;
  const sampleRate = context.sampleRate;

  node.port.onmessage = (event: MessageEvent<{ samples?: Float32Array }>) => {
    const hop = event.data.samples;
    if (!hop || hop.length === 0) return;
    chunks.push(hop);
    seen += hop.length;
    if (hop.length >= ring.length) {
      ring.set(hop.subarray(hop.length - ring.length));
      filled = ring.length;
    } else {
      ring.copyWithin(0, hop.length);
      ring.set(hop, ring.length - hop.length);
      filled = Math.min(ring.length, filled + hop.length);
    }
    sink.onLevel(rmsOf(hop));
    if (filled < ring.length) return;
    const estimate = detectPitchYin(ring, sampleRate);
    sink.onFrame({
      time: Math.max(0, seen / sampleRate - ring.length / (2 * sampleRate)),
      frequency: estimate.frequency,
      probability: estimate.probability,
      rms: rmsOf(hop),
    });
  };

  return {
    sampleRate,
    stop() {
      node.port.onmessage = null;
      source.disconnect();
      node.disconnect();
      mute.disconnect();
      for (const track of stream.getTracks()) track.stop();
      void context.close();
      const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
      const samples = new Float32Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        samples.set(chunk, offset);
        offset += chunk.length;
      }
      return samples;
    },
  };
}

async function openStream(): Promise<MediaStream> {
  const audio: MediaTrackConstraints = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: 1,
  };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio });
  } catch {
    return navigator.mediaDevices.getUserMedia({ audio: true });
  }
}

export function microphoneError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return '마이크 권한이 필요해요. 주소창에서 허용한 뒤 다시 눌러 주세요.';
  }
  if (name === 'NotFoundError') {
    return '연결된 마이크를 찾지 못했어요. 예시 곡으로 먼저 들어 보세요.';
  }
  return '마이크를 지금 쓸 수 없어요. 예시 곡으로 먼저 들어 보세요.';
}
