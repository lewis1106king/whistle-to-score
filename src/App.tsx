import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { playScore } from './audio/playback';
import { microphoneError, openRecorder, type RecorderHandle } from './audio/recorder';
import { DEMOS, type DemoSong } from './demos';
import { analyzePcm } from './dsp/analyze';
import { transcribe } from './dsp/segment';
import {
  clefLabel,
  centsBetween,
  formatBeats,
  formatPitch,
  getKey,
  gridBeats,
  midiToHz,
  KEYS,
} from './dsp/theory';
import type { Clef, PitchFrame, ScoreEvent } from './dsp/types';
import { downloadBytes, downloadText } from './export/download';
import { encodeMidi } from './export/midi';
import { encodeMusicXml } from './export/musicxml';
import { PitchTrace } from './components/PitchTrace';
import { ScoreView } from './components/ScoreView';
import { canLengthen, canShorten, nudgeDuration, nudgePitch, toggleRest } from './score/edit';
import { renderScorePng } from './score/drawScore';

type Status = 'idle' | 'recording' | 'working' | 'ready';

export function App() {
  const [frames, setFrames] = useState<PitchFrame[]>([]);
  const [liveFrames, setLiveFrames] = useState<PitchFrame[]>([]);
  const [manualEvents, setManualEvents] = useState<ScoreEvent[]>([]);
  const [manual, setManual] = useState(false);
  const [tempo, setTempo] = useState(120);
  const [keyId, setKeyId] = useState('C');
  const [grid, setGrid] = useState<8 | 16>(8);
  const [clef, setClef] = useState<Clef>('treble');
  const [title, setTitle] = useState('내 휘파람');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [liveHz, setLiveHz] = useState(0);
  const [activeDemo, setActiveDemo] = useState<string | null>(null);
  const recorderRef = useRef<RecorderHandle | null>(null);
  const stopPlaybackRef = useRef<(() => void) | null>(null);
  const stopRecordingRef = useRef<() => void>(() => {});
  const keyboardRef = useRef<(event: KeyboardEvent) => void>(() => {});
  const liveBatch = useRef<PitchFrame[]>([]);
  const liveScheduled = useRef(false);
  const levelTime = useRef(0);

  const autoEvents = useMemo(
    () => (frames.length > 0 ? transcribeSafe(frames, tempo, keyId, grid) : []),
    [frames, tempo, keyId, grid],
  );
  const score = manual ? manualEvents : autoEvents;
  const key = getKey(keyId);
  const gridSize = gridBeats(grid);
  const selected = score.find((event) => event.id === selectedId) ?? null;
  const hasSound = score.some((event) => event.midi > 0);
  const traceFrames = status === 'recording' ? liveFrames : frames;

  useEffect(() => {
    if (status !== 'recording') return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      const seconds = (performance.now() - started) / 1000;
      setElapsed(seconds);
      if (seconds >= 30) stopRecordingRef.current();
    }, 200);
    return () => window.clearInterval(timer);
  }, [status]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      keyboardRef.current(event);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  keyboardRef.current = (event: KeyboardEvent) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('input, select, textarea')) return;
    if (event.key === 'Escape') {
      setSelectedId(null);
      return;
    }
    if (event.key === ' ' && !(target instanceof HTMLElement && target.closest('button, a'))) {
      event.preventDefault();
      togglePlay();
      return;
    }
    if (!selectedId) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      revise((current) => nudgePitch(current, selectedId, 1));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      revise((current) => nudgePitch(current, selectedId, -1));
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const index = score.findIndex((item) => item.id === selectedId);
      const next = score[index + (event.key === 'ArrowRight' ? 1 : -1)];
      if (next) setSelectedId(next.id);
    }
  };

  function revise(update: (current: ScoreEvent[]) => ScoreEvent[]) {
    stopPlayback();
    setManualEvents(update(score));
    setManual(true);
  }

  function stopPlayback() {
    stopPlaybackRef.current?.();
    stopPlaybackRef.current = null;
    setPlaying(false);
    setPlayingId(null);
  }

  function togglePlay() {
    if (playing) {
      stopPlayback();
      return;
    }
    if (!hasSound) return;
    setPlaying(true);
    stopPlaybackRef.current = playScore(score, tempo, {
      onEvent: setPlayingId,
      onEnd: () => {
        stopPlaybackRef.current = null;
        setPlaying(false);
        setPlayingId(null);
      },
    });
  }

  async function startRecording() {
    setMessage(null);
    stopPlayback();
    try {
      const handle = await openRecorder({
        onFrame: (frame) => {
          liveBatch.current.push(frame);
          if (liveScheduled.current) return;
          liveScheduled.current = true;
          requestAnimationFrame(() => {
            liveScheduled.current = false;
            const batch = liveBatch.current;
            liveBatch.current = [];
            if (batch.length === 0) return;
            const last = batch[batch.length - 1];
            if (last) setLiveHz(last.frequency);
            setLiveFrames((previous) => {
              const next = previous.concat(batch);
              const cutoff = (next[next.length - 1]?.time ?? 0) - 8;
              return next.filter((item) => item.time >= cutoff);
            });
          });
        },
        onLevel: (rms) => {
          const now = performance.now();
          if (now - levelTime.current < 80) return;
          levelTime.current = now;
          setLevel(rms);
        },
      });
      recorderRef.current = handle;
      setLiveFrames([]);
      setLiveHz(0);
      setElapsed(0);
      setActiveDemo(null);
      setStatus('recording');
    } catch (error) {
      setMessage(microphoneError(error));
    }
  }

  async function stopRecording() {
    const handle = recorderRef.current;
    if (!handle) return;
    recorderRef.current = null;
    const samples = handle.stop();
    const sampleRate = handle.sampleRate;
    setLevel(0);
    setStatus('working');
    await waitFrame();
    const next = analyzePcm(samples, sampleRate);
    setManual(false);
    setSelectedId(null);
    setTitle('내 휘파람');
    setFrames(next);
    setStatus('ready');
    if (next.every((frame) => frame.frequency <= 0)) {
      setMessage('또렷한 음이 들리지 않았어요. 조금 더 크게, 한 음씩 천천히 불어 보세요.');
    }
  }
  stopRecordingRef.current = () => {
    void stopRecording();
  };

  async function loadDemo(demo: DemoSong) {
    if (status === 'recording') return;
    setMessage(null);
    stopPlayback();
    setStatus('working');
    setActiveDemo(demo.id);
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}demos/${demo.file}`);
      if (!response.ok) throw new Error('fetch');
      const bytes = await response.arrayBuffer();
      const context = new AudioContext();
      const decoded = await context.decodeAudioData(bytes.slice(0));
      const mixed = mixBuffer(decoded);
      const sampleRate = decoded.sampleRate;
      await context.close();
      const next = analyzePcm(mixed, sampleRate);
      setTempo(demo.tempo);
      setKeyId(demo.keyId);
      setClef('treble');
      setTitle(demo.title);
      setManual(false);
      setSelectedId(null);
      setFrames(next);
      setStatus('ready');
    } catch {
      setStatus(frames.length > 0 ? 'ready' : 'idle');
      setMessage('예시 곡을 불러오지 못했어요.');
    }
  }

  function exportMidi() {
    downloadBytes(
      encodeMidi(score, { tempo, keyId, title }),
      `${title}.mid`,
      'audio/midi',
    );
  }

  function exportXml() {
    downloadText(
      encodeMusicXml(score, { tempo, keyId, clef, title }),
      `${title}.musicxml`,
      'application/vnd.recordare.musicxml+xml',
    );
  }

  async function exportPng() {
    const width = Math.max(720, Math.min(1100, window.innerWidth - 32));
    const blob = await renderScorePng({
      events: score,
      tempo,
      keyId,
      clef,
      width,
      selectedId: null,
      playingId: null,
    });
    downloadBytes(new Uint8Array(await blob.arrayBuffer()), `${title}.png`, 'image/png');
  }

  const settingsChanged = manual;
  const lowMelody = medianMidi(score) > 0 && medianMidi(score) < 55;

  return (
    <div className="min-h-dvh">
      <a href="#studio" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">
        녹음으로 건너뛰기
      </a>
      <header className="sticky top-0 z-20 border-b border-line/80 bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-3">
            <Logo />
            <div className="min-w-0">
              <h1 className="truncate text-[17px] font-semibold tracking-tight">휘파람 악보</h1>
              <p className="truncate text-xs text-muted">소리는 이 브라우저 안에만 남아요</p>
            </div>
          </div>
          <a href="#how" className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-accent move hover:bg-accent-soft">
            사용 방법
          </a>
        </div>
      </header>

      <main id="studio" className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
        <section className="grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="rounded-2xl border border-line bg-white p-4 shadow-[0_1px_2px_rgba(23,32,42,0.04),0_10px_28px_rgba(23,32,42,0.05)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">녹음</h2>
                <p className="mt-1 text-sm text-muted">
                  {status === 'recording' ? `녹음 중 ${formatTime(elapsed)}` : '휘파람이나 콧노래를 한 음씩'}
                </p>
              </div>
              <button
                type="button"
                className={`grid h-16 w-16 place-items-center rounded-full text-white move ${
                  status === 'recording' ? 'bg-record rec-pulse' : 'bg-record hover:brightness-105'
                }`}
                aria-pressed={status === 'recording'}
                onClick={() => {
                  if (status === 'recording') void stopRecording();
                  else if (status !== 'working') void startRecording();
                }}
                disabled={status === 'working'}
              >
                <span className="sr-only">{status === 'recording' ? '녹음 멈추기' : '녹음 시작'}</span>
                {status === 'recording' ? <StopIcon /> : <DotIcon />}
              </button>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-canvas" aria-hidden="true">
              <div
                className="h-full rounded-full bg-accent move"
                style={{ width: `${Math.min(100, Math.round((level / 0.22) * 100))}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-muted" aria-live="polite">
              {status === 'working'
                ? '음을 찾고 있어요…'
                : status === 'recording'
                  ? '최대 30초까지 녹음할 수 있어요.'
                  : '마이크가 없어도 아래 예시로 볼 수 있어요.'}
            </p>
            {message ? <p className="mt-3 text-sm leading-6 text-ink">{message}</p> : null}
            <ul className="mt-4 grid gap-2">
              {DEMOS.map((demo) => (
                <li key={demo.id}>
                  <button
                    type="button"
                    className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-3 text-left move ${
                      activeDemo === demo.id
                        ? 'border-accent bg-accent-soft'
                        : 'border-line bg-white hover:border-accent/40'
                    }`}
                    onClick={() => void loadDemo(demo)}
                    disabled={status === 'recording' || status === 'working'}
                  >
                    <span>
                      <span className="block text-sm font-medium">{demo.title}</span>
                      <span className="block text-xs text-muted">{demo.blurb}</span>
                    </span>
                    <span className="text-xs font-medium text-accent">듣기</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(23,32,42,0.04),0_10px_28px_rgba(23,32,42,0.05)]">
            <div className="flex flex-wrap items-end justify-between gap-3 px-4 pt-4">
              <div>
                <h2 className="text-sm font-semibold">음높이</h2>
                <p className="mt-1 text-sm text-muted">{status === 'recording' ? '지금 부는 소리' : '들은 소리의 흐름'}</p>
              </div>
              {status === 'recording' ? (
                <Tuner hz={liveHz} fifths={key.fifths} active={liveHz > 0} />
              ) : (
                <p className="text-sm text-muted">
                  {hasSound ? `${score.filter((event) => event.midi > 0).length}개의 음` : '음이 아직 없어요'}
                </p>
              )}
            </div>
            <div className="mt-3 border-t border-line">
              <PitchTrace frames={traceFrames} live={status === 'recording'} />
            </div>
          </div>
        </section>

        <section className="mt-4 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(23,32,42,0.04),0_10px_28px_rgba(23,32,42,0.05)]">
          <div className="flex flex-wrap items-end gap-2 border-b border-line px-3 py-3 sm:px-4">
            <label className="grid min-h-11 min-w-36 content-center gap-1">
              <span className="text-[11px] font-medium text-muted">빠르기</span>
              <span className="flex items-center gap-2">
                <input
                  className="h-11 w-16 rounded-xl border border-line bg-white px-2 text-center tabular-nums"
                  type="number"
                  min={40}
                  max={208}
                  value={tempo}
                  aria-label="빠르기"
                  onChange={(event) => setTempo(clampTempo(Number(event.target.value)))}
                />
                <input
                  className="h-11 w-28 accent-accent"
                  type="range"
                  min={40}
                  max={208}
                  value={tempo}
                  aria-label="빠르기 조절"
                  onChange={(event) => setTempo(clampTempo(Number(event.target.value)))}
                />
              </span>
            </label>
            <Field label="조">
              <select aria-label="조" value={keyId} onChange={(event) => setKeyId(event.target.value)} className={selectClass}>
                {KEYS.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </Field>
            <Field label="음표 격자">
              <select
                aria-label="음표 격자"
                value={String(grid)}
                onChange={(event) => setGrid(event.target.value === '16' ? 16 : 8)}
                className={selectClass}
              >
                <option value="8">8분음표</option>
                <option value="16">16분음표</option>
              </select>
            </Field>
            <Field label="음자리표">
              <select
                aria-label="음자리표"
                value={clef}
                onChange={(event) => setClef(event.target.value === 'bass' ? 'bass' : 'treble')}
                className={selectClass}
              >
                <option value="treble">높은음자리표</option>
                <option value="bass">낮은음자리표</option>
              </select>
            </Field>
            <div className="ml-auto flex flex-wrap gap-2">
              <button type="button" className={primaryButton} onClick={togglePlay} disabled={!hasSound}>
                {playing ? '정지' : '재생'}
              </button>
              <button type="button" className={quietButton} onClick={exportMidi} disabled={!hasSound}>MIDI로 저장</button>
              <button type="button" className={quietButton} onClick={exportXml} disabled={!hasSound}>MusicXML로 저장</button>
              <button type="button" className={quietButton} onClick={() => void exportPng()} disabled={!hasSound}>그림으로 저장</button>
            </div>
          </div>

          {settingsChanged ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-accent-soft px-4 py-2 text-sm">
              <p>직접 고친 음이 유지돼요. 들은 소리로 다시 맞출 수 있어요.</p>
              <button
                type="button"
                className={quietButton}
                onClick={() => {
                  stopPlayback();
                  setManual(false);
                  setSelectedId(null);
                }}
              >
                다시 채보
              </button>
            </div>
          ) : null}

          <div className="bg-paper">
            <div className="flex items-baseline justify-between gap-3 px-4 pt-4">
              <h2 className="text-base font-semibold">{hasSound ? title : '악보'}</h2>
              <p className="text-xs text-muted">{clefLabel(clef)} · 4/4</p>
            </div>
            {hasSound ? (
              <ScoreView
                events={score}
                tempo={tempo}
                keyId={keyId}
                clef={clef}
                selectedId={selectedId}
                playingId={playingId}
                onSelect={setSelectedId}
              />
            ) : (
              <p className="px-4 py-16 text-center text-sm leading-6 text-muted">
                {status === 'ready'
                  ? '또렷한 음이 들리지 않았어요. 조금 더 크게, 한 음씩 천천히 불어 보세요.'
                  : '녹음하거나 예시 곡을 고르면 오선지가 여기에 채워져요.'}
              </p>
            )}
          </div>

          {hasSound ? (
            <div className="border-t border-line px-3 py-3 sm:px-4">
              {selected ? (
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <p className="min-w-40 text-sm">
                    <span className="font-semibold">{formatPitch(selected.midi, key.fifths)}</span>
                    <span className="text-muted"> · {formatBeats(selected.beats)}</span>
                    {selected.heardHz ? (
                      <span className="mt-0.5 block text-xs text-muted">
                        처음 들은 소리 {Math.round(selected.heardHz)}Hz
                        {' · '}
                        {formatCents(Math.round(centsBetween(selected.heardHz, midiToHz(selected.midi || selected.soundingMidi))))}
                      </span>
                    ) : null}
                  </p>
                  <IconButton label="반음 내리기" disabled={selected.midi <= 0} onClick={() => revise((current) => nudgePitch(current, selected.id, -1))}>−</IconButton>
                  <IconButton label="반음 올리기" disabled={selected.midi <= 0} onClick={() => revise((current) => nudgePitch(current, selected.id, 1))}>+</IconButton>
                  <button type="button" className={quietButton} disabled={!canShorten(score, selected.id, gridSize)} onClick={() => revise((current) => nudgeDuration(current, selected.id, -1, gridSize))}>짧게</button>
                  <button type="button" className={quietButton} disabled={!canLengthen(score, selected.id, gridSize)} onClick={() => revise((current) => nudgeDuration(current, selected.id, 1, gridSize))}>길게</button>
                  <button type="button" className={quietButton} onClick={() => revise((current) => toggleRest(current, selected.id))}>
                    {selected.midi === 0 ? '소리 내기' : '쉼표로 바꾸기'}
                  </button>
                </div>
              ) : (
                <p className="mb-3 text-sm text-muted">악보의 음을 누르거나, 아래 음표에서 고르세요. 방향키로도 바꿀 수 있어요.</p>
              )}
              <div className="flex gap-2 overflow-x-auto pb-1">
                {score.map((event, index) => {
                  const name = event.midi > 0 ? formatPitch(event.midi, key.fifths) : '쉼표';
                  const pressed = event.id === selectedId;
                  return (
                    <button
                      key={event.id}
                      type="button"
                      aria-pressed={pressed}
                      className={`min-h-11 shrink-0 rounded-xl border px-3 text-left move ${
                        pressed ? 'border-accent bg-accent-soft' : 'border-line bg-white hover:border-accent/40'
                      }`}
                      onClick={() => setSelectedId(event.id)}
                    >
                      <span className="block text-xs text-muted">{index + 1}</span>
                      <span className="block text-sm font-medium">{name}</span>
                      <span className="block text-[11px] text-muted">{formatBeats(event.beats)}</span>
                    </button>
                  );
                })}
              </div>
              {lowMelody ? <p className="mt-3 text-xs text-muted">음이 낮으면 낮은음자리표가 읽기 편해요.</p> : null}
            </div>
          ) : null}
        </section>

        <section id="how" className="mt-8 grid gap-3 sm:grid-cols-3">
          {STEPS.map((step) => (
            <article key={step.title} className="rounded-2xl border border-line bg-white px-4 py-4">
              <p className="text-xs font-medium text-accent">{step.kicker}</p>
              <h2 className="mt-1 text-sm font-semibold">{step.title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted">{step.body}</p>
            </article>
          ))}
        </section>
      </main>
      <footer className="mx-auto max-w-6xl px-4 pb-10 text-xs leading-5 text-muted">
        분석은 이 기기에서만 돌아가요. 녹음은 서버로 보내지 않아요.
      </footer>
    </div>
  );
}

const selectClass = 'h-11 min-w-28 rounded-xl border border-line bg-white px-3';
const quietButton = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-white px-3 text-sm font-medium move hover:border-accent/40 disabled:opacity-40';
const primaryButton = 'inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-4 text-sm font-medium text-white move hover:brightness-105 disabled:opacity-40';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-h-11 content-center gap-1">
      <span className="text-[11px] font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-label={label} className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-white text-lg move hover:border-accent/40 disabled:opacity-40" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

function Tuner({ hz, fifths, active }: { hz: number; fifths: number; active: boolean }) {
  if (!active || hz <= 0) {
    return <p className="text-sm text-muted">음이 아직 없어요</p>;
  }
  const midiFloat = 69 + 12 * Math.log2(hz / 440);
  const nearest = Math.round(midiFloat);
  const cents = Math.round((midiFloat - nearest) * 100);
  const angle = Math.max(-50, Math.min(50, cents)) * 0.7;
  return (
    <div className="flex items-center gap-3">
      <div>
        <p className="text-right text-lg font-semibold leading-none tabular-nums">{formatPitch(nearest, fifths)}</p>
        <p className="mt-1 text-right text-xs text-muted tabular-nums">{formatCents(cents)} · {Math.round(hz)}Hz</p>
      </div>
      <div className="relative h-11 w-16" aria-hidden="true">
        <div className="absolute inset-x-1 bottom-2 h-6 rounded-t-full border border-b-0 border-line" />
        <div
          className="absolute bottom-2 left-1/2 h-6 w-0.5 origin-bottom rounded-full bg-accent move"
          style={{ transform: `translateX(-50%) rotate(${angle}deg)` }}
        />
        <div className="absolute bottom-1.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-ink" />
      </div>
    </div>
  );
}

function Logo() {
  return (
    <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true" className="shrink-0">
      <rect width="36" height="36" rx="10" fill="#155bd6" />
      <ellipse cx="14.2" cy="23.2" rx="4.3" ry="3.15" fill="#fff" transform="rotate(-24 14.2 23.2)" />
      <path d="M17.6 22.2V10.8" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M17.6 10.8c2.8 2.2 5.6 2.5 7.2 1" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function DotIcon() {
  return <span className="block h-5 w-5 rounded-full bg-white" />;
}

function StopIcon() {
  return <span className="block h-4 w-4 rounded-[3px] bg-white" />;
}

const STEPS = [
  { kicker: '01', title: '소리를 받아요', body: '마이크나 예시 곡을 짧은 조각으로 나누고, 각 조각의 음높이를 찾아요.' },
  { kicker: '02', title: '음표로 묶어요', body: '흔들린 음은 다듬고, 고른 조와 빠르기에 맞춰 음표와 쉼표로 만들어요.' },
  { kicker: '03', title: '고치고 저장해요', body: '음을 눌러 고친 뒤 MIDI, MusicXML, 그림으로 가져갈 수 있어요.' },
];

function formatTime(seconds: number): string {
  const whole = Math.min(30, Math.floor(seconds));
  return `0:${String(whole).padStart(2, '0')}`;
}

function formatCents(cents: number): string {
  if (Math.abs(cents) < 4) return '정확해요';
  return cents > 0 ? `+${cents}센트` : `${cents}센트`;
}

function clampTempo(value: number): number {
  if (!Number.isFinite(value)) return 120;
  return Math.min(208, Math.max(40, Math.round(value)));
}

function medianMidi(events: readonly ScoreEvent[]): number {
  const notes = events.filter((event) => event.midi > 0).map((event) => event.midi).sort((a, b) => a - b);
  if (notes.length === 0) return 0;
  return notes[Math.floor(notes.length / 2)] ?? 0;
}

function transcribeSafe(frames: readonly PitchFrame[], tempo: number, keyId: string, grid: 8 | 16): ScoreEvent[] {
  return transcribe(frames, { tempo, keyId, grid });
}

function waitFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 30));
}

function mixBuffer(buffer: AudioBuffer): Float32Array {
  const mixed = new Float32Array(buffer.length);
  const channels = buffer.numberOfChannels;
  for (let channel = 0; channel < channels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < buffer.length; index += 1) mixed[index] += (data[index] ?? 0) / channels;
  }
  return mixed;
}
