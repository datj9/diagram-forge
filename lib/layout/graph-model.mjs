import { CHAR_PX, measure, wrapLines } from '../text.mjs';
import { CARD_HEIGHT, CARD_LINE_HEIGHT, CARD_TEXT_INSET } from './constants.mjs';

const CARD_MIN_WIDTH = 132;
const CARD_MAX_WIDTH = 268;
const EDGE_LABEL_MAX_PX = 126;
const HEADING_MAX_PX = 260;
const FALLBACK_GROUP = 'System';

export const EDGE_LABEL_LINE_HEIGHT = 15;
export const HEADING_LINE_HEIGHT = 16;
export const GROUP_PADDING = 24;
export const groupPaddingTop = heading => 28 + heading.lines.length * HEADING_LINE_HEIGHT;

function sizeCard(label) {
  const { lines, truncated } = wrapLines(label, CARD_MAX_WIDTH - CARD_TEXT_INSET, CHAR_PX.card);
  const widest = Math.max(...lines.map(line => measure(line, CHAR_PX.card)));
  return {
    label: String(label),
    lines,
    truncated,
    w: Math.ceil(Math.min(CARD_MAX_WIDTH, Math.max(CARD_MIN_WIDTH, CARD_TEXT_INSET + 2 + widest))),
    h: CARD_HEIGHT + (lines.length - 1) * CARD_LINE_HEIGHT
  };
}

function headingOf(name) {
  const { lines, truncated } = wrapLines(name.toUpperCase(), HEADING_MAX_PX, CHAR_PX.groupHeading, 2);
  return { name, lines, truncated, width: Math.ceil(Math.max(...lines.map(line => measure(line, CHAR_PX.groupHeading)))) };
}

function edgeLabelOf(label) {
  if (label == null || label === '') return null;
  const { lines, truncated } = wrapLines(label, EDGE_LABEL_MAX_PX, CHAR_PX.edgeLabel);
  return {
    text: String(label),
    lines,
    truncated,
    width: Math.ceil(Math.max(...lines.map(line => measure(line, CHAR_PX.edgeLabel)))) + 8,
    height: lines.length * EDGE_LABEL_LINE_HEIGHT
  };
}

function groupMembers(nodes) {
  const membersByGroup = new Map();
  nodes.forEach((node, index) => {
    const name = node.group || FALLBACK_GROUP;
    membersByGroup.set(name, [...(membersByGroup.get(name) ?? []), index]);
  });
  return [...membersByGroup.entries()];
}

// A unit is what the top-level layout moves as one piece: a named group, or a lone card when the model names no group.
function unitsOf(nodes) {
  if (!nodes.some(node => node.group)) return nodes.map((_, index) => ({ heading: null, members: [index], colorIndex: 0 }));
  return groupMembers(nodes).map(([name, members], colorIndex) => ({ heading: headingOf(name), members, colorIndex }));
}

function withSharedWidth(cards, memberLists) {
  const widths = new Map();
  for (const members of memberLists) {
    const width = members.reduce((most, member) => Math.max(most, cards[member].w), 0);
    for (const member of members) widths.set(member, width);
  }
  return cards.map((card, index) => ({ ...card, w: widths.get(index) }));
}

export function readGraph(model) {
  const nodes = model.nodes ?? [];
  const units = unitsOf(nodes);
  const isFlat = units.every(unit => !unit.heading);
  const cards = withSharedWidth(nodes.map(node => sizeCard(node.label)), isFlat ? [nodes.map((_, index) => index)] : units.map(unit => unit.members));
  const indexById = new Map(nodes.map((node, index) => [node.id, index]));
  const edges = (model.edges ?? []).map((edge, index) => ({
    index,
    from: indexById.get(edge.from),
    to: indexById.get(edge.to),
    label: edgeLabelOf(edge.label)
  }));
  return { cards, units, edges };
}

function rootFinder(count) {
  const parents = Array.from({ length: count }, (_, index) => index);
  const find = index => {
    let root = index;
    while (parents[root] !== root) root = parents[root];
    while (parents[index] !== root) [parents[index], index] = [root, parents[index]];
    return root;
  };
  const join = (first, second) => {
    const [low, high] = [find(first), find(second)].sort((left, right) => left - right);
    parents[high] = low;
  };
  return { find, join };
}

export function componentsOf({ units, edges }) {
  const unitOfCard = new Map(units.flatMap((unit, unitIndex) => unit.members.map(member => [member, unitIndex])));
  const { find, join } = rootFinder(units.length);
  for (const edge of edges) join(unitOfCard.get(edge.from), unitOfCard.get(edge.to));
  const components = new Map();
  const componentAt = unitIndex => {
    const root = find(unitIndex);
    if (!components.has(root)) components.set(root, { units: [], edges: [] });
    return components.get(root);
  };
  units.forEach((unit, unitIndex) => componentAt(unitIndex).units.push(unit));
  for (const edge of edges) componentAt(unitOfCard.get(edge.from)).edges.push(edge);
  return gatherLooseCards([...components.values()]);
}

function gatherLooseCards(components) {
  const isLoose = ({ units, edges }) => !edges.length && !units[0].heading;
  const loose = components.filter(isLoose).flatMap(component => component.units);
  return [...components.filter(component => !isLoose(component)), ...(loose.length ? [{ units: loose, edges: [] }] : [])];
}
