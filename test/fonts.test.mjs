import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import opentype from 'opentype.js';
import { bundledFamily, fontFileFor, fontFiles, loadOptional, printable, readCoverage, withBundledFonts } from '../lib/render/fonts.mjs';
import { text, titled } from '../lib/scene.mjs';
import { THEMES } from '../lib/forge.mjs';

const sceneOf = elements => ({ width: 100, height: 100, lang: 'en', title: 'T', description: 'D', elements });
const resolveText = (lines, attributes) => withBundledFonts(sceneOf([text({ lines, ...attributes })]), THEMES.paper, 'PNG').scene.elements[0];

test('coverage matches the character map opentype.js reads', () => {
  for (const file of fontFiles()) {
    const bytes = readFileSync(file);
    const font = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    const expected = Object.entries(font.tables.cmap.glyphIndexMap).filter(([, glyph]) => glyph).map(([code]) => Number(code));
    const actual = readCoverage(file);
    assert.ok(actual.size > 900);
    assert.deepEqual([...actual].sort((left, right) => left - right), expected.sort((left, right) => left - right));
  }
});

test('font stacks map to the metric-compatible bundled family', () => {
  assert.equal(bundledFamily(THEMES.paper.fonts.title), 'Gelasio');
  assert.equal(bundledFamily(THEMES.paper.fonts.body), 'Arimo');
  assert.equal(bundledFamily("'Times New Roman', serif"), 'Gelasio');
  assert.equal(bundledFamily('Verdana, serif'), 'Arimo');
});

test('weights from 600 use the bold file', () => {
  assert.equal(basename(fontFileFor('Arimo')), 'Arimo_400Regular.ttf');
  assert.equal(basename(fontFileFor('Arimo', 500)), 'Arimo_400Regular.ttf');
  assert.equal(basename(fontFileFor('Arimo', 600)), 'Arimo_700Bold.ttf');
  assert.equal(basename(fontFileFor('Arimo', 'bold')), 'Arimo_700Bold.ttf');
});

test('printable collapses white space and drops characters without a glyph', () => {
  assert.equal(printable('  a \n b\u200b\u0007c\ufe0f '), 'a bc');
  assert.equal(printable('e\u0301'), '\u00e9');
});

test('text the preferred family cannot draw moves whole to the other family', () => {
  assert.equal(resolveText(['Title'], { font: 'title', weight: 700 }).font, 'Gelasio');
  assert.equal(resolveText(['Title', 'Заголовок'], { font: 'title', weight: 700 }).font, 'Arimo');
});

test('undrawable characters are named once each, including inside groups', () => {
  const scene = sceneOf([text({ lines: ['漢漢 ok'] }), titled('full', [text({ lines: ['😀'] })])]);
  assert.throws(() => withBundledFonts(scene, THEMES.paper, 'PDF'), /^Error: PDF export cannot draw "漢" \(U\+6F22\), "😀" \(U\+1F600\): /);
  assert.throws(() => resolveText(['一二三四五六七八九十']), /"八" \(U\+516B\) and 2 more: /);
});

test('the scene passed in is not changed', () => {
  const scene = sceneOf([titled(' full ', [text({ lines: [' a '] })])]);
  const before = structuredClone(scene);
  withBundledFonts(scene, THEMES.paper, 'PNG');
  assert.deepEqual(scene, before);
});

test('a package that is installed but broken reports why', async () => {
  const load = async () => { throw new Error('no native binding'); };
  await assert.rejects(loadOptional('pkg', 'PNG', load), /PNG export needs the optional package pkg, which failed to load \(no native binding\)\. Install it with: npm install pkg/);
});
