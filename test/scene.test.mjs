import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildScene, document, render, supportedTypes, THEMES, validateTheme } from '../lib/forge.mjs';
import { fontSpec } from '../lib/font-metrics/metrics.mjs';
import { measure } from '../lib/text.mjs';
import { typeFor } from '../lib/types/registry.mjs';

const fixture = type => JSON.parse(readFileSync(new URL(`./fixtures/${type}.json`, import.meta.url), 'utf8'));
const flatten = elements => elements.flatMap(element => (element.kind === 'group' ? flatten(element.children) : [element]));
const customTheme = overrides => ({ ...THEMES.paper, ...overrides });

test('every registered type has the full contract', () => {
  for (const id of supportedTypes()) {
    const type = typeFor(id);
    assert.equal(type.id, id);
    for (const method of ['validate', 'layout', 'describe']) assert.equal(typeof type[method], 'function', `${id}.${method}`);
  }
});

test('scenes are JSON-safe data that names theme tokens instead of colours', () => {
  for (const id of supportedTypes()) {
    const scene = buildScene(fixture(id));
    assert.deepEqual(JSON.parse(JSON.stringify(scene)).elements.length, scene.elements.length);
    for (const element of flatten(scene.elements)) {
      for (const paint of [element.fill, element.stroke, element.halo]) {
        if (paint != null && paint !== 'none') assert.ok(Object.hasOwn(THEMES.paper.colors, paint), `${id}: ${paint}`);
      }
    }
  }
});

test('no text is stretched beyond its natural width', () => {
  for (const id of supportedTypes()) {
    for (const { lines, lineLengths = [], font, size, weight, letterSpacing } of flatten(buildScene(fixture(id)).elements).filter(element => element.kind === 'text')) {
      lines.forEach((content, index) => {
        if (lineLengths[index] == null) return;
        const natural = measure(content, fontSpec({ font, size, weight, letterSpacing }));
        assert.ok(lineLengths[index] <= natural * 1.02, `${id}: "${content}" is ${lineLengths[index]} wide, naturally ${natural}`);
      });
    }
  }
});

test('buildScene does not mutate the model', () => {
  for (const id of supportedTypes()) {
    const model = fixture(id);
    buildScene(model);
    assert.deepEqual(model, fixture(id));
  }
});

test('a custom theme changes fonts, radii and strokes', () => {
  const theme = customTheme({
    fonts: { title: 'Verdana, sans-serif', body: 'Courier New, monospace' },
    radii: { ...THEMES.paper.radii, card: 3 },
    strokes: { edge: 5, card: 4 }
  });
  const svg = render(fixture('architecture'), { theme });
  assert.match(svg, /font-family="Verdana, sans-serif"/);
  assert.match(svg, /font-family="Courier New, monospace"/);
  assert.match(svg, /rx="3" [^>]*stroke-width="4"/);
  assert.match(svg, /<path [^>]*stroke-width="5"/);
  assert.doesNotMatch(svg, /Arial|Georgia/);
});

test('validateTheme names each bad or unknown token', () => {
  assert.deepEqual(validateTheme(THEMES.ember), []);
  assert.deepEqual(validateTheme(null), ['Theme must be an object.']);
  assert.deepEqual(validateTheme(customTheme({ colors: { ...THEMES.paper.colors, ink: 'red' } })), ['Theme colors.ink must be a #rrggbb colour.']);
  assert.deepEqual(validateTheme(customTheme({ radii: { ...THEMES.paper.radii, card: -1 } })), ['Theme radii.card must be a finite number >= 0.']);
  assert.deepEqual(validateTheme(customTheme({ strokes: undefined })), ['Theme needs a strokes object.']);
  assert.deepEqual(validateTheme(customTheme({ fonts: { ...THEMES.paper.fonts, mono: 'Courier' } })), ['Unknown theme token fonts.mono.']);
  assert.deepEqual(validateTheme(customTheme({ shadows: {} })), ['Unknown theme section "shadows".']);
});

test('markup in a theme value cannot reach the HTML page', () => {
  const theme = customTheme({ colors: { ...THEMES.paper.colors, bg: 'red}</style><script>' } });
  assert.throws(() => document(fixture('architecture'), { theme }), /Theme colors\.bg must be/);
});

test('built-in themes are frozen', () => {
  assert.throws(() => { THEMES.paper.colors.ink = '#000000'; }, TypeError);
});
