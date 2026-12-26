import { decodeAdvances } from './codec.mjs';
import { FACES } from './table.mjs';

// Themes render in Arial and Georgia; the table holds their metric-compatible twins Arimo and Gelasio.
const FACE_FOR = {
  body: { regular: 'sans', bold: 'sansBold' },
  title: { regular: 'serifBold', bold: 'serifBold' }
};
const UNKNOWN_EM = 0.65;
const CJK_EM = 1;
// Colour emoji fonts advance 1.17 to 1.28 em.
const EMOJI_EM = 1.25;

const PLAIN = /^[\x20-\x7e]*$/;
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60\uffe0-\uffe6]/u;
const EMOJI = /[\p{Emoji_Presentation}\p{Regional_Indicator}\ufe0f\u20e3]/u;
const PICTOGRAPH = /\p{Extended_Pictographic}/u;
const ZERO_WIDTH = /[\p{M}\p{Cf}]/u;

const graphemeSegmenter = new Intl.Segmenter('und', { granularity: 'grapheme' });
const decodedFaces = new Map();

function advancesOf(face) {
  if (!decodedFaces.has(face)) decodedFaces.set(face, decodeAdvances(FACES[face].advances));
  return decodedFaces.get(face);
}

export const fontSpec = ({ font = 'body', size, weight = 400, letterSpacing = 0 }) =>
  Object.freeze({ face: FACE_FOR[font][weight >= 600 ? 'bold' : 'regular'], size, letterSpacing });

function characterEm(character, face) {
  if (ZERO_WIDTH.test(character)) return 0;
  const codePoint = character.codePointAt(0);
  for (const candidate of [face, 'sansBold']) {
    const advance = advancesOf(candidate).get(codePoint);
    if (advance != null) return advance / FACES[candidate].unitsPerEm;
  }
  return PICTOGRAPH.test(character) ? EMOJI_EM : UNKNOWN_EM;
}

function graphemeEm(grapheme, face) {
  if (EMOJI.test(grapheme)) return EMOJI_EM;
  if (WIDE.test(grapheme)) return CJK_EM;
  return [...grapheme].reduce((sum, character) => sum + characterEm(character, face), 0);
}

function plainUnits(content, face) {
  const advances = advancesOf(face);
  let units = 0;
  for (let index = 0; index < content.length; index++) units += advances.get(content.charCodeAt(index));
  return units;
}

export function textWidth(content, { face, size, letterSpacing }) {
  if (PLAIN.test(content)) return (plainUnits(content, face) / FACES[face].unitsPerEm) * size + content.length * letterSpacing;
  let em = 0;
  let count = 0;
  for (const { segment } of graphemeSegmenter.segment(content.normalize('NFC'))) {
    em += graphemeEm(segment, face);
    count += 1;
  }
  return em * size + count * letterSpacing;
}
