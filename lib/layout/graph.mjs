import { accentFor, circle, path, rect, text, titled } from '../scene.mjs';
import { CHAR_PX, measure, wrapLines } from '../text.mjs';
import { CANVAS_WIDTH, CARD_GAP, CARD_HEIGHT, CARD_LINE_HEIGHT, CARD_TEXT_INSET, MIN_HEIGHT, ROW_MIN_PITCH } from './constants.mjs';
import { elbowPath, labelSpot, round, routeEdges, segmentsOf } from './routing.mjs';

function groupNodes(nodes) {
  const membersByGroup = new Map();
  for (const node of nodes) {
    const group = node.group || 'System';
    if (!membersByGroup.has(group)) membersByGroup.set(group, []);
    membersByGroup.get(group).push(node);
  }
  return [...membersByGroup.entries()];
}

function sizeCard(label, columnGap) {
  const maxWidth = Math.min(268, columnGap - 64);
  const { lines, truncated } = wrapLines(label, maxWidth - CARD_TEXT_INSET, CHAR_PX.card);
  const widest = Math.max(...lines.map(line => measure(line, CHAR_PX.card)));
  const w = Math.round(Math.max(132, Math.min(maxWidth, 51 + widest)) * 10) / 10;
  return { w, h: CARD_HEIGHT + (lines.length - 1) * CARD_LINE_HEIGHT, lines, truncated, label: String(label) };
}

function placeCards(nodes, top) {
  const groups = groupNodes(nodes);
  const columns = Math.max(2, Math.min(4, groups.length));
  const columnGap = Math.min(400, 810 / Math.max(1, columns - 1));
  const sized = groups.map(([, members]) => members.map(node => ({ node, size: sizeCard(node.label, columnGap) })));
  const colWidths = Array(columns).fill(0);
  sized.forEach((members, index) => {
    for (const member of members) colWidths[index % columns] = Math.max(colWidths[index % columns], member.size.w);
  });
  const colX = Array.from({ length: columns }, (_, column) => 90 + column * columnGap);
  const positions = new Map();
  const groupLabels = [];
  let rowTop = top;
  for (let rowStart = 0; rowStart < groups.length; rowStart += columns) {
    const rowGroups = groups.slice(rowStart, rowStart + columns);
    let tallest = 0;
    rowGroups.forEach(([group, members], columnIndex) => {
      const x = colX[columnIndex];
      const groupIndex = rowStart + columnIndex;
      const width = colWidths[columnIndex];
      groupLabels.push({ group, x, y: rowTop - 25, color: accentFor(groupIndex) });
      let y = rowTop;
      members.forEach((node, memberIndex) => {
        const size = sized[rowStart + columnIndex][memberIndex].size;
        positions.set(node.id, { ...size, x, y, w: width, color: accentFor(groupIndex), column: columnIndex });
        y += size.h + CARD_GAP;
      });
      tallest = Math.max(tallest, y - CARD_GAP - rowTop);
    });
    rowTop += Math.max(ROW_MIN_PITCH, tallest + 90);
  }
  const colRight = colX.map((x, column) => x + colWidths[column]);
  return { positions, groupLabels, colX, colRight, width: CANVAS_WIDTH };
}

function cardElements(card) {
  const centerY = card.y + card.h / 2;
  // Capped at the Arial estimate: Arial renders unchanged, a wider substitute font compresses instead of overflowing.
  const lengthOf = content => Math.max(1, Math.min(measure(content, CHAR_PX.card), card.w - CARD_TEXT_INSET));
  const elements = [
    rect({ x: card.x, y: card.y, width: card.w, height: card.h, radius: 'card', fill: 'panel', stroke: card.color, strokeWidth: 'card' }),
    circle({ cx: card.x + 20, cy: centerY, r: 6, fill: card.color }),
    text({ x: card.x + 35, y: centerY + 5 - (card.lines.length - 1) * (CARD_LINE_HEIGHT / 2), lines: card.lines, lineLengths: card.lines.map(lengthOf), lineHeight: CARD_LINE_HEIGHT, size: 15, fill: 'ink', weight: 700 })
  ];
  return card.truncated ? [titled(card.label, elements)] : elements;
}

function edgeElements(edges, routes, cards) {
  const takenLabels = [];
  const routeSegments = routes.map(route => segmentsOf(route.points));
  const connectors = routes.map(({ points }) => path({ d: elbowPath(points), stroke: 'muted', strokeWidth: 'edge', arrow: true }));
  const labels = edges.flatMap((edge, index) => {
    if (!edge.label) return [];
    const otherSegments = routeSegments.filter((segments, other) => other !== index).flat();
    const spot = labelSpot(routes[index].points, edge.label, cards, otherSegments, takenLabels);
    return [text({ x: round(spot.x), y: round(spot.y), lines: [edge.label], anchor: spot.anchor, size: 12, fill: 'muted', halo: 'panel' })];
  });
  return { connectors, labels };
}

export function layoutGraph(model, { offset }) {
  const nodes = model.nodes ?? [];
  const placement = placeCards(nodes, 205 + offset);
  const { positions, groupLabels } = placement;
  const edges = model.edges ?? [];
  const cards = [...positions.values()];
  const { connectors, labels } = edgeElements(edges, routeEdges(edges, positions, placement), cards);
  const headings = groupLabels.map(({ group, x, y, color }) => text({ x, y, lines: [group.toUpperCase()], size: 12, weight: 700, letterSpacing: 1.4, fill: color }));
  const contentBottom = cards.reduce((most, card) => Math.max(most, card.y + card.h), 380 + offset);
  return {
    width: placement.width,
    height: Math.max(MIN_HEIGHT, contentBottom + 65),
    elements: [...headings, ...connectors, ...nodes.flatMap(node => cardElements(positions.get(node.id))), ...labels]
  };
}
