import { circle, line, rect } from '../scene.mjs';
import { CANVAS_WIDTH } from './constants.mjs';
import { placePointLabels } from './point-labels.mjs';
import { blockElement, wrapBlock } from './text-block.mjs';

const PLOT = { x: 226, y: 172, width: 860, height: 560 };
const AXIS_ROOM = 130;
const POINT_RADIUS = 7;
const POINT_INSET = 14;
const NAME_INSET = 16;
const COLORS = ['accent', 'accent2', 'muted', 'accent3'];

const round = value => Math.round(value * 10) / 10;

function nameBlocks(quadrants, plot) {
  return quadrants.map((name, index) => {
    const block = wrapBlock(name, { size: 14, room: plot.width / 2 - 2 * NAME_INSET, lineHeight: 18 });
    const isRight = index % 2 === 1;
    const isBottom = index > 1;
    const x = isRight ? plot.x + plot.width - NAME_INSET : plot.x + NAME_INSET;
    const top = isBottom ? plot.y + plot.height - NAME_INSET - block.height : plot.y + NAME_INSET;
    return {
      area: { x: isRight ? x - block.width : x, y: top, width: block.width, height: block.height },
      element: blockElement(block, { x, top, anchor: isRight ? 'end' : 'start', fill: COLORS[index], weight: 700 })
    };
  });
}

function plotElements({ x, y, width, height }) {
  const middleX = x + width / 2;
  const middleY = y + height / 2;
  return [
    rect({ x, y, width, height, fill: 'bg' }),
    rect({ x: middleX, y, width: width / 2, height: height / 2, fill: 'panel' }),
    rect({ x, y, width, height, fill: 'none', stroke: 'line', strokeWidth: 'card' }),
    line({ x1: middleX, y1: y, x2: middleX, y2: y + height, stroke: 'muted' }),
    line({ x1: x, y1: middleY, x2: x + width, y2: middleY, stroke: 'muted' })
  ];
}

const endLook = { size: 13, lineHeight: 17 };
const titleLook = { size: 13, lineHeight: 17, maxLines: 3 };

function verticalAxis({ low, high, label }, plot) {
  const x = plot.x - 16;
  const lowBlock = wrapBlock(low, { ...endLook, room: AXIS_ROOM, maxLines: 3 });
  const titleBlock = label ? wrapBlock(label, { ...titleLook, room: AXIS_ROOM }) : null;
  return [
    blockElement(wrapBlock(high, { ...endLook, room: AXIS_ROOM, maxLines: 3 }), { x, top: plot.y, anchor: 'end', fill: 'muted' }),
    ...(titleBlock ? [blockElement(titleBlock, { x, top: plot.y + (plot.height - titleBlock.height) / 2, anchor: 'end', fill: 'ink', weight: 700 })] : []),
    blockElement(lowBlock, { x, top: plot.y + plot.height - lowBlock.height, anchor: 'end', fill: 'muted' })
  ];
}

function horizontalAxis({ low, high, label }, plot) {
  const top = plot.y + plot.height + 12;
  const room = plot.width / 3 - 16;
  return [
    blockElement(wrapBlock(low, { ...endLook, room }), { x: plot.x, top, fill: 'muted' }),
    ...(label ? [blockElement(wrapBlock(label, { ...titleLook, room, maxLines: 2 }), { x: plot.x + plot.width / 2, top, anchor: 'middle', fill: 'ink', weight: 700 })] : []),
    blockElement(wrapBlock(high, { ...endLook, room }), { x: plot.x + plot.width, top, anchor: 'end', fill: 'muted' })
  ];
}

function itemElements(items, plot, blocked) {
  const span = { x: plot.width - 2 * POINT_INSET, y: plot.height - 2 * POINT_INSET };
  const blocks = items.map(({ label }) => wrapBlock(label, { size: 13, room: 160, lineHeight: 16 }));
  const points = items.map(({ x, y }, index) => ({
    x: round(plot.x + POINT_INSET + x * span.x),
    y: round(plot.y + POINT_INSET + (1 - y) * span.y),
    width: blocks[index].width,
    height: blocks[index].height
  }));
  const area = { x: plot.x + 4, y: plot.y + 4, width: plot.width - 8, height: plot.height - 8 };
  const middle = { x: plot.x + plot.width / 2, y: plot.y + plot.height / 2 };
  const guides = [
    { from: { x: middle.x, y: plot.y }, to: { x: middle.x, y: plot.y + plot.height } },
    { from: { x: plot.x, y: middle.y }, to: { x: plot.x + plot.width, y: middle.y } }
  ];
  const labels = placePointLabels(points, { area, blocked, guides, radius: POINT_RADIUS });
  const leaders = labels.flatMap(({ leader }) => (leader ? [line({ x1: round(leader.from.x), y1: round(leader.from.y), x2: round(leader.to.x), y2: round(leader.to.y), stroke: 'muted' })] : []));
  return [
    ...leaders,
    ...points.map(({ x, y }, index) => circle({ cx: x, cy: y, r: POINT_RADIUS, fill: COLORS[items[index].quadrant], stroke: 'panel', strokeWidth: 'card' })),
    ...labels.map((box, index) => blockElement(blocks[index], { ...anchorFor(box, points[index]), top: round(box.y), fill: 'ink' }))
  ];
}

/** Text hugs the side of its box that faces the point, so slack in the width estimate never widens the gap. */
function anchorFor(box, point) {
  if (box.x + box.width / 3 >= point.x) return { x: round(box.x), anchor: 'start' };
  if (box.x + (box.width * 2) / 3 <= point.x) return { x: round(box.x + box.width), anchor: 'end' };
  return { x: round(box.x + box.width / 2), anchor: 'middle' };
}

export function layoutQuadrant({ xAxis, yAxis, quadrants, items }, { offset }) {
  const plot = { ...PLOT, y: PLOT.y + offset };
  const names = nameBlocks(quadrants, plot);
  return {
    width: CANVAS_WIDTH,
    height: plot.y + plot.height + 92,
    elements: [
      ...plotElements(plot),
      ...names.map(({ element }) => element),
      ...verticalAxis(yAxis, plot),
      ...horizontalAxis(xAxis, plot),
      ...itemElements(items, plot, names.map(({ area }) => area))
    ]
  };
}
