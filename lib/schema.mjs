import { supportedTypes, typeFor } from './types/registry.mjs';

const SCHEMA_ID = 'https://github.com/datj9/diagram-forge/model.schema.json';
const HAS_TEXT = '\\S';
const ref = name => ({ $ref: `#/$defs/${name}` });
const optionalText = description => ({ type: ['string', 'number', 'null'], description });
const isPresent = key => ({ required: [key], properties: { [key]: { not: { type: 'null' } } } });

const DESCRIPTION = [
  'Input model for diagram-forge. Unknown fields are allowed and ignored.',
  'JSON Schema cannot express these rules, so run "diagram-forge check" as well:',
  'edges must reference existing node ids; node ids must be unique;',
  'edges that start and end at the same node are rejected by types that do not support self-loops;',
  'cycles are rejected by types that need a tree or an acyclic flow;',
  'gantt dates must exist and tasks must not start before the task they follow; every sankey node needs a link.',
  'The schema is stricter than the command in one way: display text must be a string or number, not a boolean, array or object.'
].join(' ');

const DEFS = {
  id: { type: ['string', 'number'], pattern: HAS_TEXT, description: 'Unique identifier: a non-blank string or a number. 1 and "1" are different ids.' },
  text: { type: ['string', 'number'], pattern: HAS_TEXT, description: 'Non-blank display text.' },
  node: {
    type: 'object',
    description: 'A card in the diagram.',
    required: ['id', 'label'],
    properties: {
      id: ref('id'),
      label: { ...ref('text'), description: 'Text on the card; long labels wrap.' },
      group: { type: ['string', 'null'], description: 'Heading the node is placed under; nodes with the same group stay together.' },
      kind: { description: 'Optional role of the node.', examples: ['decision', 'start', 'end', 'store'] }
    }
  },
  edge: {
    type: 'object',
    description: 'An arrow between two nodes.',
    required: ['from', 'to'],
    properties: {
      from: { ...ref('id'), description: 'id of the node the arrow leaves.' },
      to: { ...ref('id'), description: 'id of the node the arrow points at.' },
      label: optionalText('Text on the arrow.'),
      kind: { description: 'Optional role of the arrow.', examples: ['reply'] }
    }
  },
  item: {
    type: 'object',
    description: 'One entry of a timeline, roadmap, comparison, matrix or chart.',
    properties: {
      label: optionalText('Headline of the entry.'),
      name: optionalText('Used when label is missing.'),
      detail: optionalText('Supporting text.'),
      date: optionalText('Date or period, shown as written.'),
      value: { type: ['number', 'null'], minimum: 0, description: 'Bar length; a finite number >= 0.' }
    }
  },
  items: { type: 'array', minItems: 1, maxItems: 10, items: ref('item') },
  graph: {
    description: 'Boxes and arrows.',
    required: ['nodes'],
    properties: {
      nodes: { type: 'array', minItems: 2, items: ref('node'), description: 'At least two nodes, in drawing order.' },
      edges: { type: ['array', 'null'], items: ref('edge'), description: 'Arrows between the nodes.' }
    }
  },
  editorial: {
    description: 'A list of entries under items, rows or series; the first one present is used.',
    properties: {
      items: { description: '1 to 10 entries.' },
      rows: { description: 'Same as items; used when items is missing.' },
      series: { description: 'Same as items; used when items and rows are missing.' }
    },
    if: isPresent('items'),
    then: { properties: { items: ref('items') } },
    else: {
      if: isPresent('rows'),
      then: { properties: { rows: ref('items') } },
      else: { required: ['series'], properties: { series: ref('items') } }
    }
  }
};

const FAMILY_SCHEMAS = new Map([['graph', ref('graph')], ['editorial', ref('editorial')]]);

function branchFor({ id, family, schema = FAMILY_SCHEMAS.get(family) }) {
  if (!schema) throw new Error(`Diagram type "${id}" has no JSON Schema: add a "schema" fragment to its registry row.`);
  return { if: { required: ['type'], properties: { type: { const: id } } }, then: schema };
}

/**
 * A registry row's `schema` replaces its family's default. To extend the default instead, keep the $ref:
 * `{ $ref: '#/$defs/graph', properties: { nodes: { items: { properties: { score: { type: 'number' } } } } } }`.
 */
export function buildSchema(definitions) {
  return structuredClone({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: SCHEMA_ID,
    title: 'diagram-forge model',
    description: DESCRIPTION,
    type: 'object',
    required: ['type', 'title'],
    properties: {
      $schema: { type: 'string', description: 'Path or URL of this schema, for editor completion.' },
      type: { enum: definitions.map(definition => definition.id), description: 'Diagram type.' },
      title: { ...ref('text'), description: 'Heading of the diagram.' },
      subtitle: optionalText('Line under the title.')
    },
    allOf: definitions.map(branchFor),
    $defs: DEFS
  });
}

export const modelSchema = () => buildSchema(supportedTypes().map(typeFor));
