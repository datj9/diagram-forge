import { spawn } from 'node:child_process';
import { once } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPdf, renderPng } from '../lib/forge.mjs';
import { cliPath, exportableFixture, pngSize, runNode } from './support/export.mjs';

const model = exportableFixture('architecture');
const STARTS = { png: '\x89PNG', pdf: '%PDF' };

function makeWorkspace(content = model) {
  const directory = mkdtempSync(join(tmpdir(), 'diagram-forge-export-'));
  const modelPath = join(directory, 'model.json');
  writeFileSync(modelPath, JSON.stringify(content));
  return { directory, modelPath };
}

const runCli = (args, options) => {
  const result = runNode([cliPath, ...args], options);
  return { ...result, stderr: result.stderr.toString(), message: result.stdout.toString() };
};

test('cli files, cli stdout and the library give the same bytes in separate processes', async () => {
  const { directory, modelPath } = makeWorkspace();
  const expected = { png: await renderPng(model, { theme: 'ember' }), pdf: await renderPdf(model, { theme: 'ember' }) };
  for (const format of ['png', 'pdf']) {
    const outputPath = join(directory, 'nested', `out.${format.toUpperCase()}`);
    const written = runCli(['render', modelPath, outputPath, '--theme', 'ember']);
    assert.equal(written.status, 0, written.stderr);
    assert.match(written.message, /Wrote .*\(architecture, ember\)/);
    const bytes = readFileSync(outputPath);
    assert.equal(bytes.subarray(0, 4).toString('latin1'), STARTS[format]);
    assert.ok(bytes.equals(expected[format]), `${format} file`);
    const piped = runCli(['render', '-', '-', '--format', format, '--theme', 'ember'], { input: JSON.stringify(model), env: { ...process.env, TZ: 'Asia/Tokyo', LANG: 'de_DE' } });
    assert.equal(piped.status, 0, piped.stderr);
    assert.ok(piped.stdout.equals(expected[format]), `${format} stdout`);
  }
});

test('--scale sets the png size', () => {
  const { directory, modelPath } = makeWorkspace();
  const outputPath = join(directory, 'out.png');
  assert.equal(runCli(['render', modelPath, outputPath, '--scale', '1.5']).status, 0);
  assert.deepEqual(pngSize(readFileSync(outputPath)), { width: 1800, height: 720 });
});

test('bad --scale and --format values are usage errors that write nothing', () => {
  const { directory, modelPath } = makeWorkspace();
  const cases = [
    [['out.png', '--scale', '0'], /Invalid --scale "0"/],
    [['out.png', '--scale', 'big'], /Invalid --scale "big"/],
    [['out.png', '--scale', ''], /Invalid --scale ""/],
    [['out.png', '--scale', '11'], /at most 10/],
    [['out.svg', '--scale', '2'], /--scale only applies to png/],
    [['out.pdf', '--scale', '2'], /--scale only applies to png/],
    [['out.png', '--format', 'png'], /--format only applies to stdout/]
  ];
  for (const [[name, ...flags], expected] of cases) {
    const result = runCli(['render', modelPath, join(directory, name), ...flags]);
    assert.equal(result.status, 2, `${name} ${flags}`);
    assert.match(result.stderr, expected);
  }
  assert.equal(runCli(['render', modelPath, '-', '--format', 'gif']).status, 2);
  assert.equal(runCli(['check', modelPath, '--scale', '2']).status, 2);
  assert.deepEqual(readdirSync(directory), ['model.json']);
});

test('binary output keeps the overwrite rules', () => {
  const { directory, modelPath } = makeWorkspace();
  for (const format of ['png', 'pdf']) {
    const outputPath = join(directory, `out.${format}`);
    writeFileSync(outputPath, 'precious');
    const refused = runCli(['render', modelPath, outputPath]);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /--force/);
    assert.equal(readFileSync(outputPath, 'utf8'), 'precious');
    assert.equal(runCli(['render', modelPath, outputPath, '--force']).status, 0);
    assert.equal(readFileSync(outputPath).subarray(0, 4).toString('latin1'), STARTS[format]);
    const inputPath = join(directory, `input.${format}`);
    writeFileSync(inputPath, JSON.stringify(model));
    const self = runCli(['render', inputPath, inputPath, '--force']);
    assert.equal(self.status, 1);
    assert.match(self.stderr, /input file/);
  }
});

test('undrawable text and missing packages exit 1 before a directory is made', () => {
  const { directory, modelPath } = makeWorkspace();
  const emoji = makeWorkspace({ ...model, title: 'Rocket 🚀' });
  for (const [format, packageName] of [['png', '@resvg/resvg-js'], ['pdf', 'pdfkit']]) {
    const outputPath = join(directory, 'nested', `out.${format}`);
    const undrawable = runCli(['render', emoji.modelPath, outputPath]);
    assert.equal(undrawable.status, 1);
    assert.match(undrawable.stderr, /cannot draw "🚀" \(U\+1F680\)/);
    const missing = runCli(['render', modelPath, outputPath], { blockedPackages: [packageName] });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, new RegExp(`npm install ${packageName}`));
  }
  assert.equal(existsSync(join(directory, 'nested')), false);
  assert.equal(runCli(['render', modelPath, join(directory, 'out.svg')], { blockedPackages: ['@resvg/resvg-js', 'pdfkit'] }).status, 0);
});

test('a reader that closes stdout early does not cause a stack trace', async () => {
  const child = spawn(process.execPath, [cliPath, 'render', fileURLToPath(new URL('./fixtures/architecture.json', import.meta.url)), '-', '--format', 'png', '--scale', '4']);
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  child.stdout.destroy();
  const [status] = await once(child, 'close');
  assert.equal(stderr, '');
  assert.equal(status, 0);
});
