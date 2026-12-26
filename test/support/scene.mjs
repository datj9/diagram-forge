import { buildScene } from '../../lib/forge.mjs';

const flatten = elements => elements.flatMap(element => (element.kind === 'group' ? flatten(element.children) : [element]));

/** Body elements only: the page, panel and header come first in every scene. */
export function bodyOf(model) {
  const scene = buildScene(model);
  return { ...scene, elements: flatten(scene.elements.slice(4)) };
}

const mix = (first, second, share) => first.map((value, axis) => value + (second[axis] - value) * share);
const bezier = (points, share) => (points.length === 1 ? points[0] : bezier(points.slice(1).map((point, index) => mix(points[index], point, share)), share));

/** Points along a path. Arcs are sampled on their ellipse from the centre, which every arc in the layouts shares. */
export function samplePath(d, steps = 24) {
  const samples = [];
  let current = null, start = null;
  for (const [, command, rest] of d.matchAll(/([MLHVQCAZ])([^MLHVQCAZ]*)/g)) {
    const values = (rest.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
    const pairs = Array.from({ length: Math.floor(values.length / 2) }, (_, index) => [values[index * 2], values[index * 2 + 1]]);
    const end = command === 'H' ? [values[0], current[1]] : command === 'V' ? [current[0], values[0]] : command === 'A' ? values.slice(-2) : command === 'Z' ? start : pairs.at(-1);
    if (command === 'M') start = end;
    const controls = command === 'Q' || command === 'C' ? pairs : [end];
    if (current) for (let step = 1; step <= steps; step++) samples.push(bezier([current, ...controls], step / steps));
    else samples.push(end);
    current = end;
  }
  return samples;
}

export const connectorsOf = body => body.elements.filter(({ kind, strokeWidth }) => kind === 'path' && strokeWidth === 'edge');
export const arrowsOf = body => connectorsOf(body).filter(({ arrow }) => arrow);
export const textsOf = body => body.elements.filter(({ kind }) => kind === 'text');
export const findText = (body, content) => textsOf(body).find(({ lines }) => lines.join(' ').includes(content));

const boundsOf = points => {
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

/** Boxes of everything drawn as a node: cards and the outlined shapes. */
export const shapesOf = body => body.elements
  .filter(({ kind, strokeWidth, fill }) => strokeWidth === 'card' && fill === 'panel' && (kind === 'rect' || kind === 'path'))
  .map(element => ({ ...(element.kind === 'rect' ? { x: element.x, y: element.y, width: element.width, height: element.height } : boundsOf(samplePath(element.d))), element }));

const estimatedWidth = ({ lines, size }) => Math.max(...lines.map(content => content.length)) * size * 0.5;

export function extentsOf(body) {
  return body.elements.map(element => {
    if (element.kind === 'path') return boundsOf(samplePath(element.d));
    if (element.kind === 'circle') return { x: element.cx - element.r, y: element.cy - element.r, width: element.r * 2, height: element.r * 2 };
    if (element.kind === 'line') return boundsOf([[element.x1, element.y1], [element.x2, element.y2]]);
    if (element.kind === 'rect') return element;
    const width = estimatedWidth(element);
    const x = element.anchor === 'middle' ? element.x - width / 2 : element.anchor === 'end' ? element.x - width : element.x;
    return { x, y: element.y - element.size, width, height: element.size + (element.lines.length - 1) * (element.lineHeight ?? 0) };
  });
}

export const isInside = ([x, y], box, inset = 2) => x > box.x + inset && x < box.x + box.width - inset && y > box.y + inset && y < box.y + box.height - inset;
export const overlap = (first, second) => first.x < second.x + second.width - 0.5 && second.x < first.x + first.width - 0.5 && first.y < second.y + second.height - 0.5 && second.y < first.y + first.height - 0.5;
