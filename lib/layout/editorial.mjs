import { accentFor, circle, fittedText, line, rect, withTitle } from '../scene.mjs';
import { CHAR_PX, measure, wrapLines } from '../text.mjs';
import { CANVAS_WIDTH, MIN_HEIGHT } from './constants.mjs';

const TIMELINE_TEXT_PX = 892;
const MATRIX_TEXT_PX = 380;
const CHART_LABEL_PX = 186;
const BELOW_BAR_TEXT_PX = 850;
const BAR_X = 300;
const BAR_MAX_PX = 700;
const BAR_HEIGHT = 29;
const DETAIL_RIGHT = 1150;

const itemLabel = { size: 16, fill: 'ink', weight: 700, pxPerChar: CHAR_PX.item, lineHeight: 20 };
const itemDetail = { size: 13, fill: 'muted', pxPerChar: CHAR_PX.detail, lineHeight: 17 };

function timelineRow({ label, detail, y, color }) {
  const labelWrap = wrapLines(label, TIMELINE_TEXT_PX, CHAR_PX.item);
  const detailWrap = wrapLines(detail, TIMELINE_TEXT_PX, CHAR_PX.detail);
  const ruleY = y + (labelWrap.lines.length - 1) * 20;
  return {
    pitch: 47 + (labelWrap.lines.length - 1) * 20 + (detailWrap.lines.length - 1) * 17,
    elements: [
      circle({ cx: 126, cy: ruleY, r: 10, fill: color }),
      line({ x1: 126, y1: ruleY, x2: 1050, y2: ruleY, stroke: 'line' }),
      withTitle(label, labelWrap.truncated, fittedText({ ...itemLabel, lines: labelWrap.lines, x: 158, y: y - 3, room: TIMELINE_TEXT_PX })),
      withTitle(detail, detailWrap.truncated, fittedText({ ...itemDetail, lines: detailWrap.lines, x: 158, y: ruleY + 15, room: TIMELINE_TEXT_PX }))
    ]
  };
}

function chartRow({ label, detail, value, max, y, color }) {
  const width = (value / max) * BAR_MAX_PX;
  const besideX = BAR_X + 15 + width;
  const besideRoom = DETAIL_RIGHT - 315 - width;
  const labelWrap = wrapLines(label, CHART_LABEL_PX, CHAR_PX.chartLabel);
  const isDetailBelow = measure(detail, CHAR_PX.detail) > besideRoom;
  const detailWrap = isDetailBelow ? wrapLines(detail, BELOW_BAR_TEXT_PX, CHAR_PX.detail) : { lines: [detail], truncated: false };
  const detailSpot = isDetailBelow ? { x: BAR_X, y: y + BAR_HEIGHT + 17, room: BELOW_BAR_TEXT_PX } : { x: besideX, y: y + 20, room: besideRoom };
  return {
    pitch: Math.max(47, BAR_HEIGHT + labelWrap.lines.length * 18) + (isDetailBelow ? detailWrap.lines.length * 17 : 0),
    elements: [
      withTitle(label, labelWrap.truncated, fittedText({ lines: labelWrap.lines, x: 102, y: y + 18, lineHeight: 18, room: CHART_LABEL_PX, pxPerChar: CHAR_PX.chartLabel, size: 14, fill: 'ink', weight: 700 })),
      rect({ x: BAR_X, y, width, height: BAR_HEIGHT, radius: 'bar', fill: color }),
      withTitle(detail, detailWrap.truncated, fittedText({ ...itemDetail, lines: detailWrap.lines, ...detailSpot }))
    ]
  };
}

function stackRows(entries, rowFor, top) {
  return entries.reduce(({ elements, bottom }, entry) => {
    const row = rowFor({ ...entry, y: bottom });
    return { elements: [...elements, ...row.elements], bottom: bottom + row.pitch };
  }, { elements: [], bottom: top });
}

function matrixCard({ label, detail, color }, x, y) {
  const labelWrap = wrapLines(label, MATRIX_TEXT_PX, CHAR_PX.item, 2);
  const detailWrap = wrapLines(detail, MATRIX_TEXT_PX, CHAR_PX.detail);
  const height = Math.max(114, 35 + labelWrap.lines.length * 20 + detailWrap.lines.length * 17 + 20);
  return {
    height,
    elements: [
      rect({ x, y, width: 430, height, radius: 'tile', fill: 'bg', stroke: color }),
      withTitle(label, labelWrap.truncated, fittedText({ ...itemLabel, lines: labelWrap.lines, x: x + 25, y: y + 35, room: MATRIX_TEXT_PX })),
      withTitle(detail, detailWrap.truncated, fittedText({ ...itemDetail, lines: detailWrap.lines, x: x + 25, y: y + 65 + (labelWrap.lines.length - 1) * 20, room: MATRIX_TEXT_PX }))
    ]
  };
}

function matrixRows(entries, top) {
  const elements = [];
  let bottom = top;
  for (let start = 0; start < entries.length; start += 2) {
    const cards = entries.slice(start, start + 2).map((entry, column) => matrixCard(entry, 100 + column * 485, bottom));
    elements.push(...cards.flatMap(card => card.elements));
    bottom += Math.max(...cards.map(card => card.height)) + 36;
  }
  return { elements, bottom };
}

function entriesOf(items, detailOf) {
  const values = items.map((item, index) => item.value ?? index + 1);
  const max = values.reduce((most, value) => Math.max(most, value), 0) || 1;
  return items.map((item, index) => ({
    label: String(item.label || item.name || `Item ${index + 1}`),
    detail: String(detailOf(item, values[index])),
    value: values[index],
    max,
    color: accentFor(index)
  }));
}

const page = ({ elements, bottom }) => ({ width: CANVAS_WIDTH, height: Math.max(MIN_HEIGHT, bottom + 55), elements });

export const layoutTimeline = (items, { offset }) => page(stackRows(entriesOf(items, item => item.detail || item.date || ''), timelineRow, 185 + offset));
export const layoutBars = (items, { offset }) => page(stackRows(entriesOf(items, (item, value) => item.detail || value), chartRow, 185 + offset));
export const layoutMatrix = (items, { offset }) => page(matrixRows(entriesOf(items, item => item.detail || ''), 170 + offset));
