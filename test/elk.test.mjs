import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDispatcher, layoutWithElk } from '../lib/layout/elk.mjs';

const forgeUrl = new URL('../lib/forge.mjs', import.meta.url).href;
const runNode = source => spawnSync(process.execPath, ['--input-type=module', '-e', source], { encoding: 'utf8' });
const fakeWorker = respond => class {
  constructor() {
    this.dispatcher = { saveDispatch: ({ data }) => respond(data, reply => this.onmessage({ data: reply })) };
  }
};

test('the pinned elkjs worker answers synchronously', () => {
  const graph = {
    id: 'root',
    layoutOptions: { 'elk.algorithm': 'layered', 'elk.direction': 'RIGHT' },
    children: [{ id: 'a', width: 40, height: 20 }, { id: 'b', width: 40, height: 20 }],
    edges: [{ id: 'e', sources: ['a'], targets: ['b'] }]
  };
  const result = layoutWithElk(graph);
  assert.ok(result.children[1].x >= result.children[0].x + 40);
  assert.equal(result.edges[0].sections.length, 1);
});

test('elkjs errors surface as a layout error', () => {
  assert.throws(() => layoutWithElk({ id: 'root', layoutOptions: { 'elk.algorithm': 'layered' }, children: [], edges: [{ id: 'e', sources: ['x'], targets: ['y'] }] }), /^Error: Graph layout failed: /);
});

test('a worker that does not reply in time, or is missing, fails with a clear error', () => {
  assert.throws(() => createDispatcher(fakeWorker(() => {})), /did not reply synchronously/);
  assert.throws(() => createDispatcher(fakeWorker((message, reply) => reply({ id: message.id + 1 }))), /did not reply synchronously/);
  assert.throws(() => createDispatcher(undefined), /does not export a Worker/);
});

test('loading elkjs adds no globals and no process listeners, and is skipped for types without a graph', () => {
  const run = runNode(`
    import { createRequire } from 'node:module';
    const { render } = await import(${JSON.stringify(forgeUrl)});
    const isLoaded = () => Object.keys(createRequire(${JSON.stringify(forgeUrl)}).cache).some(file => file.includes('elk-worker'));
    const listeners = () => process.eventNames().map(name => [String(name), process.listenerCount(name)]);
    const before = Object.getOwnPropertyNames(globalThis).sort(), listenersBefore = listeners();
    render({ type: 'chart', title: 'T', items: [{ label: 'A', value: 1 }] });
    const afterChart = isLoaded();
    render({ type: 'architecture', title: 'T', nodes: [{ id: 1, label: 'A' }, { id: 2, label: 'B' }], edges: [{ from: 1, to: 2 }] });
    console.log(JSON.stringify({ afterChart, afterGraph: isLoaded(), sameGlobals: JSON.stringify(before) === JSON.stringify(Object.getOwnPropertyNames(globalThis).sort()), sameListeners: JSON.stringify(listenersBefore) === JSON.stringify(listeners()) }));
  `);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout), { afterChart: false, afterGraph: true, sameGlobals: true, sameListeners: true });
});

test('two processes and a warmed-up process render the same bytes', () => {
  const fixture = name => fileURLToPath(new URL(`./fixtures/${name}.json`, import.meta.url));
  const renderIn = names => {
    const run = runNode(`
      import { readFileSync } from 'node:fs';
      const { render } = await import(${JSON.stringify(forgeUrl)});
      const outputs = ${JSON.stringify(names.map(fixture))}.map(file => render(JSON.parse(readFileSync(file, 'utf8'))));
      process.stdout.write(outputs.at(-1));
    `);
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  };
  const cold = renderIn(['commerce-platform']);
  assert.equal(renderIn(['commerce-platform']), cold);
  assert.equal(renderIn(['dataflow', 'routing-practice', 'commerce-platform']), cold);
});

test('elkjs stays pinned to the version whose internals are used here', () => {
  assert.equal(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).dependencies.elkjs, '0.12.2');
});
