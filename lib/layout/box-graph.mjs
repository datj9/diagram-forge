import { CANVAS_WIDTH } from './constants.mjs';
import { layoutWithElk } from './elk.mjs';

const SIDE_MARGIN = 76;
const HEADER_AND_MARGINS = 234;
// Taller than 16:9 on purpose: a wide strip shrinks to unreadable text sooner than a tall page does.
const TARGET = { width: 1600, height: 1100 };
const GROUP_PADDING = 24;
const LAYOUT_OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.json.shapeCoords': 'ROOT',
  'elk.json.edgeCoords': 'ROOT',
  'elk.padding': '[top=0,left=0,bottom=0,right=0]',
  'elk.aspectRatio': '1.7',
  'elk.edgeLabels.inline': 'true',
  'elk.spacing.nodeNode': '48',
  'elk.spacing.edgeNode': '26',
  'elk.spacing.edgeEdge': '18',
  'elk.spacing.portPort': '22',
  'elk.spacing.nodeSelfLoop': '34',
  'elk.spacing.componentComponent': '56',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '16',
  'elk.layered.thoroughness': '20'
};

const round = value => Math.round(value * 10) / 10;
const minimumSize = (width, height) => ({ 'elk.nodeSize.constraints': 'PORTS MINIMUM_SIZE', 'elk.nodeSize.minimum': `(${width},${height})` });

const elkBox = ({ width, height }, index) => ({ id: `box${index}`, width, height, layoutOptions: minimumSize(width, height) });

// Going down, elkjs reads a group's minimum size as (height,width).
const minimumGroupSize = (width, direction) => (direction === 'DOWN' ? minimumSize(10, width) : minimumSize(width, 10));

function elkGroup(group, groupIndex, members, direction) {
  return {
    id: `group${groupIndex}`,
    children: members,
    layoutOptions: {
      ...LAYOUT_OPTIONS,
      ...group.layerSpacing,
      ...minimumGroupSize(group.width + 2 * GROUP_PADDING, direction),
      'elk.padding': `[top=${group.headroom},left=${GROUP_PADDING},bottom=${GROUP_PADDING},right=${GROUP_PADDING}]`
    }
  };
}

const elkEdge = ({ source, target, label }, index) => ({
  id: `edge${index}`,
  sources: [`box${source}`],
  targets: [`box${target}`],
  labels: label ? [{ id: `label${index}`, text: 'label', width: label.width, height: label.height, layoutOptions: { 'elk.edgeLabels.placement': 'CENTER' } }] : []
});

function elkGraph({ boxes, groups, links }, direction) {
  const nodes = boxes.map(elkBox);
  return {
    id: 'root',
    children: [
      ...groups.map((group, groupIndex) => elkGroup(group, groupIndex, nodes.filter((_, index) => boxes[index].group === groupIndex), direction)),
      ...nodes.filter((_, index) => boxes[index].group == null)
    ],
    edges: links.map(elkEdge)
  };
}

const canvasWidth = graphWidth => Math.max(CANVAS_WIDTH, Math.ceil(graphWidth + 2 * SIDE_MARGIN));
const shrinkToFit = ({ width, height }) => Math.max(canvasWidth(width) / TARGET.width, (height + HEADER_AND_MARGINS) / TARGET.height);

function placeBest(content, directions, extraOptions) {
  return directions
    .map(direction => layoutWithElk(elkGraph(content, direction), { ...LAYOUT_OPTIONS, ...extraOptions, 'elk.direction': direction }))
    .reduce((best, candidate) => (shrinkToFit(candidate) < shrinkToFit(best) ? candidate : best));
}

/**
 * Places boxes and routes links with ELK, trying each direction and keeping the one that shrinks least to fit TARGET.
 *   boxes   [{ width, height, group? }]             group is an index into groups
 *   groups  [{ width, headroom }]                   minimum inner width, px kept free above the members
 *   layerGap  px between neighbouring layers; must fit the end marks of both boxes
 *   links   [{ source, target, label?: { width, height } }]   source and target are box indexes
 */
export function layoutBoxGraph({ boxes, links, groups = [], directions = ['RIGHT', 'DOWN'], layerGap = 52, top }) {
  const layerSpacing = {
    'elk.layered.spacing.nodeNodeBetweenLayers': String(layerGap),
    'elk.layered.spacing.edgeNodeBetweenLayers': String(Math.round(layerGap * 0.65))
  };
  const content = { boxes, links, groups: groups.map(group => ({ ...group, layerSpacing })) };
  const placed = placeBest(content, directions, { ...layerSpacing, ...(groups.length ? { 'elk.hierarchyHandling': 'INCLUDE_CHILDREN' } : {}) });
  const width = canvasWidth(placed.width);
  const shiftX = (width - placed.width) / 2;
  const frameOf = ({ x, y, width: boxWidth, height }) => ({ x: round(x + shiftX), y: round(y + top), width: round(boxWidth), height: round(height) });
  const pointOf = ({ x, y }) => ({ x: round(x + shiftX), y: round(y + top) });
  const nodeById = new Map(placed.children.flatMap(node => [node, ...(node.children ?? [])]).map(node => [node.id, node]));
  return {
    width,
    bottom: Math.ceil(top + placed.height),
    boxes: boxes.map((_, index) => frameOf(nodeById.get(`box${index}`))),
    groups: groups.map((_, index) => frameOf(nodeById.get(`group${index}`))),
    routes: placed.edges.map(({ sections: [section], labels }) => ({
      points: [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(pointOf),
      label: labels?.length ? frameOf(labels[0]) : null
    }))
  };
}
