import { accentFor, circle } from '../scene.mjs';
import { centredText, CONTENT_LEFT, CONTENT_WIDTH, drawCaptionedCard, largest, pageOf, round, sizeCaptionedCard, sum } from './cards.mjs';
import { boxesOverlap, connector, edgeLabel, edgeLabelBlock, labelBox } from './connectors.mjs';
import { clippedQuadratic, isInBox } from './curves.mjs';
import { groupBy } from './ordering.mjs';
import { arcBetween, placeRing, ringOrder } from './ring.mjs';

const TEXT_ROOM = 150;
const MIN_WIDTH = 104;
const LABEL_ROOM = 120;
const SATELLITE_GAP = 120;
const SATELLITE_PITCH = 26;
const MARK_RADIUS = 7;
const BOWS = [0, 40, 80, 130, 180, 240, 320, 420].flatMap(bow => [bow, -bow]);
const CURVE_CHECKS = Array.from({ length: 41 }, (_, step) => step / 40);
const LABEL_SHARES = [0.5, 0.38, 0.62, 0.28, 0.72];

const centerOf = box => [box.x + box.width / 2, box.y + box.height / 2];

function measureStates(nodes) {
  const groups = [...new Set(nodes.map(node => node.group ?? ''))];
  return new Map(nodes.map(node => {
    const content = sizeCaptionedCard(node.label, node.group, TEXT_ROOM);
    return [node.id, { id: node.id, content, width: Math.max(MIN_WIDTH, content.width), height: content.height, color: accentFor(groups.indexOf(node.group ?? '')) }];
  }));
}

/** Distance of every off-ring state from the ring, with the ring or satellite state it hangs off. */
function anchorSatellites(satellites, edges, ringIds) {
  const anchors = new Map(ringIds.map(id => [id, { distance: 0 }]));
  let frontier = ringIds;
  while (frontier.length) {
    const reached = [];
    for (const id of frontier) {
      for (const { from, to } of edges) {
        const other = from === id ? to : to === id ? from : null;
        if (other == null || anchors.has(other)) continue;
        anchors.set(other, { distance: anchors.get(id).distance + 1, anchor: id });
        reached.push(other);
      }
    }
    frontier = reached;
  }
  return satellites.map(({ id }) => ({ id, distance: 1, ...anchors.get(id) }));
}

function spreadColumn(members) {
  const sorted = [...members].sort((first, second) => first.wantedY - second.wantedY);
  const placed = [];
  for (const member of sorted) {
    const previous = placed.at(-1);
    const top = member.wantedY - member.height / 2;
    placed.push({ ...member, y: previous ? Math.max(top, previous.y + previous.height + SATELLITE_PITCH) : top });
  }
  const drift = sum(placed.map(({ y, height, wantedY }) => y + height / 2 - wantedY)) / placed.length;
  return placed.map(member => ({ ...member, y: member.y - drift }));
}

/** States off the main cycle stand in columns left and right of the ring, level with the state they connect to. */
function placeSatellites(satellites, states, ring, edges) {
  const sideOf = new Map();
  const wantedY = new Map([...ring.boxes].map(([id, box]) => [id, box.y + box.height / 2]));
  const load = { left: 0, right: 0 };
  const lighterSide = () => (load.right <= load.left ? 'right' : 'left');
  const sideOfNeighbour = id => edges.map(({ from, to }) => (from === id ? sideOf.get(to) : to === id ? sideOf.get(from) : null)).find(Boolean);
  const members = [...satellites].sort((first, second) => first.distance - second.distance).map(({ id, distance, anchor }) => {
    const anchorBox = ring.boxes.get(anchor);
    const lean = anchorBox ? anchorBox.x + anchorBox.width / 2 - ring.cx : 0;
    const side = sideOf.get(anchor) ?? (Math.abs(lean) > 1 ? (lean > 0 ? 'right' : 'left') : sideOfNeighbour(id) ?? lighterSide());
    load[side] += 1;
    sideOf.set(id, side);
    wantedY.set(id, wantedY.get(anchor) ?? ring.cy);
    return { ...states.get(id), side, distance, wantedY: wantedY.get(id) };
  });
  const boxes = new Map();
  const edgeOf = { left: ring.bounds.left, right: ring.bounds.right };
  for (const column of [...groupBy(members, ({ side, distance }) => `${side}:${distance}`).values()]) {
    const { side } = column[0];
    const width = largest(column.map(member => member.width));
    const x = side === 'right' ? edgeOf.right + SATELLITE_GAP : edgeOf.left - SATELLITE_GAP - width;
    edgeOf[side] = side === 'right' ? x + width : x;
    for (const member of spreadColumn(column)) boxes.set(member.id, { x: x + (width - member.width) / 2, y: member.y, width: member.width, height: member.height });
  }
  return boxes;
}

