import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutBoxGraph } from '../../lib/layout/box-graph.mjs';
import { layoutWithElk } from '../../lib/layout/elk.mjs';
import { crossesBox, overlaps, pairsOf, seededRandom, touchesBox } from '../support/boxes.mjs';

function randomGraph(seed, { groupCount = 0, selfLinks = false } = {}) {
  const random = seededRandom(seed);
  const pick = count => Math.floor(random() * count);
  const boxes = Array.from({ length: 4 + pick(12) }, (_, index) => ({
    width: 170 + pick(160),
    height: 60 + pick(200),
    group: index < 2 * groupCount ? index % groupCount : groupCount && random() < 0.6 ? pick(groupCount) : null
  }));
  const links = Array.from({ length: boxes.length + pick(8) }, () => {
    const source = pick(boxes.length);
    const target = selfLinks && random() < 0.1 ? source : (source + 1 + pick(boxes.length - 1)) % boxes.length;
    return { source, target, label: random() < 0.7 ? { width: 50 + pick(100), height: 20 + pick(20) } : null };
  });
  const groups = Array.from({ length: groupCount }, () => ({ width: 120 + pick(200), headroom: 70 }));
  return { boxes, links, groups, top: 172 };
}

function assertClean(graph, seed) {
  const placed = layoutBoxGraph(graph);
  const contains = (outer, inner) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width + 0.2 && inner.y + inner.height <= outer.y + outer.height + 0.2;
  for (const [first, second] of pairsOf(placed.boxes)) assert.ok(!overlaps(first, second), `seed ${seed}: boxes overlap`);
  placed.boxes.forEach((box, index) => {
    assert.ok(box.x >= 76 && box.x + box.width <= placed.width - 75.8 && box.y >= 172 && box.y + box.height <= placed.bottom, `seed ${seed}: box ${index} outside`);
    assert.ok(box.width >= graph.boxes[index].width && box.height >= graph.boxes[index].height);
    placed.groups.forEach((group, groupIndex) => {
      if (graph.boxes[index].group === groupIndex) assert.ok(contains(group, box), `seed ${seed}: box ${index} leaves its group`);
      else assert.ok(!overlaps(group, box), `seed ${seed}: box ${index} sits in a foreign group`);
    });
  });
  placed.routes.forEach(({ points, label }, index) => {
    const { source, target } = graph.links[index];
    assert.ok(touchesBox(points[0], placed.boxes[source]), `seed ${seed}: route ${index} misses its source`);
    assert.ok(touchesBox(points.at(-1), placed.boxes[target]), `seed ${seed}: route ${index} misses its target`);
    placed.boxes.forEach((box, boxIndex) => assert.ok(!crossesBox(points, box), `seed ${seed}: route ${index} crosses box ${boxIndex}`));
    for (const [from, to] of points.slice(1).map((point, step) => [points[step], point])) assert.ok(from.x === to.x || from.y === to.y, `seed ${seed}: slanted segment`);
    if (label) placed.boxes.forEach(box => assert.ok(!overlaps(box, label, 0.2), `seed ${seed}: label ${index} covers a box`));
  });
  for (const [first, second] of pairsOf(placed.routes.map(({ label }) => label).filter(Boolean))) assert.ok(!overlaps(first, second, 0.2), `seed ${seed}: labels overlap`);
}

test('random graphs keep boxes, connectors and labels apart', () => {
  for (let seed = 1; seed <= 60; seed++) assertClean(randomGraph(seed, { selfLinks: true }), seed);
});

test('random graphs with boundaries keep members in and strangers out', () => {
  for (let seed = 101; seed <= 150; seed++) assertClean(randomGraph(seed, { groupCount: 1 + (seed % 3) }), seed);
});

test('the direction that shrinks least on a page wins', () => {
  const chain = { boxes: Array.from({ length: 6 }, () => ({ width: 200, height: 60 })), links: [0, 1, 2, 3, 4].map(source => ({ source, target: source + 1 })), top: 172 };
  const across = layoutBoxGraph({ ...chain, directions: ['RIGHT'] });
  const down = layoutBoxGraph({ ...chain, directions: ['DOWN'] });
  assert.ok(across.width > 1600 && down.width === 1200);
  assert.deepEqual(layoutBoxGraph(chain), down);
});

test('a box with many connectors grows so its connectors stay 22px apart', () => {
  const boxes = Array.from({ length: 9 }, () => ({ width: 170, height: 40 }));
  const { boxes: placed, routes } = layoutBoxGraph({ boxes, links: boxes.slice(1).map((_, index) => ({ source: 0, target: index + 1 })), directions: ['RIGHT'], top: 172 });
  const exits = routes.map(({ points }) => points[0].y).sort((first, second) => first - second);
  assert.ok(placed[0].height >= 8 * 22);
  exits.slice(1).forEach((y, index) => assert.ok(y - exits[index] >= 21.9));
});

test('layoutWithElk repeats exactly, leaves its input alone and reports ELK errors', () => {
  const graph = { id: 'root', children: [{ id: 'a', width: 10, height: 10 }, { id: 'b', width: 10, height: 10 }], edges: [{ id: 'e', sources: ['a'], targets: ['b'] }] };
  const before = structuredClone(graph);
  const first = layoutWithElk(graph, { 'elk.algorithm': 'layered' });
  assert.deepEqual(graph, before);
  assert.throws(() => layoutWithElk({ ...graph, edges: [{ id: 'e', sources: ['a'], targets: ['gone'] }] }), /Graph layout failed: .*gone/);
  const second = layoutWithElk(graph, { 'elk.algorithm': 'layered' });
  assert.deepEqual(first.children.map(({ x, y }) => [x, y]), second.children.map(({ x, y }) => [x, y]));
});

test('a group is at least as wide as its heading in both directions', () => {
  const boxes = [{ width: 100, height: 60, group: 0 }, { width: 100, height: 60, group: null }];
  for (const direction of ['RIGHT', 'DOWN']) {
    const { groups: [group] } = layoutBoxGraph({ boxes, links: [{ source: 0, target: 1 }], groups: [{ width: 320, headroom: 70 }], directions: [direction], top: 172 });
    assert.ok(group.width >= 320 && group.height < 320, `${direction}: ${group.width} x ${group.height}`);
  }
});
