import { accentFor, line } from '../scene.mjs';
import { blockText, captionBlock, cardRect, centredBaseline, centredText, CONTENT_LEFT, CONTENT_WIDTH, largest, pageOf, round, sum, TEXT, wrapBlock } from './cards.mjs';
import { connector, edgeLabel, edgeLabelBlock } from './connectors.mjs';

const CARD_TEXT_ROOM = 150;
const CARD_PADDING = 32;
const CARD_MIN_WIDTH = 112;
const PARTICIPANT_GAP = 28;
const LABEL_ROOM = 240;
const LABEL_CLEARANCE = 40;
const LOOP_WIDTH = 38;
const LOOP_HEIGHT = 24;
const MESSAGE_GAP = 26;
const COMFORTABLE_GAP = 300;

function measureParticipants(nodes) {
  return nodes.map((node, index) => {
    const label = wrapBlock(node.label, CARD_TEXT_ROOM, TEXT.card);
    const width = Math.max(CARD_MIN_WIDTH, label.width + CARD_PADDING);
    return { id: node.id, label, width, caption: captionBlock(node.group ?? '', width), color: accentFor(index) };
  });
}

function measureMessages(edges, participants) {
  const order = new Map(participants.map((participant, index) => [participant.id, index]));
  return edges.map(edge => {
    const from = order.get(edge.from), to = order.get(edge.to);
    const label = edgeLabelBlock(edge.label, LABEL_ROOM, 3);
    return { from, to, label, isSelf: from === to, isReply: edge.kind === 'reply', first: Math.min(from, to), span: Math.abs(from - to) };
  });
}

/** Gaps start at the card widths, then widen wherever a label is longer than the lifelines it runs between. */
function participantGaps(participants, messages) {
  const gaps = participants.slice(1).map((participant, index) => (participants[index].width + participant.width) / 2 + PARTICIPANT_GAP);
  const loopRoom = message => LOOP_WIDTH + message.label.width + 28;
  for (const message of messages) {
    if (message.isSelf && message.from < gaps.length) gaps[message.from] = Math.max(gaps[message.from], loopRoom(message));
  }
  for (const { first, span, label } of messages.filter(message => !message.isSelf).sort((left, right) => left.span - right.span)) {
    const missing = label.width + LABEL_CLEARANCE - sum(gaps.slice(first, first + span));
    if (missing > 0) for (let index = first; index < first + span; index++) gaps[index] += missing / span;
  }
  const trailing = largest(messages.filter(message => message.isSelf && message.from === participants.length - 1).map(loopRoom), participants.at(-1).width / 2);
  return { gaps, leading: participants[0].width / 2, trailing };
}

function placeLifelines({ gaps, leading, trailing }) {
  const spare = Math.max(0, CONTENT_WIDTH - leading - trailing - sum(gaps)) / gaps.length;
  const spread = gaps.map(gap => Math.max(gap, Math.min(gap + spare, COMFORTABLE_GAP)));
  const start = CONTENT_LEFT + leading + Math.max(0, (CONTENT_WIDTH - leading - trailing - sum(spread)) / 2);
  const centers = spread.reduce((placed, gap) => [...placed, placed.at(-1) + gap], [start]);
  return { centers, right: centers.at(-1) + trailing };
}

function messageRow(message, centers, top) {
  const { label, isSelf, isReply } = message;
  const fromX = centers[message.from], toX = centers[message.to];
  const dash = isReply ? '7 5' : undefined;
  if (isSelf) {
    const height = Math.max(LOOP_HEIGHT, label.height);
    const loopTop = top + (height - LOOP_HEIGHT) / 2 + 4, loopBottom = loopTop + LOOP_HEIGHT;
    const points = [[fromX, loopTop], [fromX + LOOP_WIDTH, loopTop], [fromX + LOOP_WIDTH, loopBottom], [fromX + 1, loopBottom]];
    return { bottom: top + height + 4, arrow: connector({ points, dash }), label: blockText(label, { x: fromX + LOOP_WIDTH + 10, y: centredBaseline(label, (loopTop + loopBottom) / 2) }) };
  }
  const lineY = top + label.height + 8;
  const direction = Math.sign(toX - fromX);
  return {
    bottom: lineY,
    arrow: connector({ points: [[fromX, lineY], [toX - direction, lineY]], dash }),
    label: edgeLabel(label, (fromX + toX) / 2, lineY - 7 - label.height / 2)
  };
}

function stackMessages(messages, centers, top) {
  return messages.reduce(({ arrows, labels, bottom }, message) => {
    const row = messageRow(message, centers, bottom + MESSAGE_GAP - 8);
    return { arrows: [...arrows, row.arrow], labels: [...labels, ...row.label], bottom: row.bottom };
  }, { arrows: [], labels: [], bottom: top });
}

export function layoutSequence(model, { offset }) {
  const participants = measureParticipants(model.nodes);
  const messages = measureMessages(model.edges ?? [], participants);
  const { centers, right } = placeLifelines(participantGaps(participants, messages));
  const cardTop = 190 + offset;
  const cardHeight = largest(participants.map(({ label }) => label.height), 18) + 30;
  const { arrows, labels, bottom } = stackMessages(messages, centers, cardTop + cardHeight + 8);
  const lifelineEnd = Math.max(bottom + 28, cardTop + cardHeight + 60);
  const lifelines = centers.map(x => line({ x1: round(x), y1: cardTop + cardHeight, x2: round(x), y2: round(lifelineEnd), stroke: 'muted', strokeWidth: 1.2, dash: '5 6' }));
  const cards = participants.flatMap(({ label, caption, width, color }, index) => [
    ...blockText(caption, { x: centers[index], y: cardTop - 9, anchor: 'middle', fill: color }),
    cardRect({ x: centers[index] - width / 2, y: cardTop, width, height: cardHeight, color }),
    ...centredText(label, centers[index], cardTop + cardHeight / 2)
  ]);
  return pageOf({ elements: [...lifelines, ...cards, ...labels, ...arrows], right, bottom: lifelineEnd });
}
