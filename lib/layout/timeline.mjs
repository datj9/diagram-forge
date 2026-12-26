import { circle, line, path } from '../scene.mjs';
import { blockText, CONTENT_LEFT, CONTENT_WIDTH, largest, pageOf, round, TEXT, wrapBlock } from './cards.mjs';
import { entriesOf } from './entries.mjs';
import { fontSpec } from '../font-metrics/metrics.mjs';

const MAX_PITCH = 270;
const TEXT_MAX = 230;
const TEXT_INSET = 14;
const AXIS_LEAD = 30;
const STEM = 58;
const DATE_LEAD = 30;
const DATE_STYLE = { ...TEXT.detail, size: 14, weight: 700, pxPerChar: fontSpec({ size: 14, weight: 700 }) };

/** Entries alternate above and below the axis, so each one may be almost two steps wide. */
function measureEntries(items) {
  const pitch = Math.min(MAX_PITCH, (CONTENT_WIDTH - AXIS_LEAD) / (items.length + 1));
  const textRoom = Math.min(TEXT_MAX, 2 * pitch - TEXT_INSET * 2 - 12);
  const entries = entriesOf(items).map((entry, index) => {
    const label = wrapBlock(entry.label, textRoom, TEXT.item);
    const detail = wrapBlock(entry.detail, textRoom, TEXT.detail, 4);
    return { ...entry, label, detail, date: wrapBlock(entry.date, Math.min(150, pitch - 14), DATE_STYLE, 2), isAbove: index % 2 === 0, height: label.height + detail.height };
  });
  return { entries, pitch, textRoom };
}

function entryElements({ label, detail, date, height, isAbove, color }, x, axisY) {
  const stemEnd = isAbove ? axisY - STEM - height : axisY + STEM + height;
  const textTop = isAbove ? stemEnd : axisY + STEM;
  const dateY = isAbove ? axisY + DATE_LEAD : axisY - DATE_LEAD + 10 - (date.lines.length - 1) * DATE_STYLE.lineHeight;
  return [
    line({ x1: x, y1: axisY, x2: x, y2: round(stemEnd), stroke: color, strokeWidth: 'card' }),
    circle({ cx: x, cy: axisY, r: 9, fill: 'panel', stroke: color, strokeWidth: 4 }),
    ...blockText(date, { x, y: dateY, anchor: 'middle', fill: color }),
    ...blockText(label, { x: x + TEXT_INSET, y: textTop + 14 }),
    ...blockText(detail, { x: x + TEXT_INSET, y: textTop + label.height + 12 })
  ];
}

export function layoutTimeline(items, { offset }) {
  const { entries, pitch, textRoom } = measureEntries(items);
  const above = largest(entries.filter(({ isAbove }) => isAbove).map(({ height }) => height));
  const below = largest(entries.filter(({ isAbove }) => !isAbove).map(({ height }) => height), 8);
  const axisY = Math.round(Math.max(300 + offset, 176 + offset + above + STEM));
  const span = pitch * (entries.length - 1) + textRoom + TEXT_INSET;
  const start = CONTENT_LEFT + Math.max(AXIS_LEAD, entries[0].date.width / 2, (CONTENT_WIDTH - span) / 2);
  const lastX = start + pitch * (entries.length - 1);
  const axis = path({ d: `M${CONTENT_LEFT},${axisY} L${round(Math.max(lastX + 40, CONTENT_LEFT + CONTENT_WIDTH))},${axisY}`, stroke: 'muted', strokeWidth: 'edge', arrow: true });
  return pageOf({ elements: [axis, ...entries.flatMap((entry, index) => entryElements(entry, round(start + pitch * index), axisY))], bottom: axisY + STEM + below });
}
