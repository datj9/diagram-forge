import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { document, listThemes, render, supportedTypes, validate } from '../lib/forge.mjs';
import { bodyOf, findText } from './support/scene.mjs';
import { validateEdges } from '../lib/validation.mjs';
import { cardRects } from './support/svg.mjs';

const architecture = { type: 'architecture', title: 'Test system', nodes: [{ id: 'a', label: 'App' }, { id: 'b', label: 'API' }], edges: [{ from: 'a', to: 'b', label: 'calls' }] };
const EDITORIAL = ['timeline', 'roadmap', 'comparison', 'matrix', 'chart'];

const luminance = hex => {
  const [red, green, blue] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(channel => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
const contrast = (first, second) => {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((left, right) => right - left);
  return (lighter + 0.05) / (darker + 0.05);
};

test('supports the promised visual vocabulary', () => assert.deepEqual(supportedTypes(), ['architecture', 'dataflow', 'workflow', 'sequence', 'lifecycle', 'timeline', 'roadmap', 'hierarchy', 'journey', 'comparison', 'matrix', 'chart', 'gantt', 'quadrant', 'sankey', 'er', 'class', 'c4']));
test('renders a standalone accessible SVG document', () => {
  const html = document(architecture, { theme: 'midnight' });
  assert.match(html, /<!doctype html>/);
  assert.ok(html.includes(render(architecture, { theme: 'midnight' })));
  assert.ok(html.includes('<title>Test system · Diagram Forge</title>'));
});
test('rejects unknown graph endpoints', () => assert.match(validate({ ...architecture, edges: [{ from: 'a', to: 'missing' }] }).join(' '), /unknown node/));

test('rows grow to fit their tallest group so cards never overlap the next row', () => {
  const nodes = [
    ...['a1', 'a2', 'a3'].map(id => ({ id, label: id, group: 'G1' })),
    ...['g2', 'g3', 'g4', 'g5'].map(id => ({ id, label: id, group: id }))
  ];
  const svg = render({ type: 'architecture', title: 'Many groups', nodes });
  const cards = cardRects(svg);
  const thirdBottom = cards[2].y + cards[2].h;
  assert.ok(cards[6].y >= thirdBottom + 60, `next row at ${cards[6].y}, third card ends ${thirdBottom}`);
  const labelY = Number(svg.match(/<text x="[\d.]+" y="([\d.]+)"[^>]*letter-spacing="1.4"[^>]*>G5</)[1]);
  assert.ok(labelY > thirdBottom, 'group label must clear the tall group above');
});

test('chart values of 0 render zero-width bars, not positional ones', () => {
  const svg = render({ type: 'chart', title: 'Zeros', items: [{ label: 'a', value: 0 }, { label: 'b', value: 0 }, { label: 'c', value: 0 }] });
  const bars = [...svg.matchAll(/<rect x="300" y="\d+" width="([\d.]+)" height="29" rx="([\d.]+)"/g)].map(match => [match[1], match[2]]);
  assert.deepEqual(bars, [['0', '0'], ['0', '0'], ['0', '0']]);
});

test('narrow bars use a radius no larger than half their width', () => {
  const svg = render({ type: 'chart', title: 'Narrow', items: [{ label: 'big', value: 100 }, { label: 'small', value: 1 }] });
  assert.match(svg, /width="700" height="29" rx="14"/);
  assert.match(svg, /width="7" height="29" rx="3.5"/);
});

test('rejects negative, non-numeric and non-finite chart values', () => {
  for (const value of [-50, 'abc', NaN, Infinity]) {
    const errors = validate({ type: 'chart', title: 't', items: [{ value: 1 }, { value }] });
    assert.match(errors.join(' '), /items\[1\]\.value/, String(value));
  }
});

test('rejects more than 10 items instead of dropping them', () => {
  const items = count => Array.from({ length: count }, (_, index) => ({ label: `i${index}`, value: 1 }));
  for (const type of EDITORIAL) {
    assert.deepEqual(validate({ type, title: 't', items: items(11) }), [`${type} supports at most 10 items.`]);
    assert.deepEqual(validate({ type, title: 't', items: items(10) }), []);
  }
});

test('malformed models yield validation errors, never raw throws', () => {
  const pair = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  const malformed = [
    { type: 'architecture', title: 't', nodes: [null] },
    { type: 'architecture', title: 't', nodes: pair, edges: [null] },
    { type: 'architecture', title: 't', nodes: {} },
    { type: 'architecture', title: 't', nodes: [{ id: 'a', label: 'A', group: 5 }, { id: 'b', label: 'B' }] },
    { type: 'chart', title: 't', items: 'abc' },
    { type: 'chart', title: 't', items: { length: 1 } },
    { type: 'chart', title: 't', items: [null] },
    { type: 'architecture', title: 't', nodes: pair, edges: { length: 1 } },
    null, [], 'text', 42
  ];
  for (const model of malformed) {
    const errors = validate(model);
    assert.ok(Array.isArray(errors) && errors.length > 0, JSON.stringify(model));
    if (model && typeof model === 'object' && !Array.isArray(model)) assert.throws(() => render(model), Error);
  }
  assert.match(validate(malformed[0]).join(' '), /nodes\[0\]/);
  assert.match(validate(malformed[1]).join(' '), /edges\[0\]/);
  assert.match(validate(malformed[3]).join(' '), /nodes\[0\]\.group/);
});

test('accepts id 0', () => {
  const nodes = [{ id: 0, label: 'Zero' }, { id: 1, label: 'One' }];
  assert.deepEqual(validate({ type: 'workflow', title: 't', nodes, edges: [{ from: 0, to: 1 }] }), []);
});

test('self-loops are drawn by the graph layout and rejected unless a type opts in', () => {
  const nodes = [{ id: 0, label: 'Zero' }, { id: 1, label: 'One' }];
  const model = { type: 'architecture', title: 't', nodes, edges: [{ from: 1, to: 1, label: 'retry' }] };
  assert.deepEqual(validate(model), []);
  const [loop] = edgePoints(render(model));
  assert.notDeepEqual(loop[0], loop.at(-1));
  const errors = [];
  validateEdges(model, new Set([0, 1]), errors);
  assert.deepEqual(errors, ['edges[0] is a self-loop on "1"; self-loops are not supported.']);
});

test('handles very large inputs without stack overflow', () => {
  const items = Array.from({ length: 150000 }, () => ({ value: 1 }));
  assert.deepEqual(validate({ type: 'chart', title: 't', items }), ['chart supports at most 10 items.']);
  const nodes = Array.from({ length: 150000 }, (_, index) => ({ id: index, label: 'n', group: `g${index % 7}` }));
  assert.deepEqual(validate({ type: 'architecture', title: 't', nodes }), []);
});

test('edges that go backward or up a column stay outside card interiors', () => {
  const nodes = [{ id: 'a', label: 'A', group: 'One' }, { id: 'b', label: 'B', group: 'One' }, { id: 'c', label: 'C', group: 'Two' }];
  const edges = [{ from: 'c', to: 'a', label: 'back' }, { from: 'b', to: 'a', label: 'up' }, { from: 'a', to: 'c' }];
  const svg = render({ type: 'architecture', title: 'Routes', nodes, edges });
  const [cardA, cardB, cardC] = cardRects(svg);
  const paths = [...svg.matchAll(/<path d="(M[^"]+)" fill="none"/g)].map(match => match[1]);
  assert.equal(paths.length, 3);
  const backward = paths[0].match(/-?[\d.]+/g).map(Number);
  assert.equal(backward[0], cardC.x, 'backward edge leaves the left side of the source');
  assert.equal(backward[backward.length - 2], cardA.x + cardA.w, 'backward edge enters the right side of the target');
  const upward = paths[1].match(/-?[\d.]+/g).map(Number);
  let channelX = null;
  for (let index = 2; index < upward.length; index += 2) {
    if (upward[index] === upward[index - 2] && upward[index + 1] !== upward[index - 1]) channelX = upward[index];
  }
  assert.ok(channelX > cardA.x + cardA.w && channelX > cardB.x + cardB.w, 'upward same-column edge runs beside the column');
  assert.match(paths[1], / Q/, 'same-column channel uses the rounded elbow');
});

test('edge labels carry a halo and fonts have generic fallbacks', () => {
  const svg = render(architecture);
  assert.match(svg, /paint-order="stroke"[^>]*>calls</);
  assert.ok(!svg.includes('font-family="Arial"'));
  assert.match(svg, /font-family="Arial, Helvetica, sans-serif"/);
});

test('roadmap label and detail never share a position', () => {
  const body = bodyOf({ type: 'roadmap', title: 'Plan', items: [{ label: 'A very long roadmap label that goes on and on', detail: 'Later', value: 1 }] });
  const label = findText(body, 'A very long'), detail = findText(body, 'Later');
  assert.ok(detail.y - (label.y + (label.lines.length - 1) * label.lineHeight) >= 16);
});

test('edges and group labels meet WCAG contrast in every theme', () => {
  const nodes = [{ id: 'a', label: 'A', group: 'One' }, { id: 'b', label: 'B', group: 'Two' }, { id: 'c', label: 'C', group: 'Three' }];
  for (const theme of listThemes()) {
    const svg = render({ type: 'architecture', title: 't', nodes, edges: [{ from: 'a', to: 'b' }] }, { theme });
    const panel = svg.match(/<rect x="32" y="28"[^>]*fill="(#[0-9a-f]{6})"/)[1];
    const edge = svg.match(/<path d="M[^"]+" fill="none" stroke="(#[0-9a-f]{6})"/)[1];
    assert.ok(contrast(edge, panel) >= 3, `${theme} edge ${contrast(edge, panel)}`);
    const labelColors = [...svg.matchAll(/letter-spacing="1.4" fill="(#[0-9a-f]{6})"/g)].map(match => match[1]);
    assert.equal(labelColors.length, 3);
    for (const color of labelColors) assert.ok(contrast(color, panel) >= 4.5, `${theme} ${color} ${contrast(color, panel)}`);
  }
});

test('themes are listed and unknown names are rejected, including prototype keys', () => {
  assert.deepEqual(listThemes(), ['paper', 'midnight', 'ocean', 'ember']);
  for (const theme of ['nope', '__proto__', 'constructor', 'toString']) {
    assert.throws(() => render(architecture, { theme }), new Error(`Unknown theme "${theme}". Available: paper, midnight, ocean, ember.`));
    assert.throws(() => document(architecture, { theme }), /Unknown theme/);
  }
});

test('ids are unique per diagram, stable per model, and svg has dimensions', () => {
  const other = { ...architecture, title: 'Another system' };
  const idsOf = svg => [...svg.matchAll(/ id="([^"]+)"/g)].map(match => match[1]);
  const first = render(architecture), second = render(other);
  assert.equal(idsOf(first).length, 3);
  assert.equal(idsOf(first).filter(id => idsOf(second).includes(id)).length, 0);
  assert.deepEqual(idsOf(render(architecture)), idsOf(first));
  assert.notDeepEqual(idsOf(render(architecture, { theme: 'ocean' })), idsOf(first));
  assert.match(first, /<svg [^>]*width="1200" height="\d+" viewBox="0 0 1200 \d+"/);
  assert.match(first, /aria-labelledby="(df-[a-z0-9]+)-title \1-desc"/);
});

test('desc describes nodes and edges and lang is configurable', () => {
  const svg = render({ ...architecture, edges: [{ from: 'a', to: 'b', label: 'HTTPS' }] });
  assert.match(svg, /<desc [^>]*>[^<]*Nodes: App, API\.[^<]*App → API \(HTTPS\)/);
  assert.match(svg, /<svg [^>]*lang="en"/);
  assert.match(document(architecture), /<html lang="en">/);
  assert.match(document(architecture, { lang: 'id' }), /<html lang="id">/);
  assert.match(render(architecture, { lang: 'id' }), /<svg [^>]*lang="id"/);
});

test('document wraps the svg for small screens, themes the page and has a print variant', () => {
  const html = document(architecture, { theme: 'midnight' });
  assert.match(html, /\.frame\{[^}]*overflow-x:auto/);
  assert.match(html, /svg\{[^}]*min-width:760px/);
  assert.match(html, /<div class="frame"><svg/);
  assert.match(html, /body\{[^}]*background:#101716/);
  assert.match(document(architecture, { theme: 'paper' }), /body\{[^}]*background:#f7f4ed/);
  assert.match(html, /@media print\{body\{background:#fff/);
  assert.ok(!html.includes('#111'));
});

test('labels are escaped and output is deterministic', () => {
  const nasty = { type: 'architecture', title: '<script>alert(1)</script>', nodes: [{ id: 'a', label: '<script>x</script>' }, { id: 'b', label: 'B & "C"' }], edges: [{ from: 'a', to: 'b', label: "<img onerror='x'>" }] };
  const svg = render(nasty);
  assert.ok(!svg.includes('<script>') && !svg.includes('<img'));
  assert.ok(svg.includes('&lt;script&gt;x&lt;/script&gt;') && svg.includes('B &amp; &quot;C&quot;'));
  assert.ok(!document(nasty).includes('<script>'));
  assert.equal(render(nasty), render(structuredClone(nasty)));
});

test('huge chart values scale to finite bar widths', () => {
  const svg = render({ type: 'chart', title: 'Big', items: [{ label: 'A', value: 1e308 }, { label: 'B', value: 1e308 }] });
  assert.doesNotMatch(svg, /Infinity|NaN/);
});

test('standalone svg carries xml:lang', () => {
  assert.match(render({ type: 'chart', title: 'T', items: [{ label: 'A', value: 1 }] }, { lang: 'fr' }), /xml:lang="fr"/);
});

const edgePoints = svg => [...svg.matchAll(/<path d="(M[^"]+)"[^>]*marker-end/g)].map(([, d]) => {
  const points = [];
  let x, y;
  for (const segment of d.match(/[MLQHV][^MLQHV]+/g)) {
    const values = segment.slice(1).match(/-?[\d.]+/g).map(Number);
    if (segment[0] === 'H') x = values[0]; else if (segment[0] === 'V') y = values[0]; else [x, y] = values.slice(-2);
    points.push([x, y]);
  }
  return points;
});

const crowded = {
  type: 'architecture', title: 'Crowded',
  nodes: [
    { id: 'a', label: 'Cổ điển: 02,03,04,07,06,05,01', group: 'One' }, { id: 'b', label: 'Second wide card label here', group: 'One' },
    { id: 'c', label: '14 Idempotency + journal', group: 'Two' }, { id: 'd', label: 'AI: 09–13, 15, 16', group: 'Two' },
    { id: 'e', label: '19 Cheat sheet toàn cảnh', group: 'Three' }, { id: 'f', label: 'Mock, flashcards, project', group: 'Four' }
  ],
  edges: [{ from: 'a', to: 'c' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' }, { from: 'd', to: 'e' }, { from: 'c', to: 'e' }, { from: 'a', to: 'f' }, { from: 'f', to: 'b', label: 'back' }]
};

test('wide cards keep a real gutter and the canvas grows instead of crowding', () => {
  const svg = render(crowded);
  const cards = cardRects(svg);
  for (const left of cards) for (const right of cards) {
    if (right.x > left.x) assert.ok(right.x - (left.x + left.w) >= 24, `gutter ${right.x - left.x - left.w}`);
  }
  const width = Number(svg.match(/<svg [^>]*width="(\d+)"/)[1]);
  assert.ok(cards.every(card => card.x + card.w <= width - 40), 'cards stay inside the panel');
});

test('every arrow ends on a straight run long enough to align its head', () => {
  for (const points of edgePoints(render(crowded))) {
    const [[px, py], [ex, ey]] = points.slice(-2);
    assert.ok(px === ex || py === ey, `final segment is axis-aligned: ${points}`);
    assert.ok(Math.hypot(ex - px, ey - py) >= 14, `final segment long enough: ${points}`);
  }
});

test('arrowheads never stack and edges never cross an unrelated card', () => {
  const svg = render(crowded);
  const cards = cardRects(svg);
  const all = edgePoints(svg);
  const heads = all.map(points => points.at(-1).join(','));
  assert.equal(new Set(heads).size, heads.length, 'one arrowhead per end point');
  const inside = (card, [x, y]) => x > card.x + 1 && x < card.x + card.w - 1 && y > card.y + 1 && y < card.y + card.h - 1;
  for (const points of all) {
    const dense = points.slice(1).flatMap((point, index) => Array.from({ length: 21 }, (_, step) => [points[index][0] + (point[0] - points[index][0]) * step / 20, points[index][1] + (point[1] - points[index][1]) * step / 20]));
    for (const card of cards) {
      const touchesEnd = [points[0], points.at(-1)].some(([x, y]) => x >= card.x - 3 && x <= card.x + card.w + 3 && y >= card.y - 3 && y <= card.y + card.h + 3);
      if (!touchesEnd) assert.ok(!dense.some(point => inside(card, point)), `edge ${points} crosses card at ${card.x},${card.y}`);
    }
  }
});

test('cards in one column share a width so vertical arrows sit on every card centre line', () => {
  const svg = render({ type: 'architecture', title: 'Column', nodes: [{ id: 'a', label: '20 API', group: 'G' }, { id: 'b', label: '08 Series nen tang', group: 'G' }, { id: 'c', label: 'Co dien: 02,03,04,07,06,05,01', group: 'G' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }] });
  const cards = cardRects(svg);
  assert.equal(new Set(cards.map(card => card.w)).size, 1);
  for (const points of edgePoints(svg)) assert.equal(points[0][0], cards[0].x + cards[0].w / 2);
});

test('an edge between facing ports with matching slots is drawn straight', () => {
  const model = JSON.parse(readFileSync(new URL('./fixtures/routing-practice.json', import.meta.url), 'utf8'));
  const runnerToJournal = model.edges.findIndex(edge => edge.from === 'ag' && edge.to === 'j');
  const points = edgePoints(render(model))[runnerToJournal];
  assert.equal(points.length, 2, `runner → journal is one straight segment: ${points}`);
});

const seeded = seed => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
function randomGraph(nodeCount, edgeCount, groupCount, seed = 7) {
  const random = seeded(seed);
  const nodes = Array.from({ length: nodeCount }, (_, i) => ({ id: `n${i}`, label: `Service number ${i}`, group: `G${i % groupCount}` }));
  const edges = [];
  while (edges.length < edgeCount) {
    const from = Math.floor(random() * nodeCount), to = Math.floor(random() * nodeCount);
    if (from !== to) edges.push({ from: `n${from}`, to: `n${to}`, label: edges.length % 3 ? undefined : 'calls' });
  }
  return { type: 'architecture', title: 'Random', nodes, edges };
}

test('dense graphs render in bounded time', () => {
  for (const groups of [2, 4]) {
    const started = performance.now();
    render(randomGraph(150, 300, groups));
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 6000, `150 nodes / 300 edges / ${groups} groups took ${elapsed.toFixed(0)}ms`);
  }
});

test('arrowheads into one card side stay at least an arrowhead apart or share one head', () => {
  const nodes = [{ id: 'hub', label: 'Hub', group: 'B' }, ...Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, label: `Source ${i}`, group: 'A' }))];
  const svg = render({ type: 'architecture', title: 'Hub', nodes, edges: nodes.slice(1).map(node => ({ from: node.id, to: 'hub' })) });
  const ys = [...new Set(edgePoints(svg).map(points => points.at(-1)[1]))].sort((p, q) => p - q);
  for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 10, `heads ${ys[i - 1]} and ${ys[i]} overlap`);
});

test('detour lanes never cross group labels', () => {
  const nodes = [['a', 'One'], ['b', 'Two'], ['c', 'Three'], ['a2', 'One'], ['b2', 'Two'], ['c2', 'Three']].map(([id, group]) => ({ id, label: id.toUpperCase(), group }));
  const edges = [{ from: 'c', to: 'a' }, { from: 'c2', to: 'a2' }, { from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'a2', to: 'b2' }, { from: 'b2', to: 'c2' }, { from: 'c', to: 'a2' }];
  const svg = render({ type: 'architecture', title: 'Labels', nodes, edges });
  const labels = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*letter-spacing="1.4"[^>]*>([^<]+)</g)].map(([, x, y, text]) => ({ left: +x, right: +x + text.length * 9, top: +y - 11, bottom: +y + 4 }));
  for (const points of edgePoints(svg)) {
    for (let i = 1; i < points.length; i++) {
      const [[x1, y1], [x2, y2]] = [points[i - 1], points[i]];
      for (const box of labels) {
        const hit = Math.min(x1, x2) < box.right && Math.max(x1, x2) > box.left && Math.min(y1, y2) < box.bottom && Math.max(y1, y2) > box.top;
        assert.ok(!hit, `segment ${points[i - 1]} → ${points[i]} crosses a group label`);
      }
    }
  }
});

test('display text of the wrong type is reported, never drawn or thrown', () => {
  const hostile = { toString: 1 };
  const nodes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  const graph = { type: 'architecture', title: 't', nodes };
  for (const value of [hostile, { text: 'x' }, ['x'], true]) {
    assert.deepEqual(validate({ ...graph, title: value }), ['A title is required.']);
    assert.deepEqual(validate({ ...graph, subtitle: value }), ['model.subtitle must be text.']);
    assert.deepEqual(validate({ ...graph, edges: [{ from: 'a', to: 'b', label: value }] }), ['edges[0].label must be text.']);
    for (const key of ['label', 'name', 'detail', 'date']) assert.deepEqual(validate({ type: 'timeline', title: 't', items: [{ [key]: value }] }), [`items[0].${key} must be text.`]);
    assert.deepEqual(validate({ type: 'gantt', title: 't', tasks: [{ id: 'a', label: 'A', days: 1, after: value }] }), ['tasks[0].after must be the id of another task.']);
  }
  assert.match(validate({ ...graph, type: hostile }).join(' '), /^Unsupported type \(not text\)/);
  assert.deepEqual(validate({ ...graph, subtitle: '', edges: [{ from: 'a', to: 'b', label: null }] }), []);
});

test('graphs too dense to lay out in reasonable time are refused with the limit', () => {
  const nodes = Array.from({ length: 50 }, (_, id) => ({ id, label: `N${id}` }));
  const pairs = nodes.flatMap(({ id: from }) => nodes.filter(({ id }) => id > from).map(({ id: to }) => ({ from, to })));
  for (const [type, limit] of [['architecture', 300], ['lifecycle', 1000], ['hierarchy', 1000]]) {
    const model = count => ({ type, title: 't', nodes, edges: pairs.slice(0, count) });
    assert.deepEqual(validate(model(limit)), [], type);
    assert.deepEqual(validate(model(limit + 1)), [`${type} supports at most ${limit} edges, got ${limit + 1}.`]);
  }
});

test('characters XML forbids are left out of SVG and HTML', () => {
  const model = { ...architecture, title: 'a\u0001b\ud83dc\uffffd \u{1f600}\u00e9' };
  for (const markup of [render(model), document(model)]) {
    assert.ok(markup.includes('abcd \u{1f600}\u00e9</title>'));
    assert.doesNotMatch(markup, /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Surrogate}/u);
  }
});
