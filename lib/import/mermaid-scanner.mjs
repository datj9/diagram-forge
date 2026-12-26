import { MermaidError } from './mermaid-text.mjs';

const ENTITY_TAIL = /[#&]#?[\da-z]{1,32}$/i;
const LONGEST_ENTITY = 34;

/** A ";" ends a statement unless it closes an entity such as "&amp;" or "#quot;". */
export const closesEntity = (source, index) => ENTITY_TAIL.test(source.slice(Math.max(0, index - LONGEST_ENTITY), index));

function lineLocator(source) {
  const starts = [0];
  for (let index = source.indexOf('\n'); index >= 0; index = source.indexOf('\n', index + 1)) starts.push(index + 1);
  return position => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (starts[middle] <= position) low = middle;
      else high = middle - 1;
    }
    return low + 1;
  };
}

/** Forward-only cursor; every pattern passed to `match` must be sticky and linear. */
export function createScanner(source) {
  const lineAt = lineLocator(source);
  let position = 0;
  const scanner = {
    source,
    get position() { return position; },
    get line() { return lineAt(position); },
    moveTo(next) { position = next; },
    match(pattern) {
      pattern.lastIndex = position;
      const found = pattern.exec(source);
      if (found) position = pattern.lastIndex;
      return found;
    },
    skipSpaces() { while (source[position] === ' ' || source[position] === '\t') position++; },
    fail(message, at = position) { throw new MermaidError(lineAt(at), message); }
  };
  return scanner;
}
