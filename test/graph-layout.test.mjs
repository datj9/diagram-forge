import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildScene } from '../lib/forge.mjs';
import { backwardLinks } from '../lib/layout/graph-cycles.mjs';
import { elbowPath, simplify, squareUp } from '../lib/layout/routing.mjs';
import { graphGeometry, layoutProblems } from './support/geometry.mjs';

const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const GRAPH_FIXTURES = ['architecture', 'dataflow', 'workflow', 'journey', 'hierarchy', 'sequence', 'lifecycle', 'routing-practice', 'commerce-platform'];
const graph = (nodes, links = [], extra = {}) => ({
  type: 'architecture', title: 'Graph', nodes, edges: links.map(([from, to, label]) => ({ from, to, ...(label ? { label } : {}) })), ...extra
});
const nodesOf = (count, groupFor = () => undefined) => Array.from({ length: count }, (_, index) => ({ id: index, label: `Service ${index}`, ...(groupFor(index) ? { group: groupFor(index) } : {}) }));
const contentAspect = ({ cards }) => (Math.max(...cards.map(card => card.right)) - Math.min(...cards.map(card => card.left))) / (Math.max(...cards.map(card => card.bottom)) - Math.min(...cards.map(card => card.top)));

const seeded = start => {
  let state = start * 7919;
  const next = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648; };
  for (let warmUp = 0; warmUp < 5; warmUp++) next();
  return next;
};
const LABELS = ['API', 'Service gateway', 'Payment authorisation and fraud scoring', 'LEDGER POSTING', '漢字ラベル', 'Cổ điển'];
const EDGE_LABELS = ['calls', 'reads and writes', 'publish order.created', 'async settlement batch every night', 'ok'];

function randomModel(seed) {
  const random = seeded(seed);
  const below = limit => Math.floor(random() * limit);
  const count = 2 + below(24), groupCount = below(7), edgeCount = below(count * 1.6);
  const nodes = Array.from({ length: count }, (_, id) => ({ id, label: `${LABELS[below(LABELS.length)]} ${id}`, ...(groupCount && random() > 0.05 ? { group: `Group ${below(groupCount)}` } : {}) }));
  const links = Array.from({ length: edgeCount }, () => [below(count), below(count), random() < 0.4 ? EDGE_LABELS[below(EDGE_LABELS.length)] : undefined]);
  return graph(nodes, links);
}

for (const name of GRAPH_FIXTURES) {
  test(`${name} model as architecture: nothing overlaps and no edge runs through a card`, () => assert.deepEqual(layoutProblems(buildScene({ ...fixture(name), type: 'architecture' })), []));
}

test('the realistic fixture has 30+ cards in 8+ groups and one connector per edge', () => {
  const model = fixture('commerce-platform');
  const { cards, groups, routes } = graphGeometry(buildScene(model));
  assert.ok(cards.length >= 30 && groups.length >= 8);
  assert.deepEqual([cards.length, routes.length], [model.nodes.length, model.edges.length]);
});

test('seeded random graphs keep every geometric guarantee', () => {
  for (let seed = 1; seed <= 150; seed++) assert.deepEqual(layoutProblems(buildScene(randomModel(seed))), [], `seed ${seed}`);
});

test('a dense graph keeps every geometric guarantee', () => {
  const random = seeded(3);
  const links = Array.from({ length: 170 }, () => [Math.floor(random() * 90), Math.floor(random() * 90)]);
  assert.deepEqual(layoutProblems(buildScene(graph(nodesOf(90, index => `G${index % 9}`), links))), []);
});

test('groups that call each other both ways do not overlap', () => {
  const links = [[0, 1, 'ask'], [1, 0, 'reply'], [2, 4], [4, 2], [5, 0], [3, 8], [8, 6], [0, 3], [3, 0], [6, 6, 'retry']];
  const scene = buildScene(graph(nodesOf(9, index => `G${index % 3}`), links));
  assert.deepEqual(layoutProblems(scene), []);
  const lefts = graphGeometry(scene).groups.map(group => group.left);
  assert.deepEqual([...lefts].sort((first, second) => first - second), lefts, 'groups on a cycle read in model order');
});

test('a group with a branching inner flow is laid out left to right inside its boundary', () => {
  const links = [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [4, 5], [4, 6], [6, 7], [7, 8], [8, 0], [9, 0], [5, 9]];
  const scene = buildScene(graph(nodesOf(10, index => (index < 9 ? 'Core' : 'Edge')), links));
  assert.deepEqual(layoutProblems(scene), []);
  const { cards } = graphGeometry(scene);
  assert.ok(cards[0].right < cards[1].left && cards[1].right < cards[3].left && cards[3].right < cards[4].left);
});

