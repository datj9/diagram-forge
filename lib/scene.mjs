import { measure } from './text.mjs';

// Scene elements are plain data. Colours, fonts, radii and strokes are theme token names, so a layout never sees a theme.
const ACCENTS = ['accent', 'accent2', 'accent3'];
// A substitute font can run wider than Arial or Georgia; only lines this close to overflowing are pinned with textLength.
const SUBSTITUTE_FONT_FACTOR = 1.15;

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
    return width * SUBSTITUTE_FONT_FACTOR > room ? width : null;
  });
  return text({ lines, lineLengths, ...attributes });
}

export const withTitle = (full, isTruncated, element) => (isTruncated ? titled(full, [element]) : element);
