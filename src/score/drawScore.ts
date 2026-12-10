import bravuraUrl from '../fonts/bravura.woff2?url';
import academicoUrl from '../fonts/academico.woff2?url';
import type { Clef, ScoreEvent } from '../dsp/types';
import { getKey, spellMidi } from '../dsp/theory';
import { layoutMeasures, type Glyph } from './layout';

export interface ScoreDrawOptions {
  events: readonly ScoreEvent[];
  tempo: number;
  keyId: string;
  clef: Clef;
  width: number;
  selectedId: string | null;
  playingId: string | null;
}

export interface HitBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const ROW_HEIGHT = 158;

let fontsReady: Promise<void> | null = null;

async function ensureFonts(): Promise<typeof import('vexflow')> {
  const vex = await import('vexflow');
  if (!fontsReady) {
    fontsReady = Promise.all([
      vex.Font.load('Bravura', bravuraUrl),
      vex.Font.load('Academico', academicoUrl),
    ]).then(() => undefined);
  }
  await fontsReady;
  await document.fonts.ready;
  return vex;
}

export function scoreSize(events: readonly ScoreEvent[], keyId: string, width: number): { width: number; height: number; perRow: number } {
  const key = getKey(keyId);
  const measures = Math.max(1, layoutMeasures(events, key.fifths).length);
  const perRow = measuresPerRow(width);
  const rows = Math.ceil(measures / perRow);
  return { width: Math.max(280, Math.floor(width)), height: 20 + rows * ROW_HEIGHT, perRow };
}

export async function drawScore(container: HTMLDivElement, options: ScoreDrawOptions): Promise<HitBox[]> {
  const vex = await ensureFonts();
  const size = scoreSize(options.events, options.keyId, options.width);
  container.replaceChildren();
  const renderer = new vex.Renderer(container, vex.Renderer.Backends.SVG);
  renderer.resize(size.width, size.height);
  const context = renderer.getContext();
  const hits = paint(vex, context, options, size.width);
  const svg = container.querySelector('svg');
  svg?.setAttribute('role', 'img');
  svg?.setAttribute('aria-label', '채보된 악보');
  return hits;
}

export async function renderScorePng(options: ScoreDrawOptions): Promise<Blob> {
  const vex = await ensureFonts();
  const size = scoreSize(options.events, options.keyId, options.width);
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size.width * scale;
  canvas.height = size.height * scale;
  const renderer = new vex.Renderer(canvas, vex.Renderer.Backends.CANVAS);
  renderer.resize(size.width * scale, size.height * scale);
  const context = renderer.getContext();
  context.scale(scale, scale);
  context.setFillStyle('#fffdf8');
  context.fillRect(0, 0, size.width, size.height);
  paint(vex, context, options, size.width);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('png');
  return blob;
}

