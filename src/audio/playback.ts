import { midiToHz } from '../dsp/theory';
import type { ScoreEvent } from '../dsp/types';

export interface PlaybackHandlers {
  onEvent: (id: string | null) => void;
  onEnd: () => void;
}

/** Schedule the written notes on a sine oscillator. Returns a stop function. */
export function playScore(events: readonly ScoreEvent[], tempo: number, handlers: PlaybackHandlers): () => void {
  const context = new AudioContext();
  void context.resume();
  const master = context.createGain();
  master.gain.value = 0.9;
  master.connect(context.destination);

  const beat = 60 / Math.max(1, tempo);
  const origin = context.currentTime + 0.05;
  let when = origin;
  const spans: { id: string; from: number; to: number }[] = [];

  for (const event of events) {
    const seconds = Math.max(0, event.beats * beat);
    if (event.midi > 0 && seconds > 0) {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'sine';
      osc.frequency.value = midiToHz(event.midi);
      const noteStart = when;
      const noteEnd = when + Math.max(0.06, seconds - 0.02);
      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.exponentialRampToValueAtTime(0.22, noteStart + Math.min(0.03, seconds / 3));
      gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);
      osc.connect(gain);
      gain.connect(master);
      osc.start(noteStart);
      osc.stop(noteEnd + 0.02);
      spans.push({ id: event.id, from: noteStart, to: when + seconds });
    }
    when += seconds;
  }

  const endAt = spans.length > 0 ? spans[spans.length - 1].to : origin;
  let frame = 0;
  let closed = false;
  let lastId: string | null = null;

  const finish = () => {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(frame);
    handlers.onEvent(null);
    handlers.onEnd();
    void context.close();
  };

  const tick = () => {
    if (closed) return;
    const now = context.currentTime;
    const active = spans.find((span) => now >= span.from && now < span.to)?.id ?? null;
    if (active !== lastId) {
      lastId = active;
      handlers.onEvent(active);
    }
    if (now >= endAt) {
      finish();
      return;
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return finish;
}
