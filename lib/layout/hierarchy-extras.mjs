const CLEARANCE = 8;
const OUTSIDE_LEAD = 20;
const TRUNK_PITCH = 12;
const PORT_INSET = 11;
const PORT_PITCH = 11;

/** Each extra edge owns one lane in the gap under its parent's level and, unless that is the same gap, one above its child's level. */
export function laneOffsetsByGap(extras, depthOf) {
  const counts = [];
  const claim = gap => {
    counts[gap] = (counts[gap] ?? 0) + 1;
    return { gap, lane: counts[gap] - 1 };
  };
  const byEdge = new Map(extras.map(edge => {
    const leaveGap = depthOf.get(edge.from), enterGap = depthOf.get(edge.to) - 1;
    const enter = claim(enterGap);
    return [edge, { enter, leave: leaveGap === enterGap ? enter : claim(leaveGap) }];
  }));
  return { counts, byEdge };
}

const levelsBetween = (parentDepth, childDepth) => {
  const [first, last] = childDepth > parentDepth ? [parentDepth + 1, childDepth - 1] : [childDepth, parentDepth];
  return depth => depth >= first && depth <= last;
};

function trunkCross(boxes, parent, child, used) {
  const isBetween = levelsBetween(parent.depth, child.depth);
  const blockers = boxes.filter(box => isBetween(box.depth)).map(box => [box.cross - box.crossSize / 2, box.cross + box.crossSize / 2]);
  const outside = boxes.reduce((most, box) => Math.max(most, box.cross + box.crossSize / 2), 0) + OUTSIDE_LEAD;
  const candidates = [
    ...[parent, child].flatMap(box => [box.cross - TRUNK_PITCH, box.cross + TRUNK_PITCH]),
    ...blockers.flatMap(([low, high]) => [low - CLEARANCE - 1, high + CLEARANCE + 1]),
    ...Array.from({ length: used.length + 1 }, (_, index) => outside + index * TRUNK_PITCH)
  ];
  const isClear = cross => Math.abs(cross - parent.cross) >= CLEARANCE && Math.abs(cross - child.cross) >= CLEARANCE && blockers.every(([low, high]) => cross <= low - CLEARANCE || cross >= high + CLEARANCE) && used.every(taken => Math.abs(taken - cross) >= 6);
  const detour = cross => Math.abs(cross - parent.cross) + Math.abs(cross - child.cross);
  return candidates.filter(isClear).reduce((best, cross) => (detour(cross) < detour(best) ? cross : best), candidates.at(-1));
}

function portPicker(boxes) {
  const used = new Map();
  return (box, side, towards) => {
    const direction = towards < box.cross ? -1 : 1;
    const key = `${boxes.indexOf(box)}:${side}:${direction}`;
    const count = used.get(key) ?? 0;
    used.set(key, count + 1);
    return box.cross + direction * Math.max(6, box.crossSize / 2 - PORT_INSET - count * PORT_PITCH);
  };
}

const longestRun = points => points.slice(1).map((point, index) => [points[index], point])
  .filter(([[, main], [, nextMain]]) => main === nextMain)
  .reduce((best, run) => (Math.abs(run[1][0] - run[0][0]) > Math.abs(best[1][0] - best[0][0]) ? run : best));

/** Routes extra parent edges between the levels, in [cross, main] coordinates, around the cards of the levels they pass. */
export function extraEdgeRoutes({ extras, boxes, levels, lanes }) {
  const boxById = new Map(boxes.map(box => [box.id, box]));
  const pickPort = portPicker(boxes);
  const used = [];
  const laneAt = ({ gap, lane }) => levels[gap].end + lanes.lead + lane * lanes.pitch;
  return extras.map(edge => {
    const parent = boxById.get(edge.from), child = boxById.get(edge.to);
    const { enter, leave } = lanes.byEdge.get(edge);
    const isSameGap = enter === leave;
    const trunk = isSameGap ? null : trunkCross(boxes, parent, child, used);
    if (trunk != null) used.push(trunk);
    const start = pickPort(parent, 'out', trunk ?? child.cross), end = pickPort(child, 'in', trunk ?? parent.cross);
    const middle = isSameGap
      ? [[start, laneAt(enter)], [end, laneAt(enter)]]
      : [[start, laneAt(leave)], [trunk, laneAt(leave)], [trunk, laneAt(enter)], [end, laneAt(enter)]];
    const points = [[start, parent.main + parent.mainSize], ...middle, [end, child.main]];
    const [runStart, runEnd] = longestRun(points);
    return { edge, points, labelSpot: [(runStart[0] + runEnd[0]) / 2, runStart[1]] };
  });
}
