import { largest, round } from './cards.mjs';
import { boxesOverlap, labelBox } from './connectors.mjs';
import { clipRange } from './curves.mjs';
import { dependencyOrder, longestCycle } from './ordering.mjs';

const TOP = -Math.PI / 2;
const START_RADII = { rx: 250, ry: 150 };
const GROWTH = 1.05;
const MAX_GROWTH_STEPS = 160;
const CARD_CLEARANCE = 46;
const LABEL_LEAD = 9;
const MARK_SPREAD = 26;
const MIN_CYCLE = 3;

/** A cycle of three or more states becomes the ring; anything else is an open ring in dependency order. */
export function ringOrder(nodes, edges) {
  const cycle = longestCycle(nodes, edges);
  return cycle.length >= MIN_CYCLE ? { order: cycle, isOpen: false } : { order: dependencyOrder(nodes, edges).map(node => node.id), isOpen: true };
}

const pointOn = ({ cx, cy, rx, ry }, angle) => [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
const angleOf = ({ slotCount, isOpen }, slot) => TOP + (2 * Math.PI * (slot + (isOpen ? 1 : 0))) / slotCount;

function labelSpots(ring, angles, block) {
  return [0.5, 0.42, 0.58, 0.34, 0.66].map(share => {
    const angle = angles.from + (angles.to - angles.from) * share;
    const [x, y] = pointOn(ring, angle);
    const slope = Math.hypot(Math.cos(angle) / ring.rx, Math.sin(angle) / ring.ry);
    const [outX, outY] = [Math.cos(angle) / ring.rx / slope, Math.sin(angle) / ring.ry / slope];
    const reach = LABEL_LEAD + Math.abs(outX) * block.width / 2 + Math.abs(outY) * block.height / 2;
    return [x + outX * reach, y + outY * reach];
  });
}

/** The part of the ring between two slots, clipped to the boxes standing on it. */
export function arcBetween(ring, fromSlot, toSlot, fromBox, toBox) {
  const start = angleOf(ring, fromSlot);
  const rawEnd = angleOf(ring, toSlot);
  const end = rawEnd > start ? rawEnd : rawEnd + 2 * Math.PI;
  const { from, to } = clipRange(share => pointOn(ring, start + (end - start) * share), fromBox, toBox);
  const angles = { from: start + (end - start) * from, to: start + (end - start) * to };
  const [first, last] = [pointOn(ring, angles.from), pointOn(ring, angles.to)];
  const isLarge = angles.to - angles.from > Math.PI ? 1 : 0;
  return {
    d: `M${round(first[0])},${round(first[1])} A${round(ring.rx)},${round(ring.ry)} 0 ${isLarge} 1 ${round(last[0])},${round(last[1])}`,
    first, last,
    labelAt: block => labelSpots(ring, angles, block)
  };
}

const boxAt = ([x, y], { width, height }) => ({ x: x - width / 2, y: y - height / 2, width, height });

function measureRing(ring, states, labelFor) {
  const boxes = states.map((state, slot) => boxAt(pointOn(ring, angleOf(ring, slot)), state));
  const pairs = states.map((state, slot) => [slot, (slot + 1) % states.length]).filter(([slot, next]) => slot !== next && !(ring.isOpen && next === 0));
  const labels = pairs.flatMap(([slot, next]) => {
    const block = labelFor(states[slot].id, states[next].id);
    if (!block || block.isEmpty) return [];
    const [x, y] = arcBetween(ring, slot, next, boxes[slot], boxes[next]).labelAt(block)[0];
    return [labelBox(block, x, y)];
  });
  const isClear = boxes.every((box, index) => boxes.slice(index + 1).every(other => !boxesOverlap(box, other, CARD_CLEARANCE)))
    && labels.every((label, index) => boxes.every(box => !boxesOverlap(label, box, 2)) && labels.slice(index + 1).every(other => !boxesOverlap(label, other, 2)));
  return { boxes, labels, isClear };
}

function finishRing(ring, states, { boxes, labels }) {
  const occupied = [...boxes, ...labels, { x: ring.cx - ring.rx, y: ring.cy - ring.ry - (ring.isOpen ? 12 : 0), width: ring.rx * 2, height: ring.ry * 2 }];
  const order = states.map(({ id }) => id);
  const slotAt = angle => (angle - TOP) / (2 * Math.PI) * ring.slotCount - 1;
  const spread = Math.min(MARK_SPREAD / ring.rx, Math.PI / ring.slotCount / 2);
  const markAngles = { start: TOP + spread, end: TOP - spread };
  const withMethods = placed => ({
    ...placed, order,
    marks: { start: pointOn(placed, markAngles.start), end: pointOn(placed, markAngles.end) },
    slotOf: mark => (mark[0] > placed.cx ? slotAt(markAngles.start) : slotAt(markAngles.end)),
    moveBy: ({ x, y }) => withMethods({ ...placed, cx: placed.cx + x, cy: placed.cy + y })
  });
  return withMethods({
    ...ring,
    boxes: new Map(order.map((id, index) => [id, boxes[index]])),
    bounds: {
      left: Math.min(...occupied.map(box => box.x)), top: Math.min(...occupied.map(box => box.y)),
      right: largest(occupied.map(box => box.x + box.width), -Infinity), bottom: largest(occupied.map(box => box.y + box.height), -Infinity)
    }
  });
}

/** Grows the ring until no card or arc label touches another. */
export function placeRing(states, { isOpen, labelFor }) {
  const slotCount = states.length + (isOpen ? 1 : 0);
  let scale = 1;
  let ring, measured;
  for (let step = 0; step < MAX_GROWTH_STEPS; step++) {
    ring = { cx: 0, cy: 0, rx: START_RADII.rx * scale, ry: START_RADII.ry * scale, slotCount, isOpen };
    measured = measureRing(ring, states, labelFor);
    if (measured.isClear) break;
    scale *= GROWTH;
  }
  return finishRing(ring, states, measured);
}
