import { endsOf, isColumn, planColumn } from './graph-column.mjs';
import { backwardLinks } from './graph-cycles.mjs';

const MAX_SEPARATE_ENDS = 6;
const LARGE_GRAPH_EDGES = 60;

export const isLarge = ({ outerEdges }) => outerEdges.length > LARGE_GRAPH_EDGES;
export const hasNestedGroups = plan => plan.units.some((unit, unitIndex) => unit.heading && !plan.columns[unitIndex]);

const sharedPortId = ({ card, side, direction }) => `card-${card}-${side}-${direction}`;

// Many edges on one side of a card share a port, so they read as one trunk with one arrowhead.
function findSharedPorts(outerEnds) {
  const cardByPort = new Map(), counts = new Map(), portByEnd = new Map();
  for (const end of outerEnds.filter(({ card, other }) => card !== other)) {
    const id = sharedPortId(end);
    cardByPort.set(id, end.card);
    counts.set(id, (counts.get(id) ?? 0) + 1);
    portByEnd.set(end.key, id);
  }
  const isShared = id => counts.get(id) > MAX_SEPARATE_ENDS;
  const portsByCard = new Map();
  for (const [id, card] of cardByPort) if (isShared(id)) portsByCard.set(card, [...(portsByCard.get(card) ?? []), id]);
  return { portsByCard, portByEnd: new Map([...portByEnd].filter(([, id]) => isShared(id))) };
}

// Reversing these before elkjs runs keeps the model's reading order: elkjs would pick its own edges to break each cycle.
function findBackward(units, outerEdges, unitOfCard) {
  const between = outerEdges.map(({ index, from, to }) => ({ index, from: unitOfCard.get(from), to: unitOfCard.get(to) }));
  const within = units.flatMap((unit, unitIndex) => {
    const position = new Map(unit.members.map((member, order) => [member, order]));
    const links = outerEdges.filter(edge => unitOfCard.get(edge.from) === unitIndex && unitOfCard.get(edge.to) === unitIndex)
      .map(({ index, from, to }) => ({ index, from: position.get(from), to: position.get(to) }));
    return links.length ? backwardLinks(unit.members.length, links) : [];
  });
  return new Set([...backwardLinks(units.length, between), ...within].map(link => link.index));
}

// Everything about a component that does not change between the ordering pass, the final pass and the variants.
export function planComponent({ units, edges }, cards) {
  const unitOfCard = new Map(units.flatMap((unit, unitIndex) => unit.members.map(member => [member, unitIndex])));
  const isStacked = units.map(unit => isColumn(unit, edges));
  const outerEdges = edges.filter(({ from, to }) => unitOfCard.get(from) !== unitOfCard.get(to) || !isStacked[unitOfCard.get(from)]);
  const backward = findBackward(units, outerEdges, unitOfCard);
  const outerEnds = outerEdges.flatMap(edge => endsOf(edge, backward.has(edge.index)));
  const columns = units.map((unit, unitIndex) => (isStacked[unitIndex] ? planColumn(unit, cards, edges, outerEnds) : null));
  return { units, cards, columns, unitOfCard, outerEdges, outerEnds, backward, sharedPorts: findSharedPorts(outerEnds) };
}
