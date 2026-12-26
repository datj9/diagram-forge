import { layoutDataflow } from '../layout/dataflow.mjs';
import { layoutGraph } from '../layout/graph.mjs';
import { layoutHierarchy } from '../layout/hierarchy.mjs';
import { layoutJourney } from '../layout/journey.mjs';
import { layoutLifecycle } from '../layout/lifecycle.mjs';
import { findCycle } from '../layout/ordering.mjs';
import { layoutSequence } from '../layout/sequence.mjs';
import { layoutWorkflow } from '../layout/workflow.mjs';
import { isPlainObject, validateEdges, validateKinds, validateNodes } from '../validation.mjs';
import { EXTENDED_SCHEMAS, MAX_EDGES } from './schemas.mjs';

const MIN_SCORE = 1;
const MAX_SCORE = 5;

const validateGraph = ({ allowsSelfLoops, maxEdges, checks = [] }) => (model, errors) => {
  const earlierErrors = errors.length;
  validateEdges(model, validateNodes(model, errors), errors, { allowsSelfLoops, maxEdges });
  if (!Array.isArray(model.nodes) || model.nodes.length < 2) errors.push(`${model.type} needs at least two nodes.`);
  const isWellFormed = errors.length === earlierErrors;
  for (const check of checks) check(model, errors, isWellFormed);
};

const nodeKinds = kinds => (model, errors) => validateKinds(model, 'nodes', kinds, errors);
const edgeKinds = kinds => (model, errors) => validateKinds(model, 'edges', kinds, errors);

function noCycles(model, errors, isWellFormed) {
  const cycle = isWellFormed && findCycle(model.nodes, model.edges ?? []);
  if (cycle) errors.push(`${model.type} edges must not form a cycle: ${cycle.join(' → ')}.`);
}

function scoresInRange(model, errors) {
  if (!Array.isArray(model.nodes)) return;
  model.nodes.forEach((node, index) => {
    if (!isPlainObject(node) || node.score == null) return;
    if (!(typeof node.score === 'number' && node.score >= MIN_SCORE && node.score <= MAX_SCORE)) errors.push(`nodes[${index}].score must be a number from ${MIN_SCORE} to ${MAX_SCORE}.`);
  });
}

const noteOf = parts => {
  const notes = parts.filter(Boolean);
  return notes.length ? ` (${notes.join(', ')})` : '';
};

const describeGraph = ({ nodeNote = () => null, edgeNote = () => null }) => model => {
  const nodes = model.nodes ?? [];
  const labelById = new Map(nodes.map(node => [node.id, node.label]));
  const edges = (model.edges ?? []).map(edge => `${labelById.get(edge.from)} → ${labelById.get(edge.to)}${noteOf([edge.label, edgeNote(edge)])}`);
  return [
    `${model.type} diagram. Nodes: ${nodes.map(node => `${node.label}${noteOf([nodeNote(node)])}`).join(', ')}.`,
    ...(edges.length ? [`Connections: ${edges.join('; ')}.`] : [])
  ].join(' ');
};

const kindNote = node => node.kind;

// Layout time grows faster than the edge count: past these limits it takes many seconds or exhausts the stack.
const GRAPH_TYPES = {
  architecture: { layout: layoutGraph, allowsSelfLoops: true, maxEdges: MAX_EDGES.architecture },
  dataflow: { layout: layoutDataflow, checks: [nodeKinds(['source', 'process', 'store', 'sink'])], nodeNote: kindNote },
  workflow: { layout: layoutWorkflow, checks: [nodeKinds(['step', 'decision', 'start', 'end', 'store'])], nodeNote: kindNote },
  sequence: { layout: layoutSequence, checks: [edgeKinds(['message', 'reply'])], allowsSelfLoops: true, edgeNote: edge => (edge.kind === 'reply' ? 'reply' : null) },
  lifecycle: { layout: layoutLifecycle, maxEdges: MAX_EDGES.lifecycle },
  hierarchy: { layout: layoutHierarchy, maxEdges: MAX_EDGES.hierarchy, checks: [noCycles] },
  journey: { layout: layoutJourney, checks: [scoresInRange], nodeNote: node => (node.score == null ? null : `score ${node.score}`) }
};

export const graphType = id => ({ id, family: 'graph', schema: EXTENDED_SCHEMAS[id], validate: validateGraph(GRAPH_TYPES[id]), layout: GRAPH_TYPES[id].layout, describe: describeGraph(GRAPH_TYPES[id]) });
