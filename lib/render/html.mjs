import { escapeMarkup } from './svg.mjs';

export function renderHtml(svg, { title, lang, theme }) {
  const style = `body{margin:0;padding:16px;min-height:100vh;box-sizing:border-box;background:${theme.colors.bg}}.frame{max-width:1200px;margin:0 auto;overflow-x:auto}svg{display:block;width:100%;min-width:760px;height:auto}@media print{body{background:#fff;padding:0}.frame{max-width:none;overflow:visible}svg{min-width:0}}`;
  return `<!doctype html><html lang="${escapeMarkup(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeMarkup(title)} · Diagram Forge</title><style>${style}</style></head><body><div class="frame">${svg}</div></body></html>`;
}