function bowedControl([startX, startY], [endX, endY], bow) {
  const length = Math.hypot(endX - startX, endY - startY) || 1;
  return [(startX + endX) / 2 - (endY - startY) / length * bow, (startY + endY) / 2 + (endX - startX) / length * bow];
}

/** Ring chords bend towards the centre; when a curve would run through another state, wider bows are tried. */
function curveBetween(edge, boxes, ring) {
  const from = boxes.get(edge.from), to = boxes.get(edge.to);
  const start = centerOf(from), end = centerOf(to);
  const others = [...boxes].filter(([id]) => id !== edge.from && id !== edge.to).map(([, box]) => box);
  const inward = [(start[0] + end[0]) * 0.2 + ring.cx * 0.6, (start[1] + end[1]) * 0.2 + ring.cy * 0.6];
  const isChord = ring.boxes.has(edge.from) && ring.boxes.has(edge.to);
  const controls = [isChord ? inward : [end[0] - (end[0] - start[0]) * 0.45, start[1]], ...BOWS.map(bow => bowedControl(start, end, bow))];
  const hitsOf = curve => others.filter(box => CURVE_CHECKS.some(share => isInBox(curve.pointAt(share), box, 6))).length;
  let best = null, fewestHits = Infinity;
  for (const control of controls) {
    const curve = clippedQuadratic(start, control, end, from, to);
    const hits = hitsOf(curve);
    if (hits < fewestHits) [best, fewestHits] = [curve, hits];
    if (!hits) break;
  }
  return best;
}

function drawTransitions(edges, boxes, ring) {
  const slots = new Map(ring.order.map((id, index) => [id, index]));
  const usedArcs = new Set();
  const cards = [...boxes.values()];
  const labelBoxes = [];
  const transitions = edges.map(edge => {
    const from = boxes.get(edge.from), to = boxes.get(edge.to);
    const isNext = slots.has(edge.from) && slots.has(edge.to) && (slots.get(edge.from) + 1) % ring.slotCount === slots.get(edge.to);
    if (isNext && !usedArcs.has(edge.from)) {
      usedArcs.add(edge.from);
      return { edge, isArc: true, ...arcBetween(ring, slots.get(edge.from), slots.get(edge.to), from, to) };
    }
    return { edge, ...curveBetween(edge, boxes, ring) };
  });
  const place = ({ edge, isArc, labelAt, pointAt }) => {
    const block = edgeLabelBlock(edge.label, LABEL_ROOM);
    if (block.isEmpty) return [];
    const spots = isArc ? labelAt(block) : LABEL_SHARES.map(pointAt);
    const isFree = ([x, y]) => [...cards, ...labelBoxes].every(box => !boxesOverlap(labelBox(block, x, y), box, 2));
    const [x, y] = spots.find(isFree) ?? spots[0];
    labelBoxes.push(labelBox(block, x, y));
    return isArc ? centredText(block, x, y) : edgeLabel(block, x, y);
  };
  const labels = [...transitions.filter(({ isArc }) => isArc), ...transitions.filter(({ isArc }) => !isArc)].flatMap(place);
  const curvePoints = transitions.filter(({ isArc }) => !isArc).flatMap(({ pointAt }) => CURVE_CHECKS.map(pointAt)).map(([x, y]) => ({ x, y, width: 0, height: 0 }));
  return { connectors: transitions.map(({ d }) => connector({ d })), labels, extents: [...labelBoxes, ...curvePoints] };
}

