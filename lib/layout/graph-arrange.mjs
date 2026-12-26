import { layerGapOf, layoutComponent, orderComponent, PLAIN } from './graph-elk.mjs';
import { hasNestedGroups, isLarge, planComponent } from './graph-plan.mjs';
import { GROUP_PADDING, groupPaddingTop } from './graph-model.mjs';
import { shiftPiece } from './graph-piece.mjs';
import { crossesBox } from './routing.mjs';

const TARGET_ASPECT = 1.7;
const MIN_ASPECT = 0.8;
const MAX_ASPECT = 2.6;
const MAX_STRETCH = 2.25;
const PIECE_GAP = 40;
const GRID_GAP = 28;

const UNZIP_OPTION = { 'elk.layered.layerUnzipping.strategy': 'ALTERNATING' };
const unzip = split => ({
  ...PLAIN,
  penalty: 1.1,
  root: UNZIP_OPTION,
  group: UNZIP_OPTION,
  card: { 'elk.layered.layerUnzipping.layerSplit': split }
});
// penalty: how much smaller a fallback has to be before it beats the plain left-to-right picture.
const COMPACT_LABELS = { ...PLAIN, hasStartLabels: true, penalty: 1.05 };
// elkjs skips wrapping while any label sits mid-edge, so wrapped layouts keep labels at the start of the edge.
const wrap = strategy => ({
  ...COMPACT_LABELS,
  penalty: 1.4,
  root: { 'elk.layered.wrapping.strategy': strategy, 'elk.aspectRatio': TARGET_ASPECT }
});
const TALL_VARIANTS = [unzip(2), unzip(3)];
const WRAPPED_VARIANTS = [wrap('SINGLE_EDGE'), wrap('MULTI_EDGE')];
const COMFORTABLE_SLIDE_PX = 1500;

// Width of the smallest slide-shaped frame that holds the layout: what decides how small the text gets on a slide.
const slideWidth = ({ w, h }) => Math.max(w, h * TARGET_ASPECT);
const hasCleanRoutes = ({ cards, routes }) => routes.every(({ edge, points }) =>
  !cards.some(card => card.index !== edge.from && card.index !== edge.to && crossesBox(points, card)));
const boxesOverlap = (first, second) => first.x < second.x + second.w && first.x + first.w > second.x && first.y < second.y + second.h && first.y + first.h > second.y;
const hasClearLabels = ({ cards, routes }) => routes.every(({ labelBox }, index) => !labelBox || (
  !cards.some(card => boxesOverlap(card, labelBox)) &&
  !routes.some((other, otherIndex) => otherIndex !== index && (crossesBox(other.points, labelBox) || (other.labelBox && boxesOverlap(other.labelBox, labelBox))))
));

function variantsFor(plain, plan) {
  if (isLarge(plan) || slideWidth(plain) <= COMFORTABLE_SLIDE_PX) return [];
  const aspect = plain.w / plain.h;
  if (aspect < MIN_ASPECT) return TALL_VARIANTS;
  return aspect > MAX_ASPECT && !hasNestedGroups(plan) ? [COMPACT_LABELS, ...WRAPPED_VARIANTS] : [COMPACT_LABELS];
}

function widenGaps(plan, placement, plain, pageRoom) {
  const layers = new Set(plain.cards.map(card => Math.round(card.x))).size;
  if (layers < 2 || plain.w >= pageRoom) return plain;
  const baseGap = layerGapOf(plan);
  const layerGap = Math.min(MAX_STRETCH * baseGap, baseGap + Math.floor((pageRoom - plain.w) / (layers - 1)));
  const widened = layoutComponent(plan, placement, { layerGap });
  return widened.w <= pageRoom && hasCleanRoutes(widened) ? widened : plain;
}

function layoutConnected(component, cards, pageRoom) {
  const plan = planComponent(component, cards);
  const placement = orderComponent(plan);
  const plain = layoutComponent(plan, placement);
  const candidates = variantsFor(plain, plan)
    .map(variant => ({ layout: layoutComponent(plan, placement, { variant }), penalty: variant.penalty }))
    .filter(({ layout }) => hasCleanRoutes(layout) && (!layout.hasStartLabels || hasClearLabels(layout)));
  const cost = ({ layout, penalty }) => slideWidth(layout) * penalty;
  const best = candidates.reduce((pick, candidate) => (cost(candidate) < cost(pick) ? candidate : pick), { layout: plain, penalty: 1 });
  return best.layout === plain ? widenGaps(plan, placement, plain, pageRoom) : best.layout;
}

function gridColumns(count, isBoxed) {
  if (isBoxed) return count <= 4 ? 1 : Math.ceil(Math.sqrt(count / 2));
  return count <= 4 ? count : Math.ceil(Math.sqrt(count * 1.3));
}

function gridCards(members, cards, { columns, left, top, colorIndex }) {
  const placed = [];
  let y = top;
  for (let start = 0; start < members.length; start += columns) {
    const row = members.slice(start, start + columns);
    row.forEach((member, column) => placed.push({ ...cards[member], index: member, colorIndex, x: left + column * (cards[member].w + GRID_GAP), y }));
    y += Math.max(...row.map(member => cards[member].h)) + GRID_GAP;
  }
  return { cards: placed, right: Math.max(...placed.map(card => card.x + card.w)), bottom: y - GRID_GAP };
}

function layoutEdgeless({ units }, cards) {
  const { heading, colorIndex } = units[0];
  if (!heading) {
    const members = units.flatMap(unit => unit.members);
    const grid = gridCards(members, cards, { columns: gridColumns(members.length, false), left: 0, top: 0, colorIndex });
    return { cards: grid.cards, boxes: [], routes: [], w: grid.right, h: grid.bottom };
  }
  const { members } = units[0];
  const grid = gridCards(members, cards, { columns: gridColumns(members.length, true), left: GROUP_PADDING, top: groupPaddingTop(heading), colorIndex });
  const w = Math.max(grid.right, GROUP_PADDING + heading.width) + GROUP_PADDING;
  const h = grid.bottom + GROUP_PADDING;
  return { cards: grid.cards, boxes: [{ x: 0, y: 0, w, h, heading, colorIndex }], routes: [], w, h };
}

function packPieces(pieces, pageRoom) {
  const area = pieces.reduce((sum, piece) => sum + (piece.w + PIECE_GAP) * (piece.h + PIECE_GAP), 0);
  const rowLimit = Math.max(pageRoom, Math.sqrt(area * TARGET_ASPECT), ...pieces.map(piece => piece.w));
  const placed = [];
  let [x, y, rowHeight, right] = [0, 0, 0, 0];
  for (const piece of pieces) {
    if (x > 0 && x + piece.w > rowLimit) [x, y, rowHeight] = [0, y + rowHeight + PIECE_GAP, 0];
    placed.push(shiftPiece(piece, x, y));
    right = Math.max(right, x + piece.w);
    rowHeight = Math.max(rowHeight, piece.h);
    x += piece.w + PIECE_GAP;
  }
  return {
    cards: placed.flatMap(piece => piece.cards),
    boxes: placed.flatMap(piece => piece.boxes),
    routes: placed.flatMap(piece => piece.routes),
    w: right,
    h: y + rowHeight
  };
}

export function arrange(components, cards, pageRoom) {
  const pieces = components.map(component => (component.edges.length ? layoutConnected(component, cards, components.length > 1 ? 0 : pageRoom) : layoutEdgeless(component, cards)));
  return packPieces(pieces, pageRoom);
}
