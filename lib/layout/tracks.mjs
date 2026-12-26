const TOUCH = 8;
const COLLINEAR_COST = 20;

const spanOf = leg => [Math.min(leg.start, leg.end), Math.max(leg.start, leg.end)];
const isInside = (position, [low, high]) => position > low + 0.5 && position < high - 0.5;
const ends = leg => [{ position: leg.start, side: leg.startSide }, { position: leg.end, side: leg.endSide }];

/** Crossings and shared runs caused by putting `first` on a lower track than `second`. */
function orderCost(first, second) {
  let cost = 0;
  const firstSpan = spanOf(first), secondSpan = spanOf(second);
  for (const { position, side } of ends(first)) if (side === 'high' && isInside(position, secondSpan)) cost += 1;
  for (const { position, side } of ends(second)) if (side === 'low' && isInside(position, firstSpan)) cost += 1;
  for (const mine of ends(first)) {
    for (const theirs of ends(second)) {
      if (mine.side === 'high' && theirs.side === 'low' && Math.abs(mine.position - theirs.position) < TOUCH) cost += COLLINEAR_COST;
    }
  }
  return cost;
}

const areClose = (first, second) => {
  const [firstLow, firstHigh] = spanOf(first), [secondLow, secondHigh] = spanOf(second);
  return firstLow < secondHigh + TOUCH && secondLow < firstHigh + TOUCH;
};

/**
 * Gives every leg in one gutter or channel its own parallel track, ordered to avoid crossings.
 * A leg is { start, end, startSide, endSide }: positions along the gutter, and the side ('low' | 'high') its neighbours attach on.
 */
export function assignTracks(legs) {
  const order = [...legs];
  for (let pass = 0; pass < order.length; pass++) {
    let isSettled = true;
    for (let index = 1; index < order.length; index++) {
      if (orderCost(order[index], order[index - 1]) < orderCost(order[index - 1], order[index])) {
        [order[index - 1], order[index]] = [order[index], order[index - 1]];
        isSettled = false;
      }
    }
    if (isSettled) break;
  }
  const tracks = new Map();
  let count = 0;
  order.forEach((leg, index) => {
    let track = 0;
    for (let earlier = 0; earlier < index; earlier++) {
      if (areClose(order[earlier], leg)) track = Math.max(track, tracks.get(order[earlier]) + 1);
    }
    tracks.set(leg, track);
    count = Math.max(count, track + 1);
  });
  return { tracks, count };
}
