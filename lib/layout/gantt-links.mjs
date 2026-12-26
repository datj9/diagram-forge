const EDGE_INSET = 11;
const BAR_CLEARANCE = 8;
const LANE_OFFSETS = [0, -5, 5];
const SIDE_STEP = 5;
const MAX_SIDE_STEPS = 3;

const round = value => Math.round(value * 10) / 10;
const middleX = frame => frame.x + frame.width / 2;
const exitX = frame => round(Math.max(middleX(frame), frame.x + frame.width - EDGE_INSET));
const entryX = frame => round(Math.min(middleX(frame), frame.x + EDGE_INSET));
const isStraightDrop = (x, frame) => x >= entryX(frame) && x <= Math.min(entryX(frame) + EDGE_INSET, exitX(frame));
const isBlocked = (x, frame) => x > frame.x - BAR_CLEARANCE && x < frame.x + frame.width + BAR_CLEARANCE;

/** x beside a bar, on the side with the shorter detour; earlier links around the same side push it outwards. */
function sideStep(frame, { row, currentX, targetX }, usedSides) {
  const costOf = x => Math.abs(x - currentX) + Math.abs(x - targetX);
  const left = frame.x - BAR_CLEARANCE;
  const right = frame.x + frame.width + BAR_CLEARANCE;
  const isLeft = costOf(left) < costOf(right);
  const side = `${row}${isLeft ? 'left' : 'right'}`;
  const extra = (usedSides.filter(used => used === side).length % MAX_SIDE_STEPS) * SIDE_STEP;
  usedSides.push(side);
  return round(isLeft ? left - extra : right + extra);
}

/** y of a horizontal run in the gap above `lowerRow`, on the first lane no earlier run overlaps. */
function laneY(frames, lowerRow, [startX, endX], usedLanes) {
  const [left, right] = [Math.min(startX, endX), Math.max(startX, endX)];
  const isFree = lane => !usedLanes.some(used => used.lowerRow === lowerRow && used.lane === lane && used.left <= right + SIDE_STEP && used.right >= left - SIDE_STEP);
  const lane = Math.max(0, LANE_OFFSETS.findIndex((_, index) => isFree(index)));
  usedLanes.push({ lowerRow, lane, left, right });
  const above = frames[lowerRow - 1];
  return round((above.y + above.height + frames[lowerRow].y) / 2 + LANE_OFFSETS[lane]);
}

/**
 * Orthogonal finish-to-start routes. `frames` holds one bar per row in drawing order, `links` are { from, to } rows.
 * Routes run through the gaps between rows and step around every bar on the way.
 */
export function dependencyRoutes(frames, links) {
  const usedLanes = [];
  const usedSides = [];
  return links.map(({ from, to }) => {
    const step = to > from ? 1 : -1;
    const targetX = entryX(frames[to]);
    const points = [{ x: exitX(frames[from]), y: frames[from].y + (step > 0 ? frames[from].height : 0) }];
    for (let row = from + step; row !== to + step; row += step) {
      const currentX = points.at(-1).x;
      const detour = () => (isBlocked(currentX, frames[row]) ? sideStep(frames[row], { row, currentX, targetX }, usedSides) : currentX);
      const landing = () => (isStraightDrop(currentX, frames[to]) ? currentX : targetX);
      const nextX = row === to ? landing() : detour();
      if (nextX === currentX) continue;
      const jogY = laneY(frames, step > 0 ? row : row + 1, [currentX, nextX], usedLanes);
      points.push({ x: currentX, y: jogY }, { x: nextX, y: jogY });
    }
    return [...points, { x: points.at(-1).x, y: frames[to].y + (step > 0 ? 0 : frames[to].height) }];
  });
}
