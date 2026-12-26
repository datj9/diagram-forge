import test from 'node:test';
import assert from 'node:assert/strict';
import { pathEnd } from '../lib/render/path.mjs';

const degrees = pathData => Math.round(pathEnd(pathData).angle * 180 / Math.PI);
const CASES = [
  ['horizontal line', 'M0 0 L10 0', [10, 0], 0],
  ['implicit line after M, compact numbers', 'M0,0 10-10', [10, -10], -45],
  ['relative h and v', 'm5 5h10v10', [15, 15], 90],
  ['absolute H and V', 'M5 5H0V-3', [0, -3], -90],
  ['cubic uses its second control point', 'M0 0 C 0 50 80 50 100 50', [100, 50], 0],
  ['cubic whose last control point is the end', 'M0 0 C 100 0 100 100 100 100', [100, 100], 90],
  ['relative smooth cubic', 'M10 10 s 0 5 10 5', [20, 15], 0],
  ['quadratic', 'M0 0 Q 50 0 50 50', [50, 50], 90],
  ['smooth quadratic reflects the control point', 'M0 0 Q 10 10 20 0 T 40 0', [40, 0], 45],
  ['T without a preceding Q is a line', 'M0 0 T 10 10', [10, 10], 45],
  ['half circle clockwise', 'M0 0 A 10 10 0 0 1 20 0', [20, 0], 90],
  ['half circle counter-clockwise', 'M0 0 A 10 10 0 0 0 20 0', [20, 0], -90],
  ['quarter arc, short way', 'M0 0 A 10 10 0 0 1 10 10', [10, 10], 90],
  ['large arc', 'M0 0 A 10 10 0 1 1 10 10', [10, 10], 180],
  ['arc radii too small are scaled up', 'M0 0 a 1 1 0 0 1 20 0', [20, 0], 90],
  ['arc without radius is a line', 'M0 0 A 0 5 0 0 1 10 10', [10, 10], 45],
  ['zero-length last segment keeps the direction', 'M0 0 L0 10 L0 10', [0, 10], 90],
  ['closed path ends at its start', 'M0 0 L10 0 L10 10 Z', [0, 0], -135],
  ['exponents', 'M0 0 L1e1 0', [10, 0], 0]
];

for (const [name, pathData, [x, y], angle] of CASES) {
  test(`pathEnd: ${name}`, () => {
    const end = pathEnd(pathData);
    assert.deepEqual([end.x, end.y], [x, y]);
    assert.equal(degrees(pathData), angle);
  });
}

test('pathEnd: empty path, single point and unknown command', () => {
  assert.equal(pathEnd(''), null);
  assert.deepEqual(pathEnd('M3 4'), { x: 3, y: 4, angle: 0 });
  assert.throws(() => pathEnd('M0 0 B 1 1'), /Unsupported path command "B"/);
});
