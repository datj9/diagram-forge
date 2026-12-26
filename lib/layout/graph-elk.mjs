import { layoutWithElk } from './elk.mjs';
import { assignSlots, columnSize, innerRoutes } from './graph-column.mjs';
import { squareUp } from './routing.mjs';
import { shiftRoute, trimPiece } from './graph-piece.mjs';
import { isLarge } from './graph-plan.mjs';
import { GROUP_PADDING, groupPaddingTop } from './graph-model.mjs';

const LAYER_GAP = 64;
// A label takes a layer of its own, so it brings a second gap with it.
const LABELLED_LAYER_GAP = 40;
const CARD_SPACING = 30;
const ARROW_RUN = 24;
const EDGE_GAP = 14;
const LABELLED_PORT_GAP = 19;
const LABEL_OFFSET = 6;
const SINGLE_PASS_EDGES = 150;

export const PLAIN = { root: {}, group: {}, card: {}, hasStartLabels: false };

const ROOT_OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
  'elk.json.edgeCoords': 'ROOT',
  'elk.randomSeed': 1,
  'elk.padding': '[top=0,left=0,bottom=0,right=0]',
  // elkjs rejects model-order strategies on nested groups, so this stays on the root graph.
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES'
};

// Network simplex draws straighter edges but its cost explodes on dense graphs.
const placementOptions = plan => (isLarge(plan)
  ? { 'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF', 'elk.layered.thoroughness': 3 }
  : { 'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX' });

const graphOptions = (plan, layerGap, { hasStartLabels }) => ({
  ...placementOptions(plan),
  'elk.spacing.nodeNode': CARD_SPACING,
  'elk.spacing.edgeNode': 18,
  'elk.spacing.edgeEdge': EDGE_GAP,
  'elk.spacing.edgeLabel': 3,
  'elk.spacing.labelNode': 8,
  'elk.spacing.nodeSelfLoop': ARROW_RUN,
  'elk.spacing.portPort': hasStartLabels ? LABELLED_PORT_GAP : EDGE_GAP,
  'elk.layered.spacing.nodeNodeBetweenLayers': layerGap,
  'elk.layered.spacing.edgeNodeBetweenLayers': ARROW_RUN,
  'elk.layered.spacing.edgeEdgeBetweenLayers': EDGE_GAP,
  'elk.layered.edgeLabels.sideSelection': 'ALWAYS_UP'
});

const cardId = index => `card-${index}`;
const unitId = index => `unit-${index}`;

export const layerGapOf = ({ outerEdges }) => (outerEdges.some(edge => edge.label) ? LABELLED_LAYER_GAP : LAYER_GAP);

function elkCard(card, index, { sharedPorts }, variant) {
  const ports = sharedPorts.portsByCard.get(index) ?? [];
  return {
    id: cardId(index),
    width: card.w,
    height: card.h,
    layoutOptions: { 'elk.nodeSize.constraints': '[PORTS, MINIMUM_SIZE]', 'elk.nodeSize.minimum': `(${card.w},${card.h})`, ...variant.card },
    ports: ports.map(id => ({ id, width: 0, height: 0 }))
  };
}

function elkColumn(column, unitIndex, ports, variant) {
  const { w, h } = columnSize(column);
  const layoutOptions = { ...variant.card, ...(ports ? { 'elk.portConstraints': 'FIXED_POS' } : {}) };
  return { id: unitId(unitIndex), width: w, height: h, layoutOptions, ...(ports ? { ports: ports.get(unitIndex) ?? [] } : {}) };
}

function elkUnit(unit, unitIndex, plan, { layerGap, variant, ports }) {
  const column = plan.columns[unitIndex];
  if (column) return elkColumn(column, unitIndex, ports, variant);
  const children = unit.members.map(member => elkCard(plan.cards[member], member, plan, variant));
  if (!unit.heading) return children[0];
  return {
    id: unitId(unitIndex),
    layoutOptions: {
      ...graphOptions(plan, layerGap, variant),
      ...variant.group,
      'elk.padding': `[top=${groupPaddingTop(unit.heading)},left=${GROUP_PADDING},bottom=${GROUP_PADDING},right=${GROUP_PADDING}]`,
      'elk.nodeSize.constraints': '[MINIMUM_SIZE]',
      'elk.nodeSize.minimum': `(${unit.heading.width + 2 * GROUP_PADDING},0)`
    },
    children
  };
}

function endpointId(edge, end, plan, portIds) {
  const key = `${edge.index}-${end}`;
  const unitIndex = plan.unitOfCard.get(edge[end]);
  if (plan.columns[unitIndex]) return portIds?.get(key) ?? unitId(unitIndex);
  return plan.sharedPorts.portByEnd.get(key) ?? cardId(edge[end]);
}

function elkLabel({ text, width, height }, isAtStart, isBackward) {
  const placement = isAtStart ? { layoutOptions: { 'elk.edgeLabels.placement': isBackward ? 'HEAD' : 'TAIL' } } : {};
  return { text, width, height, ...placement };
}

function elkEdge(edge, plan, { portIds, variant }) {
  const ends = [endpointId(edge, 'from', plan, portIds), endpointId(edge, 'to', plan, portIds)];
  const [source, target] = plan.backward.has(edge.index) ? [ends[1], ends[0]] : ends;
  return {
    id: `edge-${edge.index}`,
    sources: [source],
    targets: [target],
    ...(edge.label ? { labels: [elkLabel(edge.label, variant.hasStartLabels, plan.backward.has(edge.index))] } : {})
  };
}

