import test from 'node:test';
import assert from 'node:assert/strict';
import { render, validate } from '../lib/forge.mjs';
import { bodyOf, extentsOf, findText, isInside, overlap, shapesOf } from './support/scene.mjs';

const model = (type, items) => ({ type, title: 'Items', items });
const LONG = 'Platform reliability, observability and incident response programme for every regional business unit and partner';
const items = (count, extra = () => ({})) => Array.from({ length: count }, (_, index) => ({ label: `Entry ${index}`, detail: `Detail ${index}`, ...extra(index) }));
const cardOf = (body, label) => {
  const { x, y } = findText(body, label);
  return shapesOf(body).find(box => isInside([x + 1, y - 4], box, 0));
};
const axisOf = body => Number(body.elements.find(({ kind, arrow }) => kind === 'path' && arrow).d.split(',').at(-1));

test('editorial layouts stay inside the panel from 1 to 10 long items', () => {
  for (const type of ['timeline', 'roadmap', 'comparison']) for (let count = 1; count <= 10; count++) {
    const body = bodyOf(model(type, items(count, () => ({ label: LONG, detail: LONG, date: '30 September 2026', points: [LONG], value: 1234567890 }))));
    for (const box of extentsOf(body)) assert.ok(box.x >= 34 && box.x + box.width <= body.width - 34 && box.y >= 130 && box.y + box.height <= body.height - 30, `${type} ${count}: ${JSON.stringify(box)}`);
    const cards = shapesOf(body);
    cards.forEach((card, index) => cards.slice(index + 1).forEach(other => assert.ok(!overlap(card, other), `${type} ${count}`)));
  }
});

test('timeline alternates entries around the axis with the date on the other side', () => {
  const body = bodyOf(model('timeline', items(4, index => ({ date: `May ${index + 1}` }))));
  const axis = axisOf(body);
  [0, 1, 2, 3].forEach(index => {
    const label = findText(body, `Entry ${index}`), date = findText(body, `May ${index + 1}`);
    assert.equal(label.y < axis, index % 2 === 0);
    assert.equal(date.y < axis, index % 2 === 1);
  });
  const dots = body.elements.filter(({ kind }) => kind === 'circle').map(({ cx }) => cx);
  assert.ok(dots.every((cx, index) => index === 0 || Math.abs(cx - dots[index - 1] - (dots[1] - dots[0])) < 0.2), 'even steps');
});

test('timeline shows both the date and the detail', () => {
  const body = bodyOf(model('timeline', [{ label: 'Beta', date: 'March', detail: 'Twenty teams' }]));
  assert.ok(findText(body, 'March') && findText(body, 'Twenty teams'));
});

test('roadmap groups items into phase columns in first-seen order', () => {
  const body = bodyOf(model('roadmap', [{ label: 'Alpha', phase: 'Now' }, { label: 'Beta', phase: 'Later' }, { label: 'Gamma', phase: 'Now' }, { label: 'Delta' }]));
  const [alpha, beta, gamma, delta] = ['Alpha', 'Beta', 'Gamma', 'Delta'].map(label => cardOf(body, label));
  assert.equal(alpha.x, gamma.x);
  assert.ok(gamma.y >= alpha.y + alpha.height);
  assert.ok(alpha.x < beta.x && beta.x < delta.x);
  assert.equal(alpha.y, beta.y);
  assert.ok(findText(body, 'Unscheduled').y < delta.y);
});

test('roadmap without phases numbers milestones in rows of four', () => {
  const body = bodyOf(model('roadmap', items(6)));
  const cards = items(6).map(({ label }) => cardOf(body, label));
  assert.equal(new Set(cards.slice(0, 4).map(({ y }) => y)).size, 1);
  assert.ok(cards[4].y > cards[0].y + cards[0].height);
  assert.equal(cards[4].x, cards[0].x);
  for (const number of ['1', '6']) assert.ok(body.elements.some(({ kind, lines }) => kind === 'text' && lines[0] === number));
});

test('comparison sets items side by side with aligned values and points', () => {
  const body = bodyOf(model('comparison', [{ label: 'Short', value: 42, points: ['Fast', 'Cheap'] }, { label: LONG, value: 7, points: ['Slow'] }]));
  const first = cardOf(body, 'Short'), second = cardOf(body, 'Platform');
  assert.equal(first.y, second.y);
  assert.equal(first.height, second.height);
  assert.ok(second.x > first.x + first.width);
  assert.equal(findText(body, '42').y, findText(body, '7').y);
  assert.equal(findText(body, '42').size, 36);
  assert.equal(findText(body, 'Fast').y, findText(body, 'Slow').y);
  assert.ok(findText(body, 'Cheap').y > findText(body, 'Fast').y);
});

test('comparison leaves a missing value blank and shrinks one that is too long', () => {
  const body = bodyOf(model('comparison', [...items(4), { label: 'Huge', value: 123456789012 }]));
  assert.equal(body.elements.filter(({ size }) => size === 36).length, 0);
  assert.equal(findText(body, '123456789012').size, 20);
});

test('phase and points are validated with their position', () => {
  assert.deepEqual(validate(model('roadmap', [{ label: 'A', phase: 3 }])), ['items[0].phase must be a string.']);
  assert.deepEqual(validate(model('comparison', [{ label: 'A' }, { label: 'B', points: 'fast' }])), ['items[1].points must be an array of strings.']);
  assert.deepEqual(validate(model('comparison', [{ label: 'A', points: [null] }])), ['items[0].points must be an array of strings.']);
  assert.deepEqual(validate(model('comparison', [{ label: 'A', points: Array(9).fill('x') }])), ['items[0] supports at most 8 points.']);
});

test('item descriptions include phase, date and points', () => {
  assert.match(render(model('comparison', [{ label: 'A', detail: 'Best', points: ['Fast', 'Cheap'] }])), /Items: A: Best, Fast, Cheap\./);
  assert.match(render(model('roadmap', [{ label: 'A', phase: 'Now', date: 'Q1' }])), /Items: A \(Now, Q1\)\./);
});
