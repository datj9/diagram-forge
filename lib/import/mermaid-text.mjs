const EXCERPT_LENGTH = 60;
const LISTED_LINES = 5;
const MAX_CODE_POINT = 0x10ffff;
const NAMED_ENTITIES = new Map(Object.entries({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '\u00a9', reg: '\u00ae', trade: '\u2122',
  hellip: '\u2026', mdash: '\u2014', ndash: '\u2013', larr: '\u2190', uarr: '\u2191', rarr: '\u2192', darr: '\u2193', harr: '\u2194',
  middot: '\u00b7', bull: '\u2022', deg: '\u00b0', times: '\u00d7', infin: '\u221e', check: '\u2713', hearts: '\u2665',
  lpar: '(', rpar: ')', lbrack: '[', rbrack: ']', lbrace: '{', rbrace: '}', semi: ';', colon: ':', num: '#', vert: '|'
}));
const ENTITY = /[#&](?:#?(x[\da-f]{1,6}|\d{1,7})|([a-z][a-z\d]{0,31}));/gi;
const BREAK_TAG = /<br\s*\/?>/gi;
const FORMATTING_TAG = /<\/?(?:b|i|em|strong|u|s|small|big|sub|sup|span|code|center|font|p|div)(?:\s[^<>]*)?\/?>/g;
const ICON = /\bfa[bklrsdt]?:fa-[\w-]{1,64}/g;

export class MermaidError extends Error {
  constructor(line, message) {
    super(`line ${line}: ${message}`);
    this.name = 'MermaidError';
    this.line = line;
  }
}

export function excerpt(text) {
  const [firstLine] = text.trimStart().slice(0, EXCERPT_LENGTH + 1).split('\n');
  return JSON.stringify(firstLine.length > EXCERPT_LENGTH ? `${firstLine.slice(0, EXCERPT_LENGTH)}...` : firstLine);
}

function decodeEntity(match, numeric, name) {
  if (name) return NAMED_ENTITIES.get(name) ?? match;
  const codePoint = /^x/i.test(numeric) ? Number.parseInt(numeric.slice(1), 16) : Number(numeric);
  const isUnprintable = codePoint < 0x20 || (codePoint >= 0x7f && codePoint < 0xa0) || (codePoint >= 0xd800 && codePoint <= 0xdfff);
  return isUnprintable || codePoint > MAX_CODE_POINT ? match : String.fromCodePoint(codePoint);
}

const stripMarkdownFence = text => (text.length > 1 && text.startsWith('`') && text.endsWith('`') ? text.slice(1, -1).replaceAll('**', '') : text);

/** Tags go before entities so that an escaped "&lt;br&gt;" stays literal text. */
export function decodeLabel(raw, { line, warnings }) {
  const withoutIcons = raw.replace(ICON, icon => {
    warnings.add(line, `icon ${icon} is not drawn.`);
    return '';
  });
  return stripMarkdownFence(withoutIcons.trim())
    .replace(BREAK_TAG, ' ')
    .replaceAll('\\n', ' ')
    .replace(FORMATTING_TAG, '')
    .replace(ENTITY, decodeEntity)
    .replace(/\s+/g, ' ')
    .trim();
}

const describeLines = lines => {
  const unique = [...new Set(lines)];
  const listed = unique.slice(0, LISTED_LINES).join(', ');
  const hidden = unique.length - LISTED_LINES;
  return `line${unique.length > 1 ? 's' : ''} ${listed}${hidden > 0 ? ` and ${hidden} more` : ''}`;
};

/** `add` reports one item; `tally` folds repeats of the same message into one warning listing its lines. */
export function createWarnings() {
  const entries = [];
  const tallies = new Map();
  return {
    add(line, message) { entries.push({ lines: [line], message }); },
    tally(line, message) {
      if (!tallies.has(message)) {
        const entry = { lines: [], message };
        tallies.set(message, entry);
        entries.push(entry);
      }
      tallies.get(message).lines.push(line);
    },
    list: () => [...entries]
      .sort((first, second) => first.lines[0] - second.lines[0])
      .map(({ lines, message }) => `${describeLines(lines)}: ${message}`)
  };
}
