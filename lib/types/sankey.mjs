import { formatAmount, layoutSankey } from '../layout/sankey.mjs';
import { findCycle, labelsById, validateEntries, validateLinks } from './entries.mjs';
import { sankeySchema } from './schemas.mjs';

const MAX_NODES = 40;
const MAX_LINKS = 80;
const MAX_VALUE = 1e12;

const linksKey = model => (model.links == null && model.edges != null ? 'edges' : 'links');
const linksOf = model => model[linksKey(model)] ?? [];

function checkFlow(model, ids, key, errors) {
  const links = linksOf(model);
  const targets = new Map([...ids].map(id => [id, links.filter(({ from }) => from === id).map(({ to }) => to)]));
  const looping = findCycle(ids, id => targets.get(id));
  if (looping != null) errors.push(`${key} form a cycle through "${looping}"; a sankey only flows forward.`);
  const linked = new Set(links.flatMap(({ from, to }) => [from, to]));
  model.nodes.forEach(({ id }, index) => {
    if (!linked.has(id)) errors.push(`nodes[${index}] "${id}" has no links.`);
  });
}

function validateSankey(model, errors) {
  const errorsBefore = errors.length;
  if (model.links != null && model.edges != null) return errors.push('sankey takes links or edges, not both.');
  const key = linksKey(model);
  const ids = validateEntries(model, 'nodes', { min: 2, max: MAX_NODES }, errors);
  validateLinks(model, key, {
    ids,
    max: MAX_LINKS,
    check: ({ value }, path) => {
      if (!(typeof value === 'number' && value > 0 && value <= MAX_VALUE)) errors.push(`${path}.value must be a number greater than 0 and at most ${MAX_VALUE}.`);
    }
  }, errors);
  if (model[key] == null || model[key].length === 0) errors.push('sankey needs at least one link.');
  if (errors.length === errorsBefore) checkFlow(model, ids, key, errors);
}

function describeSankey(model) {
  const labels = labelsById(model.nodes);
  const flows = linksOf(model).map(({ from, to, value }) => `${labels.get(from)} → ${labels.get(to)}: ${formatAmount(value)}`);
  return `sankey diagram. Nodes: ${model.nodes.map(({ label }) => label).join(', ')}. Flows: ${flows.join('; ')}.`;
}

export const sankeyType = {
  id: 'sankey',
  family: 'sankey',
  schema: sankeySchema,
  validate: validateSankey,
  layout: (model, frame) => layoutSankey({ nodes: model.nodes, links: linksOf(model) }, frame),
  describe: describeSankey
};
