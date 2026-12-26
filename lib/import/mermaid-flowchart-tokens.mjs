import { excerpt } from './mermaid-text.mjs';

const NODE_ID = /(?:[\p{L}\p{N}\p{M}_!#$%'*+.?\\/`]|-(?![>\-.])|=(?!=))+/uy;
const LABEL_DELIMITER = /[[\](){}"]/g;
const CLASS_SUFFIX = /:::[\w-]+/y;

// Longest opener first: "[" also starts "[[", "[(" and "[/".
const SHAPES = [
  { open: '(((', closers: [')))'], shape: 'circle' },
  { open: '((', closers: ['))'], shape: 'circle' },
  { open: '([', closers: ['])'], shape: 'stadium' },
  { open: '(-', closers: ['-)'], shape: 'ellipse' },
  { open: '(', closers: [')'], shape: 'round' },
  { open: '[[', closers: [']]'], shape: 'subroutine' },
  { open: '[(', closers: [')]'], shape: 'cylinder' },
  { open: '[/', closers: ['/]', '\\]'], shape: 'slanted' },
  { open: '[\\', closers: ['/]', '\\]'], shape: 'slanted' },
  { open: '[', closers: [']'], shape: 'rectangle' },
  { open: '{{', closers: ['}}'], shape: 'hexagon' },
  { open: '{', closers: ['}'], shape: 'diamond' },
  { open: '>', closers: [']'], shape: 'flag' }
];

const HEADS = new Set(['>', 'x', 'o']);
const STROKES = { '-': 'solid', '=': 'thick' };

function runLength(source, start) {
  let end = start;
  while (end < source.length && source[end] === source[start]) end++;
  return end - start;
}

function closerAt(source, textStart, delimiterIndex, closers) {
  return closers
    .map(closer => ({ closer, start: delimiterIndex - (/^[-/\\]/.test(closer) ? 1 : 0) }))
    .find(({ closer, start }) => start >= textStart && source.startsWith(closer, start));
}

function readQuotedText(source, start, closers) {
  const quoteEnd = source.indexOf('"', start + 1);
  if (quoteEnd < 0) return undefined;
  let end = quoteEnd + 1;
  while (/\s/.test(source[end] ?? '')) end++;
  const closer = closers.find(candidate => source.startsWith(candidate, end));
  return closer && { text: source.slice(start + 1, quoteEnd), end: end + closer.length };
}

function readShapeText(source, textStart, closers) {
  let start = textStart;
  while (/\s/.test(source[start] ?? '')) start++;
  if (source[start] === '"') return readQuotedText(source, start, closers);
  LABEL_DELIMITER.lastIndex = textStart;
  const delimiter = LABEL_DELIMITER.exec(source);
  const found = delimiter && closerAt(source, textStart, delimiter.index, closers);
  return found ? { text: source.slice(textStart, found.start), end: found.start + found.closer.length } : undefined;
}

export function readShape(scanner) {
  const { source, position } = scanner;
  const candidates = SHAPES.filter(({ open }) => source.startsWith(open, position));
  if (!candidates.length) return undefined;
  for (const { open, closers, shape } of candidates) {
    const label = readShapeText(source, position + open.length, closers);
    if (!label) continue;
    scanner.moveTo(label.end);
    return { shape, text: label.text };
  }
  return scanner.fail(`could not read the label ${excerpt(source.slice(position, position + 200))}; close it, and put "double quotes" around text that contains brackets or quotes.`);
}

export function readNode(scanner) {
  const id = scanner.match(NODE_ID)?.[0];
  if (id === undefined) return undefined;
  if (scanner.source[scanner.position] === '@') scanner.fail('the "@" syntax for shapes and edge ids is not supported.');
  const label = readShape(scanner);
  scanner.match(CLASS_SUFFIX);
  return { id, ...label };
}

/** Reads "--", "==" or "-." with its ends; `isOpen` means label text and a closing link must follow. */
function scanLink(source, start) {
  const startHead = '<xo'.includes(source[start] ?? ' ') ? source[start] : '';
  const bodyStart = start + startHead.length;
  const character = source[bodyStart];
  const length = runLength(source, bodyStart);
  if (character === '~' && length >= 3 && !startHead) return { stroke: 'invisible', startHead, endHead: '', end: bodyStart + length };
  if (character === '-' && length === 1 && source[bodyStart + 1] === '.') return scanDottedEnd(source, bodyStart + 1, startHead);
  if (!STROKES[character] || length < 2) return undefined;
  const headIndex = bodyStart + length;
  const endHead = HEADS.has(source[headIndex]) ? source[headIndex] : '';
  return { stroke: STROKES[character], startHead, endHead, end: headIndex + endHead.length, isOpen: !endHead && length === 2 };
}

function scanDottedEnd(source, dotsStart, startHead) {
  const dashIndex = dotsStart + runLength(source, dotsStart);
  if (source[dashIndex] !== '-') return { stroke: 'dotted', startHead, endHead: '', end: dashIndex, isOpen: true };
  const endHead = HEADS.has(source[dashIndex + 1]) ? source[dashIndex + 1] : '';
  return { stroke: 'dotted', startHead, endHead, end: dashIndex + 1 + endHead.length };
}

function closingLinkAt(source, index, stroke) {
  if (stroke === 'dotted') return source[index] === '.' ? scanDottedEnd(source, index, '') : undefined;
  return STROKES[source[index]] === stroke ? scanLink(source, index) : undefined;
}

export function skipQuotedText(source, start) {
  let index = start;
  while (source[index] === ' ') index++;
  const quoteEnd = source[index] === '"' ? source.indexOf('"', index + 1) : -1;
  return quoteEnd < 0 ? start : quoteEnd + 1;
}

function readLinkText(scanner, opening) {
  const { source } = scanner;
  let index = skipQuotedText(source, opening.end);
  while (index < source.length && source[index] !== '\n') {
    const closing = closingLinkAt(source, index, opening.stroke);
    if (closing && !closing.isOpen) {
      const textEnd = opening.stroke === 'dotted' && source[index - 1] === '-' ? index - 1 : index;
      scanner.moveTo(closing.end);
      return { ...closing, startHead: opening.startHead, text: source.slice(opening.end, Math.max(opening.end, textEnd)) };
    }
    index += closing || STROKES[source[index]] ? runLength(source, index) : 1;
  }
  return scanner.fail(`link ${excerpt(source.slice(scanner.position, index))} has no closing arrow.`);
}

function readPipeText(scanner) {
  const { source, position } = scanner;
  let index = skipQuotedText(source, position + 1);
  while (index < source.length && source[index] !== '|' && source[index] !== '\n') index++;
  if (source[index] !== '|') scanner.fail('link label is never closed; expected "|".');
  scanner.moveTo(index + 1);
  return source.slice(position + 1, index);
}

export const unquote = text => {
  const trimmed = text.trim();
  return trimmed.length > 1 && trimmed.startsWith('"') && trimmed.endsWith('"') ? trimmed.slice(1, -1) : trimmed;
};

export function readLink(scanner) {
  const opening = scanLink(scanner.source, scanner.position);
  if (!opening) return undefined;
  if (opening.isOpen) {
    const link = readLinkText(scanner, opening);
    return { ...link, text: unquote(link.text) };
  }
  scanner.moveTo(opening.end);
  scanner.skipSpaces();
  return { ...opening, text: scanner.source[scanner.position] === '|' ? unquote(readPipeText(scanner)) : '' };
}
