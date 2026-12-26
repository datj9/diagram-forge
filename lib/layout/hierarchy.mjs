import { hierarchy, tree } from 'd3-hierarchy';
import { accentFor } from '../scene.mjs';
import { CONTENT_LEFT, CONTENT_WIDTH, drawCaptionedCard, largest, pageOf, sizeCaptionedCard } from './cards.mjs';
import { connector, edgeLabel, edgeLabelBlock, labelBox } from './connectors.mjs';
import { extraEdgeRoutes, laneOffsetsByGap } from './hierarchy-extras.mjs';

const TEXT_ROOM = 158;
const CARD_MIN_WIDTH = 132;
const SIBLING_GAP = { down: 26, right: 18 };
const DOWN_MAX_SPAN = 1500;
const BUS_LEAD = 22;
const LABEL_LEAD = 10;
const CHILD_LEAD = 18;
const LANE_PITCH = 17;
const EXTRA_LABEL_ROOM = 150;
const LABEL_MIN_X = 40;
const LABEL_ROOM = { down: 92, right: 120 };

/** The first edge into a node is its tree edge; every later one is an extra, drawn dashed. */
function splitEdges(edges) {
  const treeEdges = new Map(), extras = [];
  for (const edge of edges) {
    if (treeEdges.has(edge.to)) extras.push(edge);
    else treeEdges.set(edge.to, edge);
  }
  return { treeEdges, extras };
}

function placeForest(nodes, treeEdges, crossSize, gap) {
  const childrenOf = new Map(nodes.map(node => [node.id, []]));
  const roots = [];
  for (const node of nodes) (treeEdges.has(node.id) ? childrenOf.get(treeEdges.get(node.id).from) : roots).push(node);
  const forest = tree().nodeSize([crossSize + gap, 1]).separation((first, second) => (first.parent === second.parent ? 1 : 1.2))(
    hierarchy({ isForestRoot: true }, entry => (entry.isForestRoot ? roots : childrenOf.get(entry.id)))
  );
  return forest.descendants().slice(1).map(({ data: node, x, depth }) => ({ id: node.id, cross: x, depth: depth - 1 }));
}

const spanOf = (placed, crossSize) => {
  const low = placed.reduce((least, { cross }) => Math.min(least, cross), Infinity);
  const high = placed.reduce((most, { cross }) => Math.max(most, cross), -Infinity);
  return { low: low - crossSize / 2, size: high - low + crossSize };
};

/** Everything below works on a cross axis (siblings) and a main axis (depth), so one routine draws both directions. */
function orient(nodes, treeEdges, sizes) {
  const width = largest([...sizes.values()].map(size => size.width), CARD_MIN_WIDTH);
  const height = largest([...sizes.values()].map(size => size.height));
  const down = placeForest(nodes, treeEdges, width, SIBLING_GAP.down);
  if (spanOf(down, width).size <= DOWN_MAX_SPAN) return { direction: 'down', placed: down, crossSize: width, mainSizeOf: id => sizes.get(id).height };
  return { direction: 'right', placed: placeForest(nodes, treeEdges, height, SIBLING_GAP.right), crossSize: height, mainSizeOf: () => width };
}

function placeLevels(placed, mainSizeOf, gapSizes, start) {
  const levelSizes = Array(gapSizes.length + 1).fill(0);
  for (const { id, depth } of placed) levelSizes[depth] = Math.max(levelSizes[depth], mainSizeOf(id));
  const levels = [];
  let edge = start;
  levelSizes.forEach((size, depth) => {
    levels.push({ start: edge, end: edge + size });
    edge += size + (gapSizes[depth] ?? 0);
  });
  return levels;
}

/** Lanes are as far apart as the labels on them need: a line's height going down, a label's width going right. */
function measureLanes(extras, depthOf, isDown) {
  const { counts, byEdge } = laneOffsetsByGap(extras, depthOf);
  const labels = new Map(extras.map(edge => [edge, edgeLabelBlock(edge.label, EXTRA_LABEL_ROOM, 1)]));
  const widest = isDown ? 0 : largest([...labels.values()].map(block => block.width));
  const pitch = Math.max(LANE_PITCH, widest + 14);
  return { byEdge, labels, pitch, lead: Math.max(12, widest / 2 + 10), busOffset: gap => (counts[gap] ? Math.max(BUS_LEAD, widest / 2 + 10) + (counts[gap] - 1) * pitch + Math.max(LANE_PITCH, widest / 2 + 12) : BUS_LEAD) };
}

