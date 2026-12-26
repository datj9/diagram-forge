import { blockText, captionBlock, pageOf, sum } from './cards.mjs';
import { layoutGrid } from './grid.mjs';
import { dependencyDepths, groupBy } from './ordering.mjs';
import { drawShape, sizeShape } from './shapes.mjs';

const CAPTION_HEADROOM = 20;
const SWEEPS = 4;
const SHAPE_BY_KIND = { source: 'tag', process: 'card', store: 'cylinder', sink: 'notch' };
const COLOR_BY_KIND = { source: 'accent', process: 'accent2', store: 'accent3', sink: 'accent' };

/** Without an explicit kind, data enters at nodes nothing feeds and leaves at nodes that feed nothing. */
export function kindOf(node, edges) {
  if (node.kind) return node.kind;
  const isFed = edges.some(edge => edge.to === node.id), isFeeding = edges.some(edge => edge.from === node.id);
  if (isFeeding && !isFed) return 'source';
  return isFed && !isFeeding ? 'sink' : 'process';
}

function neighbourIndex(edges) {
  const neighbours = new Map();
  const link = (from, to) => neighbours.set(from, [...(neighbours.get(from) ?? []), to]);
  for (const { from, to } of edges) {
    link(from, to);
    link(to, from);
  }
  return neighbours;
}

/** Columns are dependency depths; rows inside a column follow the average row of the neighbours, which keeps flows short and flat. */
function assignRows(nodes, depths, edges) {
  const neighbours = neighbourIndex(edges);
  let columns = [...groupBy(nodes, node => depths.get(node.id)).entries()].sort(([first], [second]) => first - second).map(([, members]) => members);
  const tallest = Math.max(...columns.map(members => members.length));
  const rowsOf = placed => new Map(placed.flatMap(members => members.map((node, index) => [node.id, Math.floor((tallest - members.length) / 2) + index])));
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const rows = rowsOf(columns);
    const pull = node => {
      const linked = neighbours.get(node.id) ?? [];
      return linked.length ? sum(linked.map(id => rows.get(id))) / linked.length : rows.get(node.id);
    };
    columns = columns.map((members, index) => (index % 2 === sweep % 2 ? members : [...members].sort((first, second) => pull(first) - pull(second))));
  }
  return rowsOf(columns);
}

export function layoutDataflow(model, { offset }) {
  const { nodes } = model, edges = model.edges ?? [];
  const depths = dependencyDepths(nodes, edges);
  const rows = assignRows(nodes, depths, edges);
  const drawn = nodes.map(node => ({ node, kind: kindOf(node, edges) }));
  const cells = drawn.map(({ node, kind }) => ({ id: node.id, column: depths.get(node.id), row: rows.get(node.id), shape: sizeShape(SHAPE_BY_KIND[kind], node.label), headroom: CAPTION_HEADROOM }));
  const grid = layoutGrid({ cells, edges, top: 180 + offset });
  const shapes = drawn.flatMap(({ node, kind }) => {
    const box = grid.boxes.get(node.id), color = COLOR_BY_KIND[kind];
    return [...blockText(captionBlock(node.group || kind, box.width), { x: box.x + 2, y: box.y - 9, fill: color }), ...drawShape(box, { ...box, color })];
  });
  return pageOf({ elements: [...grid.connectors, ...shapes, ...grid.labels], right: grid.right, bottom: grid.bottom });
}
