import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv2020 from 'ajv/dist/2020.js';
import { modelSchema, validate } from '../lib/forge.mjs';

const accepts = new Ajv2020({ strict: true, allowUnionTypes: true, strictTypes: false, strictRequired: false }).compile(modelSchema());
const pair = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
const link = extra => ({ from: 'a', to: 'b', ...extra });
const gantt = task => ({ type: 'gantt', title: 'T', tasks: [{ label: 'A', start: '2027-01-04', days: 2, ...task }] });
const quadrant = item => ({ type: 'quadrant', title: 'T', xAxis: { low: 'l', high: 'h' }, yAxis: { low: 'l', high: 'h' }, quadrants: ['a', 'b', 'c', 'd'], items: [{ label: 'A', x: 0, y: 1, ...item }] });
const sankey = extra => ({ type: 'sankey', title: 'T', nodes: pair, links: [link({ value: 1 })], ...extra });
const er = (relation, attributes) => ({ type: 'er', title: 'T', entities: [{ ...pair[0], attributes }, pair[1]], relations: [link({ cardinality: '1:N', ...relation })] });
const uml = (relation, entry) => ({ type: 'class', title: 'T', classes: [{ ...pair[0], ...entry }, pair[1]], relations: [link({ kind: 'association', ...relation })] });
const c4 = (node, extra) => ({ type: 'c4', title: 'T', level: 'context', nodes: [{ ...pair[0], kind: 'person', ...node }, { ...pair[1], kind: 'system' }], edges: [link()], ...extra });

const graph = (type, node, edge) => ({ type, title: 'T', nodes: [{ ...pair[0], ...node }, pair[1]], edges: [link(edge)] });
const list = (type, item, key = 'items') => ({ type, title: 'T', [key]: [{ label: 'A', ...item }] });

const VALID = {
  'workflow store step': graph('workflow', { kind: 'store' }),
  'dataflow null kind': graph('dataflow', { kind: null }),
  'sequence reply': graph('sequence', {}, { kind: 'reply' }),
  'journey score': graph('journey', { score: 5 }),
  'roadmap phase in rows': list('roadmap', { phase: 'Now' }, 'rows'),
  'roadmap ignored bad rows': { ...list('roadmap'), rows: [{ phase: 1 }] },
  'comparison points': list('comparison', { points: ['Fast', 2] }),
  'gantt days': gantt(),
  'gantt end and null days': gantt({ days: null, end: '2027-01-05' }),
  'gantt milestone': gantt({ days: null, milestone: true }),
  'gantt progress bounds': gantt({ progress: 100 }),
  'quadrant corners': quadrant(),
  'sankey links': sankey(),
  'sankey edges with null links': sankey({ links: null, edges: [link({ value: 2 })] }),
  'er optional side': er({ cardinality: '0..1:0..N' }, [{ name: 'id', key: 'PK' }]),
  'er null attributes': er({}, null),
  'er self relation': er({ to: 'a' }),
  'class members': uml({}, { attributes: ['+id'], methods: ['+run()'] }),
  'c4 boundary': c4({ boundary: 'Bank' }),
  'c4 null edges': c4({}, { edges: null })
};

const INVALID = {
  'workflow unknown kind': graph('workflow', { kind: 'sink' }),
  'dataflow unknown kind': graph('dataflow', { kind: 'decision' }),
  'sequence unknown kind': graph('sequence', {}, { kind: 'ask' }),
  'journey score 6': graph('journey', { score: 6 }),
  'roadmap numeric phase in series': list('roadmap', { phase: 1 }, 'series'),
  'comparison nine points': list('comparison', { points: Array(9).fill('x') }),
  'comparison points string': list('comparison', { points: 'fast' }),
  'gantt without tasks': { type: 'gantt', title: 'T', tasks: [] },
  'gantt end and days': gantt({ end: '2027-01-05' }),
  'gantt without length': gantt({ days: null }),
  'gantt without start': gantt({ start: null }),
  'gantt milestone with days': gantt({ milestone: true }),
  'gantt loose date': gantt({ start: '4 Jan 2027' }),
  'gantt fractional days': gantt({ days: 1.5 }),
  'gantt progress over 100': gantt({ progress: 101 }),
  'gantt 41 tasks': { type: 'gantt', title: 'T', tasks: Array(41).fill(gantt().tasks[0]) },
  'quadrant x over 1': quadrant({ x: 1.01 }),
  'quadrant string y': quadrant({ y: '0.5' }),
  'quadrant three names': { ...quadrant(), quadrants: ['a', 'b', 'c'] },
  'quadrant axis without high': { ...quadrant(), xAxis: { low: 'l' } },
  'sankey zero value': sankey({ links: [link({ value: 0 })] }),
  'sankey both keys': sankey({ edges: [link({ value: 1 })] }),
  'sankey no links': sankey({ links: [] }),
  'er bad cardinality': er({ cardinality: '1:2' }),
  'er trailing newline in cardinality': er({ cardinality: '1:N\n' }),
  'er bad key': er({}, [{ name: 'id', key: 'XX' }]),
  'er 25 attributes': er({}, Array(25).fill({ name: 'x' })),
  'class unknown kind': uml({ kind: 'friend' }),
  'class blank method': uml({}, { methods: [' '] }),
  'c4 unknown level': c4({}, { level: 'code' }),
  'c4 node without kind': c4({ kind: undefined }),
  'c4 blank boundary': c4({ boundary: ' ' })
};

for (const [name, model] of Object.entries(VALID)) {
  test(`schema and validate accept ${name}`, () => {
    assert.deepEqual(validate(model), []);
    assert.ok(accepts(model), JSON.stringify(accepts.errors));
  });
}

for (const [name, model] of Object.entries(INVALID)) {
  test(`schema and validate reject ${name}`, () => {
    assert.notDeepEqual(validate(JSON.parse(JSON.stringify(model))), []);
    assert.equal(accepts(JSON.parse(JSON.stringify(model))), false);
  });
}

test('an impossible calendar date passes the schema but not validate', () => {
  const model = gantt({ start: '2027-02-30' });
  assert.ok(accepts(model));
  assert.match(validate(model).join(), /tasks\[0\]\.start must be a real date/);
});
