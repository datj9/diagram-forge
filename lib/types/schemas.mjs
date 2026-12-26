const id = { $ref: '#/$defs/id' };
const text = { $ref: '#/$defs/text' };
const optionalText = { type: ['string', 'number', 'null'] };
const orNull = schema => ({ anyOf: [schema, { type: 'null' }] });
const listOf = (required, properties, { min = 0, max }) => ({ type: 'array', minItems: min, maxItems: max, items: { type: 'object', required, properties } });
const optionalList = (...list) => orNull(listOf(...list));
const isGiven = key => ({ required: [key], properties: { [key]: { not: { type: 'null' } } } });
const isMissing = key => ({ not: isGiven(key) });

const DATE = '^\\d{4}-\\d{2}-\\d{2}$';
const date = { type: ['string', 'null'], pattern: DATE };
const SIDE = '(1|0\\.\\.1|N|M|1\\.\\.N|1\\.\\.M|0\\.\\.N|0\\.\\.M)';
const ends = { from: id, to: id };

const ganttLength = {
  if: { required: ['milestone'], properties: { milestone: { const: true } } },
  then: { allOf: [isMissing('end'), isMissing('days')] },
  else: { oneOf: [isGiven('end'), isGiven('days')] }
};

export const ganttSchema = {
  description: 'Tasks on a calendar. Dates are YYYY-MM-DD and end is inclusive.',
  required: ['tasks'],
  properties: {
    tasks: {
      type: 'array',
      minItems: 1,
      maxItems: 40,
      items: {
        type: 'object',
        required: ['label'],
        properties: {
          id: orNull(id),
          label: text,
          start: { ...date, description: 'First day. Without it the task begins the day after its "after" task ends.' },
          end: { ...date, description: 'Last day, inclusive. Give end or days, not both.' },
          days: { type: ['integer', 'null'], minimum: 1, maximum: 3650 },
          section: optionalText,
          progress: { type: ['number', 'null'], minimum: 0, maximum: 100 },
          after: { ...orNull(id), description: 'id of the task this one follows.' },
          milestone: { type: ['boolean', 'null'] }
        },
        allOf: [{ anyOf: [isGiven('start'), isGiven('after')] }, ganttLength]
      }
    },
    today: { ...date, description: 'Draws a "today" line; never taken from the clock.' }
  }
};

const axis = { type: 'object', required: ['low', 'high'], properties: { low: text, high: text, label: optionalText } };
const share = { type: 'number', minimum: 0, maximum: 1 };

export const quadrantSchema = {
  description: 'A 2x2 grid with points placed on two axes.',
  required: ['xAxis', 'yAxis', 'quadrants', 'items'],
  properties: {
    xAxis: axis,
    yAxis: axis,
    quadrants: { type: 'array', minItems: 4, maxItems: 4, items: text, description: 'Names in this order: top left, top right, bottom left, bottom right.' },
    items: listOf(['label', 'x', 'y'], { id: orNull(id), label: text, x: share, y: share }, { min: 1, max: 20 })
  }
};

const flows = listOf(['from', 'to', 'value'], { ...ends, value: { type: 'number', exclusiveMinimum: 0, maximum: 1e12 } }, { min: 1, max: 80 });

export const sankeySchema = {
  description: 'Weighted flows between nodes, under links or edges.',
  required: ['nodes'],
  properties: { nodes: listOf(['id', 'label'], { id, label: text }, { min: 2, max: 40 }), links: orNull(flows), edges: orNull(flows) },
  oneOf: [isGiven('links'), isGiven('edges')]
};

export const erSchema = {
  description: 'Entities and their relations with crow\'s-foot ends.',
  required: ['entities'],
  properties: {
    entities: listOf(['id', 'label'], {
      id,
      label: text,
      attributes: optionalList(['name'], { name: text, type: optionalText, key: { enum: ['PK', 'FK', 'UK', null] } }, { max: 24 })
    }, { min: 1, max: 24 }),
    relations: optionalList(['from', 'to', 'cardinality'], {
      ...ends,
      label: optionalText,
      cardinality: { type: 'string', pattern: `^${SIDE}:${SIDE}$`, description: 'from side:to side, for example "1:0..N".', examples: ['1:1', '1:N', 'N:1', 'N:M', '1:0..N'] }
    }, { max: 48 })
  }
};

const members = orNull({ type: 'array', maxItems: 20, items: { type: 'string', pattern: '\\S' } });

export const classSchema = {
  description: 'UML classes and their relations.',
  required: ['classes'],
  properties: {
    classes: listOf(['id', 'label'], { id, label: text, stereotype: optionalText, attributes: members, methods: members }, { min: 1, max: 24 }),
    relations: optionalList(['from', 'to', 'kind'], {
      ...ends,
      label: optionalText,
      kind: { enum: ['inheritance', 'implementation', 'composition', 'aggregation', 'association', 'dependency'], description: 'from is the child, the whole, or the dependent class.' }
    }, { max: 48 })
  }
};

export const c4Schema = {
  description: 'A C4 model view: people, systems and what connects them.',
  required: ['level', 'nodes'],
  properties: {
    level: { enum: ['context', 'container', 'component'] },
    nodes: listOf(['id', 'label', 'kind'], {
      id,
      label: text,
      kind: { enum: ['person', 'system', 'container', 'component', 'database', 'external'] },
      technology: optionalText,
      description: optionalText,
      boundary: { type: ['string', 'null'], pattern: '\\S', description: 'Nodes with the same boundary share one dashed box.' }
    }, { min: 1, max: 24 }),
    edges: optionalList(['from', 'to'], { ...ends, label: optionalText, technology: optionalText }, { max: 48 })
  }
};

const extendGraph = (list, properties) => ({ $ref: '#/$defs/graph', properties: { [list]: { items: { properties } } } });
const limitEdges = maxItems => ({ $ref: '#/$defs/graph', properties: { edges: { maxItems } } });
const kinds = (list, ...names) => extendGraph(list, { kind: { enum: [...names, null] } });

/** Only the list that is used is checked: items, else rows, else series. */
function extendItems(properties) {
  const list = { type: 'array', items: { properties } };
  return {
    $ref: '#/$defs/editorial',
    if: isGiven('items'),
    then: { properties: { items: list } },
    else: { if: isGiven('rows'), then: { properties: { rows: list } }, else: { properties: { series: list } } }
  };
}

export const MAX_EDGES = { architecture: 300, lifecycle: 1000, hierarchy: 1000 };

/** Optional fields that one type understands on top of its family's schema. */
export const EXTENDED_SCHEMAS = {
  architecture: limitEdges(MAX_EDGES.architecture),
  lifecycle: limitEdges(MAX_EDGES.lifecycle),
  hierarchy: limitEdges(MAX_EDGES.hierarchy),
  dataflow: kinds('nodes', 'source', 'process', 'store', 'sink'),
  workflow: kinds('nodes', 'step', 'decision', 'start', 'end', 'store'),
  sequence: kinds('edges', 'message', 'reply'),
  journey: extendGraph('nodes', { score: { type: ['number', 'null'], minimum: 1, maximum: 5, description: 'Satisfaction, drawn as a curve.' } }),
  roadmap: extendItems({ phase: { type: ['string', 'null'], description: 'Column, for example Now, Next or Later.' } }),
  comparison: extendItems({ points: { ...orNull({ type: 'array', maxItems: 8, items: text }), description: 'Bullet points under the value.' } })
};
