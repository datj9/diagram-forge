import { CONTENT_LEFT, CONTENT_WIDTH, largest, sum } from './cards.mjs';
import { connector, edgeLabel, edgeLabelBlock } from './connectors.mjs';
import { planRoutes } from './grid-plan.mjs';
import { groupBy } from './ordering.mjs';
import { leftInset, rightInset } from './shapes.mjs';
import { assignTracks } from './tracks.mjs';

const TRACK_PITCH = 14;
const GUTTER_PAD = 20;
const GUTTER_MIN = 52;
const GUTTER_MAX_EXTRA = 80;
const CHANNEL_MIN = 28;
const CHANNEL_PAD = 16;
const LABEL_ROOM = 120;
const ARROW_ROOM = 44;
const PORT_PITCH = 18;
const PORT_MARGIN = 14;
const LOGICAL_PITCH = 100;

const range = count => Array.from({ length: count }, (_, index) => index);

/** Stacks ports around the centre line; a straight edge keeps the centre so it never needs a jog. */
function stackPorts(routes, isAbove, heightOf) {
  const straight = routes.find(route => route.isStraight);
  const ordered = [...routes].sort((first, second) => Number(isAbove(second)) - Number(isAbove(first)) || first.source.row - second.source.row || first.index - second.index);
  const offsets = new Map();
  if (!straight) {
    let edge = -sum(ordered.map(heightOf)) / 2;
    for (const route of ordered) {
      offsets.set(route, edge + heightOf(route) / 2);
      edge += heightOf(route);
    }
    return offsets;
  }
  offsets.set(straight, 0);
  const reachOf = { above: -heightOf(straight) / 2, below: heightOf(straight) / 2 };
  const others = ordered.filter(route => route !== straight);
  for (const route of others.filter(isAbove).reverse()) {
    offsets.set(route, reachOf.above - heightOf(route) / 2);
    reachOf.above -= heightOf(route);
  }
  for (const route of others.filter(route => !isAbove(route))) {
    offsets.set(route, reachOf.below + heightOf(route) / 2);
    reachOf.below += heightOf(route);
  }
  return offsets;
}

const leavesUpward = ({ source, target, channel }) => (channel == null ? target.row < source.row : channel <= source.row);
const arrivesFromAbove = ({ source, target, channel }) => (channel == null ? source.row < target.row : channel <= target.row);

function assignPorts(routes, labels) {
  const leaving = new Map(), entering = new Map();
  for (const siblings of groupBy(routes.filter(({ exit }) => exit === 'right'), route => route.source).values()) {
    stackPorts(siblings, leavesUpward, () => PORT_PITCH).forEach((offset, route) => leaving.set(route, offset));
  }
  for (const siblings of groupBy(routes, route => route.target).values()) {
    stackPorts(siblings, arrivesFromAbove, route => Math.max(PORT_PITCH, labels.get(route).height + 5)).forEach((offset, route) => entering.set(route, offset));
  }
  return { leaving, entering };
}

function growShapes(cells, routes, { leaving, entering }) {
  const reach = new Map();
  for (const route of routes) {
    for (const [cell, offset] of [[route.source, leaving.get(route) ?? 0], [route.target, entering.get(route)]]) reach.set(cell, Math.max(reach.get(cell) ?? 0, Math.abs(offset)));
  }
  const cardWidths = new Map();
  for (const { column, shape } of cells) if (shape.kind !== 'diamond') cardWidths.set(column, Math.max(cardWidths.get(column) ?? 0, shape.width));
  return new Map(cells.map(cell => {
    const { shape, column } = cell;
    const needed = reach.get(cell) ? 2 * (reach.get(cell) + PORT_MARGIN) : 0;
    return [cell, { ...shape, width: shape.kind === 'diamond' ? shape.width : cardWidths.get(column), height: Math.max(shape.height, needed) }];
  }));
}

