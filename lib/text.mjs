const WIDE_CHARACTER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}]/u;
const ELLIPSIS = '…';
const BREAK_AFTER = /(?<=[-/_])/u;
const LONG_WORD = 4000;

export const CHAR_PX = Object.freeze({ card: 8.3, detail: 7.2, item: 8.9, chartLabel: 7.75, title: 19, subtitle: 8.3 });

const graphemeSegmenter = new Intl.Segmenter('und', { granularity: 'grapheme' });

const unitsOfGrapheme = grapheme => {
  if (/^\p{M}/u.test(grapheme)) return 0;
  return WIDE_CHARACTER.test(grapheme) ? 2 : 1;
};

export const measure = (text, pxPerChar) => {
  let units = 0;
  for (const { segment } of graphemeSegmenter.segment(String(text))) units += unitsOfGrapheme(segment);
  return units * pxPerChar;
};

function graphemeChunks(word, maxPx, pxPerChar, maxChunks) {
  const chunks = [];
  let chunk = '';
  for (const { segment } of graphemeSegmenter.segment(word)) {
    if (chunk && measure(chunk + segment, pxPerChar) > maxPx) {
      chunks.push(chunk);
      chunk = '';
      if (chunks.length >= maxChunks) return { chunks, cut: true };
    }
    chunk += segment;
  }
  if (chunk) chunks.push(chunk);
  return { chunks, cut: false };
}

function packParts(parts, maxPx, pxPerChar, maxChunks) {
  const chunks = [];
  let chunk = '';
  for (const part of parts) {
    if (part.length > LONG_WORD || measure(part, pxPerChar) > maxPx) {
      if (chunk) {
        chunks.push(chunk);
        chunk = '';
        if (chunks.length >= maxChunks) return { chunks, cut: true };
      }
      const broken = graphemeChunks(part, maxPx, pxPerChar, maxChunks - chunks.length);
      if (broken.cut) return { chunks: [...chunks, ...broken.chunks].slice(0, maxChunks), cut: true };
      const [remainder] = broken.chunks.slice(-1);
      chunks.push(...broken.chunks.slice(0, -1));
      chunk = remainder ?? '';
      continue;
    }
    if (chunk && measure(chunk + part, pxPerChar) > maxPx) {
      chunks.push(chunk);
      chunk = '';
      if (chunks.length >= maxChunks) return { chunks, cut: true };
    }
    chunk += part;
  }
  if (chunk) chunks.push(chunk);
  return { chunks, cut: false };
}

function hardBreak(word, maxPx, pxPerChar, maxChunks) {
  const parts = word.split(BREAK_AFTER);
  if (parts.length > 1) return packParts(parts, maxPx, pxPerChar, maxChunks);
  return graphemeChunks(word, maxPx, pxPerChar, maxChunks);
}

const overflows = (word, maxPx, pxPerChar) => word.length > LONG_WORD || measure(word, pxPerChar) > maxPx;

function packWords(source, maxPx, pxPerChar, maxLines) {
  const limit = maxLines + 1;
  const lines = [];
  let current = '';
  for (const word of source.split(/\s+/).filter(Boolean)) {
    if (overflows(word, maxPx, pxPerChar)) {
      if (current) {
        lines.push(current);
        current = '';
        if (lines.length >= limit) return lines.slice(0, limit);
      }
      const broken = hardBreak(word, maxPx, pxPerChar, limit - lines.length);
      if (broken.cut) return [...lines, ...broken.chunks].slice(0, limit);
      const [remainder] = broken.chunks.slice(-1);
      if (broken.chunks.length > 1) lines.push(...broken.chunks.slice(0, -1));
      current = remainder ?? '';
      if (lines.length >= limit) return lines.slice(0, limit);
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (current && measure(candidate, pxPerChar) > maxPx) {
      lines.push(current);
      if (lines.length >= limit) return lines.slice(0, limit);
      current = word;
    } else {
      current = candidate;
    }
  }
  return current ? [...lines, current] : lines;
}

function withEllipsis(line, maxPx, pxPerChar) {
  const characters = [...graphemeSegmenter.segment(line)].map(({ segment }) => segment);
  let kept = characters.length;
  while (kept > 1 && measure(characters.slice(0, kept).join('') + ELLIPSIS, pxPerChar) > maxPx) kept -= 1;
  return characters.slice(0, kept).join('').trimEnd() + ELLIPSIS;
}

export function wrapLines(text, maxPx, pxPerChar, maxLines = 3) {
  const source = String(text);
  const cannotOverflow = source.length * 2 * pxPerChar <= maxPx;
  if (cannotOverflow || (source.length <= LONG_WORD && measure(source, pxPerChar) <= maxPx)) {
    return { lines: [source], truncated: false };
  }
  if (!source.trim()) return { lines: [''], truncated: false };
  const lines = packWords(source, maxPx, pxPerChar, maxLines);
  if (!lines.length) return { lines: [''], truncated: false };
  if (lines.length <= maxLines) return { lines, truncated: false };
  return { lines: [...lines.slice(0, maxLines - 1), withEllipsis(lines[maxLines - 1], maxPx, pxPerChar)], truncated: true };
}
