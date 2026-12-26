import { measure } from './text.mjs';

// Scene elements are plain data. Colours, fonts, radii and strokes are theme token names, so a layout never sees a theme.
const ACCENTS = ['accent', 'accent2', 'accent3'];
// All-caps text measures up to ~1.12x the per-char estimate; only lines this close to overflowing are pinned with textLength.
const WIDE_TEXT_FACTOR = 1.15;

export const accentFor = index => ACCENTS[index % ACCENTS.length];

export const rect = attributes => ({ kind: 'rect', ...attributes });
export const circle = attributes => ({ kind: 'circle', ...attributes });
export const line = attributes => ({ kind: 'line', ...attributes });
export const path = attributes => ({ kind: 'path', ...attributes });
export const text = ({ lines, ...attributes }) => ({ kind: 'text', font: 'body', lines: lines.map(String), ...attributes });
export const titled = (title, children) => ({ kind: 'group', title: String(title), children });

export function fittedText({ lines, room, pxPerChar, ...attributes }) {
  const lineLengths = lines.map(content => {
    const width = measure(content, pxPerChar);
    return width * WIDE_TEXT_FACTOR > room ? width : null;
  });
  return text({ lines, lineLengths, ...attributes });
}

export const withTitle = (full, isTruncated, element) => (isTruncated ? titled(full, [element]) : element);