function gapSizesOf(boxes, labels, lanes, labelSizeOf) {
  const depth = largest(boxes.map(box => box.depth));
  return Array.from({ length: depth }, (_, gap) => {
    const labelSize = largest(boxes.filter(box => box.depth === gap + 1).map(box => labelSizeOf(labels.get(box.id))));
    return lanes.busOffset(gap) + (labelSize ? labelSize + 2 * LABEL_LEAD : 0) + CHILD_LEAD;
  });
}

function treeConnectors(boxes, treeEdges, levels, lanes, toPoint) {
  const boxById = new Map(boxes.map(box => [box.id, box]));
  return boxes.filter(box => treeEdges.has(box.id)).map(child => {
    const parent = boxById.get(treeEdges.get(child.id).from);
    const bus = levels[parent.depth].end + lanes.busOffset(parent.depth);
    const points = [[parent.cross, parent.main + parent.mainSize], [parent.cross, bus], [child.cross, bus], [child.cross, child.main]];
    return connector({ points: points.map(toPoint), arrow: false });
  });
}

function treeLabels(boxes, labels, labelSizeOf, toPoint) {
  return boxes.flatMap(box => {
    const block = labels.get(box.id);
    return edgeLabel(block, ...toPoint([box.cross, box.main - CHILD_LEAD + 4 - labelSizeOf(block) / 2]));
  });
}

export function layoutHierarchy(model, { offset }) {
  const { nodes } = model;
  const { treeEdges, extras } = splitEdges(model.edges ?? []);
  const sizes = new Map(nodes.map(node => [node.id, sizeCaptionedCard(node.label, node.group, TEXT_ROOM)]));
  const { direction, placed, crossSize, mainSizeOf } = orient(nodes, treeEdges, sizes);
  const isDown = direction === 'down';
  const toPoint = ([cross, main]) => (isDown ? [cross, main] : [main, cross]);
  const labelSizeOf = block => (isDown ? block.height : block.width);
  const labels = new Map(nodes.map(node => [node.id, edgeLabelBlock(treeEdges.get(node.id)?.label, LABEL_ROOM[direction])]));

  const { low, size } = spanOf(placed, crossSize);
  const top = 172 + offset;
  const crossStart = isDown ? CONTENT_LEFT + Math.max(0, (CONTENT_WIDTH - size) / 2) : top;
  const lanes = measureLanes(extras, new Map(placed.map(({ id, depth }) => [id, depth])), isDown);
  const gapSizes = gapSizesOf(placed, labels, lanes, labelSizeOf);
  const levels = placeLevels(placed, mainSizeOf, gapSizes, isDown ? top : CONTENT_LEFT);
  const placeAt = start => placed.map(box => ({ ...box, cross: box.cross - low + start, main: levels[box.depth].start, crossSize, mainSize: mainSizeOf(box.id) }));
  const routesOf = boxes => extraEdgeRoutes({ extras, boxes, levels, lanes });
  const labelBoxesOf = routes => routes.map(({ edge, labelSpot }) => labelBox(lanes.labels.get(edge), ...toPoint(labelSpot)));
  const labelLeft = labelBoxesOf(routesOf(placeAt(crossStart))).reduce((left, box) => Math.min(left, box.x), LABEL_MIN_X);
  const boxes = placeAt(crossStart + (isDown ? LABEL_MIN_X - labelLeft : 0));
  const extraRoutes = routesOf(boxes);
  const cards = boxes.flatMap(box => {
    const [x, y] = toPoint([box.cross - crossSize / 2, box.main]);
    const [width, height] = toPoint([crossSize, box.mainSize]);
    return drawCaptionedCard(sizes.get(box.id), { x, y, width, height, color: accentFor(box.depth) });
  });
  const extraLabels = extraRoutes.flatMap(({ edge, labelSpot }) => edgeLabel(lanes.labels.get(edge), ...toPoint(labelSpot)));
  const crossEnd = largest(extraRoutes.flatMap(({ edge, points, labelSpot }) => [labelSpot[0] + (isDown ? lanes.labels.get(edge).width / 2 : 8), ...points.map(([cross]) => cross)]), boxes[0].cross - placed[0].cross + low + size);
  const mainEnd = largest(extraRoutes.flatMap(({ points }) => points.map(([, main]) => main + 10)), levels.at(-1).end);
  const [routesRight, bottom] = toPoint([crossEnd, mainEnd]);
  const right = largest(labelBoxesOf(extraRoutes).map(box => box.x + box.width), routesRight);
  return pageOf({
    elements: [
      ...treeConnectors(boxes, treeEdges, levels, lanes, toPoint),
      ...extraRoutes.map(({ points }) => connector({ points: points.map(toPoint), dash: '6 5' })),
      ...cards,
      ...treeLabels(boxes, labels, labelSizeOf, toPoint),
      ...extraLabels
    ],
    right, bottom
  });
}
