import { isPlainObject } from './validation.mjs';

const BASE = {
  fonts: { title: 'Georgia, serif', body: 'Arial, Helvetica, sans-serif' },
  radii: { panel: 26, card: 13, tile: 16, bar: 14 },
  strokes: { edge: 2.5, card: 2 }
};

const defineTheme = colors => Object.freeze({
  colors: Object.freeze(colors),
  fonts: Object.freeze(BASE.fonts),
  radii: Object.freeze(BASE.radii),
  strokes: Object.freeze(BASE.strokes)
});

export const THEMES = Object.freeze({
  paper: defineTheme({ bg: '#f7f4ed', panel: '#fffdf8', ink: '#17211d', muted: '#67726c', line: '#c9d0c5', accent: '#126b5a', accent2: '#b4541f', accent3: '#7756b4' }),
  midnight: defineTheme({ bg: '#101716', panel: '#18211f', ink: '#ecf4ee', muted: '#afbeb5', line: '#3c4c46', accent: '#66d0ad', accent2: '#ffab70', accent3: '#bba3ff' }),
  ocean: defineTheme({ bg: '#eef6fb', panel: '#fbfdff', ink: '#102b3b', muted: '#597282', line: '#bfd1dc', accent: '#087e8b', accent2: '#b4541f', accent3: '#6856a5' }),
  ember: defineTheme({ bg: '#211412', panel: '#301d1a', ink: '#fff1e9', muted: '#d8bcb0', line: '#68473d', accent: '#ff8a4c', accent2: '#ffd166', accent3: '#d986c4' })
});

const isColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const isFontStack = value => typeof value === 'string' && /^[\w\s,'-]+$/.test(value) && value.trim() !== '';
const isSize = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;

const TOKEN_RULES = {
  colors: { isValid: isColor, expected: 'a #rrggbb colour' },
  fonts: { isValid: isFontStack, expected: 'a font-family list' },
  radii: { isValid: isSize, expected: 'a finite number >= 0' },
  strokes: { isValid: isSize, expected: 'a finite number >= 0' }
};

export function validateTheme(tokens) {
  if (!isPlainObject(tokens)) return ['Theme must be an object.'];
  const unknownSections = Object.keys(tokens).filter(section => !Object.hasOwn(TOKEN_RULES, section)).map(section => `Unknown theme section "${section}".`);
  const tokenErrors = Object.entries(TOKEN_RULES).flatMap(([section, { isValid, expected }]) => {
    const given = tokens[section];
    if (!isPlainObject(given)) return [`Theme needs a ${section} object.`];
    const names = Object.keys(THEMES.paper[section]);
    return [
      ...names.filter(name => !Object.hasOwn(given, name) || !isValid(given[name])).map(name => `Theme ${section}.${name} must be ${expected}.`),
      ...Object.keys(given).filter(name => !names.includes(name)).map(name => `Unknown theme token ${section}.${name}.`)
    ];
  });
  return [...unknownSections, ...tokenErrors];
}

export const listThemes = () => Object.keys(THEMES);

export function resolveTheme(theme = 'paper') {
  if (isPlainObject(theme)) {
    const errors = validateTheme(theme);
    if (errors.length) throw new Error(errors.join('\n'));
    return theme;
  }
  if (typeof theme !== 'string' || !Object.hasOwn(THEMES, theme)) throw new Error(`Unknown theme "${String(theme)}". Available: ${listThemes().join(', ')}.`);
  return THEMES[theme];
}
