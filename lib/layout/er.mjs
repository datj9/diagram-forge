import { circle, line, path, rect } from '../scene.mjs';
import { connectorLine, endFrame, polyline } from './relation-lines.mjs';
import { layoutEntityBoxes } from './entity-boxes.mjs';
import { blockElement, wrapBlock } from './text-block.mjs';

const PADDING = 16;
const MIN_WIDTH = 176;
const NAME = { size: 15, room: 300, lineHeight: 20 };
const FIELD = { size: 13, room: 220, lineHeight: 17 };
const TYPE = { size: 12, room: 150, lineHeight: 17 };
const KEY_COLUMN = 32;
const FIELD_GAP = 18;
const ROW_PADDING = 8;
const HEADER_PADDING = 12;
const KEY_COLORS = { PK: 'accent2', FK: 'accent3', UK: 'accent' };

function sizeEntity({ label, attributes }) {
  const name = wrapBlock(label, NAME);
  const fields = (attributes ?? []).map(attribute => {
    const field = wrapBlock(attribute.name, FIELD);
    const type = attribute.type ? wrapBlock(attribute.type, TYPE) : null;
    return { field, type, key: attribute.key, height: Math.max(field.height, type?.height ?? 0) + ROW_PADDING };
  });
  const keyWidth = fields.some(({ key }) => key) ? KEY_COLUMN : 0;
  const fieldWidth = Math.max(0, ...fields.map(({ field }) => field.width));
  const typeWidth = Math.max(0, ...fields.map(({ type }) => (type ? type.width + FIELD_GAP : 0)));
  const headerHeight = name.height + 2 * HEADER_PADDING;
  return {
    name,
    fields,
    keyWidth,
    headerHeight,
    width: Math.max(MIN_WIDTH, Math.max(name.width, keyWidth + fieldWidth + typeWidth) + 2 * PADDING),
    height: headerHeight + (fields.length ? fields.reduce((sum, { height }) => sum + height, 0) + ROW_PADDING : 0)
  };
}

function fieldElements({ field, type, key, height }, { left, right, top, bottomRule, keyWidth }) {
  const inner = top + ROW_PADDING / 2;
  return [
    ...(key ? [blockElement(wrapBlock(key, { size: 11, room: KEY_COLUMN, lineHeight: FIELD.lineHeight }), { x: left, top: inner, fill: KEY_COLORS[key], weight: 700 })] : []),
    blockElement(field, { x: left + keyWidth, top: inner, fill: 'ink' }),
    ...(type ? [blockElement(type, { x: right, top: inner, fill: 'muted', anchor: 'end' })] : []),
    ...(bottomRule ? [line({ x1: left, y1: top + height, x2: right, y2: top + height, stroke: 'line' })] : [])
  ];
}

function drawEntity({ name, fields, keyWidth, headerHeight }, frame) {
  const left = frame.x + PADDING;
  const right = frame.x + frame.width - PADDING;
  const ruleY = frame.y + headerHeight;
  const rows = fields.reduce(({ elements, top }, field, index) => ({
    elements: [...elements, ...fieldElements(field, { left, right, top, keyWidth, bottomRule: index < fields.length - 1 })],
    top: top + field.height
  }), { elements: [], top: ruleY + ROW_PADDING / 2 });
  return [
    rect({ ...frame, radius: 'card', fill: 'panel', stroke: 'accent', strokeWidth: 'card' }),
    blockElement(name, { x: left, top: frame.y + HEADER_PADDING, fill: 'accent', weight: 700 }),
    ...(fields.length ? [line({ x1: frame.x, y1: ruleY, x2: frame.x + frame.width, y2: ruleY, stroke: 'accent', strokeWidth: 'card' })] : []),
    ...rows.elements
  ];
}

const stroke = { stroke: 'muted', strokeWidth: 'card' };
const barAt = (frame, along) => path({ d: polyline([frame.at(along, -7), frame.at(along, 7)]), ...stroke });
const ringAt = (frame, along) => circle({ cx: frame.at(along).x, cy: frame.at(along).y, r: 5, fill: 'panel', ...stroke });
const crowFoot = frame => path({ d: polyline([frame.at(0, -8), frame.at(14), frame.at(0, 8)]), ...stroke });

const END_MARKS = {
  1: frame => [barAt(frame, 8), barAt(frame, 13)],
  '0..1': frame => [barAt(frame, 8), ringAt(frame, 17)],
  N: frame => [crowFoot(frame)],
  '1..N': frame => [crowFoot(frame), barAt(frame, 18)],
  '0..N': frame => [crowFoot(frame), ringAt(frame, 20)]
};
const marksFor = side => END_MARKS[side.replace('M', 'N')];

const drawRelation = ({ sides: [fromSide, toSide] }, points) => [
  connectorLine(points),
  ...marksFor(fromSide)(endFrame(points, true)),
  ...marksFor(toSide)(endFrame(points, false))
];

export const layoutEr = ({ entities, relations }, frame) => layoutEntityBoxes({
  entries: entities,
  sizeOf: sizeEntity,
  drawBox: drawEntity,
  links: relations,
  drawLink: drawRelation
}, frame);
