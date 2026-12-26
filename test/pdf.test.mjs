import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScene, renderPdf, supportedTypes, THEMES } from '../lib/forge.mjs';
import { scenePdf } from '../lib/render/pdf.mjs';
import { circle, line, path, rect, text, titled } from '../lib/scene.mjs';
import { exportableFixture } from './support/export.mjs';
import { readPdf } from './support/pdf.mjs';

const KNOWN_ATTRIBUTES = {
  rect: ['x', 'y', 'width', 'height', 'radius', 'fill', 'stroke', 'strokeWidth', 'dash', 'opacity'],
  circle: ['cx', 'cy', 'r', 'fill', 'stroke', 'strokeWidth', 'dash', 'opacity'],
  line: ['x1', 'y1', 'x2', 'y2', 'stroke', 'strokeWidth', 'dash', 'opacity'],
  path: ['d', 'fill', 'stroke', 'strokeWidth', 'dash', 'opacity', 'arrow'],
  text: ['x', 'y', 'lines', 'lineLengths', 'lineHeight', 'anchor', 'font', 'size', 'weight', 'letterSpacing', 'fill', 'halo'],
  group: ['title', 'children']
};
const flatten = elements => elements.flatMap(element => [element, ...(element.kind === 'group' ? flatten(element.children) : [])]);
const sceneOf = (elements, size = {}) => ({ width: 200, height: 100, lang: 'en', title: 'T', description: 'D', elements, ...size });
const draw = async (...elements) => readPdf(await scenePdf(sceneOf(elements), THEMES.paper));
const label = attributes => text({ lines: ['Label'], x: 100, y: 50, size: 20, fill: 'ink', ...attributes });
// The text origin is the last translation before the text object.
const originX = content => Number([...content.matchAll(/^1 0 0 1 ([-\d.]+) [-\d.]+ cm$/gm)].at(-1)[1]);

test('pdf has one page of the diagram size, a title, a language and a tagged figure', async () => {
  const bytes = await renderPdf(exportableFixture('architecture'), { lang: 'vi' });
  assert.equal(bytes.subarray(0, 8).toString('latin1'), '%PDF-1.7');
  assert.equal(bytes.subarray(-6).toString('latin1'), '%%EOF\n');
  const { mediaBox, dictionaries } = readPdf(bytes);
  assert.deepEqual(mediaBox, [0, 0, 1200, 480]);
  const all = dictionaries.join('\n');
  assert.match(all, /\/Lang \(vi\)/);
  assert.match(all, /\(Checkout & payments platform\)/);
  assert.match(all, /\/S \/Figure/);
  assert.match(all, /\/Count 1\n/);
});

test('every registered type exports as pdf with all of its text extractable', async () => {
  for (const type of supportedTypes()) {
    const model = exportableFixture(type);
    const expected = flatten(buildScene(model).elements).filter(element => element.kind === 'text').flatMap(element => element.lines).filter(Boolean);
    const { texts } = readPdf(await renderPdf(model, { theme: 'midnight' }));
    assert.deepEqual(texts, expected, type);
  }
});

test('layouts only use element attributes that the pdf renderer draws', () => {
  for (const type of supportedTypes()) {
    for (const { kind, ...attributes } of flatten(buildScene(exportableFixture(type)).elements)) {
      const unknown = Object.keys(attributes).filter(name => !KNOWN_ATTRIBUTES[kind]?.includes(name));
      assert.deepEqual(unknown, [], `${type}: ${kind}`);
    }
  }
});

test('shapes take fill, stroke, width, dash and radius from the theme', async () => {
  const { content } = await draw(
    rect({ x: 1, y: 2, width: 30, height: 40, fill: 'none', stroke: 'accent', strokeWidth: 'edge', dash: '6 4' }),
    circle({ cx: 50, cy: 50, r: 10, fill: 'accent2' }),
    line({ x1: 0, y1: 5, x2: 9, y2: 5, stroke: 'ink' })
  );
  assert.match(content, /2\.5 w\n0 j\n\[6 4\] 0 d\n\/DeviceRGB CS\n0\.0705\d* 0\.4196\d* 0\.3529\d* SCN\nS\n/);
  assert.match(content, /1 2 30 40 re\n/);
  assert.match(content, /0\.7058\d* 0\.3294\d* 0\.1215\d* scn\nf\n/);
  assert.match(content, /0 5 m\n9 5 l\n1 w\n/);
  const rounded = await draw(rect({ x: 0, y: 0, width: 30, height: 40, radius: 'card', fill: 'panel' }));
  assert.match(rounded.content, /13 0 m\n/);
});

