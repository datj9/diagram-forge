import { accentFor, line, rect } from '../scene.mjs';
import { blockText, CONTENT_LEFT, CONTENT_WIDTH, largest, pageOf, round, TEXT, wrapBlock } from './cards.mjs';
import { layoutGrid } from './grid.mjs';
import { dependencyDepths, dependencyOrder, groupBy } from './ordering.mjs';
import { drawShape, sizeShape } from './shapes.mjs';

const DEFAULT_LANE = 'Steps';
const LANE_TITLE_WIDTH = 132;
const LANE_PADDING = 24;
const LONG_FLOW = 7;
const LONG_FLOW_TEXT_ROOM = 112;
const SHAPE_BY_KIND = { decision: 'diamond', start: 'pill', end: 'pill', store: 'cylinder' };

const laneOf = node => node.group || DEFAULT_LANE;

/** Steps no edge touches have no depth, so they queue up in their own lane in model order. */
function columnsOf(nodes, edges) {
  const depths = dependencyDepths(nodes, edges);
  const linked = new Set(edges.flatMap(edge => [edge.from, edge.to]));
  const nextFree = new Map();
  for (const node of nodes) if (linked.has(node.id)) nextFree.set(laneOf(node), Math.max(nextFree.get(laneOf(node)) ?? 0, depths.get(node.id) + 1));
  return new Map(nodes.map(node => {
    if (linked.has(node.id)) return [node.id, depths.get(node.id)];
    const column = nextFree.get(laneOf(node)) ?? 0;
    nextFree.set(laneOf(node), column + 1);
    return [node.id, column];
  }));
}

function laneRows(members, columns, edges) {
  const taken = new Set();
  const rows = new Map();
  for (const node of members) {
    const column = columns.get(node.id);
    const previous = edges.find(edge => edge.to === node.id && rows.has(edge.from) && columns.get(edge.from) < column);
    let row = previous ? rows.get(previous.from) : 0;
    if (taken.has(`${column}:${row}`)) row = 0;
    while (taken.has(`${column}:${row}`)) row += 1;
    taken.add(`${column}:${row}`);
    rows.set(node.id, row);
  }
  return rows;
}

function placeInLanes(nodes, edges) {
  const columns = columnsOf(nodes, edges);
  const ordered = dependencyOrder(nodes, edges);
  const textRoom = largest([...columns.values()]) + 1 >= LONG_FLOW ? LONG_FLOW_TEXT_ROOM : undefined;
  const lanes = [];
  const cells = [];
  let firstRow = 0;
  for (const name of groupBy(nodes, laneOf).keys()) {
    const members = ordered.filter(node => laneOf(node) === name);
    const rows = laneRows(members, columns, edges);
    cells.push(...members.map(node => ({ id: node.id, column: columns.get(node.id), row: firstRow + rows.get(node.id), shape: sizeShape(SHAPE_BY_KIND[node.kind] ?? 'card', node.label, textRoom), lane: lanes.length })));
    lanes.push({ name, firstRow });
    firstRow += largest([...rows.values()]) + 1;
  }
  return { lanes, cells, rowCount: firstRow };
}

function laneElements(lanes, grid, { top, bottom, right }) {
  const tops = lanes.map(({ firstRow }) => (firstRow === 0 ? top : grid.channelTops[firstRow] - LANE_PADDING / 2));
  const width = right - CONTENT_LEFT;
  return [
    rect({ x: CONTENT_LEFT, y: round(top), width: round(width), height: round(bottom - top), radius: 'card', fill: 'none', stroke: 'line' }),
    ...lanes.flatMap(({ name }, index) => {
      const laneTop = tops[index], laneBottom = tops[index + 1] ?? bottom;
      const title = wrapBlock(name, LANE_TITLE_WIDTH - 36, TEXT.card);
      return [
        ...(index ? [line({ x1: CONTENT_LEFT, y1: round(laneTop), x2: round(right), y2: round(laneTop), stroke: 'line' })] : []),
        rect({ x: CONTENT_LEFT + 12, y: round(laneTop + 14), width: 5, height: round(laneBottom - laneTop - 28), fill: accentFor(index) }),
        ...blockText(title, { x: CONTENT_LEFT + 28, y: (laneTop + laneBottom) / 2 + 5 - (title.lines.length - 1) * 9, fill: accentFor(index) })
      ];
    })
  ];
}

export function layoutWorkflow(model, { offset }) {
  const edges = model.edges ?? [];
  const top = 158 + offset;
  const { lanes, cells, rowCount } = placeInLanes(model.nodes, edges);
  const laneStarts = new Set(lanes.map(({ firstRow }) => firstRow));
  const grid = layoutGrid({
    cells, edges, top,
    left: CONTENT_LEFT + LANE_TITLE_WIDTH,
    width: CONTENT_WIDTH - LANE_TITLE_WIDTH - 20,
    leadOf: row => (laneStarts.has(row) || row === rowCount ? LANE_PADDING : 0)
  });
  const right = Math.max(CONTENT_LEFT + CONTENT_WIDTH, grid.right + 20);
  const shapes = cells.flatMap(cell => drawShape(grid.boxes.get(cell.id), { ...grid.boxes.get(cell.id), color: accentFor(cell.lane) }));
  return pageOf({ elements: [...laneElements(lanes, grid, { top, bottom: grid.bottom, right }), ...grid.connectors, ...shapes, ...grid.labels], right, bottom: grid.bottom });
}
