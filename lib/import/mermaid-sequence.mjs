import { closesEntity } from './mermaid-scanner.mjs';
import { decodeLabel, excerpt, MermaidError } from './mermaid-text.mjs';

const BRANCH_PARENTS = new Map([['else', ['alt']], ['and', ['par', 'par_over']], ['option', ['critical']]]);
const ARROW_NOTES = new Map([
  ['>', 'messages without an arrowhead (-> and -->) are drawn as arrows.'],
  ['x', 'lost messages (-x and --x) are drawn as arrows.'],
  [')', 'async messages (-) and --)) are drawn as arrows.']
]);

function* readStatements(source) {
  const lines = source.split('\n');
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    let start = 0;
    for (let end = 0; end <= line.length; end++) {
      if (end < line.length && (line[end] !== ';' || closesEntity(line, end))) continue;
      const statement = line.slice(start, end).replace(/\s+/g, ' ').trim();
      if (statement.startsWith('%%')) break;
      if (statement) yield { statement, line: index + 1 };
      start = end + 1;
    }
  }
}

function checkId(id, line) {
  if (id.includes('@{')) throw new MermaidError(line, 'the "@{ ... }" participant syntax is not supported.');
  if (!id || /[<>,]|\(\)/.test(id)) throw new MermaidError(line, `${excerpt(id)} is not a participant name.`);
  return id;
}

const readText = (text, { warnings }, line) => decodeLabel(text.trim().replace(/^(?:no)?wrap:/i, ''), { line, warnings });

function mentionParticipant(state, id, line, label) {
  const known = state.participants.get(checkId(id, line));
  if (!known || label) state.participants.set(id, { id, label: label || known?.label || readText(id, state, line) || id });
}

function declareParticipant([, create, role, declaration], state, line) {
  const separator = declaration.toLowerCase().indexOf(' as ');
  const id = (separator < 0 ? declaration : declaration.slice(0, separator)).trim();
  mentionParticipant(state, id, line, separator < 0 ? undefined : readText(declaration.slice(separator + 4), state, line));
  if (role.toLowerCase() === 'actor') state.warnings.tally(line, 'actor figures are drawn as plain participants.');
  if (create) state.warnings.tally(line, 'participants created or destroyed midway are drawn for the whole diagram.');
}

function openBlock([, keyword, text = ''], state, line) {
  const block = keyword.toLowerCase();
  state.blocks.push({ block, line });
  if (block === 'rect') state.warnings.tally(line, 'rect backgrounds are not drawn.');
  else if (block === 'box') state.warnings.add(line, `box ${excerpt(text)} is not drawn; its participants are kept.`);
  else state.warnings.add(line, `${block} ${excerpt(readText(text, state, line))} is not drawn; its messages are kept.`);
}

function openBranch([, keyword, text = ''], state, line) {
  const branch = keyword.toLowerCase();
  if (!BRANCH_PARENTS.get(branch).includes(state.blocks.at(-1)?.block)) throw new MermaidError(line, `"${branch}" is outside a matching ${BRANCH_PARENTS.get(branch)[0]} block.`);
  state.warnings.add(line, `${branch} ${excerpt(readText(text, state, line))} is not drawn; its messages follow the previous branch.`);
}

function closeBlock(match, state, line) {
  if (!state.blocks.pop()) throw new MermaidError(line, '"end" without an open block.');
}

