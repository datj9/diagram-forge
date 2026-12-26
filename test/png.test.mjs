import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPng, supportedTypes, THEMES } from '../lib/forge.mjs';
import { scenePng } from '../lib/render/png.mjs';
import { rect, text } from '../lib/scene.mjs';
import { exportableFixture, pixelsOf, pngSize, runNode } from './support/export.mjs';

const SIGNATURE = '89504e470d0a1a0a';
const sceneOf = (elements, size = {}) => ({ width: 200, height: 60, lang: 'en', title: 'T', description: 'D', elements, ...size });
const label = attributes => text({ lines: ['Label'], x: 20, y: 40, size: 20, fill: 'ink', ...attributes });

async function inkColumns(elements) {
  const pixels = pixelsOf(await scenePng(sceneOf(elements), THEMES.paper, { scale: 1 }));
  const columns = new Set();
  for (let index = 3; index < pixels.length; index += 4) if (pixels[index] > 60) columns.add(((index - 3) / 4) % 200);
  return { count: columns.size, first: Math.min(...columns), last: Math.max(...columns) };
}

test('png has the signature and the scene size times the scale', async () => {
  const model = exportableFixture('architecture');
  const double = await renderPng(model);
  assert.equal(double.subarray(0, 8).toString('hex'), SIGNATURE);
  assert.deepEqual(pngSize(double), { width: 2400, height: 960 });
  assert.deepEqual(pngSize(await renderPng(model, { scale: 0.5 })), { width: 600, height: 240 });
});

test('every registered type exports as png', async () => {
  for (const type of supportedTypes()) {
    const png = await renderPng(exportableFixture(type), { theme: 'ocean', scale: 0.5 });
    assert.equal(png.subarray(0, 8).toString('hex'), SIGNATURE, type);
  }
});

test('text leaves ink for both bundled families and for an unknown font stack', async () => {
  assert.equal((await inkColumns([])).count, 0);
  const body = await inkColumns([label()]);
  assert.ok(body.count > 30, `${body.count} columns`);
  const title = await inkColumns([label({ font: 'title', weight: 700 })]);
  assert.ok(title.last > body.last + 2, 'Gelasio Bold is wider than Arimo');
  const theme = { ...THEMES.paper, fonts: { title: 'Nope', body: 'Nope' } };
  const unknown = await scenePng(sceneOf([label()]), theme, { scale: 1 });
  assert.deepEqual(unknown, await scenePng(sceneOf([label()]), THEMES.paper, { scale: 1 }));
});

test('different letters give different pixels, so they are glyphs and not boxes', async () => {
  const [first, second] = await Promise.all(['iiii', 'WWWW'].map(content => inkColumns([label({ lines: [content] })])));
  assert.ok(second.last > first.last + 30);
});

test('png fails on text without a glyph instead of drawing boxes', async () => {
  await assert.rejects(renderPng({ type: 'timeline', title: '漢字', items: [{ label: 'a' }] }), /PNG export cannot draw "漢" \(U\+6F22\)/);
});

test('scale must be a finite number in range', async () => {
  const model = exportableFixture('chart');
  for (const scale of [0, -1, NaN, Infinity, 10.5, '2', null]) {
    await assert.rejects(renderPng(model, { scale }), /PNG scale must be a number greater than 0 and at most 10, got /, String(scale));
  }
});

test('pixel count is limited in both directions', async () => {
  await assert.rejects(scenePng(sceneOf([], { width: 20000, height: 20000 }), THEMES.paper, { scale: 1 }), /too large: 20000 x 20000 px at scale 1, the limit is 100 megapixels/);
  await assert.rejects(scenePng(sceneOf([]), THEMES.paper, { scale: 0.001 }), /would be empty: 0 x 0 px/);
});

test('unknown element kinds are errors', async () => {
  for (const kind of ['blob', 'constructor', undefined]) {
    await assert.rejects(scenePng(sceneOf([rect({ x: 0, y: 0, width: 1, height: 1, fill: 'bg' }), { kind }]), THEMES.paper), new RegExp(`Unknown element kind "${kind}"`));
  }
});

test('invalid models and themes are rejected', async () => {
  await assert.rejects(renderPng({ type: 'chart' }), /A title is required/);
  await assert.rejects(renderPng(exportableFixture('chart'), { theme: 'nope' }), /Unknown theme "nope"/);
});

test('importing the library works without the optional packages and png export names what is missing', () => {
  const script = `const forge = await import(${JSON.stringify(new URL('../lib/forge.mjs', import.meta.url).href)});
    const model = { type: 'timeline', title: 'T', items: [{ label: 'a' }] };
    console.log(forge.render(model).slice(0, 4));
    for (const name of ['renderPng', 'renderPdf']) await forge[name](model).catch(error => console.log(error.message));`;
  const result = runNode(['--input-type=module', '-e', script], { blockedPackages: ['@resvg/resvg-js', 'pdfkit'], encoding: 'utf8' });
  assert.equal(result.stderr, '');
  assert.deepEqual(result.stdout.trim().split('\n'), [
    '<svg',
    'PNG export needs the optional package @resvg/resvg-js, which is not installed. Install it with: npm install @resvg/resvg-js',
    'PDF export needs the optional package pdfkit, which is not installed. Install it with: npm install pdfkit'
  ]);
});
