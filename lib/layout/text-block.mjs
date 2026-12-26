import { text, withTitle } from '../scene.mjs';
import { CHAR_PX, measure, wrapLines } from '../text.mjs';

const PX_PER_FONT_PX = CHAR_PX.detail / 13;
// Slack for bold and capital-heavy text, which runs wider than the per-character estimate.
const COMFORT = 1.16;

const charPx = size => size * PX_PER_FONT_PX;
const comfortableWidth = (content, size) => measure(content, charPx(size)) * COMFORT;

/** Wraps text so that its comfortable width stays within `room` px. */
export function wrapBlock(content, { size, room, maxLines = 2, lineHeight = Math.round(size * 1.3) }) {
  const { lines, truncated } = wrapLines(content, room / COMFORT, charPx(size), maxLines);
  const widest = Math.max(...lines.map(line => comfortableWidth(line, size)));
  return { full: String(content), lines, truncated, size, lineHeight, width: Math.min(room, Math.ceil(widest)), height: lines.length * lineHeight };
}

/** Draws a wrapped block whose first line box starts at `top`. */
export function blockElement({ full, lines, truncated, size, lineHeight }, { x, top, ...attributes }) {
  const y = Math.round((top + lineHeight / 2 + size * 0.36) * 10) / 10;
  return withTitle(full, truncated, text({ lines, x, y, lineHeight, size, ...attributes }));
}
