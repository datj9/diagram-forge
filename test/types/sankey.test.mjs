import test from 'node:test';
import assert from 'node:assert/strict';
import { render, validate } from '../../lib/forge.mjs';
import { formatAmount } from '../../lib/layout/sankey.mjs';
import { outsidePanel, overlaps, pairsOf, pathPoints, readModel, sceneOf, seededRandom, textBox, textsOf } from '../support/scene.mjs';

const nodes = (...ids) => ids.map(id => ({ id, label: `Node ${id}` }));
const link = (from, to, value = 1) => ({ from, to, value });
const flow = (ids, links, key = 'links') => ({ type: 'sankey', title: 'Flow', nodes: nodes(...ids), [key]: links });
const barsOf = scene => scene.elements.slice(2).filter(({ kind }) => kind === 'rect');
const ribbonsOf = scene => scene.elements.filter(({ kind }) => kind === 'path');

test('ribbon widths are proportional to their values', () => {
  const [wide, narrow] = ribbonsOf(sceneOf(flow(['a', 'b', 'c'], [link('a', 'b', 30), link('a', 'c', 10)]))).map(ribbon => {
    const points = pathPoints(ribbon);
    return points.at(-1).y - points[0].y;
  });
  assert.ok(Math.abs(wide / narrow - 3) < 0.01, `${wide} vs ${narrow}`);
});

test('ribbons are filled with an opacity the renderer writes', () => {
  const model = flow(['a', 'b'], [link('a', 'b')]);
  assert.deepEqual(ribbonsOf(sceneOf(model)).map(({ fill, opacity, stroke }) => [fill, opacity, stroke]), [['accent', 0.38, undefined]]);
  assert.match(render(model), /<path d="[^"]+ Z" fill="#126b5a" opacity="0\.38"\/>/);
});

test('edges is accepted as another name for links', () => {
  assert.deepEqual(sceneOf(flow(['a', 'b'], [link('a', 'b')], 'edges')), sceneOf(flow(['a', 'b'], [link('a', 'b')])));
  assert.deepEqual(validate({ ...flow(['a', 'b'], [link('a', 'b')]), edges: [] }), ['sankey takes links or edges, not both.']);
});

test('malformed flows give specific errors', () => {
  const cases = [
    [flow(['a', 'b'], [link('a', 'b', 0)]), 'links[0].value must be a number greater than 0 and at most 1000000000000.'],
    [flow(['a', 'b'], [link('a', 'b', -2)]), 'links[0].value must be a number greater than 0 and at most 1000000000000.'],
    [flow(['a', 'b'], [link('a', 'b', '3')], 'edges'), 'edges[0].value must be a number greater than 0 and at most 1000000000000.'],
    [flow(['a', 'b'], [link('a', 'b', Infinity)]), 'links[0].value must be a number greater than 0 and at most 1000000000000.'],
    [flow(['a', 'b'], [link('a', 'x')]), 'links[0].to references unknown id "x".'],
    [flow(['a', 'b'], [link('a', 'a')]), 'links[0] links "a" to itself; self-links are not supported.'],
    [flow(['a', 'b', 'c'], [link('a', 'b')]), 'nodes[2] "c" has no links.'],
    [flow(['a', 'b'], [link('a', 'b'), link('b', 'a')]), 'links form a cycle through "a"; a sankey only flows forward.'],
    [flow(['a', 'b'], []), 'sankey needs at least one link.'],
    [flow(['a', 'b']), 'sankey needs at least one link.'],
    [flow(['a', 'b'], ['x']), 'links[0] must be an object.'],
    [flow(['a', 'b'], [{ value: 1, to: 'b' }]), 'links[0] needs from.'],
    [flow(['a', 'b'], Array.from({ length: 81 }, () => link('a', 'b'))), 'sankey supports at most 80 links, got 81.']
  ];
  for (const [model, message] of cases) assert.deepEqual(validate(model), [message]);
});

test('ids 1 and "1" are different nodes', () => {
  assert.deepEqual(validate(flow([1, '1'], [link(1, '1')])), []);
  assert.equal(barsOf(sceneOf(flow([1, '1'], [link(1, '1')]))).length, 2);
});

/** y range of a ribbon at x, from its flat part between two consecutive curves. */
function ribbonRangeAt(ribbon, x) {
  const points = pathPoints(ribbon).filter(point => Math.abs(point.x - x) <= 8.1);
  return points.length ? [Math.min(...points.map(({ y }) => y)), Math.max(...points.map(({ y }) => y))] : null;
}

test('nodes, labels and skipping ribbons stay apart in random flows', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const random = seededRandom(seed);
    const ids = Array.from({ length: 5 + Math.floor(random() * 12) }, (_, index) => index);
    const links = ids.slice(1).flatMap(to => Array.from({ length: 1 + Math.floor(random() * 2) }, () => link(Math.floor(random() * to), to, 1 + Math.floor(random() * 90))));
    const scene = sceneOf(flow(ids, links));
    const bars = barsOf(scene);
    assert.deepEqual(outsidePanel(scene), [], `seed ${seed}`);
    for (const [first, second] of pairsOf(bars)) assert.ok(!overlaps(first, second), `seed ${seed}: nodes overlap`);
    const labels = textsOf(scene).filter(({ halo }) => halo).map(textBox);
    for (const [first, second] of pairsOf(labels)) assert.ok(!overlaps(first, second, 1.5), `seed ${seed}: labels overlap`);
    ribbonsOf(scene).forEach((ribbon, index) => {
      const [fromBar, toBar] = [bars[links[index].from], bars[links[index].to]];
      const points = pathPoints(ribbon);
      assert.ok(Math.abs(points[0].x - (fromBar.x + 16)) < 0.02 && points[0].y >= fromBar.y - 0.6);
      assert.ok(Math.max(...points.map(({ x }) => x)) - toBar.x < 0.02);
      bars.filter(bar => bar.x > fromBar.x && bar.x < toBar.x).forEach(bar => {
        const range = ribbonRangeAt(ribbon, bar.x + 8);
        assert.ok(range && (range[1] <= bar.y + 0.1 || range[0] >= bar.y + bar.height - 0.1), `seed ${seed}: ribbon ${index} runs over a node`);
      });
    });
  }
});

test('a deep chain widens the canvas instead of squeezing labels', () => {
  const ids = Array.from({ length: 12 }, (_, index) => index);
  const scene = sceneOf(flow(ids, ids.slice(1).map(to => link(to - 1, to))));
  assert.ok(scene.width > 2400);
  assert.deepEqual(outsidePanel(scene), []);
});

test('amounts are formatted without a locale', () => {
  assert.deepEqual([4580, 1234567.891, 0.5, 0.00123, 12, 1e12].map(formatAmount), ['4,580', '1,234,567.89', '0.5', '0.0012', '12', '1,000,000,000,000']);
});

test('the description lists every flow', () => {
  assert.equal(sceneOf(flow(['a', 'b'], [link('a', 'b', 1200)])).description, 'sankey diagram. Nodes: Node a, Node b. Flows: Node a → Node b: 1,200.');
});

test('the example and the fixture stay inside the panel', () => {
  for (const file of ['examples/sankey.json', 'test/fixtures/sankey.json']) assert.deepEqual(outsidePanel(sceneOf(readModel(file))), [], file);
});
