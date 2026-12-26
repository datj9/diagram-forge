import { readFileSync } from 'node:fs';
import { buildScene } from '../../lib/forge.mjs';
import { fontSpec } from '../../lib/font-metrics/metrics.mjs';
import { measure } from '../../lib/text.mjs';

export const readModel = relative => JSON.parse(readFileSync(new URL(`../../${relative}`, import.meta.url), 'utf8'));
export const flatten = elements => elements.flatMap(element => (element.kind === 'group' ? flatten(element.children) : [element]));
export const sceneOf = model => {
  const scene = buildScene(model);
  return { ...scene, elements: flatten(scene.elements) };
};

export function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

const TEXT_START = { start: 0, middle: 0.5, end: 1 };
/** Estimated box of a text element. */
export function textBox({ x, y, lines, size, weight = 400, font = 'body', anchor = 'start', lineHeight = 0 }) {
  const width = Math.max(...lines.map(line => measure(line, fontSpec({ font, size, weight }))));
  return { x: x - width * TEXT_START[anchor], y: y - size * 0.75, width, height: size + (lines.length - 1) * lineHeight };
}

export const overlaps = (first, second, slack = 0) => first.x + slack < second.x + second.width && second.x + slack < first.x + first.width
  && first.y + slack < second.y + second.height && second.y + slack < first.y + first.height;

export const pairsOf = list => list.flatMap((first, index) => list.slice(index + 1).map(second => [first, second]));

/** Corner points of an orthogonal rounded path: every coordinate pair it names. */
export const pathPoints = ({ d }) => [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));

export const crossesBox = (points, box, inset = 1) => points.slice(1).some((point, index) => {
  const previous = points[index];
  return Math.min(point.x, previous.x) < box.x + box.width - inset && Math.max(point.x, previous.x) > box.x + inset
    && Math.min(point.y, previous.y) < box.y + box.height - inset && Math.max(point.y, previous.y) > box.y + inset;
});

export const touchesBox = ({ x, y }, box, tolerance = 0.21) => {
  const isWithin = x >= box.x - tolerance && x <= box.x + box.width + tolerance && y >= box.y - tolerance && y <= box.y + box.height + tolerance;
  const gaps = [x - box.x, box.x + box.width - x, y - box.y, box.y + box.height - y].map(Math.abs);
  return isWithin && Math.min(...gaps) <= tolerance;
};

function boundsOf(element) {
  if (element.kind === 'text') return textBox(element);
  if (element.kind === 'rect') return element;
  if (element.kind === 'circle') return { x: element.cx - element.r, y: element.cy - element.r, width: 2 * element.r, height: 2 * element.r };
  const points = element.kind === 'line' ? [{ x: element.x1, y: element.y1 }, { x: element.x2, y: element.y2 }] : pathPoints(element);
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

/** Elements that leave the body panel; the first two are the page and the panel itself. */
export function outsidePanel({ width, height, elements }) {
  return elements.slice(2).filter(element => {
    const box = boundsOf(element.kind === 'path' ? { ...element, d: element.d.replace(/A[\d.]+,[\d.]+/g, '') } : element);
    return !(box.x >= 32 && box.y >= 28 && box.x + box.width <= width - 32 && box.y + box.height <= height - 28);
  });
}

export const textsOf = scene => scene.elements.filter(({ kind }) => kind === 'text');
export const linesOf = scene => textsOf(scene).flatMap(({ lines }) => lines);
