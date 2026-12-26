import { accentFor, path } from '../scene.mjs';
import { blockText, cardRect, centredText, CONTENT_LEFT, CONTENT_WIDTH, largest, pageOf, round, TEXT, wrapBlock } from './cards.mjs';
import { entriesOf } from './entries.mjs';
import { groupBy } from './ordering.mjs';
import { fontSpec } from '../font-metrics/metrics.mjs';

const COLUMN_GAP = 18;
const COLUMN_MIN_WIDTH = 210;
const COLUMN_MAX_WIDTH = 400;
const HEADER_HEIGHT = 44;
const POINT = 18;
const CARD_GAP = 14;
const CARD_INSET = 18;
const SEQUENCE_COLUMNS = 4;
const UNPHASED = 'Unscheduled';
const DATE_STYLE = { ...TEXT.detail, size: 12, weight: 700, pxPerChar: fontSpec({ size: 12, weight: 700 }) };

function measureCard(entry, width) {
  const room = width - CARD_INSET * 2;
  const date = wrapBlock(entry.date, room, DATE_STYLE, 1);
  const label = wrapBlock(entry.label, room, TEXT.item, 4);
  const detail = wrapBlock(entry.detail, room, TEXT.detail, 5);
  return { date, label, detail, height: date.height + label.height + detail.height + (detail.isEmpty ? 0 : 4) + 32 };
}

function cardElements({ date, label, detail }, { x, y, width, height, color }) {
  const labelTop = y + 16 + date.height;
  return [
    cardRect({ x, y, width, height, color }),
    ...blockText(date, { x: x + CARD_INSET, y: y + 27, fill: color }),
    ...blockText(label, { x: x + CARD_INSET, y: labelTop + 15 }),
    ...blockText(detail, { x: x + CARD_INSET, y: labelTop + label.height + 17 })
  ];
}

/** An arrow-shaped header; the notch on the left makes neighbours read as one direction of travel. */
function chevron({ x, y, width, color }, isFirst) {
  const right = x + width, middle = y + HEADER_HEIGHT / 2, bottom = y + HEADER_HEIGHT;
  const notch = isFirst ? '' : ` L${round(x + POINT)},${middle}`;
  return path({ d: `M${round(x)},${y} H${round(right - 2)} L${round(right - 2 + POINT)},${middle} L${round(right - 2)},${bottom} H${round(x)}${notch} Z`, fill: 'bg', stroke: color, strokeWidth: 'card' });
}

const header = (content, box, isFirst) => [
  chevron(box, isFirst),
  ...centredText(wrapBlock(content, box.width - POINT * 2 - 10, TEXT.card, 1), box.x + box.width / 2 + (isFirst ? 0 : POINT / 2), box.y + HEADER_HEIGHT / 2, { fill: box.color })
];

function columnsFor(count) {
  const width = Math.max(COLUMN_MIN_WIDTH, Math.min(COLUMN_MAX_WIDTH, (CONTENT_WIDTH - POINT - (count - 1) * COLUMN_GAP) / count));
  const span = count * width + (count - 1) * COLUMN_GAP + POINT;
  const left = CONTENT_LEFT + Math.max(0, (CONTENT_WIDTH - span) / 2);
  return { width, right: left + span, xOf: column => left + column * (width + COLUMN_GAP) };
}

function phaseColumns(entries, top) {
  const phases = [...groupBy(entries, entry => entry.phase || UNPHASED)];
  const columns = columnsFor(phases.length);
  const drawn = phases.map(([phase, members], column) => {
    const color = accentFor(column), x = columns.xOf(column), { width } = columns;
    let bottom = top + HEADER_HEIGHT + CARD_GAP + 4;
    const cards = members.flatMap(entry => {
      const card = measureCard(entry, width);
      const y = bottom;
      bottom += card.height + CARD_GAP;
      return cardElements(card, { x, y, width, height: card.height, color });
    });
    return { elements: [...header(phase, { x, y: top, width, color }, column === 0), ...cards], bottom: bottom - CARD_GAP };
  });
  return { elements: drawn.flatMap(({ elements }) => elements), bottom: largest(drawn.map(({ bottom }) => bottom)), right: columns.right };
}

function milestoneRows(entries, top) {
  const perRow = Math.min(SEQUENCE_COLUMNS, entries.length);
  const columns = columnsFor(perRow);
  const elements = [];
  let rowTop = top;
  for (let start = 0; start < entries.length; start += perRow) {
    const cards = entries.slice(start, start + perRow).map(entry => ({ entry, card: measureCard(entry, columns.width) }));
    const height = largest(cards.map(({ card }) => card.height));
    cards.forEach(({ entry, card }, column) => {
      const box = { x: columns.xOf(column), width: columns.width, color: entry.color };
      elements.push(...header(start + column + 1, { ...box, y: rowTop }, start + column === 0), ...cardElements(card, { ...box, y: rowTop + HEADER_HEIGHT + CARD_GAP, height }));
    });
    rowTop += HEADER_HEIGHT + CARD_GAP + height + 32;
  }
  return { elements, bottom: rowTop - 32, right: columns.right };
}

export function layoutRoadmap(items, { offset }) {
  const entries = entriesOf(items);
  const top = 172 + offset;
  return pageOf(entries.some(({ phase }) => phase) ? phaseColumns(entries, top) : milestoneRows(entries, top));
}
