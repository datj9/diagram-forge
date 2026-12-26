import { accentFor, line, path, rect, text } from '../scene.mjs';
import { roundedPath } from './relation-lines.mjs';
import { CANVAS_WIDTH, MIN_HEIGHT } from './constants.mjs';
import { dayLabel, ganttAxis } from './gantt-axis.mjs';
import { dependencyRoutes } from './gantt-links.mjs';
import { blockElement, wrapBlock } from './text-block.mjs';

const LEFT = 78;
const LABEL_ROOM = 238;
const CHART_LEFT = 336;
const CHART_RIGHT = 1122;
const TOP = 170;
const AXIS_HEIGHT = 44;
const SECTION_HEIGHT = 40;
const ROW_PADDING = 13;
const BAR_HEIGHT = 22;
const GAUGE_INSET = 5;
const MIN_BAR_WIDTH = 5;
const MILESTONE_RADIUS = 11;

const round = value => Math.round(value * 10) / 10;

/** Groups tasks by section in order of first appearance, keeping each task's model index. */
function sectionsOf(tasks) {
  const names = [...new Set(tasks.map(({ section }) => section ?? null))];
  return names.map(name => ({ name, tasks: tasks.map((task, index) => ({ ...task, index })).filter(({ section }) => (section ?? null) === name) }));
}

const dateNote = ({ start, finish, progress, isMilestone }) => {
  const last = dayLabel(finish - 1);
  const dates = isMilestone || start === finish - 1 ? last : `${dayLabel(start)} - ${last}`;
  return progress == null ? dates : `${dates}, ${round(progress)}% done`;
};

function placeRow(task, { top, color, xOf }) {
  const label = wrapBlock(task.label, { size: 14, room: LABEL_ROOM, lineHeight: 18 });
  const note = wrapBlock(dateNote(task), { size: 12, room: LABEL_ROOM, lineHeight: 16 });
  const height = label.height + note.height + 2 * ROW_PADDING;
  const centerY = top + height / 2;
  const x = round(xOf(task.start));
  const frame = task.isMilestone
    ? { x: x - MILESTONE_RADIUS, y: centerY - MILESTONE_RADIUS, width: 2 * MILESTONE_RADIUS, height: 2 * MILESTONE_RADIUS }
    : { x, y: centerY - BAR_HEIGHT / 2, width: Math.max(MIN_BAR_WIDTH, round(xOf(task.finish) - x)), height: BAR_HEIGHT };
  return { ...task, label, note, top, height, color, frame };
}

function placeRows(sections, { top, xOf }) {
  const isPlain = sections.length === 1 && sections[0].name == null;
  return sections.reduce((state, { name, tasks }, sectionIndex) => {
    const color = accentFor(sectionIndex);
    const heading = isPlain ? null : { name: name ?? 'Other', top: state.bottom, color };
    const rowsTop = state.bottom + (heading ? SECTION_HEIGHT : 0);
    const placed = tasks.reduce(({ rows, bottom }, task) => {
      const row = placeRow(task, { top: bottom, color, xOf });
      return { rows: [...rows, row], bottom: bottom + row.height };
    }, { rows: [], bottom: rowsTop });
    return { headings: heading ? [...state.headings, heading] : state.headings, rows: [...state.rows, ...placed.rows], bottom: placed.bottom };
  }, { headings: [], rows: [], bottom: top });
}

function axisElements({ ticks, end }, { top, bottom, xOf }) {
  const labelled = ticks.flatMap(({ day, label, year }) => {
    const x = round(xOf(day));
    return [
      line({ x1: x, y1: top + AXIS_HEIGHT, x2: x, y2: bottom, stroke: 'line' }),
      ...(year ? [text({ x: x + 1, y: top + 14, lines: [year], size: 11, fill: 'muted' })] : []),
      text({ x: x + 1, y: top + 32, lines: [label], size: 12, weight: 700, fill: 'muted' })
    ];
  });
  return [
    ...labelled,
    line({ x1: round(xOf(end)), y1: top + AXIS_HEIGHT, x2: round(xOf(end)), y2: bottom, stroke: 'line' }),
    line({ x1: LEFT, y1: top + AXIS_HEIGHT, x2: CHART_RIGHT, y2: top + AXIS_HEIGHT, stroke: 'muted' })
  ];
}

