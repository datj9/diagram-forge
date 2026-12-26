const CORNER = 8;
export const round = value => Math.round(value * 10) / 10;

const isTurn = ([px, py], [cx, cy], [nx, ny]) => !((px === cx && cx === nx) || (py === cy && cy === ny));

export function simplify(points) {
  const distinct = points.filter((point, index) => index === 0 || point[0] !== points[index - 1][0] || point[1] !== points[index - 1][1]);
  return distinct.filter((point, index) => index === 0 || index === distinct.length - 1 || isTurn(distinct[index - 1], point, distinct[index + 1]));
}

const snap = (value, anchor) => (Math.abs(value - anchor) < 1 ? anchor : value);

// elkjs leaves sub-pixel steps on some long edges; squaring from the arrowhead back keeps shared arrowheads in one place.
export const squareUp = points => points.reduceRight((squared, [x, y]) => {
  const [next] = squared;
  return [next ? [snap(x, next[0]), snap(y, next[1])] : [x, y], ...squared];
}, []);

export function elbowPath(points) {
  let d = `M${round(points[0][0])} ${round(points[0][1])}`;
  for (let index = 1; index < points.length - 1; index++) {
    const [px, py] = points[index - 1], [cx, cy] = points[index], [nx, ny] = points[index + 1];
    const r = Math.min(CORNER, Math.hypot(cx - px, cy - py) / 2, Math.hypot(nx - cx, ny - cy) / 2);
    if (r < 0.5) continue;
    const inX = cx - Math.sign(cx - px) * r, inY = cy - Math.sign(cy - py) * r;
    const outX = cx + Math.sign(nx - cx) * r, outY = cy + Math.sign(ny - cy) * r;
    d += ` L${round(inX)} ${round(inY)} Q${round(cx)} ${round(cy)}, ${round(outX)} ${round(outY)}`;
  }
  const [lx, ly] = points[points.length - 1];
  return `${d} L${round(lx)} ${round(ly)}`;
}

export const segmentsOf = points => points.slice(1).map((point, index) => [points[index], point]);

export const crossesBox = (points, box) => segmentsOf(points).some(([[x1, y1], [x2, y2]]) =>
  Math.min(x1, x2) < box.x + box.w && Math.max(x1, x2) > box.x && Math.min(y1, y2) < box.y + box.h && Math.max(y1, y2) > box.y);