const STATEMENTS = [
  [/^title(?: ?: ?| )(.+)$/i, ([, title], state, line) => { state.title = readText(title, state, line); }],
  [/^(create )?(participant|actor) (.+)$/i, declareParticipant],
  [/^destroy .+$/i, (match, { warnings }, line) => warnings.tally(line, 'participants created or destroyed midway are drawn for the whole diagram.')],
  [/^(?:de)?activate .+$/i, (match, { warnings }, line) => warnings.tally(line, 'activation bars are not drawn.')],
  [/^autonumber(?: (?:off|[\d.]+(?: [\d.]+)?))?$/i, (match, { warnings }, line) => warnings.tally(line, 'message numbers are not drawn.')],
  [/^note (?:(?:left|right) of|over) [^:]+:(.*)$/i, ([, text], state, line) => state.warnings.add(line, `note ${excerpt(readText(text, state, line))} is not drawn.`)],
  [/^(?:links?|properties|details) [^:]+:.*$/i, (match, { warnings }, line) => warnings.tally(line, 'participant links and details are not drawn.')],
  [/^acc(?:Title|Descr) ?:.*$/i, (match, { warnings }, line) => warnings.add(line, 'accessibility text is not drawn.')],
  [/^(loop|alt|opt|par|par_over|critical|break|rect|box)(?: (.*))?$/i, openBlock],
  [/^(else|and|option)(?: (.*))?$/i, openBranch],
  [/^end$/i, closeBlock]
];

/** "x" is a letter too, so "-x" counts as an arrow only when no unambiguous arrow is present ("my-xray->>API"). */
function findArrow(head) {
  let lost;
  for (let index = 0; index < head.length; index++) {
    if (head[index] !== '-') continue;
    const isDashed = head[index + 1] === '-';
    const tipIndex = index + (isDashed ? 2 : 1);
    const tip = head.startsWith('>>', tipIndex) ? '>>' : head[tipIndex];
    const isTwoWay = tip === '>>' && head.slice(0, index).endsWith('<<');
    const arrow = { start: isTwoWay ? index - 2 : index, end: tipIndex + (tip?.length ?? 0), tip, isDashed, isTwoWay };
    if (tip === '>>' || tip === '>' || tip === ')') return arrow;
    if (tip === 'x') lost ??= arrow;
    while (head[index + 1] === '-') index++;
  }
  return lost;
}

function readMessage(statement, state, line) {
  const colon = statement.indexOf(':');
  const head = colon < 0 ? statement : statement.slice(0, colon);
  const arrow = findArrow(head);
  if (!arrow) throw new MermaidError(line, `unrecognised sequence diagram syntax ${excerpt(statement)}.`);
  const from = head.slice(0, arrow.start).trim();
  const [, activation, to] = /^([+-]?)(.*)$/.exec(head.slice(arrow.end).trim());
  const target = to.trim();
  mentionParticipant(state, from, line);
  mentionParticipant(state, target, line);
  if (ARROW_NOTES.has(arrow.tip)) state.warnings.tally(line, ARROW_NOTES.get(arrow.tip));
  if (arrow.isTwoWay) state.warnings.tally(line, 'two-way messages are drawn one way.');
  if (activation) state.warnings.tally(line, 'activation bars are not drawn.');
  const label = colon < 0 ? '' : readText(statement.slice(colon + 1), state, line);
  state.messages.push({ from, to: target, ...(label && { label }), ...(arrow.isDashed && { kind: 'reply' }) });
}

function readStatement(statement, state, line) {
  for (const [pattern, handle] of STATEMENTS) {
    const match = pattern.exec(statement);
    if (match) return handle(match, state, line);
  }
  return readMessage(statement, state, line);
}

export function importSequence(source, warnings) {
  const state = { participants: new Map(), messages: [], blocks: [], title: undefined, warnings };
  let descriptionLine;
  for (const { statement, line } of readStatements(source)) {
    if (/^accDescr ?\{/i.test(statement)) {
      descriptionLine = line;
      warnings.add(line, 'accessibility text is not drawn.');
    }
    if (descriptionLine) descriptionLine = statement.includes('}') ? undefined : descriptionLine;
    else readStatement(statement, state, line);
  }
  if (descriptionLine) throw new MermaidError(descriptionLine, 'accDescr is never closed; expected "}".');
  const unclosed = state.blocks.at(-1);
  if (unclosed) throw new MermaidError(unclosed.line, `"${unclosed.block}" block has no "end".`);
  return { type: 'sequence', title: state.title, nodes: [...state.participants.values()], edges: state.messages };
}
