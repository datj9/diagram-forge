import { round } from './cards.mjs';

const SAMPLES = 160;
const START_GAP = 2;
const END_GAP = 5;

const mix = ([x1, y1], [x2, y2], share) => [x1 + (x2 - x1) * share, y1 + (y2 - y1) * share];
export const isInBox = ([x, y], box, margin = 0) => x > box.x - margin && x < box.x + box.width + margin && y > box.y - margin && y < box.y + box.height + margin;

/** Share of the way along a curve where it leaves `startBox` and where it reaches `endBox`. */
export function clipRange(pointAt, startBox, endBox) {
  let from = 0, to = 1;
  while (from < 1 && startBox && isInBox(pointAt(from), startBox, START_GAP)) from += 1 / SAMPLES;
  while (to > from && endBox && isInBox(pointAt(to), endBox, END_GAP)) to -= 1 / SAMPLES;
  return { from, to };
}

export function clippedQuadratic(start, control, end, startBox, endBox) {
  const pointAt = share => mix(mix(start, control, share), mix(control, end, share), share);
  const { from, to } = clipRange(pointAt, startBox, endBox);
  const innerControl = mix(mix(start, control, from), mix(control, end, from), to);
  const [first, last] = [pointAt(from), pointAt(to)];
  const at = ([x, y]) => `${round(x)},${round(y)}`;
  return { d: `M${at(first)} Q${at(innerControl)} ${at(last)}`, first, last, pointAt: share => pointAt(from + (to - from) * share) };
}
