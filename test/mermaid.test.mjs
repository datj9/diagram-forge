import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { importMermaid, MermaidError, render, validate } from '../lib/forge.mjs';
import { MAX_MERMAID_LENGTH } from '../lib/import/mermaid.mjs';

const fixtureDirectory = new URL('./fixtures/mermaid/', import.meta.url);
const importFixture = file => importMermaid(readFileSync(new URL(file, fixtureDirectory), 'utf8'));
const flow = (...lines) => importMermaid(['graph TD', ...lines].join('\n'));
const labelOf = source => flow(source).model.nodes[0].label;
const pairs = ({ model }) => model.edges.map(({ from, to, label }) => `${from}>${to}${label ? `:${label}` : ''}`);
const failsAt = (line, pattern, source) => assert.throws(() => importMermaid(source), error => {
  assert.ok(error instanceof MermaidError, String(error.stack));
  assert.equal(error.line, line);
  assert.match(error.message, pattern);
  assert.ok(error.message.startsWith(`line ${line}: `));
  return true;
});
const finishesWithin = (milliseconds, action) => {
  const start = performance.now();
  action();
  const elapsed = performance.now() - start;
  assert.ok(elapsed < milliseconds, `took ${Math.round(elapsed)} ms`);
};

for (const file of readdirSync(fixtureDirectory)) {
  test(`fixture ${file} imports, validates and renders`, () => {
    const { model } = importFixture(file);
    const selfMessages = model.edges.filter(edge => edge.from === edge.to);
    const errors = validate(model);
    if (model.type === 'sequence' && selfMessages.length) {
      assert.deepEqual(errors.filter(message => !message.includes('self-loop')), []);
      if (errors.length) return;
    }
    assert.deepEqual(errors, []);
    const svg = render(model);
    for (const node of model.nodes) assert.ok(svg.includes(node.label.split(/[ &"]/)[0]), node.label);
  });
}

test('architecture fixture keeps groups, shapes, labels and the front matter title', () => {
  const { model, warnings } = importFixture('web-architecture.mmd');
  assert.equal(model.type, 'architecture');
  assert.equal(model.title, 'Online shop architecture');
  assert.deepEqual(model.nodes.map(node => node.id), ['web', 'ios', 'android', 'cdn', 'gw', 'orders', 'catalog', 'pay', 'pg', 'redis', 'kafka']);
  assert.deepEqual(model.nodes.find(node => node.id === 'redis'), { id: 'redis', label: 'Redis "hot" cache', group: 'Data', kind: 'store' });
  assert.equal(model.nodes.find(node => node.id === 'gw').label, 'API Gateway rate limiting & auth');
  assert.deepEqual(model.edges.slice(-4), [
    { from: 'orders', to: 'pay', label: 'charge card' }, { from: 'orders', to: 'pg' },
    { from: 'catalog', to: 'redis' }, { from: 'orders', to: 'kafka', label: 'order.created' }
  ]);
  assert.deepEqual(warnings, ['lines 38, 39, 40: dotted and thick links are drawn as plain arrows.']);
});

test('decisions make a workflow with start, end, decision and store kinds', () => {
  const { model, warnings } = importFixture('signup-decision.mmd');
  assert.equal(model.type, 'workflow');
  assert.equal(model.title, 'Flowchart');
  assert.deepEqual(model.nodes.map(node => node.kind), ['start', undefined, 'decision', undefined, 'decision', undefined, undefined, 'store', 'end']);
  assert.deepEqual(warnings, []);
});

test('a stadium with links both ways or none has no kind', () => {
  assert.deepEqual(flow('A --> B([mid]) --> C', 'D([alone])').model.nodes.map(node => node.kind), [undefined, undefined, undefined, undefined]);
});

test('every header direction is accepted, with or without statements on the same line', () => {
  for (const header of ['graph TB', 'graph TD', 'flowchart BT', 'flowchart LR', 'flowchart RL', 'graph', 'flowchart-elk LR']) {
    assert.deepEqual(pairs(importMermaid(`\n${header};A-->B;`)), ['A>B'], header);
    assert.deepEqual(importMermaid(`\n\n${header}\nA-->B`).model.nodes.length, 2, header);
  }
  assert.deepEqual(pairs(importMermaid('graph\n  LR --> TB')), ['LR>TB']);
});

test('every node shape yields its label', () => {
  const shapes = ['[x y]', '(x y)', '([x y])', '[[x y]]', '[(x y)]', '((x y))', '(((x y)))', '{x y}', '{{x y}}', '[/x y/]', '[\\x y\\]', '[/x y\\]', '[\\x y/]', '>x y]', '(-x y-)', '["x y"]', '{ "x y" }', '["`**x** y`"]'];
  for (const shape of shapes) assert.equal(labelOf(`A${shape} --> B`), 'x y', shape);
});

test('labels decode breaks, entities, formatting tags and line breaks', () => {
  assert.equal(labelOf('A["a<br/>b<br>c<br />d\\ne"]'), 'a b c d e');
  assert.equal(labelOf('A["#quot;hi#quot; &amp; #9829; &#39;x&#39; #35;1 &#x41;"]'), '"hi" & \u2665 \'x\' #1 A');
  assert.equal(labelOf('A["&lt;br&gt; &amp;lt; #unknown; &#0; &#55296;"]'), '<br> &lt; #unknown; &#0; &#55296;');
  assert.equal(labelOf('A["<b>Bold</b> <span style=\'color:red\'>red</span> Map<String>"]'), 'Bold red Map<String>');
  assert.equal(labelOf('A["two\nlines; %% (kept)"]'), 'two lines; %% (kept)');
  assert.equal(labelOf('A[" "]'), 'A');
  assert.equal(labelOf('A[/api/users]'), '/api/users');
});

test('icons are removed with a warning', () => {
  const { model, warnings } = flow('A[fa:fa-car Car] --> B');
  assert.equal(model.nodes[0].label, 'Car');
  assert.deepEqual(warnings, ['line 2: icon fa:fa-car is not drawn.']);
});

test('every link style connects its nodes and keeps its label', () => {
  const plain = ['-->', '---->', '---', '-.->', '-..->', '-.-', '==>', '===', '--x', '--o'];
  for (const link of plain) {
    assert.deepEqual(pairs(flow(`A ${link} B`)), ['A>B'], link);
    assert.deepEqual(pairs(flow(`A ${link}|a label| B`)), ['A>B:a label'], link);
  }
  for (const link of ['-- a label -->', '-- a label ---', '-. a label .->', '-. a label .-', '== a label ==>', '-- "a label" -->', '-->|"a label"|']) {
    assert.deepEqual(pairs(flow(`A ${link} B`)), ['A>B:a label'], link);
  }
  assert.deepEqual(pairs(flow('A--well-known text-->B')), ['A>B:well-known text']);
  assert.deepEqual(pairs(flow('A-->|"a | b"|B')), ['A>B:a | b']);
});

test('plain links are free of warnings and unusual ones are reported once with their lines', () => {
  assert.deepEqual(flow('A --> B', 'B -->|x| C').warnings, []);
  assert.deepEqual(flow('A --- B', 'B --x C', 'C --- D').warnings, [
    'lines 2, 4: links without an arrowhead are drawn as arrows.',
    'line 3: circle and cross link ends are drawn as arrows.'
  ]);
  const many = flow(...Array.from({ length: 8 }, () => 'A -.-> B')).warnings;
  assert.deepEqual(many, ['lines 2, 3, 4, 5, 6 and 3 more: dotted and thick links are drawn as plain arrows.']);
});

test('two-way links become two edges, backward links are reversed, invisible links vanish', () => {
  assert.deepEqual(pairs(flow('A <-->|sync| B')), ['A>B:sync', 'B>A']);
  assert.deepEqual(pairs(flow('A <--- B')), ['B>A']);
  const invisible = flow('A ~~~ B');
  assert.deepEqual([invisible.model.nodes.length, invisible.model.edges.length], [2, 0]);
});

test('chains and ampersands expand to every pair', () => {
  assert.deepEqual(pairs(flow('A --> B --> C')), ['A>B', 'B>C']);
  assert.deepEqual(pairs(flow('A & B-->C & D --> E')), ['A>C', 'A>D', 'B>C', 'B>D', 'C>E', 'D>E']);
});

test('ids may contain hyphens, dots and unicode', () => {
  assert.deepEqual(pairs(flow('api-gw --> v1.2', 'caf\u00e9-->\u6f22\u5b57', 'a-b-.->c')), ['api-gw>v1.2', 'caf\u00e9>\u6f22\u5b57', 'a-b>c']);
});

test('a later label replaces an earlier one and a bare mention keeps it', () => {
  assert.equal(labelOf('A[one] --> B\nA --> C'), 'one');
  assert.equal(labelOf('A --> B\nA[two]'), 'two');
});

test('styling statements, comments and directives are ignored', () => {
  const { model, warnings } = flow('%% note', '%%{init: {', '"theme": "dark"} }%%', 'A:::hot --> B %% trailing', 'style A fill:#f9f;', 'classDef hot fill:#f00', 'class A,B hot;', 'click A "https://x.test/;y" "tip"', 'linkStyle default stroke:red', 'direction LR');
  assert.deepEqual(model.nodes, [{ id: 'A', label: 'A' }, { id: 'B', label: 'B' }]);
  assert.deepEqual(warnings, []);
  assert.deepEqual(pairs(flow('style --> end')), ['style>end']);
});

test('subgraph titles come from every form and stay distinct', () => {
  const { model, warnings } = flow('subgraph One two', 'A', 'end', 'subgraph id1[Three]', 'B', 'end', 'subgraph "Four; 4"', 'C', 'end', 'subgraph id2 ["Four; 4"]', 'D', 'end', 'subgraph', 'E', 'end', 'subgraph R&amp;D %% why', 'F', 'end');
  assert.deepEqual(model.nodes.map(node => node.group), ['One two', 'Three', 'Four; 4', 'Four; 4 (4)', 'Group 5', 'R&D']);
  assert.deepEqual(warnings, []);
});

test('nested subgraphs use the innermost group and links to subgraphs reach their first node', () => {
  const { model, warnings } = importFixture('microservices-nested.mmd');
  assert.deepEqual(model.nodes.map(node => node.group), [undefined, 'AWS account', 'Private subnet', 'Private subnet', 'Storage', 'Storage']);
  assert.deepEqual(model.edges[0], { from: 'user', to: 'lb' });
  assert.equal(model.edges.length, 10);
  assert.ok(warnings.includes('line 2: the link to subgraph "cloud" is drawn to its first node "lb".'));
  assert.ok(warnings.includes('line 5: subgraph "Private subnet" is inside "AWS account"; only the innermost group is drawn.'));
  assert.ok(model.edges.some(({ from, to }) => from === 'app1' && to === 'app1'));
});

test('self-links survive where the type draws them and are named where it does not', () => {
  const drawn = flow('A -->|retry| A', 'A --> B');
  assert.deepEqual(drawn.model.edges, [{ from: 'A', to: 'A', label: 'retry' }, { from: 'A', to: 'B' }]);
  assert.deepEqual(drawn.warnings, []);
  assert.deepEqual(validate(drawn.model), []);
  const decision = flow('A{ok?} --> A', 'A --> B');
  assert.deepEqual(decision.model.edges, [{ from: 'A', to: 'B' }]);
  assert.match(decision.warnings.join(' '), /"A" to "A" is not drawn: it starts and ends at the same node/);
  const viaSubgraph = flow('subgraph S', 'A', 'end', 'S --> A', 'A --> B');
  assert.deepEqual(viaSubgraph.model.edges, [{ from: 'A', to: 'B' }]);
});

test('a node first linked outside joins the subgraph that later lists it', () => {
  assert.deepEqual(flow('A --> B', 'subgraph S', 'B', 'end').model.nodes, [{ id: 'A', label: 'A' }, { id: 'B', label: 'B', group: 'S' }]);
});

test('a node may share its id with its subgraph', () => {
  assert.deepEqual(flow('subgraph API', 'API[Server] --> DB', 'end').model.nodes.map(node => node.label), ['Server', 'DB']);
});

test('empty subgraphs and links to them are reported', () => {
  const { model, warnings } = flow('A --> S', 'subgraph S', 'end', 'A --> B');
  assert.deepEqual(model.edges, [{ from: 'A', to: 'B' }]);
  assert.deepEqual(warnings, ['line 2: the link from "A" to "S" is not drawn: one end is an empty subgraph.', 'line 3: subgraph "S" is empty and is not drawn.']);
});

test('title priority is option, front matter, default', () => {
  const source = '---\ntitle: "From \\"front\\" matter"\n---\ngraph TD\nA-->B';
  assert.equal(importMermaid(source, { title: 'Option' }).model.title, 'Option');
  assert.equal(importMermaid(source, { title: '  ' }).model.title, 'From "front" matter');
  assert.equal(importMermaid("---\ntitle: 'It''s'\n---\ngraph TD\nA-->B").model.title, "It's");
  assert.equal(importMermaid('---\nconfig: {}\n---\ngraph TD\nA-->B').model.title, 'Flowchart');
});

test('byte order mark and Windows line endings are accepted', () => {
  assert.deepEqual(pairs(importMermaid('\uFEFFgraph TD\r\nA-->B\r\nB-->C\r\n')), ['A>B', 'B>C']);
});

test('unrecognised syntax fails with its line number', () => {
  failsAt(3, /unexpected "xylophone B"/, 'graph TD\nA --> B\nA xylophone B');
  failsAt(2, /unexpected "-> B"/, 'graph TD\nA -> B');
  failsAt(3, /expected a node but found ""/, 'graph TD\nA --> B\nB -->');
  failsAt(4, /double quotes/, 'graph TD\n\n%% c\nA[call foo(bar)] --> B');
  failsAt(2, /could not read the label/, 'graph TD\nA["never closed]');
  failsAt(2, /no closing arrow/, 'graph TD\nA -- text B');
  failsAt(2, /never closed; expected "\|"/, 'graph TD\nA -->|text B');
  failsAt(2, /"@" syntax/, 'graph TD\nA@{ shape: diamond }');
  failsAt(3, /"end" without/, 'graph TD\nA\nend');
  failsAt(3, /subgraph "S" opened on line 2 has no "end"/, 'graph TD\nsubgraph S\nA');
  failsAt(1, /unexpected "XY"/, 'graph XY\nA');
});

test('unsupported or missing diagrams fail with their line number', () => {
  failsAt(2, /unsupported Mermaid diagram "classDiagram"; supported: graph, flowchart/, '\nclassDiagram\nA <|-- B');
  failsAt(1, /unsupported Mermaid diagram "__proto__"/, '__proto__');
  failsAt(1, /no Mermaid diagram/, ' \n%% only a comment');
  failsAt(1, /front matter is never closed/, '---\ntitle: x\ngraph TD');
  failsAt(2, /multi-line front matter title/, '---\ntitle: |\n  x\n---\ngraph TD');
  failsAt(2, /directive is never closed/, 'graph TD\n%%{init: {\nA-->B');
  assert.throws(() => importMermaid(undefined), TypeError);
});

test('prototype names are ordinary ids', () => {
  const { model } = flow('subgraph __proto__', '__proto__node --> constructor', 'end', 'hasOwnProperty --> __proto__x', 'constructor --> toString');
  assert.deepEqual(model.nodes.map(node => node.id), ['__proto__node', 'constructor', 'hasOwnProperty', '__proto__x', 'toString']);
  assert.equal(model.nodes[0].group, '__proto__');
  assert.deepEqual(pairs(flow('__proto__ --> constructor')), ['__proto__>constructor']);
  assert.deepEqual(validate(model), []);
  assert.equal({}.polluted, undefined);
});

test('oversized input and link explosions are refused', () => {
  failsAt(1, /the limit is 500000/, 'x'.repeat(MAX_MERMAID_LENGTH + 1));
  const crowd = Array.from({ length: 100 }, (_, index) => `n${index}`).join(' & ');
  failsAt(2, /more than 5000 links/, `graph TD\n${crowd} --> ${crowd.replaceAll('n', 'm')}`);
});

test('hostile 100 KB lines finish quickly', () => {
  const size = 100_000;
  const lines = ['-', '.', '=', '~', '<', '[', '(', '{', '"', '|', '&', ' ', '%', '#', 'a', ';', '\\', '<b ', '<br ', '&#', 'fa:fa-', '-.', '-- ', 'a-', 'A[', '[/', ' as ', 'subgraph ', 'x--', '--"', ':::']
    .map(unit => unit.repeat(Math.ceil(size / unit.length)));
  for (const kind of ['graph TD', 'sequenceDiagram']) {
    for (const line of lines) {
      for (const source of [line, `A${line}`, `A -- ${line}`, `A -. ${line}`, `A["${line}"]`, `A-->|${line}`, `subgraph ${line}`, `A->>B: ${line}`, `participant ${line}`, `Note over ${line}`]) {
        finishesWithin(1000, () => {
          try { importMermaid(`${kind}\n${source}`); } catch (error) { assert.ok(error instanceof MermaidError, `${source.slice(0, 20)} ${error.stack}`); }
        });
      }
    }
  }
});

test('deeply nested subgraphs do not exhaust the stack', () => {
  const depth = 15_000;
  finishesWithin(2000, () => {
    const { model } = importMermaid(`graph TD\n${'subgraph s\n'.repeat(depth)}A-->B\n${'end\n'.repeat(depth)}`);
    assert.equal(model.nodes.length, 2);
  });
});
