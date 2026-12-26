#!/usr/bin/env node
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { document, importMermaid, listThemes, modelSchema, render, renderPdf, renderPng, supportedTypes, validate } from '../lib/forge.mjs';
import { DEFAULT_SCALE, isValidScale, SCALE_RULE } from '../lib/render/png.mjs';

const EXIT_FAILURE = 1;
const EXIT_USAGE = 2;
const DEFAULT_THEME = 'paper';
const STDIO = '-';
const PRODUCERS = {
  html: (model, { theme }) => document(model, { theme }),
  svg: (model, { theme }) => render(model, { theme }),
  png: (model, { theme, scale }) => renderPng(model, { theme, scale }),
  pdf: (model, { theme }) => renderPdf(model, { theme })
};
const FORMATS = Object.keys(PRODUCERS);
const INPUT_FORMATS = ['json', 'mermaid'];
const MERMAID_EXTENSIONS = ['.mmd', '.mermaid'];

const usage = `Diagram Forge

  diagram-forge check <model.json|diagram.mmd|-> [--from json|mermaid] [--title <text>]
  diagram-forge render <model.json|diagram.mmd|-> <output.html|.svg|.png|.pdf|-> [--theme <name>] [--format <kind>] [--scale <n>] [--from json|mermaid] [--title <text>] [--force]
  diagram-forge import <diagram.mmd|-> [model.json|-] [--title <text>] [--force]
  diagram-forge schema
  diagram-forge types

"import" converts a Mermaid flowchart or sequence diagram to a JSON model; "schema" prints the JSON Schema of the model.

Options:
  --theme <name>   one of: ${listThemes().join(', ')} (default ${DEFAULT_THEME})
  --format <kind>  ${FORMATS.join(', ')}; only for stdout output ("-"), otherwise taken from the file extension
  --scale <n>      png only: pixels per diagram unit, ${SCALE_RULE} (default ${DEFAULT_SCALE})
  --from <kind>    json or mermaid; default from the input extension (.mmd and .mermaid are Mermaid, everything else JSON)
  --title <text>   title for Mermaid input; default is the diagram's own title
  --force          replace an existing output file
  -h, --help       show this help
  --version        show the version

"-" reads the model from stdin or writes the artifact to stdout (html unless --format says otherwise).
png needs the optional package @resvg/resvg-js and pdf needs pdfkit; npm installs both by default.
Exit codes: 0 success, 1 failure (bad JSON or Mermaid, invalid model, refused or failed write), 2 usage error.`;

class UsageError extends Error {}

function parseCommandLine() {
  try {
    return parseArgs({
      allowPositionals: true,
      strict: true,
      options: {
        theme: { type: 'string' },
        format: { type: 'string' },
        scale: { type: 'string' },
        from: { type: 'string' },
        title: { type: 'string' },
        force: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean' },
      },
    });
  } catch (error) {
    throw new UsageError(error.message);
  }
}

