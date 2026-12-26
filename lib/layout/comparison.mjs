import { circle, line, rect } from '../scene.mjs';
import { blockText, cardRect, CONTENT_LEFT, CONTENT_WIDTH, largest, pageOf, round, sum, TEXT, wrapBlock } from './cards.mjs';
import { entriesOf } from './entries.mjs';
import { fontSpec } from '../font-metrics/metrics.mjs';

const MAX_PER_ROW = 5;
const COLUMN_GAP = 20;
const COLUMN_MAX_WIDTH = 400;
const INSET = 22;
const STRIPE = 7;
const POINT_INDENT = 16;
const POINT_GAP = 7;
const VALUE_STYLE = { size: 36, weight: 700, pxPerChar: fontSpec({ size: 36, weight: 700 }), lineHeight: 44 };
const COMPACT_VALUE_STYLE = { size: 20, weight: 700, pxPerChar: fontSpec({ size: 20, weight: 700 }), lineHeight: 44 };
const POINT_STYLE = { ...TEXT.detail, fill: 'ink' };

function measureColumn(entry, width) {
  const room = width - INSET * 2;
  const value = wrapBlock(entry.value ?? '', room, VALUE_STYLE, 1);
  return {
    color: entry.color,
    label: wrapBlock(entry.label, room, TEXT.item),
    value: value.truncated ? wrapBlock(entry.value, room, COMPACT_VALUE_STYLE, 1) : value,
    detail: wrapBlock(entry.detail, room, TEXT.detail, 5),
    points: entry.points.map(point => wrapBlock(point, room - POINT_INDENT, POINT_STYLE, 3))
  };
}

const pointsHeight = points => sum(points.map(({ height }) => Math.max(height, POINT_STYLE.lineHeight) + POINT_GAP));

/** Every section starts at the same height in all columns of a row, so values and points can be read across. */
function sectionsOf(columns) {
  const label = largest(columns.map(column => column.label.height));
  const value = largest(columns.map(column => column.value.height));
  const detail = largest(columns.map(column => column.detail.height));
  const points = largest(columns.map(column => pointsHeight(column.points)));
  const valueTop = STRIPE + 18 + label;
  const detailTop = valueTop + (value ? value + 6 : 0);
  const pointsTop = detailTop + (detail ? detail + 10 : 4);
  return { valueTop, detailTop, pointsTop, hasPoints: points > 0, height: Math.max(120, pointsTop + (points ? points + 32 : 8)) };
}

function pointElements(points, x, top, color) {
  let bottom = top;
  return points.flatMap(point => {
    const y = bottom;
    bottom += Math.max(point.height, POINT_STYLE.lineHeight) + POINT_GAP;
    return [circle({ cx: round(x + 3), cy: round(y + 8), r: 3, fill: color }), ...blockText(point, { x: x + POINT_INDENT, y: y + 13 })];
  });
}

function columnElements({ label, value, detail, points, color }, sections, { x, y, width }) {
  const left = x + INSET;
  return [
    cardRect({ x, y, width, height: sections.height, color }),
    rect({ x: round(left), y: round(y + 14), width: 34, height: STRIPE - 2, fill: color }),
    ...blockText(label, { x: left, y: y + STRIPE + 32 }),
    ...blockText(value, { x: left, y: y + sections.valueTop + 46, fill: color }),
    ...blockText(detail, { x: left, y: y + sections.detailTop + 23 }),
    ...(sections.hasPoints ? [line({ x1: round(left), y1: round(y + sections.pointsTop + 12), x2: round(x + width - INSET), y2: round(y + sections.pointsTop + 12), stroke: 'line' })] : []),
    ...pointElements(points, left, y + sections.pointsTop + 24, color)
  ];
}

export function layoutComparison(items, { offset }) {
  const entries = entriesOf(items);
  const perRow = entries.length <= MAX_PER_ROW ? entries.length : Math.ceil(entries.length / 2);
  const width = Math.min(COLUMN_MAX_WIDTH, (CONTENT_WIDTH - (perRow - 1) * COLUMN_GAP) / perRow);
  const left = CONTENT_LEFT + (CONTENT_WIDTH - perRow * width - (perRow - 1) * COLUMN_GAP) / 2;
  const elements = [];
  let top = 172 + offset;
  for (let start = 0; start < entries.length; start += perRow) {
    const columns = entries.slice(start, start + perRow).map(entry => measureColumn(entry, width));
    const sections = sectionsOf(columns);
    elements.push(...columns.flatMap((column, index) => columnElements(column, sections, { x: left + index * (width + COLUMN_GAP), y: top, width })));
    top += sections.height + 26;
  }
  return pageOf({ elements, bottom: top - 26 });
}
