import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { importMermaid, modelSchema, supportedTypes, validate } from '../lib/forge.mjs';
import { buildSchema } from '../lib/schema.mjs';

const compile = schema => new Ajv2020({ strict: true, allowUnionTypes: true, strictTypes: false, allErrors: true }).compile(schema);
const accepts = compile(modelSchema());
const readDirectory = (relative, extension) => {
  const directory = new URL(relative, import.meta.url);
  return readdirSync(directory).filter(file => file.endsWith(extension)).map(file => ({ file, text: readFileSync(new URL(file, directory), 'utf8') }));
};

const nodes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
const graph = overrides => ({ type: 'architecture', title: 'T', nodes, edges: [{ from: 'a', to: 'b' }], ...overrides });
const chart = overrides => ({ type: 'chart', title: 'T', items: [{ label: 'A', value: 1 }], ...overrides });
const withNode = node => graph({ nodes: [...nodes, node], edges: [] });
const withEdge = edge => graph({ edges: [edge] });

const VALID = {
  'no edges': graph({ edges: undefined }),
  'null edges': graph({ edges: null }),
  'numeric title and ids': { type: 'dataflow', title: 7, nodes: [{ id: 0, label: 0 }, { id: 1.5, label: 'x' }], edges: [{ from: 0, to: 1.5 }] },
  'null group and subtitle': graph({ subtitle: null, nodes: [{ id: 'a', label: 'A', group: null }, nodes[1]] }),
  'unknown fields': graph({ extra: true, nodes: [{ ...nodes[0], kind: 'decision', shape: 1 }, nodes[1]] }),
  '$schema key': graph({ $schema: './diagram-forge.schema.json' }),
  'null value': chart({ items: [{ value: null }] }),
  'zero value': chart({ items: [{ value: 0 }] }),
  'rows after null items': chart({ items: null, rows: [{ label: 'A' }] }),
  'series only': chart({ items: undefined, series: [{}] }),
  'ignored bad rows': chart({ rows: 'ignored' }),
  'ten items': chart({ items: Array(10).fill({}) })
};

const INVALID = {
  'an array': [],
  'null': null,
  'a string': 'x',
  'no type': graph({ type: undefined }),
  'unknown type': graph({ type: 'bogus' }),
  'inherited type name': graph({ type: 'constructor' }),
  'no title': graph({ title: undefined }),
  'null title': graph({ title: null }),
  'blank title': graph({ title: ' \n ' }),
  'no nodes': graph({ nodes: undefined, edges: [] }),
  'null nodes': graph({ nodes: null, edges: [] }),
  'nodes object': graph({ nodes: {}, edges: [] }),
  'one node': graph({ nodes: [nodes[0]], edges: [] }),
  'null node': withNode(null),
  'node without id': withNode({ label: 'x' }),
  'node with blank id': withNode({ id: ' ', label: 'x' }),
  'node with boolean id': withNode({ id: true, label: 'x' }),
  'node with infinite id': withNode({ id: JSON.parse('1e999'), label: 'x' }),
  'node without label': withNode({ id: 'c' }),
  'node with blank label': withNode({ id: 'c', label: '' }),
  'node with object label': withNode({ id: 'c', label: {} }),
  'node with numeric group': withNode({ id: 'c', label: 'x', group: 4 }),
  'edges object': graph({ edges: {} }),
  'string edge': withEdge('a'),
  'edge without to': withEdge({ from: 'a' }),
  'edge with null from': withEdge({ from: null, to: 'a' }),
  'no items': chart({ items: undefined }),
  'empty items': chart({ items: [] }),
  'items string': chart({ items: 'x' }),
  'eleven items': chart({ items: Array(11).fill({}) }),
  'array item': chart({ items: [[]] }),
  'negative value': chart({ items: [{ value: -1 }] }),
  'string value': chart({ items: [{ value: '5' }] }),
  'bad rows after null items': chart({ items: null, rows: [{ value: -1 }] }),
  'boolean title': graph({ title: true }),
  'object subtitle': graph({ subtitle: { text: 'x' } }),
  'object edge label': withEdge({ from: 'a', to: 'b', label: { text: 'x' } }),
  'boolean item detail': chart({ items: [{ detail: true }] }),
  'too many edges': graph({ edges: Array(301).fill({ from: 'a', to: 'b' }) }),
  'null series': chart({ items: undefined, series: null })
};

