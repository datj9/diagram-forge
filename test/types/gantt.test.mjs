import test from 'node:test';
import assert from 'node:assert/strict';
import { render, validate } from '../../lib/forge.mjs';
import { ganttAxis } from '../../lib/layout/gantt-axis.mjs';
import { dependencyRoutes } from '../../lib/layout/gantt-links.mjs';
import { dayOf, isoOf, scheduleTasks } from '../../lib/types/gantt-schedule.mjs';
import { crossesBox, linesOf, outsidePanel, pairsOf, overlaps, pathPoints, readModel, sceneOf, seededRandom, textBox, textsOf, touchesBox } from '../support/scene.mjs';

const plan = (tasks, extra = {}) => ({ type: 'gantt', title: 'Plan', tasks, ...extra });
const task = overrides => ({ label: 'Task', start: '2027-01-04', days: 5, ...overrides });
const errorsOf = (...tasks) => validate(plan(tasks));
const barsOf = scene => scene.elements.filter(({ kind, radius, height }) => kind === 'rect' && radius === 'bar' && height === 22);
const isoSpans = tasks => scheduleTasks(tasks).map(({ start, finish }) => [isoOf(start), isoOf(finish)]);

test('dates are strict UTC calendar days', () => {
  assert.equal(dayOf('1970-01-02'), 1);
  assert.equal(isoOf(dayOf('2028-02-29')), '2028-02-29');
  for (const bad of ['2027-02-30', '2027-02-29', '2027-13-01', '2027-1-4', '2027-01-04T00:00', '0050-01-01', '', 20270104, null]) assert.equal(dayOf(bad), null, String(bad));
});

test('end dates are inclusive and an after task starts the next day', () => {
  assert.deepEqual(isoSpans([
    { id: 'a', start: '2027-01-04', end: '2027-01-08' },
    { id: 'b', after: 'a', days: 3 },
    { id: 'c', after: 'b', end: '2027-01-12' }
  ]), [['2027-01-04', '2027-01-09'], ['2027-01-09', '2027-01-12'], ['2027-01-12', '2027-01-13']]);
});

test('a chain of after tasks resolves in any order', () => {
  assert.deepEqual(isoSpans([{ id: 'c', after: 'b', days: 1 }, { id: 'b', after: 'a', days: 1 }, { id: 'a', start: '2027-01-01', days: 1 }]), [['2027-01-03', '2027-01-04'], ['2027-01-02', '2027-01-03'], ['2027-01-01', '2027-01-02']]);
});

test('a milestone falls on the day its predecessor ends, given or derived', () => {
  const tasks = [task({ id: 'a', days: undefined, end: '2027-01-08' }), { label: 'Given', start: '2027-01-08', after: 'a', milestone: true }, { label: 'Derived', after: 'a', milestone: true }];
  assert.deepEqual(errorsOf(...tasks), []);
  const notes = textsOf(sceneOf(plan(tasks))).filter(({ x, size }) => x === 78 && size === 12).map(({ lines }) => lines[0]);
  assert.deepEqual(notes, ['4 Jan - 8 Jan', '8 Jan', '8 Jan']);
});

