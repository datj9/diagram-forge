import { circle, path, rect } from '../scene.mjs';
import { connectorLine } from './relation-lines.mjs';
import { layoutEntityBoxes } from './entity-boxes.mjs';
import { blockElement, wrapBlock } from './text-block.mjs';

const TEXT_ROOM = 220;
const PADDING = 18;
const MIN_WIDTH = 190;
const PERSON_HEAD = 44;
const CYLINDER_LIP = 13;
const BOUNDARY_ROOM = 320;
const BOUNDARY_INSET = 16;
const KIND_STYLES = {
  person: { name: 'Person', color: 'accent3', extraTop: PERSON_HEAD },
  system: { name: 'Software System', color: 'accent', extraTop: 0 },
  container: { name: 'Container', color: 'accent', extraTop: 0 },
  component: { name: 'Component', color: 'accent', extraTop: 0 },
  database: { name: 'Database', color: 'accent2', extraTop: 2 * CYLINDER_LIP - 4 },
  external: { name: 'External System', color: 'muted', extraTop: 0, dash: '6 4' }
};
const BOUNDARY_KINDS = { context: 'Enterprise', container: 'Software System', component: 'Container' };

function sizeNode({ label, kind, technology, description }) {
  const style = KIND_STYLES[kind];
  const blocks = [
    { block: wrapBlock(label, { size: 15, room: TEXT_ROOM, maxLines: 3, lineHeight: 19 }), gap: 0, look: { fill: 'ink', weight: 700 } },
    { block: wrapBlock(`[${style.name}${technology ? `: ${technology}` : ''}]`, { size: 11, room: TEXT_ROOM, lineHeight: 15 }), gap: 2, look: { fill: style.color } },
    ...(description ? [{ block: wrapBlock(description, { size: 12, room: TEXT_ROOM, maxLines: 4, lineHeight: 16 }), gap: 8, look: { fill: 'muted' } }] : [])
  ];
  return {
    ...style,
    kind,
    blocks,
    width: Math.max(MIN_WIDTH, Math.max(...blocks.map(({ block }) => block.width)) + 2 * PADDING),
    height: blocks.reduce((sum, { block, gap }) => sum + block.height + gap, 2 * 15 + style.extraTop)
  };
}

function cylinder({ x, y, width, height }, color) {
  const radii = `${width / 2},${CYLINDER_LIP}`;
  const top = y + CYLINDER_LIP;
  const bottom = y + height - CYLINDER_LIP;
  const right = x + width;
  return [
    path({ d: `M${x},${top} A${radii} 0 0 1 ${right},${top} L${right},${bottom} A${radii} 0 0 1 ${x},${bottom} Z`, fill: 'bg', stroke: color, strokeWidth: 'card' }),
    path({ d: `M${x},${top} A${radii} 0 0 0 ${right},${top}`, stroke: color, strokeWidth: 'card' })
  ];
}

function personGlyph({ x, y, width }, color) {
  const centerX = x + width / 2;
  return [
    circle({ cx: centerX, cy: y + 21, r: 8, fill: color }),
    path({ d: `M${centerX - 15},${y + 49} A15,15 0 0 1 ${centerX + 15},${y + 49} Z`, fill: color })
  ];
}

function nodeShape({ kind, color, dash }, frame) {
  if (kind === 'database') return cylinder(frame, color);
  const card = rect({ ...frame, radius: 'card', fill: 'bg', stroke: color, strokeWidth: 'card', dash });
  return kind === 'person' ? [card, ...personGlyph(frame, color)] : [card];
}

function drawNode(node, frame) {
  const contentHeight = node.blocks.reduce((sum, { block, gap }) => sum + block.height + gap, node.extraTop);
  const texts = node.blocks.reduce(({ elements, top }, { block, gap, look }) => ({
    elements: [...elements, blockElement(block, { x: frame.x + frame.width / 2, top: top + gap, anchor: 'middle', ...look })],
    top: top + gap + block.height
  }), { elements: [], top: frame.y + (frame.height - contentHeight) / 2 + node.extraTop });
  return [...nodeShape(node, frame), ...texts.elements];
}

const crosses = (points, area) => points.slice(1).some((point, index) => {
  const previous = points[index];
  return Math.min(point.x, previous.x) < area.x + area.width && Math.max(point.x, previous.x) > area.x
    && Math.min(point.y, previous.y) < area.y + area.height && Math.max(point.y, previous.y) > area.y;
});

/** Slides the boundary caption along the top edge until no connector runs through it; with no free spot it stays left and covers the line. */
function captionLeft({ width, height }, frame, routes) {
  const first = frame.x + BOUNDARY_INSET;
  const last = frame.x + frame.width - BOUNDARY_INSET - width;
  for (let x = first; x <= last; x += 8) {
    const area = { x: x - 6, y: frame.y, width: width + 12, height: height + 14 };
    if (!routes.some(({ points }) => crosses(points, area))) return x;
  }
  return first;
}

function drawBoundary({ blocks, ...caption }, frame, routes) {
  const x = captionLeft(caption, frame, routes);
  const texts = blocks.reduce(({ elements, top }, { block, look }) => ({
    elements: [...elements, blockElement(block, { x, top, ...look })],
    top: top + block.height
  }), { elements: [], top: frame.y + 10 });
  return { outline: rect({ ...frame, radius: 'tile', fill: 'none', stroke: 'muted', strokeWidth: 'card', dash: '8 6' }), caption: [rect({ x: x - 4, y: frame.y + 8, width: caption.width + 8, height: caption.height + 4, fill: 'panel' }), ...texts.elements] };
}

function sizeBoundary(name, level) {
  const blocks = [
    { block: wrapBlock(name, { size: 14, room: BOUNDARY_ROOM, lineHeight: 18 }), look: { fill: 'ink', weight: 700 } },
    { block: wrapBlock(`[${BOUNDARY_KINDS[level]}]`, { size: 11, room: BOUNDARY_ROOM, lineHeight: 15 }), look: { fill: 'muted' } }
  ];
  const height = blocks.reduce((sum, { block }) => sum + block.height, 0);
  return { blocks, width: Math.max(...blocks.map(({ block }) => block.width)), height, headroom: height + 40 };
}

export function layoutC4({ level, nodes, edges }, frame) {
  const names = [...new Set(nodes.map(({ boundary }) => boundary).filter(Boolean))];
  const boundaries = names.map(name => sizeBoundary(name, level));
  return layoutEntityBoxes({
    entries: nodes,
    sizeOf: sizeNode,
    drawBox: drawNode,
    links: (edges ?? []).map(({ from, to, label, technology }) => ({ from, to, label, note: technology })),
    drawLink: (_, points) => [connectorLine(points, { arrow: true })],
    layerGap: 34,
    groups: boundaries,
    groupOf: ({ boundary }) => (boundary ? names.indexOf(boundary) : null),
    drawGroups: (frames, routes) => {
      const drawn = boundaries.map((boundary, index) => drawBoundary(boundary, frames[index], routes));
      return { under: drawn.map(({ outline }) => outline), over: drawn.flatMap(({ caption }) => caption) };
    }
  }, frame);
}
