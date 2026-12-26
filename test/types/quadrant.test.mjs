import test from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../../lib/forge.mjs';
import { placePointLabels } from '../../lib/layout/point-labels.mjs';
import { outsidePanel, overlaps, pairsOf, readModel, sceneOf, seededRandom, textBox, textsOf } from '../support/boxes.mjs';

const board = (items, extra = {}) => ({
  type: 'quadrant', title: 'Board', items,
  xAxis: { low: 'Low', high: 'High' }, yAxis: { low: 'Small', high: 'Big' },
  quadrants: ['Top left', 'Top right', 'Bottom left', 'Bottom right'], ...extra
});
const item = overrides => ({ label: 'Item', x: 0.5, y: 0.5, ...overrides });
const dotsOf = scene => scene.elements.filter(({ kind }) => kind === 'circle');
const itemLabels = scene => textsOf(scene).filter(({ size, fill }) => size === 13 && fill === 'ink');

test('positions map 0-1 onto the plot with y upwards', () => {
  const dots = dotsOf(sceneOf(board([item({ x: 0, y: 0 }), item({ x: 1, y: 1 }), item()])));
  assert.deepEqual(dots.map(({ cx, cy }) => [cx, cy]), [[240, 718], [1072, 186], [656, 452]]);
});

test('quadrant names go top left, top right, bottom left, bottom right', () => {
  const [topLeft, topRight, bottomLeft, bottomRight] = textsOf(sceneOf(board([item()]))).filter(({ size }) => size === 14);
  assert.deepEqual([topLeft, topRight, bottomLeft, bottomRight].map(({ lines }) => lines[0]), ['Top left', 'Top right', 'Bottom left', 'Bottom right']);
  assert.ok(topLeft.x < topRight.x && bottomLeft.x < bottomRight.x && topLeft.y < bottomLeft.y && topRight.y < bottomRight.y);
});

test('malformed boards give specific errors', () => {
  const cases = [
    [board([item({ x: 1.2 })]), 'items[0].x must be a number from 0 to 1.'],
    [board([item(), item({ y: '0.5' })]), 'items[1].y must be a number from 0 to 1.'],
    [board([item({ x: NaN })]), 'items[0].x must be a number from 0 to 1.'],
    [board([item({ label: '' })]), 'items[0] needs a label.'],
    [board([7]), 'items[0] must be an object.'],
    [board(Array.from({ length: 21 }, item)), 'quadrant supports at most 20 items, got 21.'],
    [board([]), 'quadrant needs at least 1 items.'],
    [board([item()], { quadrants: ['A', 'B', 'C'] }), 'quadrants must be 4 names in this order: top left, top right, bottom left, bottom right.'],
    [board([item()], { quadrants: ['A', 'B', 'C', null] }), 'quadrants must be 4 names in this order: top left, top right, bottom left, bottom right.'],
    [board([item()], { xAxis: undefined }), 'xAxis must be an object with low and high.'],
    [board([item()], { yAxis: { low: 'a' } }), 'yAxis needs high.'],
    [board([item()], { yAxis: { low: 'a', high: 'b', label: [] } }), 'yAxis.label must be text.']
  ];
  for (const [model, message] of cases) assert.deepEqual(validate(model), [message]);
});

function clusteredBoard(seed) {
  const random = seededRandom(seed);
  const spread = 0.04 + random() * 0.3;
  const corner = { x: random() * (1 - spread), y: random() * (1 - spread) };
  const words = ['SSO', 'Payment retries', 'Bulk export for finance teams everywhere', 'Regional hosting'];
  return board(Array.from({ length: 20 }, (_, index) => item({ label: `${words[index % 4]} ${index}`, x: corner.x + random() * spread, y: corner.y + random() * spread })));
}

test('labels of 20 clustered points overlap no point, label or quadrant name', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const scene = sceneOf(clusteredBoard(seed));
    const labels = itemLabels(scene).map(textBox);
    const names = textsOf(scene).filter(({ size, y }) => size === 14 && y > 150).map(textBox);
    assert.equal(labels.length, 20);
    for (const [first, second] of pairsOf([...labels, ...names])) assert.ok(!overlaps(first, second), `seed ${seed}: labels overlap`);
    for (const { cx, cy, r } of dotsOf(scene)) {
      const dot = { x: cx - r, y: cy - r, width: 2 * r, height: 2 * r };
      assert.ok(!labels.some(label => overlaps(dot, label)), `seed ${seed}: label on a point`);
    }
    assert.deepEqual(outsidePanel(scene), [], `seed ${seed}`);
  }
});

test('20 items on one spot still get separate labels', () => {
  const labels = itemLabels(sceneOf(board(Array.from({ length: 20 }, (_, index) => item({ label: `Same place ${index}` }))))).map(textBox);
  for (const [first, second] of pairsOf(labels)) assert.ok(!overlaps(first, second));
});

test('a lone point has its label to the right and no leader', () => {
  const scene = sceneOf(board([item({ x: 0.2, y: 0.8 })]));
  assert.equal(scene.elements.filter(({ kind }) => kind === 'line').length, 2);
  const [label] = itemLabels(scene);
  assert.equal(label.x - dotsOf(scene)[0].cx, 14);
});

test('a label that cannot fit anywhere fails clearly', () => {
  assert.throws(() => placePointLabels([{ x: 10, y: 10, width: 90, height: 90 }], { area: { x: 0, y: 0, width: 50, height: 50 }, blocked: [], radius: 5 }), /labels do not fit/);
});

test('a grid search rescues a label when every nearby spot is blocked', () => {
  const area = { x: 0, y: 0, width: 1000, height: 1000 };
  const [label] = placePointLabels([{ x: 500, y: 500, width: 50, height: 16 }], { area, blocked: [{ x: 0, y: 30, width: 1000, height: 970 }], radius: 7 });
  assert.ok(label.y + label.height <= 30);
});

test('the description groups items by quadrant', () => {
  const { description } = sceneOf(board([item({ label: 'A', x: 0.1, y: 0.9 }), item({ label: 'B', x: 0.5, y: 0.2 })], { xAxis: { low: 'Low', high: 'High', label: 'Cost' } }));
  assert.equal(description, 'quadrant diagram. Horizontal axis: Cost, Low to High. Vertical axis: Small to Big. Top left: A (0.1, 0.9); Top right: none; Bottom left: none; Bottom right: B (0.5, 0.2).');
});

test('the example and the fixture stay inside the panel', () => {
  for (const file of ['examples/quadrant.json', 'test/fixtures/quadrant.json']) assert.deepEqual(outsidePanel(sceneOf(readModel(file))), [], file);
});
