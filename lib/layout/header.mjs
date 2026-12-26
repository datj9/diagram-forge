import { fittedText } from '../scene.mjs';
import { CHAR_PX, wrapLines } from '../text.mjs';

const HEADER_MAX_PX = 1060;
const TITLE_LINE_HEIGHT = 40;
const SUBTITLE_LINE_HEIGHT = 20;
const DEFAULT_SUBTITLE = 'Diagram Forge · deterministic visual communication';

export function layoutHeader(model) {
  const title = wrapLines(model.title, HEADER_MAX_PX, CHAR_PX.title, 2).lines;
  const subtitle = wrapLines(model.subtitle || DEFAULT_SUBTITLE, HEADER_MAX_PX, CHAR_PX.subtitle, 2).lines;
  const titleOverflow = (title.length - 1) * TITLE_LINE_HEIGHT;
  return {
    offset: titleOverflow + (subtitle.length - 1) * SUBTITLE_LINE_HEIGHT,
    elements: [
      fittedText({ lines: title, x: 76, y: 92, lineHeight: TITLE_LINE_HEIGHT, room: HEADER_MAX_PX, pxPerChar: CHAR_PX.title, font: 'title', size: 34, fill: 'ink', weight: 700 }),
      fittedText({ lines: subtitle, x: 78, y: 123 + titleOverflow, lineHeight: SUBTITLE_LINE_HEIGHT, room: HEADER_MAX_PX, pxPerChar: CHAR_PX.subtitle, size: 15, fill: 'muted' })
    ]
  };
}
