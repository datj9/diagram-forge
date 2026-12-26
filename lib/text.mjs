import { fontSpec, textWidth } from './font-metrics/metrics.mjs';

const WIDE_CHARACTER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}]/u;
const ELLIPSIS = '…';
const BREAK_AFTER = /(?<=[-/_])/u;
const LONG_WORD = 4000;

const WIDEST_GLYPH_EM = 3;

// A text metric is a font spec (real advance widths) or a plain number (estimated px per character).
export const CHAR_PX = Object.freeze({
  card: fontSpec({ size: 15, weight: 700 }),
  detail: fontSpec({ size: 13 }),
  item: fontSpec({ size: 16, weight: 700 }),
  chartLabel: fontSpec({ size: 14, weight: 700 }),
  title: fontSpec({ font: 'title', size: 34, weight: 700 }),
  subtitle: fontSpec({ size: 15 }),
  edgeLabel: fontSpec({ size: 12 }),
  groupHeading: fontSpec({ size: 12, weight: 700, letterSpacing: 1.4 })
});

const graphemeSegmenter = new Intl.Segmenter('und', { granularity: 'grapheme' });

const unitsOfGrapheme = grapheme => {
  if (/^\p{M}/u.test(grapheme)) return 0;
  return WIDE_CHARACTER.test(grapheme) ? 2 : 1;
};

export const measure = (text, metric) => {
  if (typeof metric !== 'number') return textWidth(String(text), metric);
  let units = 0;
  for (const { segment } of graphemeSegmenter.segment(String(text))) units += unitsOfGrapheme(segment);
  return units * metric;
};

function graphemeChunks(word, maxPx, metric, maxChunks) {
  const chunks = [];
  let chunk = '';
  for (const { segment } of graphemeSegmenter.segment(word)) {
    if (chunk && measure(chunk + segment, metric) > maxPx) {
      chunks.push(chunk);
      chunk = '';
      if (chunks.length >= maxChunks) return { chunks, cut: true };
    }
    chunk += segment;
  }
  if (chunk) chunks.push(chunk);
  return { chunks, cut: false };
}

function packParts(parts, maxPx, metric, maxChunks) {
  const chunks = [];
  let chunk = '';
  for (const part of parts) {
    if (part.length > LONG_WORD || measure(part, metric) > maxPx) {
      if (chunk) {
        chunks.push(chunk);
        chunk = '';
        if (chunks.length >= maxChunks) return { chunks, cut: true };
      }
      const broken = graphemeChunks(part, maxPx, metric, maxChunks - chunks.length);
      if (broken.cut) return { chunks: [...chunks, ...broken.chunks].slice(0, maxChunks), cut: true };
      const [remainder] = broken.chunks.slice(-1);
      chunks.push(...broken.chunks.slice(0, -1));
      chunk = remainder ?? '';
      continue;
    }
    if (chunk && measure(chunk + part, metric) > maxPx) {
      chunks.push(chunk);
      chunk = '';
      if (chunks.length >= maxChunks) return { chunks, cut: true };
    }
    chunk += part;
  }
  if (chunk) chunks.push(chunk);
  return { chunks, cut: false };
}

function hardBreak(word, maxPx, metric, maxChunks) {
  const parts = word.split(BREAK_AFTER);
  if (parts.length > 1) return packParts(parts, maxPx, metric, maxChunks);
  return graphemeChunks(word, maxPx, metric, maxChunks);
}

const overflows = (word, maxPx, metric) => word.length > LONG_WORD || measure(word, metric) > maxPx;

function packWords(source, maxPx, metric, maxLines) {
  const limit = maxLines + 1;
  const lines = [];
  let current = '';
  for (const word of source.split(/\s+/).filter(Boolean)) {
    if (overflows(word, maxPx, metric)) {
      if (current) {
        lines.push(current);
        current = '';
        if (lines.length >= limit) return lines.slice(0, limit);
      }
      const broken = hardBreak(word, maxPx, metric, limit - lines.length);
      if (broken.cut) return [...lines, ...broken.chunks].slice(0, limit);
      const [remainder] = broken.chunks.slice(-1);
      if (broken.chunks.length > 1) lines.push(...broken.chunks.slice(0, -1));
      current = remainder ?? '';
      if (lines.length >= limit) return lines.slice(0, limit);
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (current && measure(candidate, metric) > maxPx) {
      lines.push(current);
      if (lines.length >= limit) return lines.slice(0, limit);
      current = word;
    } else {
      current = candidate;
    }
  }
  return current ? [...lines, current] : lines;
}

function withEllipsis(line, maxPx, metric) {
  const characters = [...graphemeSegmenter.segment(line)].map(({ segment }) => segment);
  let kept = characters.length;
  while (kept > 1 && measure(characters.slice(0, kept).join('') + ELLIPSIS, metric) > maxPx) kept -= 1;
  return characters.slice(0, kept).join('').trimEnd() + ELLIPSIS;
}

export function wrapLines(text, maxPx, metric, maxLines = 3) {
  const source = String(text);
  const widestCharacter = typeof metric === 'number' ? 2 * metric : WIDEST_GLYPH_EM * metric.size + metric.letterSpacing;
  const cannotOverflow = source.length * widestCharacter <= maxPx;
  if (cannotOverflow || (source.length <= LONG_WORD && measure(source, metric) <= maxPx)) {
    return { lines: [source], truncated: false };
  }
  if (!source.trim()) return { lines: [''], truncated: false };
  const lines = packWords(source, maxPx, metric, maxLines);
  if (!lines.length) return { lines: [''], truncated: false };
  if (lines.length <= maxLines) return { lines, truncated: false };
  return { lines: [...lines.slice(0, maxLines - 1), withEllipsis(lines[maxLines - 1], maxPx, metric)], truncated: true };
}