test('opacity is applied to one shape and does not leak into the next', async () => {
  const { content, dictionaries } = await draw(path({ d: 'M0 0 L10 0 L10 10 Z', fill: 'accent', opacity: 0.38 }), rect({ x: 0, y: 0, width: 5, height: 5, fill: 'ink' }));
  assert.match(dictionaries.join('\n'), /\/ca 0\.38/);
  assert.equal([...content.matchAll(/ gs$/gm)].length, 1);
  assert.match(content, /q\n[^]*? gs\n[^]*?f\nQ\n/);
});

test('empty shapes paint nothing', async () => {
  const { content } = await draw(rect({ x: 0, y: 0, width: 0, height: 20, fill: 'ink' }), circle({ cx: 0, cy: 0, r: 0, fill: 'ink' }));
  assert.doesNotMatch(content, /\nf\n/);
});

test('arrow heads turn with the end of a curve', async () => {
  const { content } = await draw(path({ d: 'M0 0 Q 50 0 50 50', stroke: 'muted', strokeWidth: 'edge', arrow: true }));
  assert.match(content, /1 0 0 1 50 50 cm\n0 1 -1 0 0 0 cm\n-11 -5 m\n1 0 l\n-11 5 l\nh\n/);
});

test('text anchors use the drawn width without trailing letter spacing', async () => {
  const [start, middle, end] = await Promise.all(['start', 'middle', 'end'].map(async anchor => originX((await draw(label({ anchor }))).content)));
  assert.equal(start, 100);
  assert.ok(Math.abs((start - middle) * 2 - (start - end)) < 0.01);
  const spaced = originX((await draw(label({ anchor: 'end', letterSpacing: 3 }))).content);
  assert.ok(Math.abs(end - spaced - 4 * 3) < 0.01, `${end} ${spaced}`);
});

test('line lengths scale the text to the exact width', async () => {
  const width = 100 - originX((await draw(label({ anchor: 'end' }))).content);
  const { content } = await draw(label({ lineLengths: [30] }));
  const [, stretch] = content.match(/^([\d.]+) 0 0 1 0 0 cm$/m);
  assert.ok(Math.abs(Number(stretch) - 30 / width) < 0.001);
});

test('lines are spaced by lineHeight and white space is collapsed', async () => {
  const { content, texts } = await draw(label({ lines: ['one', '', ' two\n three '], lineHeight: 15 }));
  assert.deepEqual(texts, ['one', 'two three']);
  assert.match(content, /1 0 0 1 100 50 cm\n/);
  assert.match(content, /1 0 0 1 100 80 cm\n/);
});

test('a halo adds outlines but no second copy of the text', async () => {
  const { content, texts } = await draw(label({ halo: 'panel', lines: ['fig 1'] }));
  assert.deepEqual(texts, ['fig 1']);
  assert.ok(content.indexOf('\nS\n') > 0 && content.indexOf('\nS\n') < content.indexOf('BT'));
});

test('right-to-left words keep their visual order inside left-to-right text', async () => {
  const { texts } = await draw(label({ lines: ['a שלום עולם b'] }));
  assert.deepEqual(texts, ['a ', [...'שלום עולם'].reverse().join(''), ' b']);
});

test('groups draw their children', async () => {
  assert.deepEqual((await draw(titled('Full label', [label()]))).texts, ['Label']);
});

test('pages above the pdf size limit are scaled down', async () => {
  const { mediaBox } = readPdf(await scenePdf(sceneOf([label()], { width: 28800, height: 1000 }), THEMES.paper));
  assert.deepEqual(mediaBox, [0, 0, 14400, 500]);
});

test('unknown element kinds and theme tokens are errors, also inside groups', async () => {
  for (const kind of ['blob', 'constructor', undefined]) {
    await assert.rejects(draw(titled('g', [{ kind }])), new RegExp(`Unknown element kind "${kind}"`));
  }
  await assert.rejects(draw(rect({ x: 0, y: 0, width: 1, height: 1, fill: 'nope' })), /Unknown theme token "nope"/);
});

test('pdf fails on text without a glyph and on an invalid model', async () => {
  await assert.rejects(renderPdf({ type: 'timeline', title: 'ok 😀', items: [{ label: 'a' }] }), /PDF export cannot draw "😀" \(U\+1F600\)/);
  await assert.rejects(renderPdf({ type: 'chart' }), /A title is required/);
});
