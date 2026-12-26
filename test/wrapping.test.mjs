import test from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../lib/forge.mjs';
import { CHAR_PX, measure } from '../lib/text.mjs';
import { cardRects } from './support/svg.mjs';

const LONG_LABEL = 'Payment authorisation and fraud scoring orchestrator';
const graphModel = (nodes, edges = []) => ({ type: 'architecture', title: 'Wrapping', nodes, edges });
const decode = text => text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');

function textBlocks(svg) {
  return [...svg.matchAll(/<text ([^>]*)>(.*?)<\/text>/gs)].map(([, attributes, inner]) => {
    const attribute = name => attributes.match(new RegExp(`(?:^| )${name}="([^"]*)"`))?.[1];
    const spans = [...inner.matchAll(/<tspan x="([\d.]+)"(?: dy="([\d.]+)")?([^>]*)>([^<]*)<\/tspan>/g)];
    const baseY = Number(attribute('y'));
    if (!spans.length) return { size: Number(attribute('font-size')), lines: [{ x: Number(attribute('x')), y: baseY, content: decode(inner), attributes }] };
    let currentY = baseY;
    return { size: Number(attribute('font-size')), lines: spans.map(([, spanX, dy, spanAttributes, content]) => {
      currentY += Number(dy ?? 0);
      return { x: Number(spanX), y: currentY, content: decode(content), attributes: spanAttributes };
    }) };
  });
}
const allLines = svg => textBlocks(svg).flatMap(block => block.lines.map(line => ({ ...line, size: block.size })));
const rightEdge = (line, metric) => line.x + measure(line.content, metric);
const textLengthOf = line => Number(line.attributes.match(/textLength="([\d.]+)"/)?.[1]);
const findBlock = (svg, text) => textBlocks(svg).find(block => block.lines.some(line => line.content.includes(text)));

test('a 52-char card label wraps into two lines inside a taller card', () => {
  const svg = render(graphModel([{ id: 'a', label: LONG_LABEL, group: 'One' }, { id: 'b', label: 'Next', group: 'One' }, { id: 'c', label: 'Other', group: 'Two' }], [{ from: 'a', to: 'b' }]));
  const [first, second] = cardRects(svg);
  assert.equal(first.h, 76);
  assert.equal(first.w, Math.ceil(51 + measure('Payment authorisation and', CHAR_PX.card)));
  const block = findBlock(svg, 'Payment authorisation');
  assert.deepEqual(block.lines.map(line => line.content), ['Payment authorisation and', 'fraud scoring orchestrator']);
  assert.deepEqual(block.lines.map(line => line.attributes.match(/textLength="([\d.]+)"/)[1]), block.lines.map(line => measure(line.content, CHAR_PX.card).toFixed(1)));
  assert.equal(block.lines[1].y - block.lines[0].y, 18);
  assert.ok(second.y >= first.y + first.h + 46, `next card at ${second.y}, first ends ${first.y + first.h}`);
});

test('a one-line card keeps the original 58px height and baseline', () => {
  const svg = render(graphModel([{ id: 'a', label: 'App', group: 'One' }, { id: 'b', label: 'API', group: 'Two' }]));
  const [card] = cardRects(svg);
  assert.equal(card.h, 58);
  assert.equal(findBlock(svg, 'App').lines[0].y, card.y + 34);
});

test('card text wraps by real width: narrow letters stay on one line, the same count of capitals does not', () => {
  const linesFor = label => findBlock(render(graphModel([{ id: 'a', label, group: 'One' }, { id: 'b', label: 'B', group: 'Two' }])), label.slice(0, 4)).lines;
  assert.equal(linesFor('i'.repeat(40)).length, 1);
  assert.equal(linesFor('W'.repeat(15)).length, 1);
  assert.equal(linesFor('W'.repeat(16)).length, 2);
});

