import { layoutGraph } from '../layout/graph.mjs';
import { validateEdges, validateNodes } from '../validation.mjs';

const validateGraph = edgeRules => (model, errors) => {
  validateEdges(model, validateNodes(model, errors), errors, edgeRules);
  if (!Array.isArray(model.nodes) || model.nodes.length < 2) errors.push(`${model.type} needs at least two nodes.`);
};

function describeGraph(model) {
  const nodes = model.nodes ?? [];
  const labelById = new Map(nodes.map(node => [node.id, node.label]));
  const edges = (model.edges ?? []).map(edge => `${labelById.get(edge.from)} → ${labelById.get(edge.to)}${edge.label ? ` (${edge.label})` : ''}`);
  return [
    `${model.type} diagram. Nodes: ${nodes.map(node => node.label).join(', ')}.`,
    ...(edges.length ? [`Connections: ${edges.join('; ')}.`] : [])
  ].join(' ');
}

export const graphType = (id, layout = layoutGraph) => ({
  id,
  family: 'graph',
  validate: validateGraph({ allowSelfLoops: layout === layoutGraph }),
  layout,
  describe: describeGraph
});
