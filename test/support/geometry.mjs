import { CHAR_PX, measure } from '../../lib/text.mjs';

const flatten = elements => elements.flatMap(element => (element.kind === 'group' ? flatten(element.children) : [element]));
const boxOf = ({ x, y, width, height }) => ({ left: x, top: y, right: x + width, bottom: y + height });
const overlaps = (first, second, slack = 0) => first.left < second.right - slack && first.right > second.left + slack && first.top < second.bottom - slack && first.bottom > second.top + slack;
const isInside = (inner, outer) => inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom;

export function pathPoints(d) {
  const points = [];
  for (const [command, values] of [...d.matchAll(/([MLQ])([^MLQ]+)/g)].map(match => [match[1], match[2].match(/-?[\d.]+/g).map(Number)])) {
    if (command === 'Q') points[points.length - 1] = values.slice(0, 2);
    else points.push(values);
  }
  return points.filter((point, index) => index === 0 || point[0] !== points[index - 1][0] || point[1] !== points[index - 1][1]);
}

const segmentBoxes = points => points.slice(1).map(([x2, y2], index) => {
  const [x1, y1] = points[index];
  return { left: Math.min(x1, x2), right: Math.max(x1, x2), top: Math.min(y1, y2), bottom: Math.max(y1, y2) };
});

function textBox({ x, y, lines, anchor, lineHeight = 0 }, spec) {
  const width = Math.max(...lines.map(content => measure(content, spec)));
  const left = anchor === 'middle' ? x - width / 2 : x;
  return { left, right: left + width, top: y - 9, bottom: y + 3 + (lines.length - 1) * lineHeight };
}

export function graphGeometry(scene) {
  const elements = flatten(scene.elements);
  const rects = radius => elements.filter(element => element.kind === 'rect' && element.radius === radius).map(boxOf);
  const smallText = elements.filter(element => element.kind === 'text' && element.size === 12);
  return {
    panel: rects('panel')[0],
    cards: rects('card'),
    groups: rects('tile'),
    routes: elements.filter(element => element.kind === 'path').map(({ d }) => pathPoints(d)),
    headings: smallText.filter(element => element.letterSpacing).map(element => textBox(element, CHAR_PX.groupHeading)),
    labels: smallText.filter(element => !element.letterSpacing).map(element => textBox(element, CHAR_PX.edgeLabel))
  };
}

const pairs = boxes => boxes.flatMap((first, index) => boxes.slice(index + 1).map(second => [first, second]));
const touchesCard = (card, [x, y]) => x >= card.left - 1 && x <= card.right + 1 && y >= card.top - 1 && y <= card.bottom + 1;

function routeProblems(points, index, { cards, headings }) {
  const problems = [];
  const segments = segmentBoxes(points);
  if (segments.some(({ left, right, top, bottom }) => left !== right && top !== bottom)) problems.push(`edge ${index} has a diagonal segment: ${points}`);
  const [last] = segments.slice(-1);
  if (last.right - last.left + last.bottom - last.top < 14) problems.push(`edge ${index} ends on a run shorter than 14px: ${points}`);
  const ends = [points[0], points.at(-1)];
  for (const end of ends) if (!cards.some(card => touchesCard(card, end))) problems.push(`edge ${index} end ${end} is not on a card`);
  const passedCards = cards.filter(card => segments.some(segment => overlaps(segment, card, 0.5)));
  if (passedCards.length) problems.push(`edge ${index} runs through a card: ${points}`);
  if (headings.some(heading => segments.some(segment => overlaps(segment, heading)))) problems.push(`edge ${index} crosses a group heading`);
  return problems;
}

function arrowheadProblems(routes) {
  const heads = [...new Map(routes.map(points => [points.at(-1).join(','), points.at(-1)])).values()];
  return pairs(heads).filter(([first, second]) => Math.hypot(first[0] - second[0], first[1] - second[1]) < 10).map(([first, second]) => `arrowheads at ${first} and ${second} overlap`);
}

export function layoutProblems(scene) {
  const geometry = graphGeometry(scene);
  const { panel, cards, groups, routes, headings, labels } = geometry;
  const describe = (name, found) => found.map(entry => `${name}: ${JSON.stringify(entry)}`);
  return [
    ...describe('cards overlap', pairs(cards).filter(([first, second]) => overlaps(first, second))),
    ...describe('groups overlap', pairs(groups).filter(([first, second]) => overlaps(first, second))),
    ...describe('card straddles a group', cards.filter(card => groups.some(group => overlaps(card, group) && !isInside(card, group)))),
    ...describe('outside the panel', [...cards, ...groups, ...headings, ...labels, ...routes.flatMap(segmentBoxes)].filter(box => !isInside(box, panel))),
    ...describe('label on a card', labels.filter(label => cards.some(card => overlaps(label, card)))),
    ...describe('labels overlap', pairs(labels).filter(([first, second]) => overlaps(first, second))),
    ...routes.flatMap((points, index) => routeProblems(points, index, geometry)),
    ...arrowheadProblems(routes)
  ];
}