const headingElements = ({ name, top, color }) => [
  rect({ x: LEFT, y: top + 8, width: CHART_RIGHT - LEFT, height: SECTION_HEIGHT - 12, radius: 'tile', fill: 'bg' }),
  blockElement(wrapBlock(name, { size: 13, room: LABEL_ROOM, maxLines: 1, lineHeight: 18 }), { x: LEFT + 14, top: top + 13, fill: color, weight: 700 })
];

function diamond({ x, y, width, height }, color) {
  const middleX = round(x + width / 2);
  const middleY = y + height / 2;
  return path({ d: `M${middleX},${y} L${round(x + width)},${middleY} L${middleX},${y + height} L${x},${middleY} Z`, fill: color });
}

function barElements({ frame, color, progress, isMilestone }) {
  if (isMilestone) return [diamond(frame, color)];
  if (progress == null) return [rect({ ...frame, radius: 'bar', fill: color })];
  const gaugeWidth = round((Math.max(0, frame.width - 2 * GAUGE_INSET) * progress) / 100);
  const gauge = rect({ x: frame.x + GAUGE_INSET, y: frame.y + GAUGE_INSET, width: gaugeWidth, height: frame.height - 2 * GAUGE_INSET, radius: 'bar', fill: color });
  return [rect({ ...frame, radius: 'bar', fill: 'panel', stroke: color, strokeWidth: 'card' }), ...(gaugeWidth > 0 ? [gauge] : [])];
}

const rowElements = row => [
  blockElement(row.label, { x: LEFT, top: row.top + ROW_PADDING, fill: 'ink', weight: 700 }),
  blockElement(row.note, { x: LEFT, top: row.top + ROW_PADDING + row.label.height, fill: 'muted' }),
  ...barElements(row)
];

function dependencyElements(rows) {
  const positionOf = new Map(rows.map(({ index }, position) => [index, position]));
  const links = rows.filter(({ afterIndex }) => afterIndex != null).map(({ index, afterIndex }) => ({ from: positionOf.get(afterIndex), to: positionOf.get(index) }));
  return dependencyRoutes(rows.map(({ frame }) => frame), links)
    .map(points => path({ d: roundedPath(points), stroke: 'muted', strokeWidth: 'card', arrow: true }));
}

function todayElements(today, { top, bottom, xOf }) {
  if (today == null) return [];
  const x = round(xOf(today + 0.5));
  const isNearEdge = x > CHART_RIGHT - 60;
  return [
    line({ x1: x, y1: top + AXIS_HEIGHT - 4, x2: x, y2: bottom + 14, stroke: 'ink', strokeWidth: 'card', dash: '5 4' }),
    text({ x: isNearEdge ? x - 6 : x + 6, y: bottom + 14, anchor: isNearEdge ? 'end' : 'start', lines: ['Today'], size: 12, weight: 700, fill: 'ink' })
  ];
}

export function layoutGantt({ tasks, today }, { offset }) {
  const extraDays = today == null ? [] : [today, today + 1];
  const axis = ganttAxis(Math.min(...tasks.map(({ start }) => start), ...extraDays), Math.max(...tasks.map(({ finish }) => finish), ...extraDays));
  const xOf = day => CHART_LEFT + ((day - axis.start) / (axis.end - axis.start)) * (CHART_RIGHT - CHART_LEFT);
  const top = TOP + offset;
  const { rows, headings, bottom } = placeRows(sectionsOf(tasks), { top: top + AXIS_HEIGHT, xOf });
  return {
    width: CANVAS_WIDTH,
    height: Math.max(MIN_HEIGHT, Math.ceil(bottom) + 66),
    elements: [
      ...axisElements(axis, { top, bottom, xOf }),
      ...headings.flatMap(headingElements),
      ...todayElements(today, { top, bottom, xOf }),
      ...dependencyElements(rows),
      ...rows.flatMap(rowElements)
    ]
  };
}
