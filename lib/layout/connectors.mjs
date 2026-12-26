import { path, rect } from '../scene.mjs';
import { blockElement, wrapBlock } from './text-block.mjs';

const CORNER = 8;
const LABEL_SIZE = 12;
const LABEL_ROOM = 150;
const LABEL_PAD = 5;

const round = value => Math.round(value * 10) / 10;
const distance = (from, to) => Math.abs(from.x - to.x) + Math.abs(from.y - to.y);
const towards = (from, to, length) => {
  const span = distance(from, to) || 1;
  return `${round(from.x + ((to.x - from.x) * length) / span)},${round(from.y + ((to.y - from.y) * length) / span)}`;
};

/** SVG path through orthogonal points with rounded corners. */
export function roundedPath(points) {
  const corners = points.slice(1, -1).map((corner, index) => {
    const before = points[index];
    const after = points[index + 2];
    const radius = Math.min(CORNER, distance(before, corner) / 2, distance(corner, after) / 2);
    return ` L${towards(corner, before, radius)} Q${corner.x},${corner.y} ${towards(corner, after, radius)}`;
  });
  const end = points.at(-1);
  return `M${points[0].x},${points[0].y}${corners.join('')} L${end.x},${end.y}`;
}

/** Maps (distance from the box, distance across the line) to canvas points at one end of a route. */
export function endFrame(points, isStart) {
  const [tip, inner] = isStart ? points : [points.at(-1), points.at(-2)];
  const direction = { x: Math.sign(inner.x - tip.x), y: Math.sign(inner.y - tip.y) };
  return {
    at: (along, across = 0) => ({
      x: round(tip.x + direction.x * along - direction.y * across),
      y: round(tip.y + direction.y * along + direction.x * across)
    })
  };
}

export const polyline = points => points.map(({ x, y }, index) => `${index ? 'L' : 'M'}${x},${y}`).join(' ');

/** Wrapped edge label with an optional second, lighter note; its size is what ELK reserves. */
export function connectorLabel(label, note) {
  const main = label ? wrapBlock(label, { size: LABEL_SIZE, room: LABEL_ROOM }) : null;
  const aside = note ? wrapBlock(`[${note}]`, { size: LABEL_SIZE - 1, room: LABEL_ROOM }) : null;
  const blocks = [main, aside].filter(Boolean);
  if (!blocks.length) return null;
  return {
    blocks,
    width: Math.max(...blocks.map(block => block.width)) + 2 * LABEL_PAD,
    height: blocks.reduce((sum, block) => sum + block.height, 0) + 4
  };
}

export function connectorLabelElements(label, frame) {
  if (!label) return [];
  const { elements } = label.blocks.reduce(({ elements: drawn, top }, block) => ({
    elements: [...drawn, blockElement(block, { x: round(frame.x + frame.width / 2), top, anchor: 'middle', fill: 'muted' })],
    top: top + block.height
  }), { elements: [], top: frame.y + 2 });
  return [rect({ ...frame, fill: 'panel' }), ...elements];
}

export const connectorLine = (points, attributes = {}) => path({ d: roundedPath(points), stroke: 'muted', strokeWidth: 'card', ...attributes });
