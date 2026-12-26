import { line, path, rect } from '../scene.mjs';
import { connectorLine, endFrame, polyline } from './relation-lines.mjs';
import { layoutEntityBoxes } from './entity-boxes.mjs';
import { blockElement, wrapBlock } from './text-block.mjs';

const PADDING = 16;
const MIN_WIDTH = 160;
const NAME = { size: 15, room: 300, lineHeight: 20 };
const STEREOTYPE = { size: 12, room: 300, maxLines: 1, lineHeight: 17 };
const MEMBER = { size: 13, room: 320, lineHeight: 17 };
const MEMBER_GAP = 4;
const SECTION_PADDING = 9;
const HEADER_PADDING = 11;
const ABSTRACTIONS = /^(interface|abstract|enum|enumeration|trait|protocol)$/i;

const sectionHeight = members => members.reduce((sum, { height }) => sum + height + MEMBER_GAP, 2 * SECTION_PADDING - MEMBER_GAP);

function sizeClass({ label, stereotype, attributes, methods }) {
  const heading = [
    ...(stereotype ? [{ block: wrapBlock(`«${stereotype}»`, STEREOTYPE), look: { fill: 'muted' } }] : []),
    { block: wrapBlock(label, NAME), look: { fill: 'ink', weight: 700 } }
  ];
  const sections = [attributes, methods].filter(members => members?.length).map(members => members.map(member => wrapBlock(member, MEMBER)));
  const headerHeight = heading.reduce((sum, { block }) => sum + block.height, 2 * HEADER_PADDING);
  const widest = Math.max(...heading.map(({ block }) => block.width), ...sections.flat().map(({ width }) => width));
  return {
    heading,
    sections,
    headerHeight,
    color: ABSTRACTIONS.test(String(stereotype ?? '').trim()) ? 'accent3' : 'accent',
    width: Math.max(MIN_WIDTH, widest + 2 * PADDING),
    height: headerHeight + sections.reduce((sum, members) => sum + sectionHeight(members), 0)
  };
}

const stack = (entries, top, draw) => entries.reduce((state, entry) => {
  const drawn = draw(entry, state.top);
  return { elements: [...state.elements, ...drawn.elements], top: drawn.bottom };
}, { elements: [], top });

function drawClass({ heading, sections, headerHeight, color }, frame) {
  const centerX = frame.x + frame.width / 2;
  const titles = stack(heading, frame.y + HEADER_PADDING, ({ block, look }, top) => ({
    elements: [blockElement(block, { x: centerX, top, anchor: 'middle', ...look })],
    bottom: top + block.height
  }));
  const compartments = stack(sections, frame.y + headerHeight, (members, top) => ({
    elements: [
      line({ x1: frame.x, y1: top, x2: frame.x + frame.width, y2: top, stroke: color }),
      ...stack(members, top + SECTION_PADDING, (member, memberTop) => ({
        elements: [blockElement(member, { x: frame.x + PADDING, top: memberTop, fill: 'ink' })],
        bottom: memberTop + member.height + MEMBER_GAP
      })).elements
    ],
    bottom: top + sectionHeight(members)
  }));
  return [
    rect({ ...frame, radius: 'card', fill: 'panel', stroke: color, strokeWidth: 'card' }),
    ...titles.elements,
    ...compartments.elements
  ];
}

const outline = { stroke: 'muted', strokeWidth: 'card' };
const triangle = frame => path({ d: `${polyline([frame.at(0), frame.at(16, -9), frame.at(16, 9)])} Z`, fill: 'panel', ...outline });
const diamond = fill => frame => path({ d: `${polyline([frame.at(0), frame.at(11, -7), frame.at(22), frame.at(11, 7)])} Z`, fill, ...outline });
const openArrow = frame => path({ d: polyline([frame.at(12, -7), frame.at(0), frame.at(12, 7)]), ...outline });

const DASH = '7 5';
const NOTATION = {
  inheritance: { atTo: triangle },
  implementation: { atTo: triangle, dash: DASH },
  composition: { atFrom: diamond('muted') },
  aggregation: { atFrom: diamond('panel') },
  association: { atTo: openArrow },
  dependency: { atTo: openArrow, dash: DASH }
};

function drawRelation({ kind }, points) {
  const { atFrom, atTo, dash } = NOTATION[kind];
  return [
    connectorLine(points, dash ? { dash } : {}),
    ...(atFrom ? [atFrom(endFrame(points, true))] : []),
    ...(atTo ? [atTo(endFrame(points, false))] : [])
  ];
}

export const layoutClass = ({ classes, relations }, frame) => layoutEntityBoxes({
  entries: classes,
  sizeOf: sizeClass,
  drawBox: drawClass,
  // Parents belong above their children, so generalisations are laid out from `to` down to `from`.
  links: (relations ?? []).map(relation => ({ ...relation, isReversed: ['inheritance', 'implementation'].includes(relation.kind) })),
  drawLink: drawRelation,
  directions: ['DOWN']
}, frame);