test('neighbours in a small group join with a straight drop and other inner edges use a lane beside the cards', () => {
  const scene = buildScene(graph(nodesOf(4, index => (index < 3 ? 'Steps' : 'Done')), [[0, 1, 'submit'], [1, 2], [0, 2], [2, 0], [2, 3]]));
  const { cards, routes } = graphGeometry(scene);
  assert.deepEqual(layoutProblems(scene), []);
  assert.deepEqual(routes[0], [[(cards[0].left + cards[0].right) / 2, cards[0].bottom], [(cards[1].left + cards[1].right) / 2, cards[1].top]]);
  const lanes = [routes[2], routes[3]].map(points => Math.max(...points.map(([x]) => x)));
  for (const lane of lanes) assert.ok(lane >= cards[0].right + 14);
  assert.ok(Math.abs(lanes[0] - lanes[1]) >= 10);
});

test('many edges on one side of a card share one trunk and one arrowhead', () => {
  const heads = groupFor => new Set(graphGeometry(buildScene(graph(nodesOf(13, groupFor), Array.from({ length: 12 }, (_, index) => [index + 1, 0])))).routes.map(points => points.at(-1).join())).size;
  assert.equal(heads(), 1);
  assert.equal(heads(index => (index ? 'Sources' : 'Hub')), 1);
});

test('graphs without edges, chains and stars stay balanced', () => {
  const shapes = {
    'no edges': graph(nodesOf(24)),
    'no edges in one group': graph(nodesOf(24, () => 'All')),
    chain: graph(nodesOf(16), Array.from({ length: 15 }, (_, index) => [index, index + 1])),
    'labelled chain of groups': graph(nodesOf(12, index => `Stage ${index}`), Array.from({ length: 11 }, (_, index) => [index, index + 1, 'next'])),
    'fan out': graph(nodesOf(21), Array.from({ length: 20 }, (_, index) => [0, index + 1])),
    'fan out into a group': graph(nodesOf(21, index => (index ? 'Consumers' : 'Hub')), Array.from({ length: 20 }, (_, index) => [0, index + 1]))
  };
  for (const [name, model] of Object.entries(shapes)) {
    const scene = buildScene(model);
    assert.deepEqual(layoutProblems(scene), [], name);
    const aspect = contentAspect(graphGeometry(scene));
    assert.ok(aspect > 0.7 && aspect < 3.5, `${name} aspect ${aspect.toFixed(2)}`);
    assert.ok(scene.width <= 1500, `${name} width ${scene.width}`);
  }
});

test('a model without groups draws no boundary; ungrouped cards beside groups fall under System', () => {
  const plain = graphGeometry(buildScene(graph(nodesOf(3), [[0, 1]])));
  assert.deepEqual([plain.groups.length, plain.headings.length], [0, 0]);
  const mixed = buildScene(graph([{ id: 'a', label: 'A', group: 'One' }, { id: 'b', label: 'B' }], [['a', 'b']]));
  assert.ok(mixed.elements.some(element => element.lines?.[0] === 'SYSTEM'));
});

test('ids 0 and "0" stay separate cards with their own edges', () => {
  const { routes } = graphGeometry(buildScene(graph([{ id: 0, label: 'Number' }, { id: '0', label: 'Text' }, { id: 'x', label: 'X' }], [[0, 'x'], ['0', 'x']])));
  assert.notDeepEqual(routes[0][0], routes[1][0]);
});

test('long headings and edge labels wrap, and a truncated label keeps its full text', () => {
  const label = 'validates every payment batch against the ledger before the nightly cut-off window closes';
  const group = 'Regional finance operations, compliance and reporting for every business unit';
  const scene = buildScene(graph([{ id: 1, label: 'WWWWWWWWWWWWWWWWWWWWWWWW', group }, { id: 2, label: 'B', group }, { id: 3, label: 'C', group: 'Other' }], [[1, 2, label], [2, 3, label]]));
  assert.deepEqual(layoutProblems(scene), []);
  const titles = scene.elements.filter(element => element.kind === 'group').map(element => element.title);
  assert.equal(titles.filter(title => title === label).length, 2);
  assert.ok(titles.includes(group));
});

test('only links on a cycle that run against the model order are backward', () => {
  const link = (from, to) => ({ from, to });
  assert.deepEqual(backwardLinks(3, [link(2, 1), link(1, 0)]), []);
  assert.deepEqual(backwardLinks(4, [link(0, 1), link(1, 2), link(2, 0), link(3, 2)]), [link(2, 0)]);
  assert.deepEqual(backwardLinks(2, [link(0, 0), link(1, 1)]), []);
  assert.equal(backwardLinks(20000, Array.from({ length: 20000 }, (_, index) => link(index, (index + 1) % 20000))).length, 1);
});

test('route helpers drop duplicate and collinear points and square sub-pixel steps', () => {
  assert.deepEqual(simplify([[0, 0], [0, 0], [10, 0], [20, 0], [20, 30]]), [[0, 0], [20, 0], [20, 30]]);
  assert.deepEqual(squareUp([[0, 5.4], [50, 5], [50.3, 80], [90, 80]]), [[0, 5], [50.3, 5], [50.3, 80], [90, 80]]);
  assert.equal(elbowPath([[0, 0], [20, 0], [20, 30]]), 'M0 0 L12 0 Q20 0, 20 8 L20 30');
});
