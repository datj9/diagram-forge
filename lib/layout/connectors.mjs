import { path, rect } from '../scene.mjs';
import { centredText, round, TEXT, wrapBlock } from './cards.mjs';

const CORNER = 9;
const PATCH_X = 5;
const PATCH_Y = 2;

const isSame = ([x1, y1], [x2, y2]) => Math.abs(x1 - x2) < 0.05 && Math.abs(y1 - y2) < 0.05;
const isCollinear = ([x1, y1], [x2, y2], [x3, y3]) => (Math.abs(x1 - x2) < 0.05 && Math.abs(x2 - x3) < 0.05) || (Math.abs(y1 - y2) < 0.05 && Math.abs(y2 - y3) < 0.05);

export function simplifyPoints(points) {
  const distinct = points.filter((point, index) => index === 0 || !isSame(point, points[index - 1]));
  return distinct.filter((point, index) => index === 0 || index === distinct.length - 1 || !isCollinear(distinct[index - 1], point, distinct[index + 1]));
}

const towards = ([x1, y1], [x2, y2], distance) => {
  const length = Math.hypot(x2 - x1, y2 - y1);
  return [x1 + (x2 - x1) * distance / length, y1 + (y2 - y1) * distance / length];
};
const at = ([x, y]) => `${round(x)},${round(y)}`;

export function orthogonalPath(points) {
  const corners = simplifyPoints(points);
  const commands = corners.slice(1, -1).map((corner, index) => {
    const before = corners[index], after = corners[index + 2];
    const radius = Math.min(CORNER, Math.hypot(corner[0] - before[0], corner[1] - before[1]) / 2, Math.hypot(after[0] - corner[0], after[1] - corner[1]) / 2);
    return `L${at(towards(corner, before, radius))} Q${at(corner)} ${at(towards(corner, after, radius))}`;
  });
  return [`M${at(corners[0])}`, ...commands, `L${at(corners.at(-1))}`].join(' ');
}

export const connector = ({ points, d = orthogonalPath(points), stroke = 'muted', arrow = true, dash }) => path({ d, stroke, strokeWidth: 'edge', arrow, dash });

export const edgeLabelBlock = (label, room, maxLines = 2) => wrapBlock(label ?? '', room, TEXT.edge, maxLines);
export const labelBox = (block, x, y) => ({
  x: x - block.width / 2 - PATCH_X, y: y - block.height / 2 - PATCH_Y, width: block.width + PATCH_X * 2, height: block.height + PATCH_Y * 2
});

export function edgeLabel(block, x, y) {
  if (block.isEmpty) return [];
  const box = labelBox(block, x, y);
  return [
    rect({ x: round(box.x), y: round(box.y), width: round(box.width), height: round(box.height), fill: 'panel' }),
    ...centredText(block, x, y)
  ];
}

export const boxesOverlap = (first, second, margin = 0) => first.x < second.x + second.width + margin && second.x < first.x + first.width + margin
  && first.y < second.y + second.height + margin && second.y < first.y + first.height + margin;
