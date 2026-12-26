import { CARD_GAP } from './constants.mjs';
import { EDGE_LABEL_LINE_HEIGHT, GROUP_PADDING, groupPaddingTop } from './graph-model.mjs';

const MAX_COLUMN_CARDS = 7;
const MAX_CHANNELS = 4;
const MAX_LABELLED_CHANNELS = 1;
const MAX_SLOTS = 4;
const SLOT_PITCH = 16;
const LANE_CLEARANCE = 22;
const LANE_GAP = 12;
const LABEL_GAP = 8;

const hasLabel = edge => edge.label != null;

function innerEdges(unit, edges) {
  const position = new Map(unit.members.map((member, index) => [member, index]));
  const inner = edges.filter(edge => position.has(edge.from) && position.has(edge.to));
  const taken = new Set();
  const drops = inner.filter(edge => {
    const isDrop = position.get(edge.to) === position.get(edge.from) + 1 && !taken.has(edge.from);
    if (isDrop) taken.add(edge.from);
    return isDrop;
  });
  return { drops, channels: sortLanes(inner.filter(edge => !drops.includes(edge)), position) };
}

// A column reads top to bottom: neighbours join with a straight drop, other inner edges use a lane on the right.
export function isColumn(unit, edges) {
  if (!unit.heading || unit.members.length > MAX_COLUMN_CARDS) return false;
  const { channels } = innerEdges(unit, edges);
  return channels.length <= MAX_CHANNELS && channels.filter(hasLabel).length <= MAX_LABELLED_CHANNELS && channels.every(edge => edge.from !== edge.to);
}

// Forward edges leave on the right and arrive on the left; backward edges mirror that.
export const endsOf = (edge, isBackward) => [
  { key: `${edge.index}-from`, card: edge.from, other: edge.to, side: isBackward ? 'WEST' : 'EAST', direction: 'out' },
  { key: `${edge.index}-to`, card: edge.to, other: edge.from, side: isBackward ? 'EAST' : 'WEST', direction: 'in' }
];

export function planColumn(unit, cards, edges, outerEnds) {
  const { drops, channels } = innerEdges(unit, edges);
  const channelEnds = channels.flatMap(edge => endsOf(edge, false)).map(end => ({ ...end, side: 'EAST' }));
  const ends = [...outerEnds.filter(end => unit.members.includes(end.card)), ...channelEnds];
  return { unit, ...stackCards(unit, cards, drops, ends), drops, channels, channelEnds };
}

function sortLanes(channels, position) {
  const span = edge => Math.abs(position.get(edge.from) - position.get(edge.to));
  return [...channels].sort((first, second) => hasLabel(first) - hasLabel(second) || span(first) - span(second) || first.index - second.index);
}

const slotRoom = (ends, card) => Math.max(...['EAST', 'WEST'].map(side => slotsOf(ends.filter(end => end.card === card && end.side === side)).length)) + 1;

function stackCards(unit, cards, drops, ends) {
  const dropFrom = new Map(drops.map(edge => [edge.from, edge]));
  const w = drops.reduce((most, edge) => Math.max(most, edge.label ? 2 * (edge.label.width + LABEL_GAP) : 0), cards[unit.members[0]].w);
  let y = groupPaddingTop(unit.heading);
  const placed = unit.members.map(member => {
    const card = { ...cards[member], index: member, colorIndex: unit.colorIndex, x: GROUP_PADDING, y, w, h: Math.max(cards[member].h, slotRoom(ends, member) * SLOT_PITCH) };
    const label = dropFrom.get(member)?.label;
    y += card.h + Math.max(CARD_GAP, label ? label.height + 26 : 0);
    return card;
  });
  return { cards: placed, cardW: w, bottom: placed.at(-1).y + placed.at(-1).h };
}

const laneX = (column, lane) => GROUP_PADDING + column.cardW + LANE_CLEARANCE + lane * LANE_GAP;

export function columnSize(column) {
  const { channels, cardW, bottom, unit } = column;
  const labelWidth = channels.reduce((most, edge) => Math.max(most, edge.label ? edge.label.width + LABEL_GAP : 0), 0);
  const cardsRight = GROUP_PADDING + cardW;
  const right = channels.length ? laneX(column, channels.length - 1) + labelWidth : cardsRight;
  return { w: Math.max(right, GROUP_PADDING + unit.heading.width) + GROUP_PADDING, h: bottom + GROUP_PADDING };
}

// Returns end key -> y inside the column, ordered by where each edge goes so parallel edges do not cross.
export function assignSlots(column, outerEnds, cardCentre) {
  const ends = [...outerEnds, ...column.channelEnds].map(end => ({ ...end, order: cardCentre(end.other) }));
  const sorted = ends.sort((first, second) => first.order - second.order);
  const slotY = new Map();
  for (const card of column.cards) {
    for (const side of ['EAST', 'WEST']) {
      const slots = slotsOf(sorted.filter(end => end.card === card.index && end.side === side));
      slots.forEach((slot, position) => {
        for (const end of slot) slotY.set(end.key, card.y + Math.round((card.h * (position + 1)) / (slots.length + 1)));
      });
    }
  }
  return slotY;
}

function slotsOf(ends) {
  if (ends.length <= MAX_SLOTS) return ends.map(end => [end]);
  return ['out', 'in'].map(direction => ends.filter(end => end.direction === direction)).filter(slot => slot.length);
}

export function innerRoutes(column, slotY) {
  const cardAt = new Map(column.cards.map(card => [card.index, card]));
  const drops = column.drops.map(edge => {
    const from = cardAt.get(edge.from), to = cardAt.get(edge.to);
    const x = from.x + from.w / 2;
    const middle = (from.y + from.h + to.y) / 2;
    return { edge, points: [[x, from.y + from.h], [x, to.y]], labelBox: edge.label && labelBeside(edge.label, x, middle - 4) };
  });
  const channels = column.channels.map((edge, lane) => {
    const right = GROUP_PADDING + column.cardW;
    const x = laneX(column, lane);
    const [startY, endY] = [slotY.get(`${edge.index}-from`), slotY.get(`${edge.index}-to`)];
    const upper = cardAt.get(startY < endY ? edge.from : edge.to);
    return { edge, points: [[right, startY], [x, startY], [x, endY], [right, endY]], labelBox: edge.label && labelBeside(edge.label, x, upper.y + upper.h + CARD_GAP / 2) };
  });
  return [...drops, ...channels];
}

const labelBeside = (label, x, middleY) => ({ x: x + LABEL_GAP / 2, y: middleY - (label.lines.length * EDGE_LABEL_LINE_HEIGHT) / 2, w: label.width, h: label.height });
