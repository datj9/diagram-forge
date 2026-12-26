import { readLink, readNode, readShape, skipQuotedText, unquote } from './mermaid-flowchart-tokens.mjs';
import { closesEntity, createScanner } from './mermaid-scanner.mjs';
import { decodeLabel, excerpt } from './mermaid-text.mjs';

const MAX_EDGES = 5_000;
const SEPARATORS = /[\s;]+/y;
const TRAILING_COMMENT = /%%[^\n]*/y;
// The lookahead keeps "style --> B" a link from a node called style.
const STYLING = /(?:style|classDef|class|click|linkStyle|direction)[ \t]+(?=[^\s\-=<~;])/y;
const ACCESSIBILITY = /acc(?:Title|Descr)[ \t]*:[^\n]*|accDescr[ \t]*\{[^}]*\}/y;
const SUBGRAPH = /subgraph(?=[\s;]|$)/y;
const SUBGRAPH_ID = /[^\s[\]";]+(?=[ \t]*\[)/y;
const END = /end(?=[ \t]*(?:[\n;]|%%|$))/y;
const AMPERSAND = /&/y;

const LINK_NOTES = [
  [link => !link.startHead && !link.endHead, 'links without an arrowhead are drawn as arrows.'],
  [link => link.stroke !== 'solid', 'dotted and thick links are drawn as plain arrows.'],
  [link => /[xo]/.test(link.startHead + link.endHead), 'circle and cross link ends are drawn as arrows.']
];

function skipStyling(scanner) {
  const { source } = scanner;
  let index = scanner.position;
  while (index < source.length && source[index] !== '\n' && source[index] !== ';') {
    const quoteEnd = source[index] === '"' ? source.indexOf('"', index + 1) : -1;
    index = quoteEnd < 0 ? index + 1 : quoteEnd + 1;
  }
  scanner.moveTo(index);
}

function readRestOfStatement(scanner) {
  const { source, position } = scanner;
  let index = skipQuotedText(source, position);
  while (index < source.length && source[index] !== '\n' && !source.startsWith('%%', index) && !(source[index] === ';' && !closesEntity(source, index))) index++;
  scanner.moveTo(index);
  return source.slice(position, index);
}

function mentionNode(state, node, line) {
  const known = state.nodes.get(node.id);
  const label = node.text === undefined ? undefined : decodeLabel(node.text, { line, warnings: state.warnings });
  if (!known) state.nodes.set(node.id, { id: node.id, shape: node.shape, label, owner: undefined });
  else if (node.shape) Object.assign(known, { shape: node.shape, label });
  state.open.at(-1)?.mentions.add(node.id);
}

function readNodeGroup(scanner, state) {
  const ids = [];
  for (;;) {
    scanner.skipSpaces();
    const { line, position, source } = scanner;
    const node = readNode(scanner);
    if (!node) scanner.fail(`expected a node but found ${excerpt(source.slice(position, position + 200))}.`);
    mentionNode(state, node, line);
    ids.push(node.id);
    const afterNode = scanner.position;
    scanner.skipSpaces();
    if (!scanner.match(AMPERSAND)) {
      scanner.moveTo(afterNode);
      return ids;
    }
  }
}

function addEdges(state, scanner, { sources, targets, link, line }) {
  if (link.stroke === 'invisible') return;
  if (state.edges.length + sources.length * targets.length > MAX_EDGES) scanner.fail(`the flowchart has more than ${MAX_EDGES} links.`);
  for (const [applies, note] of LINK_NOTES) if (applies(link)) state.warnings.tally(line, note);
  const label = decodeLabel(link.text, { line, warnings: state.warnings });
  const pointsBack = link.startHead === '<';
  for (const source of sources) {
    for (const target of targets) {
      const forward = { from: source, to: target, line };
      const backward = { from: target, to: source, line };
      if (pointsBack && !link.endHead) state.edges.push({ ...backward, label });
      else state.edges.push({ ...forward, label }, ...(pointsBack ? [backward] : []));
    }
  }
}

function readChain(scanner, state) {
  let sources = readNodeGroup(scanner, state);
  for (;;) {
    scanner.skipSpaces();
    const { line } = scanner;
    const link = readLink(scanner);
    if (!link) return;
    const targets = readNodeGroup(scanner, state);
    addEdges(state, scanner, { sources, targets, link, line });
    sources = targets;
  }
}

function openSubgraph(scanner, state) {
  const { line } = scanner;
  scanner.skipSpaces();
  const id = scanner.match(SUBGRAPH_ID)?.[0];
  if (id) scanner.skipSpaces();
  const text = id ? readShape(scanner).text : unquote(readRestOfStatement(scanner));
  const title = decodeLabel(text, { line, warnings: state.warnings });
  const parent = state.open.at(-1);
  const subgraph = { id: id ?? title, title, line, parent, mentions: new Set(), firstNode: undefined };
  state.subgraphs.push(subgraph);
  state.open.push(subgraph);
  if (parent) state.warnings.add(line, `subgraph ${excerpt(title)} is inside ${excerpt(parent.title)}; only the innermost group is drawn.`);
}

/** Inner subgraphs close first, so a node belongs to the innermost subgraph that mentions it. */
function closeSubgraph(scanner, state, position) {
  const subgraph = state.open.pop();
  if (!subgraph) scanner.fail('"end" without a matching "subgraph".', position);
  for (const id of subgraph.mentions) state.nodes.get(id).owner ??= subgraph;
}

function readStatement(scanner, state) {
  const { position, line } = scanner;
  if (scanner.match(STYLING)) skipStyling(scanner);
  else if (scanner.match(ACCESSIBILITY)) state.warnings.add(line, 'accessibility text is not drawn.');
  else if (scanner.match(SUBGRAPH)) openSubgraph(scanner, state);
  else if (scanner.match(END)) closeSubgraph(scanner, state, position);
  else readChain(scanner, state);
}

function parse(source, warnings) {
  const scanner = createScanner(source);
  const state = { nodes: new Map(), edges: [], subgraphs: [], open: [], warnings };
  for (;;) {
    scanner.skipSpaces();
    scanner.match(TRAILING_COMMENT);
    if (scanner.position >= source.length) break;
    if (!scanner.match(SEPARATORS)) scanner.fail(`unexpected ${excerpt(source.slice(scanner.position, scanner.position + 200))}.`);
    if (scanner.position < source.length && !source.startsWith('%%', scanner.position)) readStatement(scanner, state);
  }
  const unclosed = state.open.at(-1);
  if (unclosed) scanner.fail(`subgraph ${excerpt(unclosed.title)} opened on line ${unclosed.line} has no "end".`);
  return state;
}

function nameGroups(subgraphs) {
  const names = new Map();
  const used = new Set();
  subgraphs.forEach((subgraph, index) => {
    const title = subgraph.title || `Group ${index + 1}`;
    const name = used.has(title) ? `${title} (${index + 1})` : title;
    used.add(name);
    names.set(subgraph, name);
  });
  return names;
}

function markFirstNodes(nodes) {
  for (const node of nodes) {
    for (let subgraph = node.owner; subgraph && !subgraph.firstNode; subgraph = subgraph.parent) subgraph.firstNode = node.id;
  }
}

/** A link to a subgraph has no equivalent in the model, so it goes to the subgraph's first node. */
function resolveEdges(edges, subgraphById, warnings, { allowsSelfLoops }) {
  const resolveEnd = (id, line) => {
    const subgraph = subgraphById.get(id);
    if (!subgraph) return id;
    if (subgraph.firstNode) warnings.add(line, `the link to subgraph ${excerpt(id)} is drawn to its first node ${excerpt(subgraph.firstNode)}.`);
    return subgraph.firstNode;
  };
  return edges.flatMap(({ from, to, label, line }) => {
    const [source, target] = [resolveEnd(from, line), resolveEnd(to, line)];
    const isDrawnLoop = allowsSelfLoops && from === to && source === from;
    const problem = source === undefined || target === undefined ? 'one end is an empty subgraph' : source === target && !isDrawnLoop && 'it starts and ends at the same node';
    if (problem) {
      warnings.add(line, `the link from ${excerpt(from)} to ${excerpt(to)} is not drawn: ${problem}.`);
      return [];
    }
    return [{ from: source, to: target, ...(label && { label }) }];
  });
}

function kindOf(node, sources, targets) {
  if (node.shape === 'diamond') return 'decision';
  if (node.shape === 'cylinder') return 'store';
  if (node.shape !== 'stadium' || sources.has(node.id) === targets.has(node.id)) return undefined;
  return sources.has(node.id) ? 'start' : 'end';
}

export function importFlowchart(source, warnings) {
  const state = parse(source, warnings);
  const subgraphById = new Map(state.subgraphs.map(subgraph => [subgraph.id, subgraph]));
  for (const node of state.nodes.values()) if (node.shape) subgraphById.delete(node.id);
  const drawn = [...state.nodes.values()].filter(node => !subgraphById.has(node.id));
  markFirstNodes(drawn);
  const groupNames = nameGroups(state.subgraphs);
  for (const subgraph of state.subgraphs) if (!subgraph.firstNode) warnings.add(subgraph.line, `subgraph ${excerpt(subgraph.title)} is empty and is not drawn.`);
  const type = drawn.some(node => node.shape === 'diamond') ? 'workflow' : 'architecture';
  const edges = resolveEdges(state.edges, subgraphById, warnings, { allowsSelfLoops: type === 'architecture' });
  const sources = new Set(edges.map(edge => edge.from));
  const targets = new Set(edges.map(edge => edge.to));
  const nodes = drawn.map(node => {
    const kind = kindOf(node, sources, targets);
    return { id: node.id, label: node.label || node.id, ...(node.owner && { group: groupNames.get(node.owner) }), ...(kind && { kind }) };
  });
  return { type, nodes, edges };
}
