import { accentFor, circle, line, path, rect, text } from '../scene.mjs';
import { captionBlock, cardRect, centredText, CONTENT_LEFT, CONTENT_WIDTH, largest, pageOf, round, TEXT, wrapBlock } from './cards.mjs';
import { connector, edgeLabel, edgeLabelBlock } from './connectors.mjs';
import { dependencyOrder } from './ordering.mjs';

const STAGE_MIN_PITCH = 150;
const STAGE_MAX_PITCH = 300;
const MARKER_RADIUS = 17;
const BAND_HEIGHT = 34;
const BAND_GAP = 8;
const DETOUR_RISE = 34;
const SCORE_STEP = 26;
const SCORES = [1, 2, 3, 4, 5];
const DEFAULT_PHASE = 'Journey';

function measureStages(model) {
  const edges = model.edges ?? [];
  const nodes = dependencyOrder(model.nodes, edges);
  const rank = new Map(nodes.map((node, index) => [node.id, index]));
  const links = edges.map(edge => ({ from: rank.get(edge.from), to: rank.get(edge.to), label: edge.label }));
  const steps = new Map();
  const detours = links.filter(link => {
    if (link.to !== link.from + 1 || steps.has(link.from)) return true;
    steps.set(link.from, edgeLabelBlock(link.label, 120));
    return false;
  });
  const widestStep = largest([...steps.values()].map(block => block.width));
  const pitch = Math.max(STAGE_MIN_PITCH, widestStep + MARKER_RADIUS * 2 + 34, Math.min(STAGE_MAX_PITCH, CONTENT_WIDTH / nodes.length));
  const left = CONTENT_LEFT + Math.max(0, (CONTENT_WIDTH - pitch * nodes.length) / 2);
  return { nodes, steps, detours, pitch, left, centers: nodes.map((node, index) => left + pitch * (index + 0.5)) };
}

function phaseBands({ nodes, pitch, left }, top) {
  const phases = [];
  nodes.forEach((node, index) => {
    const name = node.group || DEFAULT_PHASE;
    if (phases.at(-1)?.name === name) phases.at(-1).last = index;
    else phases.push({ name, first: index, last: index });
  });
  return phases.map((phase, index) => ({
    ...phase, color: accentFor(index), y: top,
    x: left + phase.first * pitch + BAND_GAP / 2,
    width: (phase.last - phase.first + 1) * pitch - BAND_GAP
  }));
}

const bandElements = bands => bands.flatMap(({ name, x, y, width, color }) => [
  cardRect({ x, y, width, height: BAND_HEIGHT, color, fill: 'bg' }),
  ...centredText(captionBlock(name, width - 20), x + width / 2, y + BAND_HEIGHT / 2, { fill: color })
]);

function detourElements({ detours, centers }, pathY) {
  return detours.map(({ from, to, label }) => {
    const rise = DETOUR_RISE + 12 * Math.min(4, Math.abs(to - from));
    const direction = Math.sign(to - from);
    const startX = centers[from] + direction * 6, endX = centers[to] - direction * 6;
    const startY = pathY - MARKER_RADIUS - 1, endY = pathY - MARKER_RADIUS - 5;
    const lean = Math.min(40, Math.abs(endX - startX) / 3) * direction;
    return {
      arrow: connector({ d: `M${round(startX)},${startY} C${round(startX + lean)},${startY - rise} ${round(endX - lean)},${endY - rise} ${round(endX)},${endY}`, dash: '6 5' }),
      label: edgeLabel(edgeLabelBlock(label, 200, 1), (startX + endX) / 2, startY - rise * 0.75)
    };
  });
}