test('malformed tasks give indexed errors', () => {
  const cases = [
    [[task({ start: '2027-02-30' })], 'tasks[0].start must be a real date written YYYY-MM-DD, got "2027-02-30".'],
    [[task({ start: 5 })], 'tasks[0].start must be a real date written YYYY-MM-DD, got 5.'],
    [[task({ start: undefined })], 'tasks[0] needs a start date, or an after task to follow.'],
    [[task({ days: undefined })], 'tasks[0] needs an end date or a number of days.'],
    [[task({ end: '2027-02-01' })], 'tasks[0] has both end and days; give one of them.'],
    [[task(), task({ days: 0 })], 'tasks[1].days must be a whole number from 1 to 3650.'],
    [[task({ days: 1.5 })], 'tasks[0].days must be a whole number from 1 to 3650.'],
    [[task({ days: undefined, end: '2027-01-03' })], 'tasks[0].end is before its start 2027-01-04.'],
    [[task({ progress: 101 })], 'tasks[0].progress must be a number from 0 to 100.'],
    [[task({ progress: '50' })], 'tasks[0].progress must be a number from 0 to 100.'],
    [[task({ milestone: true })], 'tasks[0] is a milestone, so it takes a start date but no end or days.'],
    [[task({ milestone: 'yes' })], 'tasks[0].milestone must be true or false.'],
    [[task({ section: {} })], 'tasks[0].section must be text.'],
    [[task({ label: ' ' })], 'tasks[0] needs a label.'],
    [[task({ id: '' })], 'tasks[0] needs an id.'],
    [[task({ id: 'a' }), task({ id: 'a' })], 'Duplicate id "a" at tasks[1].'],
    [[null], 'tasks[0] must be an object.'],
    [[task({ after: 'ghost' })], 'tasks[0].after references unknown id "ghost".'],
    [[task({ id: 'a' }), task({ after: 'a' })], 'tasks[1] starts before tasks[0] "a" ends on 2027-01-08.'],
    [[task(), task({ start: '2060-01-01' })], 'gantt supports a span of at most 20 years.'],
    [Array.from({ length: 41 }, () => task()), 'gantt supports at most 40 tasks, got 41.'],
    [[], 'gantt needs at least 1 tasks.']
  ];
  for (const [tasks, message] of cases) assert.deepEqual(errorsOf(...tasks), [message]);
  assert.deepEqual(validate(plan('soon')), ['tasks must be an array.']);
  assert.deepEqual(validate(plan([task()], { today: 'now' })), ['today must be a real date written YYYY-MM-DD, got "now".']);
});

test('after cycles are rejected, including a task after itself', () => {
  assert.match(errorsOf({ id: 'a', label: 'A', after: 'b', days: 1 }, { id: 'b', label: 'B', after: 'a', days: 1 })[0], /^tasks form a cycle through after/);
  assert.match(errorsOf({ id: 'a', label: 'A', after: 'a', days: 1 })[0], /cycle/);
});

test('the axis picks the finest unit that fits', () => {
  const labels = (first, last) => ganttAxis(dayOf(first), dayOf(last)).ticks.map(({ label }) => label);
  assert.deepEqual(labels('2027-01-04', '2027-01-07'), ['4 Jan', '5 Jan', '6 Jan']);
  assert.deepEqual(labels('2027-01-06', '2027-02-02'), ['4 Jan', '11 Jan', '18 Jan', '25 Jan', '1 Feb']);
  assert.deepEqual(labels('2027-01-04', '2027-06-01').slice(0, 2), ['4 Jan', '18 Jan']);
  assert.deepEqual(labels('2026-11-20', '2027-08-01').slice(0, 3), ['Nov', 'Dec', 'Jan']);
  assert.deepEqual(labels('2026-05-20', '2029-08-01').slice(0, 3), ['Q2', 'Q3', 'Q4']);
  assert.deepEqual(labels('2020-05-20', '2030-08-01').slice(0, 2), ['2020', '2021']);
});

test('the axis names the year first and when it changes', () => {
  const { ticks, start, end } = ganttAxis(dayOf('2026-11-20'), dayOf('2027-08-01'));
  assert.deepEqual(ticks.map(({ year }) => year), ['2026', null, '2027', null, null, null, null, null, null]);
  assert.deepEqual([isoOf(start), isoOf(end)], ['2026-11-01', '2027-08-01']);
});

test('axis labels never collide for any span up to 20 years', () => {
  for (let days = 1; days < 7300; days = Math.ceil(days * 1.13)) {
    const scene = sceneOf(plan([task({ days: Math.min(days, 3650) }), task({ start: isoOf(dayOf('2027-01-03') + days), days: 1 })]));
    const ticks = textsOf(scene).filter(({ size, weight, x }) => size === 12 && weight === 700 && x > 330).map(textBox);
    for (const [first, second] of pairsOf(ticks)) assert.ok(!overlaps(first, second), `${days} days`);
  }
});

test('bar geometry follows the dates', () => {
  const [first, second] = barsOf(sceneOf(plan([task({ days: 7 }), task({ start: '2027-01-11', days: 7 })])));
  assert.equal(first.x, 336);
  assert.equal(first.x + first.width, second.x);
  assert.equal(second.x + second.width, 1122);
});

test('progress fills that share of the gauge', () => {
  const gaugeOf = progress => sceneOf(plan([task({ days: 7, progress })])).elements.find(({ radius, height }) => radius === 'bar' && height === 12);
  assert.equal(gaugeOf(100).width, 776);
  assert.equal(gaugeOf(25).width, 194);
  assert.equal(gaugeOf(0), undefined);
});

