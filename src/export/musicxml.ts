import { getKey, spellMidi } from '../dsp/theory';
import type { Clef, ScoreEvent } from '../dsp/types';
import { layoutMeasures } from '../score/layout';

export interface MusicXmlOptions {
  tempo: number;
  keyId: string;
  clef: Clef;
  title?: string;
}

export function encodeMusicXml(events: readonly ScoreEvent[], options: MusicXmlOptions): string {
  const key = getKey(options.keyId);
  const measures = layoutMeasures(events, key.fifths);
  const title = escapeXml(options.title ?? '휘파람 악보');
  const clef = options.clef === 'bass'
    ? '<sign>F</sign><line>4</line>'
    : '<sign>G</sign><line>2</line>';

  const body = measures.map((measure, index) => {
    const attributes = index === 0
      ? `<attributes><divisions>4</divisions><key><fifths>${key.fifths}</fifths><mode>${key.mode}</mode></key><time><beats>4</beats><beat-type>4</beat-type></time><clef>${clef}</clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${Math.round(options.tempo)}</per-minute></metronome></direction-type><sound tempo="${Math.round(options.tempo)}"/></direction>`
      : '';
    const notes = measure.map((glyph) => noteXml(glyph, key.fifths)).join('');
    return `<measure number="${index + 1}">${attributes}${notes}</measure>`;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>${title}</work-title></work>
  <identification>
    <creator type="composer">whistle-to-score</creator>
    <encoding><software>whistle-to-score</software><encoding-date>${new Date().toISOString().slice(0, 10)}</encoding-date></encoding>
  </identification>
  <part-list><score-part id="P1"><part-name>Whistle</part-name></score-part></part-list>
  <part id="P1">${body}</part>
</score-partwise>
`;
}

function noteXml(glyph: { midi: number; beats: number; tie: 'start' | 'stop' | 'both' | null }, fifths: number): string {
  const duration = Math.round(glyph.beats * 4);
  const { type, dots } = noteType(glyph.beats);
  const ties = glyph.tie === 'both'
    ? '<tie type="stop"/><tie type="start"/>'
    : glyph.tie
      ? `<tie type="${glyph.tie}"/>`
      : '';
  const tied = glyph.tie === 'both'
    ? '<tied type="stop"/><tied type="start"/>'
    : glyph.tie
      ? `<tied type="${glyph.tie}"/>`
      : '';
  const notations = tied ? `<notations>${tied}</notations>` : '';
  const dotXml = '<dot/>'.repeat(dots);
  if (glyph.midi <= 0) {
    return `<note><rest/><duration>${duration}</duration><type>${type}</type>${dotXml}</note>`;
  }
  const spelled = spellMidi(glyph.midi, fifths);
  const alter = spelled.accidental === '#' ? '<alter>1</alter>' : spelled.accidental === 'b' ? '<alter>-1</alter>' : '';
  return `<note><pitch><step>${spelled.step}</step>${alter}<octave>${spelled.octave}</octave></pitch><duration>${duration}</duration>${ties}<type>${type}</type>${dotXml}${notations}</note>`;
}

function noteType(beats: number): { type: string; dots: number } {
  const rounded = Math.round(beats * 4) / 4;
  const table: Record<string, { type: string; dots: number }> = {
    '4': { type: 'whole', dots: 0 },
    '3': { type: 'half', dots: 1 },
    '2': { type: 'half', dots: 0 },
    '1.5': { type: 'quarter', dots: 1 },
    '1': { type: 'quarter', dots: 0 },
    '0.75': { type: 'eighth', dots: 1 },
    '0.5': { type: 'eighth', dots: 0 },
    '0.25': { type: '16th', dots: 0 },
  };
  return table[String(rounded)] ?? { type: 'quarter', dots: 0 };
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
