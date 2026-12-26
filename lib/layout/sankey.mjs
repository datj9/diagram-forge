import { sankey as createSankey } from 'd3-sankey';
import { accentFor, path, rect } from '../scene.mjs';
import { CANVAS_WIDTH } from './constants.mjs';
import { blockElement, wrapBlock } from './text-block.mjs';

const TOP = 176;
const SIDE = 76;
const SIDE_LABEL_ROOM = 170;
const LABEL_GAP = 12;
const NODE_WIDTH = 16;
const MIN_COLUMN_GAP = 190;
const NODE_PADDING = 24;
const LABEL_PADDING = 12;
const FLOW_HEIGHT = 300;
const MIN_NODE_HEIGHT = 2;
const RIBBON_OPACITY = 0.38;
const LABEL_LOOK = { size: 14, lineHeight: 18 };
const AMOUNT_LOOK = { size: 12, lineHeight: 16 };

const round = value => Math.round(value * 100) / 100;

/** 12345.678 -> "12,345.68"; values under 0.01 keep two significant digits. */
export function formatAmount(value) {
  const rounded = Math.abs(value) >= 0.01 ? round(value) : Number(value.toPrecision(2));
  const [whole, fraction] = String(rounded).split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction ? `.${fraction}` : ''}`;
}

/** Column of each node: as early as its sources allow, except that nodes with no outflow sit in the last column. */
function columnsOf(nodes, links) {
  const column = new Map(nodes.map(({ id }) => [id, 0]));
  for (let pass = 0; pass < nodes.length; pass++) {
    for (const { from, to } of links) column.set(to, Math.max(column.get(to), column.get(from) + 1));
  }
  const last = Math.max(...column.values());
  const sources = new Set(links.map(({ from }) => from));
  return { last, column: new Map([...column].map(([id, depth]) => [id, sources.has(id) ? depth : last])) };
}

/** Splits links that skip columns at invisible waypoints, so no ribbon has to run across a node in between. */
function splitLinks(links, column, keyOf) {
  return links.map(({ from, to, value }, linkIndex) => {
    const first = column.get(from);
    const waypoints = Array.from({ length: column.get(to) - first - 1 }, (_, step) => ({ key: `via${linkIndex}-${step}`, column: first + step + 1 }));
    const stops = [keyOf.get(from), ...waypoints.map(({ key }) => key), keyOf.get(to)];
    return { value, waypoints, segments: stops.slice(1).map((target, step) => ({ source: stops[step], target, value })) };
  });
}

function sizeLabels(nodes, links) {
  return nodes.map(({ id, label }) => {
    const sumOf = end => links.filter(link => link[end] === id).reduce((sum, { value }) => sum + value, 0);
    const amount = Math.max(sumOf('from'), sumOf('to'));
    return { label: wrapBlock(label, { ...LABEL_LOOK, room: SIDE_LABEL_ROOM - LABEL_GAP }), amount: wrapBlock(formatAmount(amount), { ...AMOUNT_LOOK, room: SIDE_LABEL_ROOM - LABEL_GAP, maxLines: 1 }) };
  });
}

const labelHeight = ({ label, amount }) => label.height + amount.height;

function frameFor(column, last, waypointColumns, labels, top) {
  const counts = Array.from({ length: last + 1 }, (_, index) => [...column.values(), ...waypointColumns].filter(value => value === index).length);
  const padding = Math.max(NODE_PADDING, ...labels.map(labelHeight)) + LABEL_PADDING;
  const inner = Math.max(CANVAS_WIDTH - 2 * (SIDE + SIDE_LABEL_ROOM), last * MIN_COLUMN_GAP + NODE_WIDTH);
  const left = SIDE + SIDE_LABEL_ROOM;
  const flowTop = top + Math.max(...labels.map(labelHeight));
  return { padding, width: inner + 2 * left, extent: [[left, flowTop], [left + inner, flowTop + FLOW_HEIGHT + (Math.max(...counts) - 1) * padding]] };
}

/** Outline of one ribbon through all its segments, as a filled shape. */
function ribbonPath(segments) {
  const half = Math.max(0.5, segments[0].width / 2);
  const edgePoints = segments.flatMap(({ source, target, y0, y1 }) => [{ x: source.x1, y: y0 }, { x: target.x0, y: y1 }]);
  const trace = (points, shift) => points.map(({ x, y }, index) => {
    if (index === 0) return `${round(x)},${round(y + shift)}`;
    const previous = points[index - 1];
    const middle = round((previous.x + x) / 2);
    return `C${middle},${round(previous.y + shift)} ${middle},${round(y + shift)} ${round(x)},${round(y + shift)}`;
  }).join(' ');
  return `M${trace(edgePoints, -half)} L${trace(edgePoints.toReversed(), half)} Z`;
}

function nodeElements(node, { label, amount }, last, color) {
  const height = Math.max(MIN_NODE_HEIGHT, node.y1 - node.y0);
  const total = label.height + amount.height;
  const isFirst = node.column === 0;
  const isSide = isFirst || node.column === last;
  const spot = isSide
    ? { x: isFirst ? node.x0 - LABEL_GAP : node.x1 + LABEL_GAP, top: (node.y0 + node.y1) / 2 - total / 2, anchor: isFirst ? 'end' : 'start' }
    : { x: (node.x0 + node.x1) / 2, top: node.y0 - total - 3, anchor: 'middle' };
  const x = round(spot.x);
  return {
    bar: rect({ x: round(node.x0), y: round(node.y0), width: round(node.x1 - node.x0), height: round(height), fill: color }),
    texts: [
      blockElement(label, { x, top: spot.top, anchor: spot.anchor, fill: 'ink', weight: 700, halo: 'panel' }),
      blockElement(amount, { x, top: spot.top + label.height, anchor: spot.anchor, fill: 'muted', halo: 'panel' })
    ]
  };
}

export function layoutSankey({ nodes, links }, { offset }) {
  const { column, last } = columnsOf(nodes, links);
  const labels = sizeLabels(nodes, links);
  const keyOf = new Map(nodes.map(({ id }, index) => [id, `node${index}`]));
  const split = splitLinks(links, column, keyOf);
  const waypoints = split.flatMap(link => link.waypoints);
  const { padding, width, extent } = frameFor(column, last, waypoints.map(waypoint => waypoint.column), labels, TOP + offset);
  const graph = createSankey()
    .nodeId(({ key }) => key)
    .nodeAlign(node => node.column)
    .nodeWidth(NODE_WIDTH)
    .nodePadding(padding)
    .iterations(32)
    .extent(extent)({
      nodes: [...nodes.map(({ id }) => ({ key: keyOf.get(id), column: column.get(id) })), ...waypoints.map(waypoint => ({ ...waypoint }))],
      links: split.flatMap(({ segments }) => segments)
    });
  const colorOf = new Map(nodes.map(({ id }, index) => [id, accentFor(index)]));
  const drawn = nodes.map(({ id }, index) => nodeElements(graph.nodes[index], labels[index], last, colorOf.get(id)));
  return {
    width,
    height: Math.ceil(extent[1][1]) + 80,
    elements: [
      ...split.map(({ segments }, index) => path({ d: ribbonPath(segments), fill: colorOf.get(links[index].from), opacity: RIBBON_OPACITY })),
      ...drawn.map(({ bar }) => bar),
      ...drawn.flatMap(({ texts }) => texts)
    ]
  };
}