const ONLY_THE_COMMAND_REJECTS = {
  'unknown node reference': withEdge({ from: 'a', to: 'missing' }),
  'duplicate ids': withNode({ id: 'a', label: 'again' }),
  'self-loop': { ...withEdge({ from: 'a', to: 'a' }), type: 'workflow' }
};

const asJson = model => (model && typeof model === 'object' && !Array.isArray(model) ? Object.fromEntries(Object.entries(model).filter(([, value]) => value !== undefined)) : model);

for (const [name, model] of Object.entries(VALID)) {
  test(`schema and validate accept ${name}`, () => {
    assert.deepEqual(validate(asJson(model)), []);
    assert.ok(accepts(asJson(model)), JSON.stringify(accepts.errors));
  });
}

for (const [name, model] of Object.entries(INVALID)) {
  test(`schema and validate reject ${name}`, () => {
    assert.notDeepEqual(validate(asJson(model)), []);
    assert.equal(accepts(asJson(model)), false);
  });
}

test('rules the schema cannot express are left to validate and named in the description', () => {
  for (const model of Object.values(ONLY_THE_COMMAND_REJECTS)) {
    assert.notDeepEqual(validate(model), []);
    assert.ok(accepts(model));
  }
  assert.match(modelSchema().description, /existing node ids.*unique.*same node.*cycles/);
});

for (const { file, text } of [...readDirectory('./fixtures/', '.json'), ...readDirectory('../examples/', '.json')]) {
  test(`schema agrees with validate on ${file}`, () => {
    const model = JSON.parse(text);
    assert.deepEqual(validate(model), []);
    assert.ok(accepts(model), JSON.stringify(accepts.errors));
  });
}

for (const { file, text } of readDirectory('./fixtures/mermaid/', '.mmd')) {
  test(`schema accepts the model imported from ${file}`, () => {
    assert.ok(accepts(importMermaid(text).model), JSON.stringify(accepts.errors));
  });
}

test('every registered type has a branch that rejects a model without content', () => {
  const schema = modelSchema();
  assert.deepEqual(schema.properties.type.enum, supportedTypes());
  assert.deepEqual(schema.allOf.map(branch => branch.if.properties.type.const), supportedTypes());
  for (const type of supportedTypes()) {
    assert.notDeepEqual(validate({ type, title: 'T' }), [], type);
    assert.equal(accepts({ type, title: 'T' }), false, type);
  }
});

test('a type without a fragment or a known family is refused by name', () => {
  assert.throws(() => buildSchema([{ id: 'gantt', family: 'plan' }]), /"gantt" has no JSON Schema/);
});

test('a fragment replaces the family default, or extends it through $ref', () => {
  const definitions = [
    { id: 'gantt', family: 'graph', schema: { required: ['tasks'], properties: { tasks: { type: 'array' } } } },
    { id: 'journey', family: 'graph', schema: { $ref: '#/$defs/graph', properties: { nodes: { items: { properties: { score: { type: 'number' } } } } } } }
  ];
  const acceptsCustom = compile(buildSchema(definitions));
  assert.ok(acceptsCustom({ type: 'gantt', title: 'T', tasks: [] }));
  assert.ok(acceptsCustom({ type: 'journey', title: 'T', nodes: [{ ...nodes[0], score: 3 }, nodes[1]] }));
  assert.equal(acceptsCustom({ type: 'journey', title: 'T', nodes: [{ ...nodes[0], score: 'x' }, nodes[1]] }), false);
  assert.equal(acceptsCustom({ type: 'journey', title: 'T', nodes: [nodes[0]] }), false);
});

test('the schema identifies itself and callers cannot change it for others', () => {
  const schema = modelSchema();
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.match(schema.$id, /^https:\/\//);
  schema.$defs.node.required.push('changed');
  assert.deepEqual(modelSchema().$defs.node.required, ['id', 'label']);
});