function channelTracks(routes) {
  const legs = routes.filter(({ channel }) => channel != null).map(route => {
    const { source, target, channel, exit } = route;
    return {
      route, channel,
      start: exit === 'right' ? (source.column + 1) * LOGICAL_PITCH : (source.column + 0.5) * LOGICAL_PITCH,
      end: target.column * LOGICAL_PITCH,
      startSide: source.row < channel ? 'low' : 'high',
      endSide: target.row < channel ? 'low' : 'high'
    };
  });
  return trackGroups(legs, leg => leg.channel);
}

function trackGroups(legs, keyOf) {
  const byKey = new Map([...groupBy(legs, keyOf)].map(([key, members]) => [key, assignTracks(members)]));
  return { countOf: key => byKey.get(key)?.count ?? 0, trackOf: leg => byKey.get(keyOf(leg)).tracks.get(leg), legs };
}

function placeRows(cells, shapes, channels, { top, rowCount, leadOf }) {
  const above = Array(rowCount).fill(0), below = Array(rowCount).fill(0);
  for (const cell of cells) {
    const half = shapes.get(cell).height / 2;
    above[cell.row] = Math.max(above[cell.row], half + (cell.headroom ?? 0));
    below[cell.row] = Math.max(below[cell.row], half);
  }
  const channelTops = [], rowCenters = [];
  let edge = top;
  for (const row of range(rowCount + 1)) {
    const lead = leadOf(row);
    channelTops.push(edge + lead);
    const count = channels.countOf(row);
    const isOuter = row === 0 || row === rowCount;
    edge += lead + (count ? 2 * CHANNEL_PAD + (count - 1) * TRACK_PITCH : isOuter ? 0 : CHANNEL_MIN);
    if (row === rowCount) break;
    rowCenters.push(edge + above[row]);
    edge += above[row] + below[row];
  }
  const channelY = new Map(channels.legs.map(leg => [leg.route, channelTops[leg.channel] + CHANNEL_PAD + channels.trackOf(leg) * TRACK_PITCH]));
  return { rowCenters, channelTops, channelY, bottom: edge };
}

function gutterLegs(routes, ports, { rowCenters, channelY }) {
  return routes.flatMap(route => {
    if (route.isStraight) return [];
    const { source, target, exit, gutter } = route;
    const startY = rowCenters[source.row] + (ports.leaving.get(route) ?? 0);
    const endY = rowCenters[target.row] + ports.entering.get(route);
    if (gutter != null) return [{ route, gutter, start: startY, end: endY, startSide: 'low', endSide: 'high' }];
    const middleY = channelY.get(route);
    const isRightward = target.column > source.column;
    const arrival = { route, gutter: target.column, isArrival: true, start: middleY, end: endY, startSide: isRightward ? 'low' : 'high', endSide: 'high' };
    if (exit !== 'right') return [arrival];
    return [{ route, gutter: source.column + 1, start: startY, end: middleY, startSide: 'low', endSide: isRightward ? 'high' : 'low' }, arrival];
  });
}

function placeColumns(cells, shapes, gutters, routes, labels, { left, width, columnCount }) {
  const columnWidths = Array(columnCount).fill(0);
  for (const cell of cells) columnWidths[cell.column] = Math.max(columnWidths[cell.column], shapes.get(cell).width);
  const labelZones = range(columnCount + 1).map(column => largest(routes.filter(({ target }) => target.column === column).map(route => labels.get(route).width + ARROW_ROOM)));
  const trackZones = range(columnCount + 1).map(gutter => (gutters.countOf(gutter) ? GUTTER_PAD + (gutters.countOf(gutter) - 1) * TRACK_PITCH : 0));
  const base = range(columnCount + 1).map(gutter => {
    const isOuter = gutter === 0 || gutter === columnCount;
    return Math.max(trackZones[gutter] + labelZones[gutter], isOuter ? 0 : GUTTER_MIN);
  });
  const spare = Math.max(0, width - sum(base) - sum(columnWidths));
  const extra = columnCount > 1 ? Math.min(GUTTER_MAX_EXTRA, spare / (columnCount - 1)) : 0;
  const gutterWidths = base.map((size, gutter) => (gutter === 0 || gutter === columnCount ? size : size + extra));
  const columnX = [], gutterX = [];
  let edge = left + (spare - extra * (columnCount - 1)) / 2;
  for (const column of range(columnCount + 1)) {
    const isInner = column > 0 && column < columnCount;
    gutterX.push(edge + GUTTER_PAD + (isInner ? extra / 3 : 0));
    edge += gutterWidths[column];
    if (column === columnCount) break;
    columnX.push(edge);
    edge += columnWidths[column];
  }
  const labelX = labelZones.map((zone, column) => (column < columnCount ? columnX[column] - 8 - zone / 2 : 0));
  return { columnX, columnWidths, gutterX, labelX, right: edge };
}