test('today comes from the model only and stretches the axis when needed', () => {
  const lineFor = model => sceneOf(model).elements.find(({ dash }) => dash === '5 4');
  assert.equal(lineFor(plan([task()])), undefined);
  assert.equal(lineFor(plan([task({ days: 7 })], { today: '2027-01-07' })).x1, 729);
  const late = sceneOf(plan([task()], { today: '2027-03-01' }));
  assert.deepEqual(outsidePanel(late), []);
  assert.ok(linesOf(late).includes('Today'));
});

function randomPlan(seed) {
  const random = seededRandom(seed);
  const sections = ['One', 'Two', undefined];
  const tasks = [];
  for (let index = 0; index < 4 + Math.floor(random() * 20); index++) {
    const isFollowing = index > 0 && random() < 0.7;
    const isMilestone = random() < 0.15;
    tasks.push({
      id: `t${index}`,
      label: `Task ${index}`,
      section: sections[Math.floor(random() * 3)],
      ...(isFollowing ? { after: `t${Math.floor(random() * index)}` } : { start: isoOf(dayOf('2027-01-01') + Math.floor(random() * 60)) }),
      ...(isMilestone ? { milestone: true } : { days: 1 + Math.floor(random() * 40) })
    });
  }
  return plan(tasks);
}

test('dependency arrows join their bars and avoid all others in random plans', () => {
  for (let seed = 1; seed <= 80; seed++) {
    const model = randomPlan(seed);
    assert.deepEqual(validate(model), []);
    const scene = sceneOf(model);
    assert.deepEqual(outsidePanel(scene), [], `seed ${seed}`);
    const diamonds = scene.elements.filter(({ kind, fill, d }) => kind === 'path' && fill && d.endsWith('Z')).map(element => {
      const points = pathPoints(element);
      return { x: points[3].x, y: points[0].y, width: points[1].x - points[3].x, height: points[2].y - points[0].y };
    });
    const bars = [...barsOf(scene), ...diamonds];
    assert.equal(bars.length, model.tasks.length);
    const arrows = scene.elements.filter(({ arrow }) => arrow);
    assert.equal(arrows.length, model.tasks.filter(({ after }) => after).length);
    for (const points of arrows.map(pathPoints)) {
      assert.ok(bars.some(bar => touchesBox(points[0], bar, 0.6)), `seed ${seed}: loose start`);
      assert.ok(bars.some(bar => touchesBox(points.at(-1), bar, 0.6)), `seed ${seed}: loose end`);
      for (const bar of bars) assert.ok(!crossesBox(points, bar), `seed ${seed}: arrow through a bar`);
    }
  }
});

test('an arrow to a row above runs upwards', () => {
  const frames = [{ x: 500, y: 100, width: 100, height: 22 }, { x: 400, y: 160, width: 100, height: 22 }];
  assert.deepEqual(dependencyRoutes(frames, [{ from: 1, to: 0 }]), [[{ x: 489, y: 160 }, { x: 489, y: 141 }, { x: 511, y: 141 }, { x: 511, y: 122 }]]);
});

test('long labels stay in their column with the full text in a title', () => {
  const label = 'Regulatory reporting and reconciliation '.repeat(6).trim();
  const model = plan([task({ label, section: label })]);
  assert.ok(render(model).includes(`<g><title>${label}</title>`));
  for (const box of textsOf(sceneOf(model)).filter(({ x, y }) => x < 100 && y > 200).map(textBox)) assert.ok(box.x + box.width <= 322);
});

test('the description lists dates, progress and order', () => {
  const { description } = sceneOf(plan([task({ id: 'a', label: 'Design', section: 'Prep', progress: 40 }), { label: 'Ship', after: 'a', milestone: true }], { today: '2027-01-05' }));
  assert.equal(description, 'gantt diagram. Tasks: Design (section Prep, 2027-01-04 to 2027-01-08, 40% done); Ship (milestone on 2027-01-08, after Design). Today: 2027-01-05.');
});

test('the example and the fixture stay inside the panel', () => {
  for (const file of ['examples/gantt.json', 'test/fixtures/gantt.json']) assert.deepEqual(outsidePanel(sceneOf(readModel(file))), [], file);
});
