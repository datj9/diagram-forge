// XML 1.0 forbids most control characters and lone surrogates, even escaped.
const NOT_XML = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;

export const escapeMarkup = (value = '') => String(value).replace(NOT_XML, '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

const attributesOf = attributes => Object.entries(attributes)
  .filter(([, value]) => value != null)
  .map(([name, value]) => ` ${name}="${escapeMarkup(value)}"`).join('');

export const lookUp = (tokens, value) => {
  if (value == null || typeof value === 'number' || value === 'none') return value;
  if (!Object.hasOwn(tokens, value)) throw new Error(`Unknown theme token "${value}".`);
  return tokens[value];
};

const arrowId = (prefix, stroke) => `${prefix}-arrow${stroke === 'muted' ? '' : `-${stroke}`}`;
const lengthAttributes = length => (length == null ? {} : { textLength: length.toFixed(1), lengthAdjust: 'spacingAndGlyphs' });

function textMarkup(element, { colors, fonts }) {
  const { x, y, lines, lineLengths = [], lineHeight } = element;
  const isSingleLine = lines.length === 1;
  const halo = element.halo ? { stroke: lookUp(colors, element.halo), 'stroke-width': 4, 'stroke-linejoin': 'round', 'paint-order': 'stroke' } : {};
  const attributes = attributesOf({
    x, y,
    'text-anchor': element.anchor,
    'font-family': lookUp(fonts, element.font),
    'font-size': element.size,
    'font-weight': element.weight,
    'letter-spacing': element.letterSpacing,
    fill: lookUp(colors, element.fill),
    ...halo,
    ...(isSingleLine ? lengthAttributes(lineLengths[0]) : {})
  });
  if (isSingleLine) return `<text${attributes}>${escapeMarkup(lines[0])}</text>`;
  const spans = lines.map((content, index) => `<tspan${attributesOf({ x, dy: index ? lineHeight : null, ...lengthAttributes(lineLengths[index]) })}>${escapeMarkup(content)}</tspan>`);
  return `<text${attributes}>${spans.join('')}</text>`;
}

function shapeAttributes(element, { colors, strokes }) {
  return {
    fill: lookUp(colors, element.fill),
    stroke: lookUp(colors, element.stroke),
    'stroke-width': lookUp(strokes, element.strokeWidth),
    'stroke-dasharray': element.dash,
    opacity: element.opacity
  };
}

const MARKUP = {
  rect: (element, theme) => {
    const { x, y, width, height } = element;
    const radius = element.radius == null ? null : Math.min(lookUp(theme.radii, element.radius), width / 2, height / 2);
    return `<rect${attributesOf({ x, y, width, height, rx: radius, ...shapeAttributes(element, theme) })}/>`;
  },
  circle: (element, theme) => `<circle${attributesOf({ cx: element.cx, cy: element.cy, r: element.r, ...shapeAttributes(element, theme) })}/>`,
  line: (element, theme) => `<line${attributesOf({ x1: element.x1, y1: element.y1, x2: element.x2, y2: element.y2, ...shapeAttributes(element, theme) })}/>`,
  path: (element, theme, prefix) => `<path${attributesOf({
    d: element.d,
    ...shapeAttributes({ fill: 'none', ...element }, theme),
    'stroke-linejoin': element.stroke ? 'round' : null,
    'marker-end': element.arrow ? `url(#${arrowId(prefix, element.stroke)})` : null
  })}/>`,
  text: textMarkup,
  group: (element, theme, prefix) => `<g><title>${escapeMarkup(element.title)}</title>${element.children.map(child => elementMarkup(child, theme, prefix)).join('')}</g>`
};

function elementMarkup(element, theme, prefix) {
  if (!Object.hasOwn(MARKUP, element.kind)) throw new Error(`Unknown element kind "${String(element.kind)}".`);
  return MARKUP[element.kind](element, theme, prefix);
}

const arrowStrokes = elements => elements.flatMap(element => (element.kind === 'group' ? arrowStrokes(element.children) : element.arrow ? [element.stroke] : []));

function arrowMarkers(elements, { colors }, prefix) {
  const markers = [...new Set(arrowStrokes(elements))].map(stroke => `<marker id="${arrowId(prefix, stroke)}" viewBox="0 0 12 10" markerWidth="12" markerHeight="10" markerUnits="userSpaceOnUse" refX="11" refY="5" orient="auto"><path d="M0,0 L12,5 L0,10 z" fill="${lookUp(colors, stroke)}"/></marker>`);
  return markers.length ? `<defs>${markers.join('')}</defs>` : '';
}

export function renderSvg(scene, theme, { prefix }) {
  const { width, height, elements } = scene;
  const lang = escapeMarkup(scene.lang);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" lang="${lang}" xml:lang="${lang}" role="img" aria-labelledby="${prefix}-title ${prefix}-desc">
<title id="${prefix}-title">${escapeMarkup(scene.title)}</title><desc id="${prefix}-desc">${escapeMarkup(scene.description)}</desc>
${arrowMarkers(elements, theme, prefix)}${elements.map(element => elementMarkup(element, theme, prefix)).join('\n')}
</svg>`;
}
