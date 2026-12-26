import { importFlowchart } from './mermaid-flowchart.mjs';
import { importSequence } from './mermaid-sequence.mjs';
import { createWarnings, excerpt, MermaidError } from './mermaid-text.mjs';

export { MermaidError } from './mermaid-text.mjs';

export const MAX_MERMAID_LENGTH = 500_000;
const DIRECTIVE_END = '}%%';
const FRONT_MATTER_FENCE = /^---\s*$/;

const FLOWCHART_DIRECTION = /^[ \t]+(?:TB|TD|BT|LR|RL|[<>^v])(?=[\s;]|$)/;

const flowchart = { read: importFlowchart, title: 'Flowchart', headerOption: FLOWCHART_DIRECTION };
const KINDS = new Map([
  ['graph', flowchart],
  ['flowchart', flowchart],
  ['flowchart-elk', flowchart],
  ['sequenceDiagram', { read: importSequence, title: 'Sequence diagram' }]
]);

function normalise(source) {
  if (typeof source !== 'string') throw new TypeError('Mermaid source must be a string.');
  if (source.length > MAX_MERMAID_LENGTH) throw new MermaidError(1, `Mermaid source is ${source.length} characters long; the limit is ${MAX_MERMAID_LENGTH}.`);
  return source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
}

function unquoteYaml(value) {
  const quote = value[0];
  if (value.length < 2 || !['"', "'"].includes(quote) || value.at(-1) !== quote) return value;
  const inner = value.slice(1, -1);
  return quote === '"' ? inner.replace(/\\(["\\])/g, '$1') : inner.replaceAll("''", "'");
}

/** Consumed lines are blanked, not removed, so later errors keep the right line numbers. */
function takeFrontMatter(lines) {
  const start = lines.findIndex(line => line.trim());
  if (start < 0 || !FRONT_MATTER_FENCE.test(lines[start])) return { lines, title: undefined };
  const end = lines.findIndex((line, index) => index > start && FRONT_MATTER_FENCE.test(line));
  if (end < 0) throw new MermaidError(start + 1, 'front matter is never closed; expected a second "---" line.');
  const titleIndex = lines.findIndex((line, index) => index > start && index < end && line.startsWith('title:'));
  const title = titleIndex < 0 ? undefined : unquoteYaml(lines[titleIndex].slice('title:'.length).trim());
  if (title !== undefined && /^[|>][-+\d]*$/.test(title)) throw new MermaidError(titleIndex + 1, 'a multi-line front matter title is not supported; put it on one line.');
  return { lines: lines.map((line, index) => (index <= end ? '' : line)), title };
}

function blankCommentsAndDirectives(lines) {
  let openedAt = -1;
  const kept = lines.map((line, index) => {
    const start = line.trimStart();
    if (openedAt < 0 && !start.startsWith('%%')) return line;
    if (openedAt < 0 && !start.startsWith('%%{')) return '';
    if (openedAt < 0) openedAt = index;
    const end = line.indexOf(DIRECTIVE_END);
    if (end < 0) return '';
    openedAt = -1;
    return line.slice(end + DIRECTIVE_END.length);
  });
  if (openedAt >= 0) throw new MermaidError(openedAt + 1, `directive is never closed; expected "${DIRECTIVE_END}".`);
  return kept;
}

function readHeader(lines) {
  const index = lines.findIndex(line => line.trim());
  if (index < 0) throw new MermaidError(1, 'no Mermaid diagram found.');
  const [word] = lines[index].trimStart().split(/[\s;:]/, 1);
  const kind = KINDS.get(word);
  if (!kind) throw new MermaidError(index + 1, `unsupported Mermaid diagram ${excerpt(word || lines[index])}; supported: ${[...KINDS.keys()].join(', ')}.`);
  const rest = lines[index].trimStart().slice(word.length).replace(kind.headerOption ?? '', '');
  return { kind, lines: lines.map((line, lineIndex) => (lineIndex === index ? rest : line)) };
}

const firstTitle = candidates => candidates.map(candidate => String(candidate ?? '').trim()).find(Boolean);

/**
 * Turns Mermaid flowchart or sequence source into a model for validate() and render().
 * Throws MermaidError for syntax it does not know; `warnings` lists what it understood but the model cannot hold.
 */
export function importMermaid(source, { title } = {}) {
  const frontMatter = takeFrontMatter(normalise(source));
  const { kind, lines } = readHeader(blankCommentsAndDirectives(frontMatter.lines));
  const warnings = createWarnings();
  const { title: ownTitle, ...body } = kind.read(lines.join('\n'), warnings);
  const { type, ...content } = body;
  return {
    model: { type, title: firstTitle([title, ownTitle, frontMatter.title, kind.title]), ...content },
    warnings: warnings.list()
  };
}