async function readInput(inputPath) {
  if (inputPath !== STDIO) return readFile(inputPath, 'utf8');
  process.stdin.setEncoding('utf8');
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

function pickInputFormat(command, inputPath, { from, title }) {
  if (from !== undefined && !INPUT_FORMATS.includes(from)) throw new UsageError(`Unsupported --from "${from}"; use ${INPUT_FORMATS.join(' or ')}`);
  if (command === 'import' && from === 'json') throw new UsageError('import reads Mermaid, not JSON');
  const isMermaid = command === 'import' || (from ? from === 'mermaid' : MERMAID_EXTENSIONS.includes(extname(inputPath).toLowerCase()));
  if (title !== undefined && !isMermaid) throw new UsageError('--title only applies to Mermaid input');
  return isMermaid ? 'mermaid' : 'json';
}

async function readModel(inputPath, inputFormat, title) {
  if (inputFormat === 'json') {
    try { return JSON.parse(await readInput(inputPath)); } catch (error) { throw new Error(`Could not read JSON: ${error.message}`); }
  }
  try {
    const { model, warnings } = importMermaid(await readInput(inputPath), { title });
    for (const warning of warnings) console.error(`Warning: ${warning}`);
    return model;
  } catch (error) { throw new Error(`Could not read Mermaid: ${error.message}`); }
}

async function runImport(inputPath, outputPath = STDIO, { from, title, force }) {
  if (outputPath !== STDIO && extname(outputPath).toLowerCase() !== '.json') throw new UsageError('import writes a .json file or "-"');
  const model = await readModel(inputPath, pickInputFormat('import', inputPath, { from, title }), title);
  const json = `${JSON.stringify(model, null, 2)}\n`;
  if (outputPath === STDIO) { process.stdout.write(json); return; }
  await writeArtifact(outputPath, inputPath, json, force);
  console.log(`✓ Wrote ${outputPath} (${model.type})`);
}

async function isSameFile(pathA, pathB) {
  try {
    const [statA, statB] = await Promise.all([stat(pathA), stat(pathB)]);
    return statA.dev === statB.dev && statA.ino === statB.ino;
  } catch { return resolve(pathA) === resolve(pathB); }
}

async function pathExists(filePath) {
  try { await stat(filePath); return true; } catch { return false; }
}

async function writeArtifact(outputPath, inputPath, artifact, force) {
  if (inputPath !== STDIO && await isSameFile(inputPath, outputPath)) {
    throw new Error(`Refusing to overwrite the input file ${inputPath}`);
  }
  if (!force && await pathExists(outputPath)) throw new Error(`${outputPath} already exists; pass --force to replace it`);
  await mkdir(dirname(outputPath), { recursive: true });
  try {
    await writeFile(outputPath, artifact, { flag: force ? 'w' : 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`${outputPath} already exists; pass --force to replace it`);
    throw error;
  }
}

function pickFormat(outputPath, format) {
  if (outputPath === STDIO) {
    if (format !== undefined && !FORMATS.includes(format)) throw new UsageError(`Unsupported --format "${format}"; use ${FORMATS.join(', ')}`);
    return format ?? 'html';
  }
  if (format !== undefined) throw new UsageError('--format only applies to stdout output ("-")');
  const extension = extname(outputPath).toLowerCase();
  if (FORMATS.includes(extension.slice(1))) return extension.slice(1);
  throw new UsageError(`Unsupported output extension "${extension}"; use ${FORMATS.map(kind => `.${kind}`).join(', ')}`);
}

function pickScale(format, scale) {
  if (scale === undefined) return DEFAULT_SCALE;
  if (format !== 'png') throw new UsageError('--scale only applies to png output');
  const parsed = scale.trim() === '' ? NaN : Number(scale);
  if (!isValidScale(parsed)) throw new UsageError(`Invalid --scale "${scale}"; use ${SCALE_RULE}`);
  return parsed;
}

async function main() {
  const { values, positionals } = parseCommandLine();
  if (values.help) { console.log(usage); return; }
  if (values.version) {
    const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    console.log(manifest.version);
    return;
  }
  const [command, inputPath, outputPath] = positionals;
  if (command === 'types' && positionals.length === 1) { console.log(supportedTypes().join('\n')); return; }
  if (command === 'schema' && positionals.length === 1) { console.log(JSON.stringify(modelSchema(), null, 2)); return; }
  if (command === 'import' && [2, 3].includes(positionals.length)) return runImport(inputPath, outputPath, values);
  const expectedArgs = command === 'render' ? 3 : 2;
  if (!['check', 'render'].includes(command) || positionals.length !== expectedArgs) {
    throw new UsageError(command === undefined ? 'Missing command' : `Invalid arguments for "${command}"`);
  }
  const theme = values.theme ?? DEFAULT_THEME;
  if (!listThemes().includes(theme)) throw new UsageError(`Unknown theme "${theme}"; choose one of: ${listThemes().join(', ')}`);
  const format = command === 'render' ? pickFormat(outputPath, values.format) : undefined;
  const scale = pickScale(format, values.scale);
  const inputFormat = pickInputFormat(command, inputPath, values);

  const model = await readModel(inputPath, inputFormat, values.title);
  const errors = validate(model);
  if (errors.length) throw new Error(errors.map(message => `✗ ${message}`).join('\n'));
  if (command === 'check') { console.log(`✓ ${model.type}: ${model.title} is structurally valid`); return; }

  const artifact = await PRODUCERS[format](model, { theme, scale });
  if (outputPath === STDIO) { process.stdout.write(artifact); return; }
  await writeArtifact(outputPath, inputPath, artifact, values.force);
  console.log(`✓ Wrote ${outputPath} (${model.type}, ${theme})`);
}

// A reader such as `head` may close the pipe early; that is not a failure.
process.stdout.on('error', error => {
  if (error.code !== 'EPIPE') throw error;
  process.exit();
});

try {
  await main();
} catch (error) {
  console.error(error.message);
  if (error instanceof UsageError) console.error(`\n${usage}`);
  process.exitCode = error instanceof UsageError ? EXIT_USAGE : EXIT_FAILURE;
}