test('an all-caps card label stays inside its card at its natural width', () => {
  const svg = render(graphModel([{ id: 'a', label: 'SETTLEMENT AND LEDGER MANAGEMENT', group: 'One' }, { id: 'b', label: 'B', group: 'Two' }]));
  const [card] = cardRects(svg);
  for (const line of findBlock(svg, 'SETTLEMENT').lines) {
    assert.equal(textLengthOf(line), Number(measure(line.content, CHAR_PX.card).toFixed(1)));
    assert.ok(line.x + textLengthOf(line) <= card.x + card.w - 14, line.content);
  }
});

test('four groups of long labels keep card width capped and every gutter at least 64px', () => {
  const nodes = ['One', 'Two', 'Three', 'Four'].map(group => ({ id: group, label: 'Thirty characters of label text', group }));
  const cards = cardRects(render(graphModel(nodes)));
  assert.equal(cards.length, 4);
  for (const card of cards) assert.ok(card.w <= 268, `card width ${card.w}`);
  const gutters = cards.slice(1).filter((card, index) => card.y === cards[index].y).map((card, index) => card.x - (cards[index].x + cards[index].w));
  assert.ok(gutters.length >= 2);
  for (const gutter of gutters) assert.ok(gutter >= 64, `gutter ${gutter}`);
});

test('a label longer than three lines is truncated with an ellipsis and a full-text title', () => {
  const label = 'Settlement reconciliation, ledger posting, regulatory reporting and archival of every completed payment batch overnight';
  const svg = render(graphModel([{ id: 'a', label, group: 'One' }, { id: 'b', label: 'B', group: 'Two' }]));
  const block = findBlock(svg, 'Settlement');
  assert.equal(block.lines.length, 3);
  assert.ok(block.lines[2].content.endsWith('…'));
  assert.ok(svg.includes(`<g><title>${label}</title>`));
  assert.equal(cardRects(svg)[0].h, 94);
});

