import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importMermaid, MermaidError } from '../lib/forge.mjs';

const importFixture = file => importMermaid(readFileSync(new URL(`./fixtures/mermaid/${file}`, import.meta.url), 'utf8'));
const sequence = (...lines) => importMermaid(['sequenceDiagram', ...lines].join('\n'));
const failsAt = (line, pattern, ...lines) => assert.throws(() => sequence(...lines), error => error instanceof MermaidError && error.line === line && pattern.test(error.message));

test('login fixture keeps participants, replies and the self-message', () => {
  const { model, warnings } = importFixture('login-sequence.mmd');
  assert.equal(model.type, 'sequence');
  assert.equal(model.title, 'Login with refresh tokens');
  assert.deepEqual(model.nodes, [{ id: 'U', label: 'User' }, { id: 'W', label: 'Web app' }, { id: 'A', label: 'Auth service' }, { id: 'D', label: 'Users DB' }]);
  assert.deepEqual(model.edges.slice(2, 6), [
    { from: 'A', to: 'D', label: 'SELECT user' },
    { from: 'D', to: 'A', label: 'row', kind: 'reply' },
    { from: 'A', to: 'A', label: 'Sign JWT' },
    { from: 'A', to: 'W', label: '200 tokens', kind: 'reply' }
  ]);
  for (const expected of [
    'line 4: message numbers are not drawn.',
    'lines 10, 11, 16, 27: activation bars are not drawn.',
    'line 14: alt "password matches" is not drawn; its messages are kept.',
    'line 18: else "wrong password" is not drawn; its messages follow the previous branch.',
    'line 22: note "Access token lives 15 min" is not drawn.'
  ]) assert.ok(warnings.includes(expected), expected);
});

test('implicit participants appear in order of first use and later declarations relabel them', () => {
  const { model } = sequence('B->>A: one', 'A->>C: two', 'participant A as Alice');
  assert.deepEqual(model.nodes, [{ id: 'B', label: 'B' }, { id: 'A', label: 'Alice' }, { id: 'C', label: 'C' }]);
  assert.equal(model.title, 'Sequence diagram');
});

test('every arrow is recognised and dashed ones are replies', () => {
  const kinds = [['->', undefined], ['-->', 'reply'], ['->>', undefined], ['-->>', 'reply'], ['-x', undefined], ['--x', 'reply'], ['-)', undefined], ['--)', 'reply'], ['<<->>', undefined], ['<<-->>', 'reply']];
  for (const [arrow, kind] of kinds) {
    const expected = { from: 'A', to: 'B', label: 'hi: there', ...(kind && { kind }) };
    assert.deepEqual(sequence(`A${arrow}B: hi: there`).model.edges, [expected], arrow);
    assert.deepEqual(sequence(`A ${arrow}+ B : hi: there`).model.edges, [expected], arrow);
  }
});

test('names with hyphens, spaces and an x survive', () => {
  assert.deepEqual(sequence('my-xray service->>order-db: go -x stop').model.edges, [{ from: 'my-xray service', to: 'order-db', label: 'go -x stop' }]);
  assert.deepEqual(sequence('__proto__->>constructor: hi').model.nodes.map(node => node.id), ['__proto__', 'constructor']);
});

test('messages without text have no label', () => {
  assert.deepEqual(sequence('A->>B', 'B-->>A:').model.edges, [{ from: 'A', to: 'B' }, { from: 'B', to: 'A', kind: 'reply' }]);
});

test('semicolons separate statements except inside entities', () => {
  const { model } = sequence('A->>B: R&amp;D #59; ok; B->>A: wrap: back;');
  assert.deepEqual(model.edges.map(edge => edge.label), ['R&D ; ok', 'back']);
});

test('statements that cannot be drawn are reported', () => {
  assert.deepEqual(sequence('A->>B: x').warnings, []);
  const { warnings } = sequence('create participant C', 'destroy C', 'links A: {"Docs": "https://x.test"}', 'accTitle: t', 'accDescr {', 'A->>B: inside', '}', 'critical one', 'option two', 'end', 'break stop', 'end', 'opt', 'A->>B: x %% y', 'end', 'autonumber 10 5', '%% comment');
  assert.deepEqual(warnings, [
    'lines 2, 3: participants created or destroyed midway are drawn for the whole diagram.',
    'line 4: participant links and details are not drawn.',
    'line 5: accessibility text is not drawn.',
    'line 6: accessibility text is not drawn.',
    'line 9: critical "one" is not drawn; its messages are kept.',
    'line 10: option "two" is not drawn; its messages follow the previous branch.',
    'line 12: break "stop" is not drawn; its messages are kept.',
    'line 14: opt "" is not drawn; its messages are kept.',
    'line 17: message numbers are not drawn.'
  ]);
});

test('unrecognised syntax and unbalanced blocks fail with their line number', () => {
  failsAt(3, /unrecognised sequence diagram syntax "hello world"/, 'A->>B: x', 'hello world');
  failsAt(2, /"" is not a participant name/, '->>B: x');
  failsAt(2, /"" is not a participant name/, 'A->>: x');
  failsAt(2, /participant syntax is not supported/, 'participant A@{ "type": "database" }');
  failsAt(2, /"loop" block has no "end"/, 'loop forever', 'A->>B: x');
  failsAt(2, /"end" without an open block/, 'end');
  failsAt(3, /"else" is outside a matching alt block/, 'loop x', 'else y', 'end');
  failsAt(2, /accDescr is never closed/, 'accDescr {', 'x');
});