function stageElements({ nodes, steps, centers, pitch }, bands, pathY) {
  const colorOf = index => bands.find(({ first, last }) => index >= first && index <= last).color;
  const walk = centers.slice(1).map((x, index) => connector({ points: [[centers[index] + MARKER_RADIUS + 2, pathY], [x - MARKER_RADIUS - 4, pathY]] }));
  const stepLabels = [...steps].flatMap(([index, block]) => edgeLabel(block, (centers[index] + centers[index + 1]) / 2 - 2, pathY - 9 - block.height / 2));
  const labels = nodes.map(node => wrapBlock(node.label, pitch - 40, TEXT.card));
  const cardTop = pathY + MARKER_RADIUS + 18;
  const cardHeight = largest(labels.map(({ height }) => height)) + 28;
  const stages = nodes.flatMap((node, index) => [
    line({ x1: round(centers[index]), y1: pathY + MARKER_RADIUS, x2: round(centers[index]), y2: cardTop, stroke: colorOf(index), strokeWidth: 'card' }),
    circle({ cx: round(centers[index]), cy: pathY, r: MARKER_RADIUS, fill: 'panel', stroke: colorOf(index), strokeWidth: 'card' }),
    text({ x: round(centers[index]), y: pathY + 5, lines: [index + 1], anchor: 'middle', size: 14, weight: 700, fill: colorOf(index) }),
    cardRect({ x: centers[index] - pitch / 2 + 10, y: cardTop, width: pitch - 20, height: cardHeight, color: colorOf(index) }),
    ...centredText(labels[index], centers[index], cardTop + cardHeight / 2)
  ]);
  return { elements: [...walk, ...stages, ...stepLabels], bottom: cardTop + cardHeight };
}

/** Horizontal tangents at every stage keep the curve inside the 1-5 range. */
const scoreCurve = points => points.slice(1).reduce((commands, [x, y], index) => {
  const [previousX, previousY] = points[index];
  const middleX = round((previousX + x) / 2);
  return `${commands} C${middleX},${previousY} ${middleX},${y} ${x},${y}`;
}, `M${points[0].join(',')}`);

function scoreElements({ nodes, centers, pitch, left }, top) {
  const scored = nodes.flatMap((node, index) => (node.score == null ? [] : [{ score: node.score, x: round(centers[index]) }]));
  if (!scored.length) return { elements: [], bottom: top };
  const chartTop = top + 54;
  const yOf = score => round(chartTop + (5 - score) * SCORE_STEP);
  const right = left + pitch * nodes.length;
  const points = scored.map(({ x, score }) => [x, yOf(score)]);
  return {
    bottom: yOf(1) + 14,
    elements: [
      ...centredText(captionBlock('Satisfaction', 200), left + BAND_GAP / 2, top + 26, { fill: 'muted', anchor: 'start' }),
      ...SCORES.flatMap(score => [
        line({ x1: round(left + 26), y1: yOf(score), x2: round(right - BAND_GAP / 2), y2: yOf(score), stroke: 'line', dash: score === 3 ? undefined : '2 6' }),
        text({ x: round(left + 10), y: yOf(score) + 4, lines: [score], size: 12, fill: 'muted' })
      ]),
      path({ d: scoreCurve(points), stroke: 'accent', strokeWidth: 'edge' }),
      ...scored.flatMap(({ x, score }) => [
        circle({ cx: x, cy: yOf(score), r: 6, fill: 'accent', stroke: 'panel', strokeWidth: 'card' }),
        rect({ x: x - 14, y: yOf(score) - 26, width: 28, height: 15, fill: 'panel' }),
        text({ x, y: yOf(score) - 14, lines: [score], anchor: 'middle', size: 13, weight: 700, fill: 'ink' })
      ])
    ]
  };
}

export function layoutJourney(model, { offset }) {
  const stages = measureStages(model);
  const bandTop = 166 + offset;
  const bands = phaseBands(stages, bandTop);
  const highest = largest(stages.detours.map(({ from, to }) => DETOUR_RISE + 12 * Math.min(4, Math.abs(to - from))));
  const pathY = bandTop + BAND_HEIGHT + MARKER_RADIUS + 24 + largest([highest, ...[...stages.steps.values()].map(block => block.height - 12)]);
  const detours = detourElements(stages, pathY);
  const walk = stageElements(stages, bands, pathY);
  const scores = scoreElements(stages, walk.bottom);
  return pageOf({
    elements: [...bandElements(bands), ...detours.map(({ arrow }) => arrow), ...walk.elements, ...detours.flatMap(({ label }) => label), ...scores.elements],
    right: stages.left + stages.pitch * stages.nodes.length,
    bottom: scores.bottom
  });
}
