import { MIN_HEIGHT } from './constants.mjs';
import { layoutBoxGraph } from './box-graph.mjs';
import { connectorLabel, connectorLabelElements } from './relation-lines.mjs';

const TOP = 172;
const BOTTOM_MARGIN = 62;

/**
 * Shared pipeline of the er, class and c4 layouts: size boxes, let ELK place them, then draw.
 *   entries     model objects with an id
 *   sizeOf      entry -> sized box { width, height, ...anything drawBox needs }
 *   drawBox     (sized box, frame) -> elements
 *   links       [{ from, to, label?, note?, isReversed? }]; isReversed puts `to` first in the layout direction
 *   drawLink    (link, points running from -> to) -> elements
 *   drawGroups  (group frames, routes) -> { under, over }: elements below the boxes and above the connectors
 */
export function layoutEntityBoxes({ entries, sizeOf, drawBox, links, drawLink, groups = [], groupOf = () => null, directions, layerGap, drawGroups = () => ({ under: [], over: [] }) }, { offset }) {
  const sized = entries.map(sizeOf);
  const indexById = new Map(entries.map(({ id }, index) => [id, index]));
  const labels = links.map(({ label, note }) => connectorLabel(label, note));
  const placed = layoutBoxGraph({
    top: TOP + offset,
    directions,
    layerGap,
    groups,
    boxes: sized.map(({ width, height }, index) => ({ width, height, group: groupOf(entries[index]) })),
    links: links.map(({ from, to, isReversed }, index) => ({
      source: indexById.get(isReversed ? to : from),
      target: indexById.get(isReversed ? from : to),
      label: labels[index]
    }))
  });
  const routes = placed.routes.map((route, index) => ({ ...route, points: links[index].isReversed ? route.points.toReversed() : route.points }));
  const { under, over } = drawGroups(placed.groups, routes);
  return {
    width: placed.width,
    height: Math.max(MIN_HEIGHT, placed.bottom + BOTTOM_MARGIN),
    elements: [
      ...under,
      ...sized.flatMap((box, index) => drawBox(box, placed.boxes[index])),
      ...links.flatMap((link, index) => drawLink(link, routes[index].points)),
      ...over,
      ...labels.flatMap((label, index) => connectorLabelElements(label, routes[index].label))
    ]
  };
}
