import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { modelSchema } from '../lib/forge.mjs';

const cliPath = fileURLToPath(new URL('../bin/diagram-forge.mjs', import.meta.url));
const source = 'graph TD\nA[App] -.-> B[API]\n';
const runCli = (args, input) => spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8', input });

function makeWorkspace(name = 'flow.mmd') {
  const directory = mkdtempSync(join(tmpdir(), 'diagram-forge-input-'));
  const sourcePath = join(directory, name);
  writeFileSync(sourcePath, source);
  return { directory, sourcePath };
}

test('check and render read .mmd and .mermaid files and warn on stderr', () => {
  for (const name of ['flow.mmd', 'flow.mermaid', 'FLOW.MMD']) {
    const { directory, sourcePath } = makeWorkspace(name);
    const check = runCli(['check', sourcePath, '--title', 'My flow']);
    assert.equal(check.status, 0, check.stderr);
    assert.equal(check.stdout, '✓ architecture: My flow is structurally valid\n');
    assert.equal(check.stderr, 'Warning: line 2: dotted and thick links are drawn as plain arrows.\n');
    const outputPath = join(directory, 'out.svg');
    assert.equal(runCli(['render', sourcePath, outputPath]).status, 0);
    assert.match(readFileSync(outputPath, 'utf8'), /^<svg[\s\S]*Flowchart[\s\S]*App/);
  }
});

test('stdin is JSON unless --from mermaid', () => {
  const rendered = runCli(['render', '-', '-', '--from', 'mermaid', '--format', 'svg'], source);
  assert.equal(rendered.status, 0, rendered.stderr);
  assert.match(rendered.stdout, /^<svg/);
  const misread = runCli(['check', '-'], source);
  assert.equal(misread.status, 1);
  assert.match(misread.stderr, /Could not read JSON/);
});

test('import prints a model that check accepts', () => {
  const { sourcePath } = makeWorkspace();
  const expected = { type: 'architecture', title: 'T', nodes: [{ id: 'A', label: 'App' }, { id: 'B', label: 'API' }], edges: [{ from: 'A', to: 'B' }] };
  const fromFile = runCli(['import', sourcePath, '--title', 'T']);
  assert.equal(fromFile.status, 0);
  assert.deepEqual(JSON.parse(fromFile.stdout), expected);
  const fromStdin = runCli(['import', '-', '-', '--title', 'T'], source);
  assert.equal(fromStdin.stdout, fromFile.stdout);
  assert.equal(runCli(['check', '-'], fromStdin.stdout).status, 0);
});

test('import writes a file, refuses to replace it without --force and never replaces its input', () => {
  const { directory, sourcePath } = makeWorkspace();
  const outputPath = join(directory, 'nested', 'model.json');
  assert.equal(runCli(['import', sourcePath, outputPath]).status, 0);
  const refused = runCli(['import', sourcePath, outputPath]);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /--force/);
  assert.equal(runCli(['import', sourcePath, outputPath, '--force']).status, 0);
  assert.equal(JSON.parse(readFileSync(outputPath, 'utf8')).nodes.length, 2);
  const samePath = join(directory, 'flow.json');
  writeFileSync(samePath, source);
  const overwrite = runCli(['import', samePath, samePath, '--force']);
  assert.equal(overwrite.status, 1);
  assert.match(overwrite.stderr, /input file/);
  assert.equal(readFileSync(samePath, 'utf8'), source);
});

test('Mermaid errors exit 1 with the line and write nothing', () => {
  const { directory, sourcePath } = makeWorkspace();
  writeFileSync(sourcePath, 'graph TD\nA --> B\nA ??? B');
  const outputPath = join(directory, 'model.json');
  const result = runCli(['import', sourcePath, outputPath]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^Could not read Mermaid: line 3: /);
  assert.equal(existsSync(outputPath), false);
  assert.match(runCli(['check', join(directory, 'missing.mmd')]).stderr, /Could not read Mermaid: ENOENT/);
});

test('wrong input options are usage errors', () => {
  const { directory, sourcePath } = makeWorkspace();
  for (const args of [
    ['check', '-', '--from', 'yaml'],
    ['check', '-', '--title', 'x'],
    ['import', sourcePath, '--from', 'json'],
    ['import', sourcePath, join(directory, 'out.svg')],
    ['import'],
    ['schema', 'extra']
  ]) assert.equal(runCli(args, '{}').status, 2, args.join(' '));
});

test('schema prints the JSON Schema', () => {
  const result = runCli(['schema']);
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), modelSchema());
});
