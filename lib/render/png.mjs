import { fontFiles, loadOptional, withBundledFonts } from './fonts.mjs';
import { renderSvg } from './svg.mjs';

export const DEFAULT_SCALE = 2;
export const MAX_SCALE = 10;
const MAX_PIXELS = 100_000_000;

export const isValidScale = scale => typeof scale === 'number' && Number.isFinite(scale) && scale > 0 && scale <= MAX_SCALE;
export const SCALE_RULE = `a number greater than 0 and at most ${MAX_SCALE}`;

function assertPixelSize({ width, height }, scale) {
  if (!isValidScale(scale)) throw new Error(`PNG scale must be ${SCALE_RULE}, got ${String(scale)}.`);
  const pixelWidth = Math.round(width * scale);
  const pixelHeight = Math.round(height * scale);
  const size = `${pixelWidth} x ${pixelHeight} px at scale ${scale}`;
  if (pixelWidth < 1 || pixelHeight < 1) throw new Error(`PNG would be empty: ${size}. Use a larger scale.`);
  if (pixelWidth * pixelHeight > MAX_PIXELS) throw new Error(`PNG would be too large: ${size}, the limit is ${MAX_PIXELS / 1e6} megapixels. Use a smaller scale.`);
}

export async function scenePng(scene, theme, { scale = DEFAULT_SCALE } = {}) {
  assertPixelSize(scene, scale);
  const bundled = withBundledFonts(scene, theme, 'PNG');
  const svg = renderSvg(bundled.scene, bundled.theme, { prefix: 'df' });
  const { Resvg } = await loadOptional('@resvg/resvg-js', 'PNG', () => import('@resvg/resvg-js'));
  const image = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: scale },
    font: { loadSystemFonts: false, fontFiles: fontFiles(), defaultFontFamily: 'Arimo' }
  }).render();
  return image.asPng();
}