function runElk(plan, settings) {
  return layoutWithElk({
    id: 'root',
    layoutOptions: { ...ROOT_OPTIONS, ...graphOptions(plan, settings.layerGap, settings.variant), ...settings.variant.root },
    children: plan.units.map((unit, unitIndex) => elkUnit(unit, unitIndex, plan, settings)),
    edges: plan.outerEdges.map(edge => elkEdge(edge, plan, settings))
  });
}

function cardCentres(plan, result) {
  return card => {
    const unitIndex = plan.unitOfCard.get(card);
    const unitResult = result.children[unitIndex];
    const column = plan.columns[unitIndex];
    if (column) return unitResult.y + centreOf(column.cards.find(placed => placed.index === card));
    if (!unitResult.children) return unitResult.y + unitResult.height / 2;
    const placed = unitResult.children.find(child => child.id === cardId(card));
    return unitResult.y + placed.y + placed.height / 2;
  };
}

const centreOf = card => card.y + card.h / 2;

function placePorts(plan, cardCentre) {
  const slotY = new Map(), ports = new Map(), portIds = new Map();
  plan.columns.forEach((column, unitIndex) => {
    if (!column) return;
    const { w } = columnSize(column);
    const ownEnds = plan.outerEnds.filter(end => plan.unitOfCard.get(end.card) === unitIndex);
    const slots = assignSlots(column, ownEnds, cardCentre);
    for (const [key, y] of slots) slotY.set(key, y);
    const unitPorts = new Map();
    for (const { key, side } of ownEnds) {
      const id = `${unitId(unitIndex)}-${side}-${slots.get(key)}`;
      portIds.set(key, id);
      unitPorts.set(id, { id, width: 0, height: 0, x: side === 'EAST' ? w : 0, y: slots.get(key), layoutOptions: { 'elk.port.side': side } });
    }
    ports.set(unitIndex, [...unitPorts.values()]);
  });
  return { ports, portIds, slotY };
}

export function orderComponent(plan) {
  if (!plan.columns.some(Boolean)) return { slotY: new Map() };
  if (plan.outerEdges.length > SINGLE_PASS_EDGES) return placePorts(plan, card => card);
  return placePorts(plan, cardCentres(plan, runElk(plan, { layerGap: layerGapOf(plan), variant: PLAIN })));
}

const boxOf = ({ x, y, width, height }) => ({ x, y, w: width, h: height });

// elkjs reserves room for start labels but misplaces them on wrapped edges, so only the room is used.
function startLabelBox({ width, height }, [[x, y], [nextX]]) {
  return { x: nextX < x ? x - width - LABEL_OFFSET : x + LABEL_OFFSET, y: y - height - 3, w: width, h: height };
}

function outerRoute(elkResult, edge, { cardBoxes, backward, hasStartLabels }) {
  const [section] = elkResult.sections;
  const found = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(({ x, y }) => [x, y]);
  const points = backward.has(edge.index) ? found.reverse() : found;
  const centredBox = () => boxOf(elkResult.labels[0]);
  return {
    edge,
    points: squareUp([sidePoint(cardBoxes.get(edge.from), points[0]), ...points, sidePoint(cardBoxes.get(edge.to), points.at(-1))]),
    labelBox: edge.label && (hasStartLabels ? startLabelBox(edge.label, points) : centredBox())
  };
}

const sidePoint = (card, [x, y]) => [Math.max(card.x, Math.min(card.x + card.w, x)), y];

function placeUnit(unit, unitIndex, plan, unitResult) {
  const column = plan.columns[unitIndex];
  if (column) return column.cards.map(card => ({ ...card, x: card.x + unitResult.x, y: card.y + unitResult.y }));
  const elkBoxes = unit.heading ? unitResult.children.map(child => ({ ...boxOf(child), x: unitResult.x + child.x, y: unitResult.y + child.y })) : [boxOf(unitResult)];
  return unit.members.map((member, position) => ({ ...plan.cards[member], ...elkBoxes[position], index: member, colorIndex: unit.colorIndex }));
}

export function layoutComponent(plan, placement, { layerGap = layerGapOf(plan), variant = PLAIN } = {}) {
  const result = runElk(plan, { layerGap, variant, ...placement });
  const cards = plan.units.flatMap((unit, unitIndex) => placeUnit(unit, unitIndex, plan, result.children[unitIndex]));
  const cardBoxes = new Map(cards.map(card => [card.index, card]));
  const boxes = plan.units.flatMap(({ heading, colorIndex }, unitIndex) => (heading ? [{ ...boxOf(result.children[unitIndex]), heading, colorIndex }] : []));
  const inner = plan.columns.flatMap((column, unitIndex) => {
    if (!column) return [];
    const { x, y } = result.children[unitIndex];
    return innerRoutes(column, placement.slotY).map(route => shiftRoute(route, x, y));
  });
  const outer = result.edges.map((elkResult, position) => outerRoute(elkResult, plan.outerEdges[position], { cardBoxes, backward: plan.backward, hasStartLabels: variant.hasStartLabels }));
  return trimPiece({ cards, boxes, routes: [...outer, ...inner], hasStartLabels: variant.hasStartLabels });
}
