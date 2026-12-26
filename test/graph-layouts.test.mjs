import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildScene, render, validate } from '../lib/forge.mjs';
import { dependencyDepths, findCycle, longestCycle } from '../lib/layout/ordering.mjs';
import { arrowsOf, bodyOf, connectorsOf, extentsOf, findText, isInside, overlap, samplePath, shapesOf, textsOf } from './support/scene.mjs';

const node = (id, extra = {}) => ({ id, label: `Node ${id}`, ...extra });
const edge = (from, to, extra = {}) => ({ from, to, ...extra });
const model = (type, nodes, edges = []) => ({ type, title: 'Layout', nodes, edges });
const boxOf = (body, label) => {
  const { x, y } = findText(body, label);
  return shapesOf(body).find(box => isInside([x + 1, y - 4], box, 0));
};
const ends = connector => {
  const points = samplePath(connector.d);
  return [points[0], points.at(-1)];
};
const near = (actual, expected, tolerance, message) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} vs ${expected}`);

const GRAPH_TYPES = ['architecture', 'dataflow', 'workflow', 'sequence', 'lifecycle', 'hierarchy', 'journey'];
const NEW_GRAPH_TYPES = GRAPH_TYPES.slice(1);
const EDITORIAL_TYPES = ['timeline', 'roadmap', 'comparison', 'matrix', 'chart'];
const plainGraph = { nodes: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }], edges: [{ from: 'a', to: 'b' }] };
const plainItems = { items: [{ label: 'One', value: 1 }, { label: 'Two', value: 2 }] };

test('no two types draw the same picture for the same input', () => {
  const picture = (type, body) => render({ type, title: 'Same', ...body }).replace(/df-[a-z0-9]+/g, 'ID').replace(/<desc.*?<\/desc>/, '');
  for (const [types, body] of [[GRAPH_TYPES, plainGraph], [EDITORIAL_TYPES, plainItems]]) {
    assert.equal(new Set(types.map(type => picture(type, body))).size, types.length);
  }
});

test('models without the new optional fields draw every label in every type', () => {
  for (const type of GRAPH_TYPES) {
    const body = bodyOf({ type, title: 'Old', nodes: [{ id: 'a', label: 'Alpha', group: 'G1' }, { id: 'b', label: 'Beta' }], edges: [{ from: 'a', to: 'b', label: 'link' }] });
    for (const label of ['Alpha', 'Beta', 'link']) assert.ok(findText(body, label), `${type}: ${label}`);
  }
  for (const type of EDITORIAL_TYPES) for (const label of ['One', 'Two']) assert.ok(findText(bodyOf({ type, title: 'Old', ...plainItems }), label), `${type}: ${label}`);
});

const seeded = seed => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
function randomModel(type, seed) {
  const random = seeded(seed);
  const pick = choices => choices[Math.floor(random() * choices.length)];
  const count = 2 + Math.floor(random() * 11);
  const nodes = Array.from({ length: count }, (_, id) => ({ id, label: `${pick(['Api', 'Payment authorisation and fraud scoring', 'Queue worker'])} ${id}`, group: `Group ${pick([1, 2, 3])}`, score: pick([1, 2, 3, 4, 5]) }));
  const edges = [];
  for (let index = 0; index < count * 1.4; index++) {
    const [from, to] = [Math.floor(random() * count), Math.floor(random() * count)];
    if (from === to) continue;
    edges.push({ from: type === 'hierarchy' ? Math.min(from, to) : from, to: type === 'hierarchy' ? Math.max(from, to) : to, label: pick([undefined, 'yes', 'a longer label here']) });
  }
  return model(type, nodes, edges);
}

test('random graphs never overlap shapes and stay inside the panel', () => {
  for (const type of NEW_GRAPH_TYPES) for (let seed = 1; seed <= 60; seed++) {
    const body = bodyOf(randomModel(type, seed));
    const shapes = shapesOf(body);
    shapes.forEach((shape, index) => shapes.slice(index + 1).forEach(other => assert.ok(!overlap(shape, other), `${type} seed ${seed}`)));
    for (const box of extentsOf(body)) assert.ok(box.x >= 34 && box.y >= 130 && box.x + box.width <= body.width - 34 && box.y + box.height <= body.height - 30, `${type} seed ${seed}: ${JSON.stringify(box)}`);
  }
});

test('random workflow, dataflow and hierarchy connectors never run through a shape', () => {
  for (const type of ['workflow', 'dataflow', 'hierarchy']) for (let seed = 1; seed <= 60; seed++) {
    const body = bodyOf(randomModel(type, seed));
    const shapes = shapesOf(body);
    // A connector may end inside the notch of a sink, 20px deep.
    const inset = type === 'dataflow' ? 21 : 3;
    for (const connector of connectorsOf(body)) for (const shape of shapes) {
      assert.ok(!samplePath(connector.d).some(point => isInside(point, shape, inset)), `${type} seed ${seed}: ${connector.d}`);
    }
  }
});

test('sequence draws one horizontal arrow per edge, in edge order, including backward ones', () => {
  const body = bodyOf(model('sequence', [node('a'), node('b'), node('c')], [edge('a', 'b', { label: 'first' }), edge('c', 'a', { label: 'second' }), edge('b', 'c', { kind: 'reply' })]));
  const arrows = arrowsOf(body).map(ends);
  assert.equal(arrows.length, 3);
  for (const [[, startY], [, endY]] of arrows) assert.equal(startY, endY);
  assert.ok(arrows[0][0][1] < arrows[1][0][1] && arrows[1][0][1] < arrows[2][0][1]);
  assert.ok(arrows[1][1][0] < arrows[1][0][0], 'the backward message points left');
  assert.ok(findText(body, 'second').y < arrows[1][0][1], 'the label sits above its line');
  assert.deepEqual(arrowsOf(body).map(({ dash }) => Boolean(dash)), [false, false, true]);
});

test('sequence keeps participants in node order on dashed lifelines', () => {
  const body = bodyOf(model('sequence', [node('z'), node('a', { group: 'Edge' }), node('m')]));
  const boxes = shapesOf(body), lifelines = body.elements.filter(({ kind }) => kind === 'line');
  assert.deepEqual(['Node z', 'Node a', 'Node m'].map(label => boxOf(body, label).x), boxes.map(({ x }) => x));
  assert.equal(lifelines.length, 3);
  lifelines.forEach((lifeline, index) => {
    assert.ok(lifeline.dash);
    near(lifeline.x1, boxes[index].x + boxes[index].width / 2, 0.2, 'lifeline centre');
  });
  assert.ok(findText(body, 'EDGE').y < boxes[1].y);
});

test('sequence widens only the gap a long label needs', () => {
  const participants = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(id => node(id));
  const gapAt = (body, index) => shapesOf(body)[index + 1].x - shapesOf(body)[index].x;
  const body = bodyOf(model('sequence', participants, [edge('b', 'c', { label: 'a label far wider than the usual gap' })]));
  const arrow = ends(arrowsOf(body)[0]);
  assert.ok(gapAt(body, 1) > gapAt(body, 0) + 40);
  assert.ok(arrow[1][0] - arrow[0][0] > 200);
});

test('self-messages loop back to their own lifeline; only sequence and architecture draw self-loops', () => {
  const graph = model('sequence', [node('a'), node('b')], [edge('b', 'b', { label: 'retry' })]);
  assert.deepEqual(validate(graph), []);
  const [start, end] = ends(arrowsOf(bodyOf(graph))[0]);
  near(end[0], start[0], 1.5, 'same lifeline');
  assert.equal(end[1] - start[1], 24);
  for (const type of GRAPH_TYPES.filter(type => !['sequence', 'architecture'].includes(type))) assert.match(validate({ ...graph, type }).join(' '), /self-loop/, type);
});

test('hierarchy centres a parent over its children and joins them without arrowheads', () => {
  const body = bodyOf(model('hierarchy', ['r', 'a', 'b', 'c'].map(id => node(id)), ['a', 'b', 'c'].map(id => edge('r', id))));
  const [root, first, middle, last] = ['r', 'a', 'b', 'c'].map(id => boxOf(body, `Node ${id}`));
  near(root.x, middle.x, 0.2, 'root over the middle child');
  near(middle.x - first.x, last.x - middle.x, 0.2, 'even spacing');
  assert.ok(first.y > root.y + root.height);
  assert.equal(arrowsOf(body).length, 0);
  assert.equal(connectorsOf(body).length, 3);
});

test('hierarchy supports several roots and dashes every parent edge after the first', () => {
  const body = bodyOf(model('hierarchy', ['r', 's', 'a', 'b'].map(id => node(id)), [edge('r', 'a'), edge('s', 'b'), edge('s', 'a', { label: 'also' })]));
  assert.equal(boxOf(body, 'Node r').y, boxOf(body, 'Node s').y);
  const dashed = connectorsOf(body).filter(({ dash }) => dash);
  assert.equal(dashed.length, 1);
  assert.equal(dashed[0].arrow, true);
  const [start, end] = ends(dashed[0]), parent = boxOf(body, 'Node s'), child = boxOf(body, 'Node a');
  near(start[1], parent.y + parent.height, 0.2, 'leaves the parent');
  near(end[1], child.y, 0.2, 'enters the child');
});

test('hierarchy rejects cycles by naming them', () => {
  const cyclic = model('hierarchy', ['r', 'a', 'b'].map(id => node(id)), [edge('r', 'a'), edge('a', 'b'), edge('b', 'a')]);
  assert.deepEqual(validate(cyclic), ['hierarchy edges must not form a cycle: a → b → a.']);
  assert.throws(() => render(cyclic), /must not form a cycle/);
  assert.deepEqual(validate({ ...cyclic, nodes: [null] }).filter(message => message.includes('cycle')), []);
});

test('a wide hierarchy switches to a left-to-right tree', () => {
  const leaves = Array.from({ length: 16 }, (_, index) => node(index));
  const body = bodyOf(model('hierarchy', [node('r'), ...leaves], leaves.map(({ id }) => edge('r', id))));
  const [root, first, second] = ['r', '0', '1'].map(id => boxOf(body, `Node ${id}`));
  assert.ok(first.x > root.x + root.width);
  assert.equal(first.x, second.x);
  assert.equal(body.width, 1200);
});

test('lifecycle puts a cycle on a ring with one arc per transition and labels outside', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const body = bodyOf(model('lifecycle', ids.map(id => node(id)), ids.map((id, index) => edge(id, ids[(index + 1) % 4], { label: `go ${index}` }))));
  const centers = ids.map(id => boxOf(body, `Node ${id}`)).map(({ x, y, width, height }) => [x + width / 2, y + height / 2]);
  near(centers[0][0], centers[2][0], 0.2, 'top and bottom share an axis');
  near(centers[1][1], centers[3][1], 0.2, 'left and right share an axis');
  assert.ok(centers[1][0] > centers[0][0] && centers[3][0] < centers[0][0], 'clockwise');
  assert.equal(arrowsOf(body).filter(({ d }) => d.includes(' A')).length, 4);
  const [ringX, ringY] = [centers[0][0], centers[1][1]];
  const radii = { x: centers[1][0] - ringX, y: centers[2][1] - ringY };
  for (let index = 0; index < 4; index++) {
    const label = findText(body, `go ${index}`);
    assert.ok(Math.hypot((label.x - ringX) / radii.x, (label.y - 4 - ringY) / radii.y) > 1, `label ${index} is outside the ring`);
  }
  assert.equal(body.elements.filter(({ kind }) => kind === 'circle').length, 0);
});

test('lifecycle places states off the main cycle beside the ring', () => {
  const body = bodyOf(model('lifecycle', ['a', 'b', 'c', 'out'].map(id => node(id)), [edge('a', 'b'), edge('b', 'c'), edge('c', 'a'), edge('b', 'out')]));
  const ring = ['a', 'b', 'c'].map(id => boxOf(body, `Node ${id}`)), outside = boxOf(body, 'Node out');
  assert.ok(ring.every(box => outside.x > box.x + box.width));
  near(outside.y, ring[1].y, 0.2, 'level with the state it follows');
});

test('a linear lifecycle runs from a start mark to an end mark', () => {
  const marksOf = edges => bodyOf(model('lifecycle', ['a', 'b', 'c'].map(id => node(id)), edges)).elements.filter(({ kind }) => kind === 'circle').length;
  assert.equal(marksOf([edge('a', 'b'), edge('b', 'c')]), 3);
  assert.equal(marksOf([edge('a', 'b'), edge('b', 'c'), edge('c', 'b')]), 1, 'no end mark when the last state still leads somewhere');
});

test('journey runs left to right with one band per run of a phase', () => {
  const body = bodyOf(model('journey', [node('a', { group: 'Find' }), node('b', { group: 'Find' }), node('c', { group: 'Use' })], [edge('a', 'b'), edge('b', 'c')]));
  const xs = ['a', 'b', 'c'].map(id => boxOf(body, `Node ${id}`).x);
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2]);
  const bands = body.elements.filter(({ kind, fill, radius }) => kind === 'rect' && fill === 'bg' && radius === 'card');
  assert.equal(bands.length, 2);
  near(bands[0].width, bands[1].width * 2 + 8, 0.2, 'band covers both stages');
  assert.equal(findText(body, 'SATISFACTION'), undefined);
});

test('journey scores place points on a 1-5 scale and the curve passes through them', () => {
  const body = bodyOf(model('journey', [node('a', { score: 1 }), node('b'), node('c', { score: 5 }), node('d', { score: 3 })]));
  const dots = body.elements.filter(({ kind, fill }) => kind === 'circle' && fill === 'accent');
  assert.equal(dots.length, 3);
  assert.equal(dots[0].cy - dots[1].cy, 4 * 26);
  assert.equal(dots[2].cy - dots[1].cy, 2 * 26);
  const curve = connectorsOf(body).find(({ stroke }) => stroke === 'accent');
  const points = samplePath(curve.d);
  for (const { cx, cy } of dots) assert.ok(points.some(([x, y]) => Math.hypot(x - cx, y - cy) < 0.5));
  assert.ok(points.every(([, y]) => y >= dots[1].cy - 0.01 && y <= dots[0].cy + 0.01));
});

test('journey rejects scores outside 1-5', () => {
  for (const score of [0, 5.1, '3', NaN]) assert.deepEqual(validate(model('journey', [node('a'), node('b', { score })])), ['nodes[1].score must be a number from 1 to 5.']);
});

test('workflow stacks one lane per group and moves right with dependency depth', () => {
  const body = bodyOf(model('workflow', [node('a', { group: 'One' }), node('b', { group: 'Two' }), node('c', { group: 'One' })], [edge('a', 'b'), edge('b', 'c')]));
  const [first, second, third] = ['a', 'b', 'c'].map(id => boxOf(body, `Node ${id}`));
  assert.ok(first.x + first.width < second.x && second.x + second.width < third.x);
  near(first.y + first.height / 2, third.y + third.height / 2, 0.2, 'same lane');
  const divider = body.elements.find(({ kind }) => kind === 'line');
  assert.ok(first.y + first.height < divider.y1 && divider.y1 < second.y);
});

test('workflow kinds change the shape and a decision branches from different corners', () => {
  const body = bodyOf(model('workflow', [node('s', { kind: 'start' }), node('q', { kind: 'decision' }), node('y'), node('n', { group: 'Other' })], [edge('s', 'q'), edge('q', 'y'), edge('q', 'n')]));
  assert.match(boxOf(body, 'Node s').element.d, / A/);
  const diamond = boxOf(body, 'Node q');
  assert.equal(diamond.element.d.match(/L/g).length, 3);
  const starts = arrowsOf(body).slice(1).map(arrow => ends(arrow)[0]);
  near(starts[0][0], diamond.x + diamond.width, 0.2, 'right corner');
  near(starts[1][0], diamond.x + diamond.width / 2, 0.2, 'bottom corner x');
  near(starts[1][1], diamond.y + diamond.height, 0.2, 'bottom corner y');
});

test('workflow steps without edges queue left to right in their lane', () => {
  const body = bodyOf(model('workflow', ['a', 'b', 'c'].map(id => node(id))));
  const boxes = shapesOf(body);
  assert.equal(new Set(boxes.map(({ y }) => y)).size, 1);
  assert.equal(new Set(boxes.map(({ x }) => x)).size, 3);
});

test('dataflow draws a distinct shape per kind and infers source and sink', () => {
  const kinds = ['source', 'process', 'store', 'sink'];
  const signature = shape => (shape.element.d ? shape.element.d.replace(/-?[\d.]+/g, '') : 'rect');
  const explicit = bodyOf(model('dataflow', kinds.map(kind => node(kind, { kind })), [edge('source', 'process'), edge('process', 'store'), edge('store', 'sink')]));
  const shapes = kinds.map(kind => boxOf(explicit, `Node ${kind}`));
  assert.equal(shapes.filter(({ element }) => element.kind === 'rect').length, 1);
  const inferred = bodyOf(model('dataflow', ['x', 'y', 'z'].map(id => node(id)), [edge('x', 'y'), edge('y', 'z')]));
  assert.deepEqual(['x', 'y', 'z'].map(id => signature(boxOf(inferred, `Node ${id}`))), [0, 1, 3].map(index => signature(shapes[index])));
  assert.ok(textsOf(inferred).some(({ lines }) => lines[0] === 'SOURCE'), 'the kind captions an ungrouped node');
});

test('unknown kinds are rejected with the allowed names', () => {
  assert.deepEqual(validate(model('workflow', [node('a', { kind: 'loop' }), node('b')])), ['nodes[0].kind must be one of "step", "decision", "start", "end", "store".']);
  assert.deepEqual(validate(model('dataflow', [node('a'), node('b', { kind: 4 })])), ['nodes[1].kind must be one of "source", "process", "store", "sink".']);
  assert.deepEqual(validate(model('sequence', [node('a'), node('b')], [edge('a', 'b', { kind: 'async' })])), ['edges[0].kind must be one of "message", "reply".']);
});

test('descriptions carry the new fields', () => {
  assert.match(render(model('sequence', [node('a'), node('b')], [edge('a', 'b', { label: 'ok', kind: 'reply' })])), /Node a → Node b \(ok, reply\)/);
  assert.match(render(model('journey', [node('a', { score: 4 }), node('b')])), /Node a \(score 4\), Node b\./);
});

test('ordering helpers handle cycles, branches and dead ends', () => {
  const nodes = ['a', 'b', 'c', 'd', 'e'].map(id => node(id));
  const edges = [edge('a', 'b'), edge('b', 'c'), edge('c', 'd'), edge('d', 'b'), edge('c', 'b'), edge('d', 'e')];
  assert.deepEqual(findCycle(nodes, edges), ['b', 'c', 'd', 'b']);
  assert.equal(findCycle(nodes, edges.slice(0, 3)), null);
  assert.deepEqual(longestCycle(nodes, edges), ['b', 'c', 'd']);
  assert.deepEqual(longestCycle(nodes, []), []);
  assert.deepEqual([...dependencyDepths(nodes, edges).values()], [0, 1, 2, 3, 4]);
});

test('large graphs render in bounded time for every type', () => {
  for (const type of NEW_GRAPH_TYPES) {
    const random = seeded(7);
    const edges = Array.from({ length: 300 }, () => Math.floor(random() * 149)).map(from => edge(from, from + 1 + Math.floor(random() * (149 - from)), { label: 'calls' }));
    const started = performance.now();
    render(model(type, Array.from({ length: 150 }, (_, id) => node(id, { group: `G${id % 4}` })), edges));
    assert.ok(performance.now() - started < 6000, type);
  }
});

test('fixtures use the new optional fields', () => {
  const fixture = type => readFileSync(new URL(`./fixtures/${type}.json`, import.meta.url), 'utf8');
  for (const [type, field] of [['sequence', '"reply"'], ['workflow', '"decision"'], ['dataflow', '"store"'], ['journey', '"score"'], ['roadmap', '"phase"'], ['comparison', '"points"']]) assert.ok(fixture(type).includes(field), type);
});

test('labels on extra hierarchy edges stay inside the panel', () => {
  let seed = 11;
  const random = limit => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor(seed / 2147483648 * limit);
  };
  const labels = ['calls', 'sends the monthly statement to', 'approves and forwards the request'];
  for (let round = 0; round < 600; round++) {
    const count = 4 + random(36);
    const nodes = Array.from({ length: count }, (_, id) => node(id, { label: `${labels[random(3)]} ${id}` }));
    const tree = nodes.slice(1).map(({ id }) => edge(random(id), id, { label: labels[random(3)] }));
    const extras = Array.from({ length: 5 }, () => [random(count), random(count)]).filter(([from, to]) => from < to).map(([from, to]) => edge(from, to, { label: labels[random(3)] }));
    const { elements } = buildScene(model('hierarchy', nodes, [...tree, ...extras]));
    const panel = elements[1];
    for (const { x, width } of elements.filter(({ kind, fill, stroke }) => kind === 'rect' && fill === 'panel' && !stroke)) {
      assert.ok(x >= panel.x && x + width <= panel.x + panel.width, `round ${round}: label ${x}..${x + width}, panel ${panel.x}..${panel.x + panel.width}`);
    }
  }
});
