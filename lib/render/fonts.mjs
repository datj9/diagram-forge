import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const fontPath = name => fileURLToPath(new URL(`../../assets/fonts/${name}`, import.meta.url));

const FONT_FILES = Object.freeze({
  Arimo: Object.freeze({ regular: fontPath('Arimo_400Regular.ttf'), bold: fontPath('Arimo_700Bold.ttf') }),
  Gelasio: Object.freeze({ regular: fontPath('Gelasio_700Bold.ttf'), bold: fontPath('Gelasio_700Bold.ttf') })
});
const SERIF_FAMILIES = ['georgia', 'gelasio', 'times', 'times new roman', 'serif'];
const BOLD_FROM = 600;
const MAX_REPORTED = 8;

// Removed because the fonts would draw a box for them; none of them has a glyph of its own.
const INVISIBLE = /[\p{Cc}\p{Default_Ignorable_Code_Point}\p{Noncharacter_Code_Point}]/gu;

export const fontFiles = () => [...new Set(Object.values(FONT_FILES).flatMap(files => [files.regular, files.bold]))];
export const fontFileFor = (family, weight = 400) => FONT_FILES[family][weight === 'bold' || weight >= BOLD_FROM ? 'bold' : 'regular'];

export function bundledFamily(stack) {
  const [first] = stack.split(',').map(name => name.trim().replace(/^'|'$/g, '').toLowerCase());
  return SERIF_FAMILIES.includes(first) ? 'Gelasio' : 'Arimo';
}

export const printable = content => String(content).normalize('NFC').replace(/[\t\n\f\r ]+/g, ' ').trim().replace(INVISIBLE, '');

function readSegments(view, start) {
  const segmentCount = view.getUint16(start + 6) / 2;
  const codePoints = new Set();
  for (let index = 0; index < segmentCount; index++) {
    const endAt = start + 14 + index * 2;
    const startAt = endAt + segmentCount * 2 + 2;
    const deltaAt = startAt + segmentCount * 2;
    const rangeAt = deltaAt + segmentCount * 2;
    const first = view.getUint16(startAt);
    const last = view.getUint16(endAt);
    const rangeOffset = view.getUint16(rangeAt);
    for (let code = first; code <= last && code !== 0xffff; code++) {
      const listed = rangeOffset ? view.getUint16(rangeAt + rangeOffset + (code - first) * 2) : code;
      const isUnmapped = rangeOffset && !listed;
      if (!isUnmapped && ((listed + view.getUint16(deltaAt)) & 0xffff)) codePoints.add(code);
    }
  }
  return codePoints;
}

// The bundled fonts carry a format 4 cmap, which is all this reads.
export function readCoverage(fontFile) {
  const bytes = readFileSync(fontFile);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tables = Array.from({ length: view.getUint16(4) }, (_, index) => 12 + index * 16);
  const cmap = view.getUint32(tables.find(at => bytes.toString('latin1', at, at + 4) === 'cmap') + 8);
  const subtables = Array.from({ length: view.getUint16(cmap + 2) }, (_, index) => cmap + view.getUint32(cmap + 8 + index * 8));
  const segments = subtables.find(at => view.getUint16(at) === 4);
  if (segments === undefined) throw new Error(`${fontFile} has no format 4 character map.`);
  return readSegments(view, segments);
}

const coverageCache = new Map();
function coverageOf(fontFile) {
  if (!coverageCache.has(fontFile)) coverageCache.set(fontFile, readCoverage(fontFile));
  return coverageCache.get(fontFile);
}

const missingFrom = (family, weight, lines) => {
  const coverage = coverageOf(fontFileFor(family, weight));
  return [...lines.join('')].filter(character => !coverage.has(character.codePointAt(0)));
};

const describeCharacter = character => `"${character}" (U+${character.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')})`;

function assertDrawable(missing, format) {
  const distinct = [...new Set(missing)];
  if (!distinct.length) return;
  const more = distinct.length > MAX_REPORTED ? ` and ${distinct.length - MAX_REPORTED} more` : '';
  throw new Error(`${format} export cannot draw ${distinct.slice(0, MAX_REPORTED).map(describeCharacter).join(', ')}${more}: the bundled fonts have no glyph for it. Remove the text or export SVG or HTML, which use the viewer's fonts.`);
}

/**
 * Copy of the scene that only needs the bundled fonts: every text names a bundled family that covers all of it.
 * Throws when a character has no glyph, because it would otherwise come out as an empty box.
 */
export function withBundledFonts(scene, theme, format) {
  const missing = [];
  const resolveText = element => {
    const lines = element.lines.map(printable);
    const preferred = bundledFamily(theme.fonts[element.font] ?? '');
    const isCovered = family => !missingFrom(family, element.weight, lines).length;
    const font = [preferred, ...Object.keys(FONT_FILES)].find(isCovered) ?? 'Arimo';
    missing.push(...missingFrom(font, element.weight, lines));
    return { ...element, lines, font };
  };
  const resolveElement = element => {
    if (element.kind === 'group') return { ...element, title: printable(element.title), children: element.children.map(resolveElement) };
    return element.kind === 'text' ? resolveText(element) : element;
  };
  const elements = scene.elements.map(resolveElement);
  assertDrawable(missing, format);
  return {
    scene: { ...scene, title: printable(scene.title), description: printable(scene.description), elements },
    theme: { ...theme, fonts: Object.fromEntries(Object.keys(FONT_FILES).map(family => [family, family])) }
  };
}

export async function loadOptional(packageName, format, load) {
  try {
    return await load();
  } catch (cause) {
    const detail = cause.code === 'ERR_MODULE_NOT_FOUND' ? 'is not installed' : `failed to load (${cause.message})`;
    throw new Error(`${format} export needs the optional package ${packageName}, which ${detail}. Install it with: npm install ${packageName}`, { cause });
  }
}
