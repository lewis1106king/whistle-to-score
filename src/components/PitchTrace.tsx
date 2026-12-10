import { useEffect, useRef, useState } from 'react';
import { hzToMidi } from '../dsp/theory';
import type { PitchFrame } from '../dsp/types';

interface PitchTraceProps {
  frames: readonly PitchFrame[];
  live: boolean;
}

export function PitchTrace({ frames, live }: PitchTraceProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(320);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const observer = new ResizeObserver(() => setWidth(parent.clientWidth));
    observer.observe(parent);
    setWidth(parent.clientWidth);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const height = 228;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintTrace(context, width, height, frames, live);
  }, [frames, live, width]);

  return (
    <canvas
      ref={canvasRef}
      className="block w-full"
      role="img"
      aria-label={live ? '녹음 중인 음높이' : '분석된 음높이'}
    />
  );
}

function paintTrace(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  frames: readonly PitchFrame[],
  live: boolean,
): void {
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#fffdf8';
  context.fillRect(0, 0, width, height);

  const gutter = 36;
  const padY = 16;
  const plotWidth = Math.max(10, width - gutter - 12);
  const plotHeight = height - padY * 2;
  const visible = visibleFrames(frames, live);
  const range = midiRange(visible);
  const start = visible[0]?.time ?? 0;
  const end = visible[visible.length - 1]?.time ?? start + 1;
  const span = Math.max(0.4, end - start);

  for (let midi = range.min; midi <= range.max; midi += 1) {
    const y = yOf(midi, range, padY, plotHeight);
    const isC = midi % 12 === 0;
    context.strokeStyle = isC ? '#d5dee8' : '#eef2f6';
    context.lineWidth = isC ? 1 : 1;
    context.beginPath();
    context.moveTo(gutter, y);
    context.lineTo(width - 8, y);
    context.stroke();
    if (isC) {
      context.fillStyle = '#8b98a8';
      context.font = '11px Pretendard, sans-serif';
      context.textBaseline = 'middle';
      context.fillText(`C${Math.floor(midi / 12) - 1}`, 6, y);
    }
  }

  context.strokeStyle = '#155bd6';
  context.lineWidth = 2;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.beginPath();
  let drawing = false;
  for (let index = 0; index < visible.length; index += 1) {
    const frame = visible[index];
    if (!frame || frame.frequency <= 0) {
      drawing = false;
      continue;
    }
    const x = gutter + ((frame.time - start) / span) * plotWidth;
    const y = yOf(hzToMidi(frame.frequency), range, padY, plotHeight);
    if (!drawing) {
      context.moveTo(x, y);
      drawing = true;
    } else {
      context.lineTo(x, y);
    }
  }
  context.stroke();
}

function visibleFrames(frames: readonly PitchFrame[], live: boolean): readonly PitchFrame[] {
  if (!live || frames.length === 0) return frames;
  const last = frames[frames.length - 1]?.time ?? 0;
  const from = last - 4;
  return frames.filter((frame) => frame.time >= from);
}

function midiRange(frames: readonly PitchFrame[]): { min: number; max: number } {
  const midis = frames.filter((frame) => frame.frequency > 0).map((frame) => hzToMidi(frame.frequency));
  if (midis.length === 0) return { min: 60, max: 79 };
  const min = Math.min(...midis);
  const max = Math.max(...midis);
  const pad = 3;
  const low = Math.max(36, Math.floor(min - pad));
  const high = Math.min(96, Math.ceil(max + pad));
  if (high - low < 12) {
    const extra = Math.ceil((12 - (high - low)) / 2);
    return { min: Math.max(36, low - extra), max: Math.min(96, high + extra) };
  }
  return { min: low, max: high };
}

function yOf(midi: number, range: { min: number; max: number }, padY: number, plotHeight: number): number {
  const span = Math.max(1, range.max - range.min);
  const ratio = (midi - range.min) / span;
  return padY + (1 - ratio) * plotHeight;
}
