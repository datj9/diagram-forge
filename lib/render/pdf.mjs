import { fontFileFor, loadOptional, withBundledFonts } from './fonts.mjs';
import { pathEnd } from './path.mjs';
import { lookUp } from './svg.mjs';

const FIXED_DATE = new Date(0);
const MAX_PAGE_SIDE = 14400;
const HALO_WIDTH = 4;
const SVG_DEFAULT_FILL = '#000000';
const RTL_RUN = /([\p{Script=Hebrew}](?:[\p{Script=Hebrew}\p{M}\p{P}\p{Zs}]*[\p{Script=Hebrew}\p{M}])?)/u;

const isPainted = paint => paint != null && paint !== 'none';

function dashLengths(dash) {
  const lengths = String(dash ?? '').split(/[\s,]+/).map(Number).filter(length => length > 0);
  return lengths.length ? lengths : null;
}

function paintShape(doc, element, { colors, strokes }) {
  const fill = element.fill === undefined ? SVG_DEFAULT_FILL : lookUp(colors, element.fill);
  const stroke = lookUp(colors, element.stroke);
  const dash = dashLengths(element.dash);
  if (element.opacity != null) doc.opacity(element.opacity);
  if (isPainted(stroke)) {
    doc.lineWidth(lookUp(strokes, element.strokeWidth) ?? 1).lineJoin(element.kind === 'path' ? 'round' : 'miter');
    if (dash) doc.dash(dash);
  }
  if (isPainted(fill) && isPainted(stroke)) doc.fillAndStroke(fill, stroke);
  else if (isPainted(fill)) doc.fill(fill);
  else if (isPainted(stroke)) doc.stroke(stroke);
  else doc.addContent('n');
}

function drawArrow(doc, { d, stroke }, { colors }) {
  const end = pathEnd(d);
  if (!end) return;
  doc.save().translate(end.x, end.y).rotate(end.angle * 180 / Math.PI)
    .moveTo(-11, -5).lineTo(1, 0).lineTo(-11, 5).closePath().fill(lookUp(colors, stroke)).restore();
}

// Each run is shaped as a whole, so the words of a right-to-left run keep their visual order.
const splitRuns = content => content.split(RTL_RUN).filter(Boolean);

function measureRuns(doc, content, { letterSpacing = 0 }) {
  const features = letterSpacing ? { liga: false } : {};
  let offset = 0;
  const runs = splitRuns(content).map(run => {
    const placed = { content: run, offset, features };
    offset += doc.widthOfString(run, { features }) + letterSpacing * [...run].length;
    return placed;
  });
  return { runs, width: offset - letterSpacing };
}

// Drawn as outlines: a second, stroked text object would double the text a reader selects or copies.
function drawHalo(doc, run, { size, letterSpacing = 0 }, color) {
  const { glyphs, positions } = doc._font.layout(run.content, run.features);
  let penX = run.offset;
  glyphs.forEach((glyph, index) => {
    const { xAdvance, xOffset, yOffset } = positions[index];
    const outline = glyph.path.toSVG();
    const unit = size / doc._font.font.unitsPerEm;
    if (outline) {
      doc.save().translate(penX + xOffset * size / 1000, -yOffset * size / 1000).scale(unit, -unit)
        .path(outline).lineWidth(HALO_WIDTH / unit).lineJoin('round').stroke(color).restore();
    }
    penX += xAdvance * size / 1000 + letterSpacing;
  });
}

function drawTextLine(doc, element, { content, x, y, length }, colors) {
  const { runs, width } = measureRuns(doc, content, element);
  const stretch = length != null && width > 0 ? Number(length.toFixed(1)) / width : 1;
  const shift = { middle: 0.5, end: 1 }[element.anchor] ?? 0;
  doc.save().translate(x - width * stretch * shift, y).scale(stretch, 1);
  if (element.halo) runs.forEach(run => drawHalo(doc, run, element, lookUp(colors, element.halo)));
  doc.fillColor(lookUp(colors, element.fill) ?? SVG_DEFAULT_FILL);
  for (const { content: run, offset, features } of runs) {
    doc.text(run, offset, 0, { lineBreak: false, baseline: 'alphabetic', characterSpacing: element.letterSpacing ?? 0, features });
  }
  doc.restore();
}

function drawText(doc, element, { colors }) {
  const { x, y, lines, lineLengths = [], lineHeight = 0 } = element;
  doc.font(fontFileFor(element.font, element.weight)).fontSize(element.size);
  lines.forEach((content, index) => {
    if (content) drawTextLine(doc, element, { content, x, y: y + index * lineHeight, length: lineLengths[index] }, colors);
  });
}

const DRAW = {
  rect: (doc, element, theme) => {
    const { x, y, width, height } = element;
    if (!(width > 0 && height > 0)) return; // PDF paints a hairline for an empty shape, SVG paints nothing.
    const radius = element.radius == null ? 0 : Math.min(lookUp(theme.radii, element.radius), width / 2, height / 2);
    if (radius) doc.roundedRect(x, y, width, height, radius);
    else doc.rect(x, y, width, height);
    paintShape(doc, element, theme);
  },
  circle: (doc, element, theme) => {
    if (element.r > 0) paintShape(doc.circle(element.cx, element.cy, element.r), element, theme);
  },
  line: (doc, element, theme) => paintShape(doc.moveTo(element.x1, element.y1).lineTo(element.x2, element.y2), { ...element, fill: 'none' }, theme),
  path: (doc, element, theme) => {
    paintShape(doc.path(element.d), { fill: 'none', ...element }, theme);
    if (element.arrow) drawArrow(doc.undash(), element, theme);
  },
  text: drawText,
  group: (doc, element, theme) => element.children.forEach(child => drawElement(doc, child, theme))
};

function drawElement(doc, element, theme) {
  if (!Object.hasOwn(DRAW, element.kind)) throw new Error(`Unknown element kind "${String(element.kind)}".`);
  doc.save();
  DRAW[element.kind](doc, element, theme);
  doc.restore();
}

function createDocument(PDFDocument, { width, height, title, description, lang }, pageScale) {
  return new PDFDocument({
    size: [width * pageScale, height * pageScale],
    margin: 0,
    pdfVersion: '1.7',
    tagged: true,
    lang,
    displayTitle: true,
    info: { Title: title, Subject: description, Creator: 'Diagram Forge', CreationDate: FIXED_DATE }
  });
}

export async function scenePdf(scene, theme) {
  const bundled = withBundledFonts(scene, theme, 'PDF');
  const { default: PDFDocument } = await loadOptional('pdfkit', 'PDF', () => import('pdfkit'));
  const pageScale = Math.min(1, MAX_PAGE_SIDE / Math.max(scene.width, scene.height));
  const doc = createDocument(PDFDocument, bundled.scene, pageScale);
  const chunks = [];
  const finished = new Promise((resolve, reject) => {
    doc.on('data', chunk => chunks.push(chunk)).on('end', resolve).on('error', reject);
  });
  doc.addStructure(doc.struct('Figure', { alt: bundled.scene.description, title: bundled.scene.title }, () => {
    doc.save().scale(pageScale);
    bundled.scene.elements.forEach(element => drawElement(doc, element, bundled.theme));
    doc.restore();
  }));
  doc.end();
  await finished;
  return Buffer.concat(chunks);
}
