import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Clef, ScoreEvent } from '../dsp/types';
import { drawScore, type HitBox } from '../score/drawScore';

interface ScoreViewProps {
  events: readonly ScoreEvent[];
  tempo: number;
  keyId: string;
  clef: Clef;
  selectedId: string | null;
  playingId: string | null;
  onSelect: (id: string | null) => void;
}

export function ScoreView({ events, tempo, keyId, clef, selectedId, playingId, onSelect }: ScoreViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hits, setHits] = useState<HitBox[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(() => setWidth(host.clientWidth));
    observer.observe(host);
    setWidth(host.clientWidth);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || width < 40) return;
    if (events.length === 0) {
      host.replaceChildren();
      setHits([]);
      setError(null);
      return;
    }
    let cancelled = false;
    setError(null);
    drawScore(host, { events, tempo, keyId, clef, width, selectedId, playingId })
      .then((next) => {
        if (!cancelled) setHits(next);
      })
      .catch(() => {
        if (!cancelled) setError('악보를 그리지 못했어요. 음표를 조금 더 단순하게 고쳐 보세요.');
      });
    return () => {
      cancelled = true;
    };
  }, [events, tempo, keyId, clef, width, selectedId, playingId]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    const svg = hostRef.current?.querySelector('svg');
    if (!svg) {
      onSelect(null);
      return;
    }
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const local = point.matrixTransform(matrix.inverse());
    let best: HitBox | null = null;
    let bestArea = Infinity;
    for (const hit of hits) {
      const inside =
        local.x >= hit.x - 10 &&
        local.x <= hit.x + hit.w + 10 &&
        local.y >= hit.y - 14 &&
        local.y <= hit.y + hit.h + 14;
      if (!inside) continue;
      const area = hit.w * hit.h;
      if (area < bestArea) {
        best = hit;
        bestArea = area;
      }
    }
    onSelect(best?.id ?? null);
  }

  return (
    <div>
      <div
        ref={hostRef}
        id="score"
        className="min-h-36 overflow-x-auto"
        onPointerDown={onPointerDown}
      />
      {error ? <p className="px-4 pb-4 text-sm text-record">{error}</p> : null}
    </div>
  );
}
