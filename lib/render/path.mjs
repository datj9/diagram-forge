const PARAMETER_COUNT = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const TOKENS = /([a-z])|([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/gi;

function parseSegments(pathData) {
  const segments = [];
  for (const [, letter, number] of pathData.matchAll(TOKENS)) {
    if (letter) segments.push({ letter, values: [] });
    else segments.at(-1)?.values.push(Number(number));
  }
  return segments.flatMap(({ letter, values }) => {
    const command = letter.toUpperCase();
    const count = PARAMETER_COUNT[command];
    if (count === undefined) throw new Error(`Unsupported path command "${letter}".`);
    if (!count) return [{ command, isRelative: false, values }];
    return Array.from({ length: Math.floor(values.length / count) }, (_, index) => ({
      command: command === 'M' && index ? 'L' : command,
      isRelative: letter !== command,
      values: values.slice(index * count, (index + 1) * count)
    }));
  });
}

// A point just behind the end of an elliptical arc, on its tangent (SVG 2 appendix B.2.4).
function beforeArcEnd(start, [radiusX, radiusY, degrees, isLarge, isSweep], end) {
  const angle = degrees * Math.PI / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [halfX, halfY] = [(start.x - end.x) / 2, (start.y - end.y) / 2];
  if (!radiusX || !radiusY || (!halfX && !halfY)) return start;
  const localX = cos * halfX + sin * halfY;
  const localY = -sin * halfX + cos * halfY;
  const grow = Math.max(1, Math.hypot(localX / radiusX, localY / radiusY));
  const [rx, ry] = [Math.abs(radiusX) * grow, Math.abs(radiusY) * grow];
  const spread = (rx * localY) ** 2 + (ry * localX) ** 2;
  const factor = Math.sqrt(Math.max(0, ((rx * ry) ** 2 - spread) / spread)) * (isLarge === isSweep ? -1 : 1);
  const unitX = (-localX - factor * rx * localY / ry) / rx;
  const unitY = (-localY + factor * ry * localX / rx) / ry;
  const turn = isSweep ? 1 : -1;
  const [tangentX, tangentY] = [-unitY * rx * turn, unitX * ry * turn];
  return { x: end.x - (cos * tangentX - sin * tangentY), y: end.y - (sin * tangentX + cos * tangentY) };
}

function segmentPoints({ command, isRelative, values }, { pen, start, control, previous }) {
  const origin = isRelative ? pen : { x: 0, y: 0 };
  if (command === 'Z') return [start];
  if (command === 'H') return [{ x: origin.x + values[0], y: pen.y }];
  if (command === 'V') return [{ x: pen.x, y: origin.y + values[0] }];
  if (command === 'A') {
    const end = { x: origin.x + values[5], y: origin.y + values[6] };
    return [beforeArcEnd(pen, values, end), end];
  }
  const points = [];
  for (let index = 0; index < values.length; index += 2) points.push({ x: origin.x + values[index], y: origin.y + values[index + 1] });
  if (command === 'T') {
    const isSmooth = previous === 'Q' || previous === 'T';
    return [isSmooth ? { x: 2 * pen.x - control.x, y: 2 * pen.y - control.y } : pen, ...points];
  }
  return points;
}

/** End point and direction (radians) of a path, as SVG orients an end marker; null for an empty path. */
export function pathEnd(pathData) {
  let pen = { x: 0, y: 0 };
  let start = pen;
  let control = pen;
  let previous = null;
  const visited = [];
  for (const segment of parseSegments(pathData)) {
    const points = segmentPoints(segment, { pen, start, control, previous });
    visited.push(...points);
    control = points.at(-2) ?? pen;
    pen = points.at(-1);
    if (segment.command === 'M') start = pen;
    previous = segment.command;
  }
  if (!visited.length) return null;
  const behind = visited.findLast(point => Math.hypot(point.x - pen.x, point.y - pen.y) > 1e-6);
  return { ...pen, angle: behind ? Math.atan2(pen.y - behind.y, pen.x - behind.x) : 0 };
}