function paint(
  vex: typeof import('vexflow'),
  context: import('vexflow').RenderContext,
  options: ScoreDrawOptions,
  width: number,
): HitBox[] {
  const key = getKey(options.keyId);
  const measures = layoutMeasures(options.events, key.fifths);
  const perRow = measuresPerRow(width);
  const extra = 92;
  const regular = Math.max(120, (width - extra) / perRow);
  const hits: HitBox[] = [];
  let previous: { note: import('vexflow').StaveNote; glyph: Glyph } | null = null;
  context.setFillStyle('#17202a');
  context.setStrokeStyle('#17202a');

  measures.forEach((measure, measureIndex) => {
    const row = Math.floor(measureIndex / perRow);
    const column = measureIndex % perRow;
    const staveWidth = column === 0 ? regular + extra : regular;
    const x = column === 0 ? 0 : extra + column * regular;
    const y = 36 + row * ROW_HEIGHT;
    const stave = new vex.Stave(x, y, staveWidth);
    if (column === 0) stave.addClef(options.clef);
    if (measureIndex === 0) {
      stave.addKeySignature(key.vex);
      stave.addTimeSignature('4/4');
      stave.setTempo({ bpm: Math.round(options.tempo), duration: 'q' }, -8);
    } else if (column === 0) {
      stave.addKeySignature(key.vex);
    }
    if (column > 0) stave.setBegBarType(vex.BarlineType.NONE);
    if (measureIndex === measures.length - 1) stave.setEndBarType(vex.BarlineType.END);
    stave.setMeasure(measureIndex + 1);
    stave.setContext(context).draw();

    const accidentalState = signatureState(key.fifths);
    const notes = measure.map((glyph) => {
      const note = new vex.StaveNote({
        keys: [glyph.vexKey],
        duration: glyph.vexDuration,
        clef: options.clef,
      });
      const accidental = accidentalToDraw(glyph, key.fifths, accidentalState);
      if (accidental) note.addModifier(new vex.Accidental(accidental), 0);
      if (glyph.eventId === options.selectedId) {
        note.setStyle({ fillStyle: '#155bd6', strokeStyle: '#155bd6' });
      } else if (glyph.eventId === options.playingId) {
        note.setStyle({ fillStyle: '#0d8a5f', strokeStyle: '#0d8a5f' });
      }
      return note;
    });

    const voice = new vex.Voice({ numBeats: 4, beatValue: 4 }).setStrict(true);
    voice.addTickables(notes);
    let beams: import('vexflow').Beam[] = [];
    try {
      beams = vex.Beam.generateBeams(notes);
    } catch {
      beams = [];
    }
    const justify = Math.max(48, stave.getNoteEndX() - stave.getNoteStartX() - 18);
    new vex.Formatter().joinVoices([voice]).format([voice], justify);
    voice.draw(context, stave);
    for (const beam of beams) beam.setContext(context).draw();

    const first = measure[0];
    const firstNote = notes[0];
    if (previous && first && firstNote && previous.glyph.eventId === first.eventId && previous.glyph.midi > 0) {
      if (previous.glyph.tie === 'start' || previous.glyph.tie === 'both') {
        new vex.StaveTie({
          firstNote: previous.note,
          lastNote: firstNote,
          firstIndexes: [0],
          lastIndexes: [0],
        }).setContext(context).draw();
      }
    }
    for (let index = 0; index < notes.length - 1; index += 1) {
      const glyph = measure[index];
      const nextGlyph = measure[index + 1];
      const note = notes[index];
      const nextNote = notes[index + 1];
      if (!glyph || !nextGlyph || !note || !nextNote || glyph.eventId !== nextGlyph.eventId || glyph.midi <= 0) continue;
      if (glyph.tie !== 'start' && glyph.tie !== 'both') continue;
      new vex.StaveTie({
        firstNote: note,
        lastNote: nextNote,
        firstIndexes: [0],
        lastIndexes: [0],
      }).setContext(context).draw();
    }
    const lastNote = notes[notes.length - 1];
    const lastGlyph = measure[measure.length - 1];
    previous = lastNote && lastGlyph ? { note: lastNote, glyph: lastGlyph } : previous;

    notes.forEach((note, index) => {
      const glyph = measure[index];
      if (!glyph) return;
      const box = note.getBoundingBox();
      hits.push({
        id: glyph.eventId,
        x: box.getX(),
        y: box.getY(),
        w: Math.max(12, box.getW()),
        h: Math.max(18, box.getH()),
      });
    });
  });

  return hits;
}

function measuresPerRow(width: number): number {
  if (width < 560) return 1;
  if (width < 920) return 2;
  return 3;
}

function signatureState(fifths: number): Map<string, string> {
  const state = new Map<string, string>();
  const sharps = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const flats = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
  if (fifths > 0) {
    for (let index = 0; index < fifths && index < sharps.length; index += 1) {
      const step = sharps[index];
      if (step) state.set(step, '#');
    }
  } else if (fifths < 0) {
    for (let index = 0; index < -fifths && index < flats.length; index += 1) {
      const step = flats[index];
      if (step) state.set(step, 'b');
    }
  }
  return state;
}

function accidentalToDraw(glyph: Glyph, fifths: number, state: Map<string, string>): string | null {
  if (glyph.midi <= 0) return null;
  const spelled = spellMidi(glyph.midi, fifths);
  const wanted = spelled.accidental;
  const current = state.get(spelled.step) ?? '';
  state.set(spelled.step, wanted);
  if (glyph.tie === 'stop' || glyph.tie === 'both') return null;
  if (current === wanted) return null;
  if (wanted === '#') return '#';
  if (wanted === 'b') return 'b';
  return 'n';
}
