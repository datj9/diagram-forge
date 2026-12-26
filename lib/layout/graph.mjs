import { accentFor, circle, path, rect, text, withTitle, titled } from '../scene.mjs';
import { CHAR_PX, measure } from '../text.mjs';
import { CANVAS_WIDTH, CARD_LINE_HEIGHT, CARD_TEXT_INSET, MIN_HEIGHT } from './constants.mjs';
import { arrange } from './graph-arrange.mjs';
import { componentsOf, EDGE_LABEL_LINE_HEIGHT, HEADING_LINE_HEIGHT, readGraph } from './graph-model.mjs';
import { shiftPiece } from './graph-piece.mjs';
import { elbowPath, round, simplify } from './routing.mjs';

const MARGIN_X = 76;
const CONTENT_TOP = 160;
const BOTTOM_MARGIN = 60;

function roundBox(box) {
  const x = round(box.x), y = round(box.y);
  return { ...box, x, y, w: round(box.x + box.w - x), h: round(box.y + box.h - y) };
}

function cardElements(card) {
  const color = accentFor(card.colorIndex);
  const centerY = round(card.y + card.h / 2);
  // Pinned to the measured width: a wider substitute font compresses instead of overflowing.
  const lengthOf = content => Math.max(1, Math.min(measure(content, CHAR_PX.card), card.w - CARD_TEXT_INSET));
  const elements = [
    rect({ x: card.x, y: card.y, width: card.w, height: card.h, radius: 'card', fill: 'panel', stroke: color, strokeWidth: 'card' }),
    circle({ cx: round(card.x + 20), cy: centerY, r: 6, fill: color }),
    text({ x: round(card.x + 35), y: round(centerY + 5 - (card.lines.length - 1) * (CARD_LINE_HEIGHT / 2)), lines: card.lines, lineLengths: card.lines.map(lengthOf), lineHeight: CARD_LINE_HEIGHT, size: 15, fill: 'ink', weight: 700 })
  ];
  return card.truncated ? [titled(card.label, elements)] : elements;
}

const boundaryElement = box => rect({ x: box.x, y: box.y, width: box.w, height: box.h, radius: 'tile', fill: 'none', stroke: 'line' });

function headingElement({ x, y, heading, colorIndex }) {
  const element = text({ x: round(x + 24), y: round(y + 27), lines: heading.lines, lineHeight: HEADING_LINE_HEIGHT, size: 12, weight: 700, letterSpacing: 1.4, fill: accentFor(colorIndex), halo: 'panel' });
  return withTitle(heading.name, heading.truncated, element);
}

const connectorElement = ({ points }) => path({ d: elbowPath(simplify(points)), stroke: 'muted', strokeWidth: 'edge', arrow: true });

function labelElements({ edge, labelBox }) {
  if (!edge.label) return [];
  const { lines, truncated, text: full } = edge.label;
  const element = text({ x: round(labelBox.x + labelBox.w / 2), y: round(labelBox.y + 11), lines, lineHeight: EDGE_LABEL_LINE_HEIGHT, anchor: 'middle', size: 12, fill: 'muted', halo: 'panel' });
  return [withTitle(full, truncated, element)];
}

function frameFor(content, offset) {
  const width = Math.max(CANVAS_WIDTH, Math.ceil(content.w) + 2 * MARGIN_X);
  const height = Math.max(MIN_HEIGHT, CONTENT_TOP + Math.ceil(content.h) + BOTTOM_MARGIN) + offset;
  const left = (width - content.w) / 2;
  const top = CONTENT_TOP + offset + (height - offset - BOTTOM_MARGIN - CONTENT_TOP - content.h) / 2;
  return { width, height, left, top };
}

export function layoutGraph(model, { offset }) {
  const graph = readGraph(model);
  const content = arrange(componentsOf(graph), graph.cards, CANVAS_WIDTH - 2 * MARGIN_X);
  const { width, height, left, top } = frameFor(content, offset);
  const { cards, boxes, routes } = shiftPiece(content, left, top);
  const groupBoxes = boxes.map(roundBox).sort((first, second) => first.colorIndex - second.colorIndex);
  const orderedRoutes = [...routes].sort((first, second) => first.edge.index - second.edge.index);
  return {
    width,
    height,
    elements: [
      ...groupBoxes.map(boundaryElement),
      ...orderedRoutes.map(connectorElement),
      ...groupBoxes.map(headingElement),
      ...cards.map(roundBox).sort((first, second) => first.index - second.index).flatMap(cardElements),
      ...orderedRoutes.flatMap(labelElements)
    ]
  };
}
