import { layoutC4 } from '../layout/c4.mjs';
import { checkOptionalText, hasText } from '../validation.mjs';
import { checkChoice, labelsById, validateEntries, validateLinks } from './entries.mjs';
import { c4Schema } from './schemas.mjs';

const MAX_NODES = 24;
const MAX_EDGES = 48;
const LEVELS = ['context', 'container', 'component'];
const KINDS = ['person', 'system', 'container', 'component', 'database', 'external'];

function validateC4(model, errors) {
  checkChoice(model.level, 'level', LEVELS, errors);
  const ids = validateEntries(model, 'nodes', {
    max: MAX_NODES,
    check: (node, path) => {
      checkChoice(node.kind, `${path}.kind`, KINDS, errors);
      checkOptionalText(node, path, ['technology', 'description'], errors);
      if (node.boundary != null && !(typeof node.boundary === 'string' && hasText(node.boundary))) errors.push(`${path}.boundary must be a non-empty string.`);
    }
  }, errors);
  validateLinks(model, 'edges', { ids, max: MAX_EDGES, check: (edge, path) => checkOptionalText(edge, path, ['label', 'technology'], errors) }, errors);
}

const describeNode = ({ label, kind, technology, description, boundary }) => {
  const facts = [kind, technology, boundary ? `inside ${boundary}` : null].filter(Boolean).join(', ');
  return `${label} (${facts})${description ? `: ${description}` : ''}`;
};

function describeC4({ level, nodes, edges }) {
  const labels = labelsById(nodes);
  const edgeTexts = (edges ?? []).map(({ from, to, label, technology }) => {
    const note = [label, technology && `via ${technology}`].filter(Boolean).join(' ');
    return `${labels.get(from)} → ${labels.get(to)}${note ? ` (${note})` : ''}`;
  });
  return `c4 ${level} diagram. Elements: ${nodes.map(describeNode).join('; ')}.${edgeTexts.length ? ` Connections: ${edgeTexts.join('; ')}.` : ''}`;
}

export const c4Type = { id: 'c4', family: 'c4', schema: c4Schema, validate: validateC4, layout: layoutC4, describe: describeC4 };
