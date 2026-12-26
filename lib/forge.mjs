import { layoutHeader } from './layout/header.mjs';
import { renderHtml } from './render/html.mjs';
import { renderSvg } from './render/svg.mjs';
import { rect } from './scene.mjs';
import { resolveTheme } from './themes.mjs';
import { supportedTypes, typeFor } from './types/registry.mjs';
import { checkOptionalText, hasText, isPlainObject } from './validation.mjs';

export { importMermaid, MermaidError } from './import/mermaid.mjs';
export { modelSchema } from './schema.mjs';
export { listThemes, THEMES, validateTheme } from './themes.mjs';
export { supportedTypes } from './types/registry.mjs';

const hashText = text => {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return (hash >>> 0).toString(36);
};

export function validate(model) {
  if (!isPlainObject(model)) return ['Model must be a JSON object.'];
  const errors = [];
  const type = typeFor(model.type);
  if (!type) errors.push(`Unsupported type ${typeof model.type === 'object' && model.type ? '(not text)' : `"${String(model.type)}"`}. Supported: ${supportedTypes().join(', ')}.`);
  if (!hasText(model.title)) errors.push('A title is required.');
  checkOptionalText(model, 'model', ['subtitle'], errors);
  type?.validate(model, errors);
  return errors;
}

export function buildScene(model, { lang = 'en' } = {}) {
  const errors = validate(model);
  if (errors.length) throw new Error(errors.join('\n'));
  const type = typeFor(model.type);
  const header = layoutHeader(model);
  const { width, height, elements } = type.layout(model, { offset: header.offset });
  return {
    width,
    height,
    lang,
    title: String(model.title),
    description: [...(model.subtitle ? [String(model.subtitle)] : []), type.describe(model)].join(' '),
    elements: [
      rect({ x: 0, y: 0, width, height, fill: 'bg' }),
      rect({ x: 32, y: 28, width: width - 64, height: height - 56, radius: 'panel', fill: 'panel', stroke: 'line' }),
      ...header.elements,
      ...elements
    ]
  };
}

export function render(model, { theme = 'paper', lang = 'en' } = {}) {
  const tokens = resolveTheme(theme);
  const scene = buildScene(model, { lang });
  return renderSvg(scene, tokens, { prefix: `df-${hashText(JSON.stringify([model, theme]))}` });
}

export function document(model, { theme = 'paper', lang = 'en' } = {}) {
  return renderHtml(render(model, { theme, lang }), { title: model.title, lang, theme: resolveTheme(theme) });
}

export async function renderPng(model, { theme = 'paper', lang = 'en', scale } = {}) {
  const tokens = resolveTheme(theme);
  const { scenePng } = await import('./render/png.mjs');
  return scenePng(buildScene(model, { lang }), tokens, { scale });
}

export async function renderPdf(model, { theme = 'paper', lang = 'en' } = {}) {
  const tokens = resolveTheme(theme);
  const { scenePdf } = await import('./render/pdf.mjs');
  return scenePdf(buildScene(model, { lang }), tokens);
}