test('the full-text title of a truncated card is escaped', () => {
  const label = `R&D <b>"quoted"</b> it's ${'padding words '.repeat(12)}`.trim();
  const svg = render(graphModel([{ id: 'a', label, group: 'One' }, { id: 'b', label: 'B', group: 'Two' }]));
  const title = svg.match(/<g><title>([^]*?)<\/title>/)[1];
  assert.doesNotMatch(title, /[<>"']/);
  assert.ok(title.startsWith('R&amp;D &lt;b&gt;&quot;quoted&quot;&lt;/b&gt; it&#39;s padding words'));
});

test('cards carry no <title> unless their label was truncated', () => {
  const svg = render(graphModel([{ id: 'a', label: LONG_LABEL, group: 'One' }, { id: 'b', label: 'B', group: 'Two' }]));
  assert.equal(svg.match(/<title/g).length, 1);
});

test('a CJK label is measured at one em per character', () => {
  const [card] = cardRects(render(graphModel([{ id: 'a', label: '漢字ラベル漢字ラベル', group: 'One' }, { id: 'b', label: 'B', group: 'Two' }])));
  assert.equal(card.w, 51 + 10 * 15);
});

test('a family-emoji card label is measured as one wide cluster, not stretched', () => {
  const svg = render(graphModel([{ id: 'a', label: '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466} Team', group: 'One' }, { id: 'b', label: 'B', group: 'Two' }]));
  assert.equal(textLengthOf(findBlock(svg, 'Team').lines[0]), 62.1);
});

test('a long title wraps to two lines, pushes content down and stays inside the panel', () => {
  const title = 'Quarterly platform reliability and delivery review across every regional business unit';
  const nodes = [{ id: 'a', label: 'A', group: 'One' }, { id: 'b', label: 'B', group: 'Two' }];
  const shortSvg = render({ type: 'architecture', title: 'Short', nodes });
  const longSvg = render({ type: 'architecture', title, nodes });
  const titleBlock = textBlocks(longSvg).find(block => block.size === 34);
  assert.equal(titleBlock.lines.length, 2);
  for (const line of titleBlock.lines) assert.ok(rightEdge(line, CHAR_PX.title) <= 1168, line.content);
  assert.equal(titleBlock.lines[1].y - titleBlock.lines[0].y, 40);
  assert.equal(cardRects(longSvg)[0].y - cardRects(shortSvg)[0].y, 40);
});

test('a title beyond two lines ends with an ellipsis', () => {
  const block = textBlocks(render({ type: 'chart', title: 'word '.repeat(60).trim(), items: [{ label: 'A', value: 1 }] })).find(entry => entry.size === 34);
  assert.equal(block.lines.length, 2);
  assert.ok(block.lines[1].content.endsWith('…'));
});

test('an all-caps title is pinned so a wide font stays inside the panel', () => {
  const svg = render({ type: 'chart', title: 'W'.repeat(120), items: [{ label: 'A', value: 1 }] });
  const block = textBlocks(svg).find(entry => entry.size === 34);
  assert.equal(block.lines.length, 2);
  for (const line of block.lines) {
    const width = Number.isFinite(textLengthOf(line)) ? textLengthOf(line) : measure(line.content, CHAR_PX.title);
    assert.ok(line.x + width <= 1136, `${line.content} ends at ${line.x + width}`);
  }
  assert.ok(block.lines.every(line => Number.isFinite(textLengthOf(line))));
});

test('a long subtitle wraps to two lines and shifts the content', () => {
  const subtitle = 'sentence '.repeat(20).trim();
  const nodes = [{ id: 'a', label: 'A', group: 'One' }, { id: 'b', label: 'B', group: 'Two' }];
  const wrapped = render({ type: 'architecture', title: 'T', subtitle, nodes });
  assert.equal(textBlocks(wrapped).find(block => block.size === 15).lines.length, 2);
  assert.equal(cardRects(wrapped)[0].y - cardRects(render({ type: 'architecture', title: 'T', nodes }))[0].y, 20);
});

const chartSvg = items => render({ type: 'chart', title: 'Chart', items });
const barTop = (svg, index) => Number(svg.match(/<rect x="300" y="([\d.]+)"/g)[index].match(/y="([\d.]+)"/)[1]);

test('chart detail that fits beside the bar stays beside it at its measured length', () => {
  const svg = chartSvg([{ label: 'A', value: 10, detail: 'y'.repeat(20) }, { label: 'B', value: 5 }]);
  const run = findBlock(svg, 'yyyy').lines[0];
  assert.equal(run.x, 315 + 700);
  assert.equal(textLengthOf(run), 130);
  assert.equal(chartSvg([{ label: 'A', value: 10, detail: 'y'.repeat(18) }, { label: 'B', value: 5 }]).includes('textLength'), false);
});

test('chart detail moves below the bar once it no longer fits (20 vs 21 chars at full width)', () => {
  const svg = chartSvg([{ label: 'A', value: 10, detail: 'y'.repeat(21) }, { label: 'B', value: 5 }]);
  const run = findBlock(svg, 'yyyy').lines[0];
  assert.equal(run.x, 300);
  assert.equal(run.y, barTop(svg, 0) + 46);
  assert.ok(Number.isNaN(textLengthOf(run)));
});

test('an 80-char chart detail wraps below the bar, ends inside the canvas and pushes the next row down', () => {
  const svg = chartSvg([{ label: 'A', value: 10, detail: 'x'.repeat(80) }, { label: 'B', value: 5 }]);
  const run = findBlock(svg, 'xxxx').lines[0];
  assert.ok(rightEdge(run, CHAR_PX.detail) <= 1150);
  assert.equal(barTop(svg, 1) - barTop(svg, 0), 47 + 17);
});

test('a long chart label wraps within 186px and grows the row pitch', () => {
  const svg = chartSvg([{ label: 'Billing, invoicing and collections platform', value: 10 }, { label: 'B', value: 5 }]);
  const block = findBlock(svg, 'Billing');
  assert.equal(block.lines.length, 2);
  for (const line of block.lines) assert.ok(rightEdge(line, CHAR_PX.chartLabel) <= 288, line.content);
  assert.equal(barTop(svg, 1) - barTop(svg, 0), 29 + 2 * 18);
});

test('chart label room is 186px: a 184px label stays on one line, a 189px one wraps', () => {
  const [fits, wraps] = ['abcdefghijkl mnopqrstuviiiii', 'abcdefghijkl mnopqrstuviiiiiio'].map(label => ({ label, width: measure(label, CHAR_PX.chartLabel) }));
  assert.ok(fits.width <= 186 && wraps.width > 186 && wraps.width < 200, `${fits.width} ${wraps.width}`);
  const lineCount = ({ label }) => findBlock(chartSvg([{ label, value: 10 }, { label: 'B', value: 5 }]), 'abcdefghijkl').lines.length;
  assert.equal(lineCount(fits), 1);
  assert.equal(lineCount(wraps), 2);
});

const insideCard = (card, line, pxPerChar) => {
  const width = Number.isFinite(textLengthOf(line)) ? textLengthOf(line) : measure(line.content, pxPerChar);
  return line.x >= card.x && line.x + width <= card.x + card.w && line.y > card.y && line.y < card.y + card.h;
};

test('roadmap labels and details wrap inside their card and the row grows with them', () => {
  const long = { label: 'Platform reliability, observability and incident response programme for every regional business unit and partner', detail: 'stabilise and measure '.repeat(10).trim() };
  const svg = render({ type: 'roadmap', title: 'Plan', items: [long, { label: 'Next', detail: 'Later' }] });
  const [first, second] = cardRects(svg);
  const labelBlock = findBlock(svg, 'Platform reliability'), detailBlock = findBlock(svg, 'stabilise');
  assert.ok(labelBlock.lines.length >= 2 && detailBlock.lines.length >= 2);
  for (const line of labelBlock.lines) assert.ok(insideCard(first, line, CHAR_PX.item), line.content);
  for (const line of detailBlock.lines) assert.ok(insideCard(first, line, CHAR_PX.detail), line.content);
  assert.ok(detailBlock.lines[0].y > labelBlock.lines.at(-1).y);
  assert.equal(first.h, second.h);
  const [shortCard] = cardRects(render({ type: 'roadmap', title: 'Plan', items: [{ label: 'One', detail: 'Now' }, { label: 'Next', detail: 'Later' }] }));
  assert.ok(first.h > shortCard.h);
});

test('matrix text stays inside its card and long labels are limited to two lines', () => {
  const longLabel = 'R&D programme: exploratory work on research, prototypes and the long-term platform bets we may adopt later';
  const svg = render({ type: 'matrix', title: 'Matrix', items: [{ label: longLabel, detail: 'Explore '.repeat(30).trim() }, { label: 'Two', detail: 'Short' }] });
  const [first] = [...svg.matchAll(/<rect x="(\d+)" y="([\d.]+)" width="430" height="([\d.]+)" rx="16"/g)];
  const cardX = Number(first[1]);
  const labelBlock = findBlock(svg, 'R&D');
  assert.equal(labelBlock.lines.length, 2);
  assert.ok(labelBlock.lines[1].content.endsWith('…'));
  for (const line of allLines(svg).filter(entry => entry.x === cardX + 25)) assert.ok(rightEdge(line, line.size === 16 ? CHAR_PX.item : CHAR_PX.detail) <= cardX + 405, line.content);
  assert.equal(Number(first[3]), 35 + 2 * 20 + 3 * 17 + 20);
  assert.ok(svg.includes('<g><title>R&amp;D programme:'));
});

test('a short label is pinned to its real width', () => {
  const svg = render(graphModel([{ id: 'a', label: 'Web App', group: 'One' }, { id: 'b', label: 'API', group: 'Two' }]));
  assert.match(svg, /<text x="[\d.]+" y="[\d.]+" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="700" fill="#17211d" textLength="65.0" lengthAdjust="spacingAndGlyphs">Web App<\/text>/);
});


const ROOM_AT_FULL_WIDTH = 1150 - 315 - 700;

test('short chart and comparison details carry no textLength', () => {
  const items = [{ label: 'API', value: 40, detail: 'Up 12% QoQ' }, { label: 'Web', value: 30, detail: '1,284 req/s' }, { label: 'Queue', value: 20, detail: 'p99 under 200 ms' }, { label: 'None', value: 10 }];
  assert.doesNotMatch(chartSvg(items), /textLength/);
  assert.doesNotMatch(render({ type: 'comparison', title: 'Compare', items }), /textLength/);
});

test('a chart detail gets textLength only once its width times 1.15 exceeds the room (18 vs 19 chars at full width)', () => {
  const lineFor = length => findBlock(chartSvg([{ label: 'A', value: 10, detail: 'y'.repeat(length) }, { label: 'B', value: 5 }]), 'yyyy').lines[0];
  assert.ok(18 * 6.5 * 1.15 < ROOM_AT_FULL_WIDTH && 19 * 6.5 * 1.15 > ROOM_AT_FULL_WIDTH);
  assert.ok(Number.isNaN(textLengthOf(lineFor(18))));
  assert.equal(textLengthOf(lineFor(19)), 19 * 6.5);
});

test('an all-caps chart detail cannot pass x=1150', () => {
  const detail = 'SETTLEMENT RECONCILIATION '.repeat(9).trim();
  const svg = chartSvg([{ label: 'A', value: 10 }, { label: 'B', value: 9, detail }]);
  const lines = findBlock(svg, 'SETTLEMENT').lines;
  assert.ok(lines.length >= 2);
  for (const line of lines) {
    const renderedWidth = Number.isNaN(textLengthOf(line)) ? measure(line.content, CHAR_PX.detail) : textLengthOf(line);
    assert.ok(line.x + renderedWidth <= 1150, `${line.content} ends at ${line.x + renderedWidth}`);
  }
  assert.ok(Number.isFinite(textLengthOf(lines[0])));
});

test('a chart detail beside a short bar stays unclamped when it fits', () => {
  const svg = chartSvg([{ label: 'A', value: 10 }, { label: 'B', value: 5, detail: 'ABC' }]);
  const [line] = findBlock(svg, 'ABC').lines;
  assert.equal(line.x, 315 + 350);
  assert.ok(Number.isNaN(textLengthOf(line)));
});

test('a truncated chart detail keeps the full text in an escaped title', () => {
  const detail = `R&D <b>"quoted"</b> ${'word '.repeat(80)}`.trim();
  const svg = chartSvg([{ label: 'A', value: 10, detail }]);
  assert.ok(findBlock(svg, 'R&D').lines.at(-1).content.endsWith('…'));
  const title = svg.match(/<g><title>([^]*?)<\/title>/)[1];
  assert.doesNotMatch(title, /[<>"']/);
  assert.ok(title.startsWith('R&amp;D &lt;b&gt;&quot;quoted&quot;&lt;/b&gt;'));
});

test('an all-caps chart label and roadmap row are pinned inside their columns', () => {
  const chart = chartSvg([{ label: 'W'.repeat(40), value: 10 }, { label: 'B', value: 5 }]);
  for (const line of findBlock(chart, 'WW').lines) {
    const width = Number.isFinite(textLengthOf(line)) ? textLengthOf(line) : measure(line.content, CHAR_PX.chartLabel);
    assert.ok(line.x + width <= 288, `chart label ends at ${line.x + width}`);
  }
  const label = 'W'.repeat(301);
  const roadmap = render({ type: 'roadmap', title: 'Plan', items: [{ label, detail: 'Later' }, { label: 'Next', detail: 'Soon' }] });
  const [card] = cardRects(roadmap);
  for (const line of findBlock(roadmap, 'WW').lines) assert.ok(insideCard(card, line, CHAR_PX.item), line.content);
  assert.ok(roadmap.includes(`<g><title>${label}</title>`));
});

test('a whitespace-only subtitle does not shift the content', () => {
  const nodes = [{ id: 'a', label: 'A', group: 'One' }, { id: 'b', label: 'B', group: 'Two' }];
  const blank = render({ type: 'architecture', title: 'T', subtitle: ' '.repeat(300), nodes });
  assert.equal(cardRects(blank)[0].y, cardRects(render({ type: 'architecture', title: 'T', subtitle: 'short', nodes }))[0].y);
});

test('a whitespace-only roadmap detail takes no space', () => {
  const heightWith = detail => cardRects(render({ type: 'roadmap', title: 'Plan', items: [{ label: 'One', detail }, { label: 'Two' }] }))[0].h;
  assert.equal(heightWith(' '.repeat(300)), heightWith(undefined));
});
