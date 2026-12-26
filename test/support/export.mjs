import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

export const cliPath = fileURLToPath(new URL('../../bin/diagram-forge.mjs', import.meta.url));
const blockerUrl = new URL('./block-packages.mjs', import.meta.url).href;

export const pngSize = png => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });

export function pixelsOf(png) {
  const { width, height } = pngSize(png);
  const page = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><image width="${width}" height="${height}" href="data:image/png;base64,${png.toString('base64')}"/></svg>`;
  return new Resvg(page).render().pixels;
}

/** The type's fixture, with characters the bundled fonts cannot draw replaced. */
export const exportableFixture = type => JSON.parse(readFileSync(new URL(`../fixtures/${type}.json`, import.meta.url), 'utf8')
  .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Emoji_Presentation}]/gu, 'x'));

export const runNode = (args, { blockedPackages, ...options } = {}) => spawnSync(process.execPath, [...(blockedPackages ? ['--import', blockerUrl] : []), ...args], {
  env: { ...process.env, ...(blockedPackages ? { BLOCKED_PACKAGES: blockedPackages.join(',') } : {}) },
  maxBuffer: 64 * 1024 * 1024,
  ...options
});
