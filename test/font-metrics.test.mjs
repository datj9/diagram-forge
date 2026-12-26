import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeAdvances, encodeAdvances } from '../lib/font-metrics/codec.mjs';
import { fontSpec, textWidth } from '../lib/font-metrics/metrics.mjs';
import { FACES } from '../lib/font-metrics/table.mjs';
import { CHAR_PX, measure, wrapLines } from '../lib/text.mjs';
import { buildTableSource, readFace } from '../scripts/generate-font-metrics.mjs';

const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-6, `${message ?? ''} ${actual} != ${expected}`);
const regular = fontSpec({ size: 10 });
const bold = fontSpec({ size: 10, weight: 700 });

test('the checked-in table is what the generator produces from the TTFs', () => {
  assert.equal(readFileSync(new URL('../lib/font-metrics/table.mjs', import.meta.url), 'utf8'), buildTableSource());
});

test('every advance in the table equals the advance in its TTF', () => {
  for (const [face, { unitsPerEm, advances }] of Object.entries(FACES)) {
    const source = readFace(face);
    assert.equal(unitsPerEm, source.unitsPerEm);
    assert.deepEqual(decodeAdvances(advances), source.advances);
    for (const character of 'AZaz09 ?&éồĐ→') if (source.advances.has(character.codePointAt(0))) assert.ok(source.advances.get(character.codePointAt(0)) > 0, `${face} ${character}`);
  }
});

test('the sans faces cover Vietnamese, Greek, Cyrillic, punctuation and arrows', () => {
  const advances = decodeAdvances(FACES.sans.advances);
  for (const character of 'ĐđơưồệữỹΩλЖяЁ–—“”…•€→←↑↓') assert.ok(advances.has(character.codePointAt(0)), character);
});

test('advances survive an encode and decode round trip with gaps and repeats', () => {
  const advances = new Map([[32, 5], [33, 5], [34, 5], [40, 1139], [41, 0], [9000, 77]]);
  assert.deepEqual(decodeAdvances(encodeAdvances(advances)), advances);
});

test('widths follow the Arial and Georgia advances per face, size and weight', () => {
  near(textWidth('W', regular), (1933 / 2048) * 10);
  near(textWidth('i', regular), (455 / 2048) * 10);
  assert.ok(textWidth('abc', bold) > textWidth('abc', regular));
  near(textWidth('abc', fontSpec({ size: 20 })), 2 * textWidth('abc', regular));
  assert.notEqual(textWidth('Title', fontSpec({ font: 'title', size: 10 })), textWidth('Title', bold));
  near(textWidth('abcd', fontSpec({ size: 10, letterSpacing: 1.5 })), textWidth('abcd', regular) + 6);
  assert.equal(textWidth('', regular), 0);
});

test('CJK is one em, an emoji cluster 1.25 em, combining marks nothing', () => {
  assert.equal(textWidth('漢字かなカナ한글', regular), 80);
  assert.equal(textWidth('（）', regular), 20);
  for (const emoji of ['😀', '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}', '\u{1F1FB}\u{1F1F3}', '1\uFE0F\u20E3', '⚙\uFE0F']) assert.equal(textWidth(emoji, regular), 12.5, emoji);
  near(textWidth('q\u0323\u0302', regular), textWidth('q', regular));
  near(textWidth('Đường điển'.normalize('NFD'), regular), textWidth('Đường điển', regular));
});

test('a character missing from the title face uses the bold sans width, one missing everywhere a fixed width', () => {
  assert.equal(textWidth('\u0E01', regular), 6.5);
  assert.equal(decodeAdvances(FACES.serifBold.advances).has(0x2550), false);
  assert.equal(textWidth('\u2550', fontSpec({ font: 'title', size: 10 })), textWidth('\u2550', bold));
});

test('measure accepts a font spec or a plain number of px per character', () => {
  near(measure('Web App', CHAR_PX.card), textWidth('Web App', fontSpec({ size: 15, weight: 700 })));
  assert.equal(measure('Web App', 10), 70);
  assert.equal(measure(42, 10), 20);
  near(measure(42, CHAR_PX.detail), textWidth('42', CHAR_PX.detail));
});

test('wrapLines never returns a line wider than the room, whatever the script', () => {
  const samples = ['SETTLEMENT RECONCILIATION AND LEDGER MANAGEMENT', 'W'.repeat(90), 'Đối soát thanh toán cuối ngày cho mọi chi nhánh', '漢字'.repeat(40), 'illicit little lilies '.repeat(8), '😀'.repeat(50)];
  for (const metric of Object.values(CHAR_PX)) {
    for (const sample of samples) {
      for (const line of wrapLines(sample, 180, metric).lines) assert.ok(measure(line, metric) <= 180, `${line}: ${measure(line, metric)}`);
    }
  }
});
