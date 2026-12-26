import { text, withTitle } from '../scene.mjs';
import { fontSpec } from '../font-metrics/metrics.mjs';
import { measure, wrapLines } from '../text.mjs';

// Blocks are measured in bold, the wider weight, because a caller picks the weight only when it draws.
const metricFor = size => fontSpec({ size, weight: 700 });
// Room for what the width table leaves out, such as kerning and a slightly wider substitute font.
const COMFORT = 1.03;

/** Wraps text so that its comfortable width stays within `room` px. */
export function wrapBlock(content, { size, room, maxLines = 2, lineHeight = Math.round(size * 1.3) }) {
  const metric = metricFor(size);
  const { lines, truncated } = wrapLines(content, room / COMFORT, metric, maxLines);
  const widest = Math.max(...lines.map(line => measure(line, metric) * COMFORT));
  return { full: String(content), lines, truncated, size, lineHeight, width: Math.min(room, Math.ceil(widest)), height: lines.length * lineHeight };
}

/** Draws a wrapped block whose first line box starts at `top`. */
export function blockElement({ full, lines, truncated, size, lineHeight }, { x, top, ...attributes }) {
  const y = Math.round((top + lineHeight / 2 + size * 0.36) * 10) / 10;
  return withTitle(full, truncated, text({ lines, x, y, lineHeight, size, ...attributes }));
}