function routePoints(route, boxes, ports, legX, channelY) {
  const source = boxes.get(route.source), target = boxes.get(route.target);
  const leavingOffset = ports.leaving.get(route) ?? 0, enteringOffset = ports.entering.get(route);
  const sourceY = source.y + source.height / 2, endY = target.y + target.height / 2 + enteringOffset;
  const end = [target.x + leftInset(target, enteringOffset), endY];
  const startY = sourceY + leavingOffset;
  const start = [source.x + source.width - rightInset(source, leavingOffset), startY];
  if (route.isStraight) return [start, end];
  if (route.gutter != null) return [start, [legX.get(route).only, startY], [legX.get(route).only, endY], end];
  const middleY = channelY.get(route), { only, arrival } = legX.get(route);
  const tail = [[arrival, middleY], [arrival, endY], end];
  if (route.exit === 'right') return [start, [only, startY], [only, middleY], ...tail];
  const centerX = source.x + source.width / 2;
  return [[centerX, route.exit === 'bottom' ? source.y + source.height : source.y], [centerX, middleY], ...tail];
}

/**
 * Places cells ({ id, column, row, shape, headroom }) on a grid and routes edges between them without crossing a cell.
 * `leadOf(row)` reserves extra space above a row, e.g. for a lane border.
 */
export function layoutGrid({ cells, edges, top, left = CONTENT_LEFT, width = CONTENT_WIDTH, leadOf = () => 0 }) {
  const rowCount = largest(cells.map(({ row }) => row)) + 1, columnCount = largest(cells.map(({ column }) => column)) + 1;
  const routes = planRoutes(edges, new Map(cells.map(cell => [cell.id, cell])));
  const labels = new Map(routes.map(route => [route, edgeLabelBlock(route.label, LABEL_ROOM)]));
  const ports = assignPorts(routes, labels);
  const shapes = growShapes(cells, routes, ports);
  const rows = placeRows(cells, shapes, channelTracks(routes), { top, rowCount, leadOf });
  const gutters = trackGroups(gutterLegs(routes, ports, rows), leg => leg.gutter);
  const columns = placeColumns(cells, shapes, gutters, routes, labels, { left, width, columnCount });
  const boxes = new Map(cells.map(cell => {
    const shape = shapes.get(cell);
    return [cell, { ...shape, x: columns.columnX[cell.column] + (columns.columnWidths[cell.column] - shape.width) / 2, y: rows.rowCenters[cell.row] - shape.height / 2 }];
  }));
  const legX = new Map();
  for (const leg of gutters.legs) legX.set(leg.route, { ...legX.get(leg.route), [leg.isArrival ? 'arrival' : 'only']: columns.gutterX[leg.gutter] + gutters.trackOf(leg) * TRACK_PITCH });
  return {
    boxes: new Map([...boxes].map(([cell, box]) => [cell.id, box])),
    connectors: routes.map(route => connector({ points: routePoints(route, boxes, ports, legX, rows.channelY) })),
    labels: routes.flatMap(route => edgeLabel(labels.get(route), columns.labelX[route.target.column], rows.rowCenters[route.target.row] + ports.entering.get(route))),
    channelTops: rows.channelTops,
    right: columns.right,
    bottom: rows.bottom
  };
}
