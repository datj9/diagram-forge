import { path } from '../scene.mjs';
import { cardRect, centredText, round, TEXT, wrapBlock } from './cards.mjs';

const TEXT_ROOM = 160;
const POINT = 20;
const CAP = 9;

const flat = () => 0;
const outline = (d, color) => path({ d, fill: 'panel', stroke: color, strokeWidth: 'card' });
const polygon = points => `M${points.map(([x, y]) => `${round(x)},${round(y)}`).join(' L')} Z`;
const slope = (dy, height) => Math.abs(dy) / (height / 2);

/**
 * `leftInset` / `rightInset` say how far inside the bounding box the outline sits at vertical distance dy from the centre,
 * so a connector ends on the outline instead of on the box.
 */
const SHAPES = {
  card: {
    padX: 32, padY: 32, minWidth: 132,
    draw: ({ x, y, width, height, color }) => [cardRect({ x, y, width, height, color })],
    leftInset: flat, rightInset: flat
  },
  pill: {
    padX: 48, padY: 28, minWidth: 110,
    draw: ({ x, y, width, height, color }) => {
      const radius = height / 2;
      return [outline(`M${round(x + radius)},${round(y)} H${round(x + width - radius)} A${round(radius)},${round(radius)} 0 0 1 ${round(x + width - radius)},${round(y + height)} H${round(x + radius)} A${round(radius)},${round(radius)} 0 0 1 ${round(x + radius)},${round(y)} Z`, color)];
    },
    leftInset: (dy, { height }) => height / 2 - Math.sqrt(Math.max(0, (height / 2) ** 2 - dy ** 2)),
    rightInset: (dy, { height }) => height / 2 - Math.sqrt(Math.max(0, (height / 2) ** 2 - dy ** 2))
  },
  diamond: {
    // A w x h text box fits a diamond of twice its size in each direction.
    textRoom: 104, padX: 18, padY: 14, scale: 2, minWidth: 124, minHeight: 84,
    draw: ({ x, y, width, height, color }) => [outline(polygon([[x + width / 2, y], [x + width, y + height / 2], [x + width / 2, y + height], [x, y + height / 2]]), color)],
    leftInset: (dy, { width, height }) => slope(dy, height) * width / 2,
    rightInset: (dy, { width, height }) => slope(dy, height) * width / 2
  },
  tag: {
    padX: 44, padY: 32, minWidth: 132, shiftX: -POINT / 3,
    draw: ({ x, y, width, height, color }) => [outline(polygon([[x, y], [x + width - POINT, y], [x + width, y + height / 2], [x + width - POINT, y + height], [x, y + height]]), color)],
    leftInset: flat,
    rightInset: (dy, { height }) => slope(dy, height) * POINT
  },
  notch: {
    padX: 52, padY: 32, minWidth: 132, shiftX: POINT / 3,
    draw: ({ x, y, width, height, color }) => [outline(polygon([[x, y], [x + width, y], [x + width, y + height], [x, y + height], [x + POINT, y + height / 2]]), color)],
    leftInset: (dy, { height }) => (1 - slope(dy, height)) * POINT,
    rightInset: flat
  },
  cylinder: {
    padX: 36, padY: 32 + CAP * 2, minWidth: 124, shiftY: CAP / 2,
    draw: ({ x, y, width, height, color }) => {
      const arc = (endX, endY, sweep) => `A${round(width / 2)},${CAP} 0 0 ${sweep} ${round(endX)},${round(endY)}`;
      return [
        outline(`M${round(x)},${round(y + CAP)} ${arc(x + width, y + CAP, 1)} V${round(y + height - CAP)} ${arc(x, y + height - CAP, 1)} Z`, color),
        path({ d: `M${round(x)},${round(y + CAP)} ${arc(x + width, y + CAP, 0)}`, stroke: color, strokeWidth: 'card' })
      ];
    },
    leftInset: flat, rightInset: flat
  }
};

export function sizeShape(kind, label, cardRoom = TEXT_ROOM) {
  const { textRoom = cardRoom, padX, padY, scale = 1, minWidth, minHeight = 0 } = SHAPES[kind];
  const block = wrapBlock(label, textRoom, TEXT.card);
  return { kind, block, width: Math.max(minWidth, block.width * scale + padX), height: Math.max(minHeight, block.height * scale + padY) };
}

export const leftInset = (shape, dy) => SHAPES[shape.kind].leftInset(dy, shape);
export const rightInset = (shape, dy) => SHAPES[shape.kind].rightInset(dy, shape);

export function drawShape(shape, { x, y, color }) {
  const { draw, shiftX = 0, shiftY = 0 } = SHAPES[shape.kind];
  const { width, height, block } = shape;
  return [...draw({ x, y, width, height, color }), ...centredText(block, x + width / 2 + shiftX, y + height / 2 + shiftY)];
}
