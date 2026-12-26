const GAP = 7;
const DOT_CLEARANCE = 2;
const LABEL_CLEARANCE = 3;
const RINGS = [0, 12, 26, 42, 60, 82, 108, 138, 172, 210, 255, 310, 370, 440, 520, 610, 700];
const ANGLES = 24;
const REFINEMENT_PASSES = 6;
const COST = { leader: 40, leaderThroughLabel: 400, leaderThroughDot: 300, crossedLeaders: 120, onGuide: 80, preference: 2 };
// Ring 0 is tried in reading preference: right, left, above, below, then diagonals.
const TOUCHING = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 1], [-1, -1], [-1, 1]];

const overlaps = (first, second) => first.x < second.x + second.width && second.x < first.x + first.width
  && first.y < second.y + second.height && second.y < first.y + first.height;
const isInside = (box, area) => box.x >= area.x && box.y >= area.y && box.x + box.width <= area.x + area.width && box.y + box.height <= area.y + area.height;
const grow = ({ x, y, width, height }, margin) => ({ x: x - margin, y: y - margin, width: width + 2 * margin, height: height + 2 * margin });
const nearestOn = (box, { x, y }) => ({ x: Math.min(Math.max(x, box.x), box.x + box.width), y: Math.min(Math.max(y, box.y), box.y + box.height) });
const countOf = (list, isMatch) => list.reduce((count, entry) => count + (isMatch(entry) ? 1 : 0), 0);

/** Clips the segment against the box (Liang-Barsky); true when a part of it lies inside. */
function segmentHits({ from, to }, box) {
  const run = { x: to.x - from.x, y: to.y - from.y };
  const sides = [[-run.x, from.x - box.x], [run.x, box.x + box.width - from.x], [-run.y, from.y - box.y], [run.y, box.y + box.height - from.y]];
  let [enter, leave] = [0, 1];
  for (const [slope, room] of sides) {
    if (slope === 0 && room <= 0) return false;
    if (slope < 0) enter = Math.max(enter, room / slope);
    if (slope > 0) leave = Math.min(leave, room / slope);
  }
  return enter < leave;
}

const turn = (start, end, point) => Math.sign((end.x - start.x) * (point.y - start.y) - (end.y - start.y) * (point.x - start.x));
const segmentsCross = (first, second) => turn(first.from, first.to, second.from) !== turn(first.from, first.to, second.to)
  && turn(second.from, second.to, first.from) !== turn(second.from, second.to, first.to);

function leaderTo(box, point, radius) {
  const to = nearestOn(box, point);
  const length = Math.hypot(to.x - point.x, to.y - point.y);
  const start = Math.min(1, (radius + 1) / length);
  return { from: { x: point.x + (to.x - point.x) * start, y: point.y + (to.y - point.y) * start }, to };
}

function boxesAround(point, radius) {
  const { width, height } = point;
  const boxAt = ([directionX, directionY], ring) => {
    const reach = radius + GAP + ring;
    return { x: point.x + directionX * (reach + width / 2) - width / 2, y: point.y + directionY * (reach + height / 2) - height / 2, width, height };
  };
  const touching = TOUCHING.map((direction, rank) => ({ ...boxAt(direction, 0), rank, leader: null }));
  const distant = RINGS.slice(1).flatMap(ring => Array.from({ length: ANGLES }, (_, step) => {
    const angle = (step / ANGLES) * 2 * Math.PI;
    const box = boxAt([Math.cos(angle), Math.sin(angle)], ring);
    return { ...box, rank: 0, leader: leaderTo(box, point, radius) };
  }));
  return [...touching, ...distant];
}

/** Every position on a grid over the area; only used when nothing near the point is free. */
function gridBoxes(point, area, radius) {
  const { width, height } = point;
  const boxes = [];
  for (let y = area.y; y + height <= area.y + area.height; y += 6) {
    for (let x = area.x; x + width <= area.x + area.width; x += 12) {
      const box = { x, y, width, height, rank: 0 };
      boxes.push({ ...box, leader: leaderTo(box, point, radius) });
    }
  }
  return boxes;
}

function costOf(box, point, { others, dots, blocked, guides }) {
  const nearest = nearestOn(box, point);
  const leaders = others.map(({ leader }) => leader).filter(Boolean);
  const boxCost = Math.hypot(nearest.x - point.x, nearest.y - point.y)
    + box.rank * COST.preference
    + COST.leaderThroughLabel * countOf(leaders, leader => segmentHits(leader, box))
    + COST.onGuide * countOf(guides, guide => segmentHits(guide, box));
  if (!box.leader) return boxCost;
  return boxCost + COST.leader
    + COST.leaderThroughLabel * countOf([...others, ...blocked], label => segmentHits(box.leader, label))
    + COST.leaderThroughDot * countOf(dots, dot => segmentHits(box.leader, dot))
    + COST.crossedLeaders * countOf(leaders, leader => segmentsCross(leader, box.leader));
}

function bestBox(point, candidates, scene) {
  const solid = [...scene.dots, scene.ownDot, ...scene.blocked, ...scene.others.map(other => grow(other, LABEL_CLEARANCE))];
  return candidates
    .filter(box => !solid.some(other => overlaps(box, other)))
    .map(box => ({ box, cost: costOf(box, point, scene) }))
    .reduce((best, option) => (best && best.cost <= option.cost ? best : option), null)?.box;
}

/**
 * Finds a spot for every label so that it overlaps no point, no other label and no `blocked` box.
 *   points  [{ x, y, width, height }]   point centre and label size
 *   guides  [{ from, to }]              lines a label should rather not sit on
 * Returns [{ x, y, width, height, leader }] in the same order; leader is a line for labels moved away from their point.
 */
export function placePointLabels(points, { area, blocked, radius, guides = [] }) {
  const dots = points.map(({ x, y }) => grow({ x, y, width: 0, height: 0 }, radius + DOT_CLEARANCE));
  const candidates = points.map(point => boxesAround(point, radius).filter(box => isInside(box, area)));
  const place = (boxes, index) => {
    const point = points[index];
    const scene = { others: boxes.filter((box, other) => box && other !== index), dots: dots.filter((_, other) => other !== index), ownDot: dots[index], blocked, guides };
    const box = bestBox(point, candidates[index], scene) ?? bestBox(point, gridBoxes(point, area, radius), scene);
    if (!box) throw new Error('quadrant labels do not fit; use shorter labels or fewer items.');
    return boxes.with(index, box);
  };
  const crowding = points.map(point => countOf(points, other => Math.hypot(other.x - point.x, other.y - point.y) < 90));
  const order = points.map((_, index) => index).sort((first, second) => crowding[first] - crowding[second] || first - second);
  const passes = Array.from({ length: REFINEMENT_PASSES }, () => order).flat();
  return passes.reduce(place, points.map(() => null));
}
