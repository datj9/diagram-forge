import { fittedText, rect, withTitle } from '../scene.mjs';
import { CHAR_PX, measure, wrapLines } from '../text.mjs';
import { CANVAS_WIDTH, MIN_HEIGHT } from './constants.mjs';
import { fontSpec } from '../font-metrics/metrics.mjs';

const PAGE_MARGIN = 32;
const PAGE_PADDING = 38;

export const CONTENT_LEFT = PAGE_MARGIN + PAGE_PADDING;
export const CONTENT_WIDTH = CANVAS_WIDTH - 2 * CONTENT_LEFT;

export const TEXT = Object.freeze({
  card: { size: 15, fill: 'ink', weight: 700, pxPerChar: CHAR_PX.card, lineHeight: 18 },
  item: { size: 16, fill: 'ink', weight: 700, pxPerChar: CHAR_PX.item, lineHeight: 20 },
  detail: { size: 13, fill: 'muted', pxPerChar: CHAR_PX.detail, lineHeight: 17 },
  edge: { size: 12, fill: 'muted', pxPerChar: CHAR_PX.edgeLabel, lineHeight: 15 },
  caption: { size: 11, weight: 700, letterSpacing: 1, pxPerChar: fontSpec({ size: 11, weight: 700, letterSpacing: 1 }), lineHeight: 14 }
});

export function wrapBlock(content, room, style, maxLines = 3) {
  const full = String(content ?? '');
  const { lines, truncated } = wrapLines(full, room, style.pxPerChar, maxLines);
  const isEmpty = lines.every(entry => !entry.trim());
  return {
    full, lines, truncated, room, style, isEmpty,
    width: isEmpty ? 0 : Math.max(...lines.map(entry => measure(entry, style.pxPerChar))),
    height: isEmpty ? 0 : lines.length * style.lineHeight
  };
}

export const captionBlock = (content, room, maxLines = 1) => wrapBlock(String(content).toUpperCase(), room, TEXT.caption, maxLines);

/** `y` is the baseline of the first line. */
export function blockText(block, { x, y, ...overrides }) {
  if (block.isEmpty) return [];
  const { size, fill, weight, letterSpacing, lineHeight, pxPerChar } = block.style;
  const element = fittedText({ lines: block.lines, room: block.room, pxPerChar, x: round(x), y: round(y), lineHeight, size, fill, weight, letterSpacing, ...overrides });
  return [withTitle(block.full, block.truncated, element)];
}

export const centredBaseline = (block, centerY) => centerY + block.style.size * 0.35 - (block.lines.length - 1) * block.style.lineHeight / 2;

export const centredText = (block, x, centerY, overrides) => blockText(block, { x, y: centredBaseline(block, centerY), anchor: 'middle', ...overrides });

export const round = value => Math.round(value * 10) / 10;

export const cardRect = ({ x, y, width, height, color, ...overrides }) => rect({ x: round(x), y: round(y), width: round(width), height: round(height), radius: 'card', fill: 'panel', stroke: color, strokeWidth: 'card', ...overrides });

export const pageOf = ({ elements, right = 0, bottom }) => ({
  width: Math.max(CANVAS_WIDTH, Math.ceil(right + CONTENT_LEFT)),
  height: Math.max(MIN_HEIGHT, Math.ceil(bottom + 55)),
  elements
});

export const sum = values => values.reduce((total, value) => total + value, 0);
export const largest = (values, floor = 0) => values.reduce((most, value) => Math.max(most, value), floor);

const STACK_PADDING_X = 32;
const STACK_PADDING_Y = 30;
const STACK_GAP = 3;

/** A card with a bold label and an optional muted line under it, both centred. */
export function sizeCaptionedCard(label, note, room) {
  const title = wrapBlock(label, room, TEXT.card);
  const subtitle = wrapBlock(note ?? '', room, TEXT.detail, 2);
  return {
    title, subtitle,
    width: Math.max(title.width, subtitle.width) + STACK_PADDING_X,
    height: title.height + (subtitle.isEmpty ? 0 : subtitle.height + STACK_GAP) + STACK_PADDING_Y
  };
}

export function drawCaptionedCard({ title, subtitle }, { x, y, width, height, color, ...overrides }) {
  const contentHeight = title.height + (subtitle.isEmpty ? 0 : subtitle.height + STACK_GAP);
  const contentTop = y + (height - contentHeight) / 2;
  return [
    cardRect({ x, y, width, height, color, ...overrides }),
    ...centredText(title, x + width / 2, contentTop + title.height / 2),
    ...centredText(subtitle, x + width / 2, contentTop + contentHeight - subtitle.height / 2)
  ];
}