/** An open lifecycle keeps a slot free at the top of the ring for its start and end marks. */
function drawMarks(ring, boxes, edges) {
  if (!ring.isOpen) return [];
  const first = ring.order[0], last = ring.order.at(-1);
  const { start, end } = ring.marks;
  const markBox = ([x, y], radius) => ({ x: x - radius, y: y - radius, width: radius * 2, height: radius * 2 });
  const isTerminal = !edges.some(edge => edge.from === last);
  const startArc = arcBetween(ring, ring.slotOf(start), 0, markBox(start, MARK_RADIUS), boxes.get(first));
  const elements = [connector({ d: startArc.d }), circle({ cx: round(start[0]), cy: round(start[1]), r: MARK_RADIUS, fill: 'ink' })];
  if (!isTerminal) return elements;
  const endArc = arcBetween(ring, ring.order.length - 1, ring.slotOf(end), boxes.get(last), markBox(end, MARK_RADIUS + 3));
  return [
    ...elements, connector({ d: endArc.d }),
    circle({ cx: round(end[0]), cy: round(end[1]), r: MARK_RADIUS + 3, fill: 'panel', stroke: 'ink', strokeWidth: 'card' }),
    circle({ cx: round(end[0]), cy: round(end[1]), r: MARK_RADIUS - 2, fill: 'ink' })
  ];
}

export function layoutLifecycle(model, { offset }) {
  const { nodes } = model, edges = model.edges ?? [];
  const states = measureStates(nodes);
  const { order, isOpen } = ringOrder(nodes, edges);
  const labelByArc = new Map(edges.map(edge => [JSON.stringify([edge.from, edge.to]), edgeLabelBlock(edge.label, LABEL_ROOM)]));
  const ring = placeRing(order.map(id => states.get(id)), { isOpen, labelFor: (from, to) => labelByArc.get(JSON.stringify([from, to])) });
  const onRing = new Set(order);
  const satellites = anchorSatellites(nodes.filter(node => !onRing.has(node.id)), edges, order);
  const boxes = new Map([...ring.boxes, ...placeSatellites(satellites, states, ring, edges)]);
  const extents = [...boxes.values(), ...drawTransitions(edges, boxes, ring).extents, { x: ring.bounds.left, y: ring.bounds.top, width: ring.bounds.right - ring.bounds.left, height: ring.bounds.bottom - ring.bounds.top }];
  const left = Math.min(...extents.map(box => box.x)), top = Math.min(...extents.map(box => box.y));
  const width = largest(extents.map(box => box.x + box.width - left)), height = largest(extents.map(box => box.y + box.height - top));
  const shift = { x: CONTENT_LEFT + Math.max(0, (CONTENT_WIDTH - width) / 2) - left, y: 166 + offset - top };
  const moved = new Map([...boxes].map(([id, box]) => [id, { ...box, x: box.x + shift.x, y: box.y + shift.y }]));
  const movedRing = ring.moveBy(shift);
  const { connectors, labels } = drawTransitions(edges, moved, movedRing);
  const cards = nodes.flatMap(node => drawCaptionedCard(states.get(node.id).content, { ...moved.get(node.id), color: states.get(node.id).color, radius: 'panel' }));
  return pageOf({ elements: [...connectors, ...drawMarks(movedRing, moved, edges), ...cards, ...labels], right: left + shift.x + width, bottom: top + shift.y + height });
}
