import { CHAR_PX, measure, wrapLines } from './text.mjs';

const TYPES = new Set(['architecture', 'dataflow', 'workflow', 'sequence', 'lifecycle', 'timeline', 'roadmap', 'hierarchy', 'journey', 'comparison', 'matrix', 'chart']);
const GRAPH_TYPES = new Set(['architecture', 'dataflow', 'workflow', 'sequence', 'lifecycle', 'hierarchy', 'journey']);
const EDITORIAL_TYPES = new Set(['timeline', 'roadmap', 'comparison', 'matrix', 'chart']);
const MAX_ITEMS = 10;
const FONT = 'Arial, Helvetica, sans-serif';
const CARD_HEIGHT = 58;
const CARD_GAP = 46;
const CARD_LINE_HEIGHT = 18;
const CARD_TEXT_INSET = 49;
const ROW_MIN_PITCH = 250;
const SAME_COLUMN_GAP = CARD_GAP;

const THEMES = {
  paper: { bg: '#f7f4ed', panel: '#fffdf8', ink: '#17211d', muted: '#67726c', line: '#c9d0c5', accent: '#126b5a', accent2: '#b4541f', accent3: '#7756b4' },
  midnight: { bg: '#101716', panel: '#18211f', ink: '#ecf4ee', muted: '#afbeb5', line: '#3c4c46', accent: '#66d0ad', accent2: '#ffab70', accent3: '#bba3ff' },
  ocean: { bg: '#eef6fb', panel: '#fbfdff', ink: '#102b3b', muted: '#597282', line: '#bfd1dc', accent: '#087e8b', accent2: '#b4541f', accent3: '#6856a5' },
  ember: { bg: '#211412', panel: '#301d1a', ink: '#fff1e9', muted: '#d8bcb0', line: '#68473d', accent: '#ff8a4c', accent2: '#ffd166', accent3: '#d986c4' }
};

export const listThemes = () => Object.keys(THEMES);

function themeFor(name) {
  if (typeof name !== 'string' || !Object.hasOwn(THEMES, name)) throw new Error(`Unknown theme "${String(name)}". Available: ${listThemes().join(', ')}.`);
  return THEMES[name];
}

const esc = (value = '') => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const palette = (theme, index) => [theme.accent, theme.accent2, theme.accent3][index % 3];
const hashText = text => {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return (hash >>> 0).toString(36);
};

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isValidId = id => (typeof id === 'string' && id.trim() !== '') || (typeof id === 'number' && Number.isFinite(id));
const hasText = value => (typeof value === 'string' && value.trim() !== '') || (typeof value === 'number' && Number.isFinite(value));
const itemsOf = model => {
  const source = model.items ?? model.rows ?? model.series;
  return Array.isArray(source) ? source : [];
};
const itemsKey = model => (model.items != null ? 'items' : model.rows != null ? 'rows' : 'series');

function validateNodes(model, errors) {
  const ids = new Set();
  if (model.nodes != null && !Array.isArray(model.nodes)) {
    errors.push('nodes must be an array.');
    return ids;
  }
  (model.nodes ?? []).forEach((node, index) => {
    if (!isPlainObject(node)) return errors.push(`nodes[${index}] must be an object.`);
    if (!isValidId(node.id) || !hasText(node.label)) errors.push(`nodes[${index}] needs an id and label.`);
    if (node.group != null && typeof node.group !== 'string') errors.push(`nodes[${index}].group must be a string.`);
    if (isValidId(node.id)) {
      if (ids.has(node.id)) errors.push(`Duplicate node id "${node.id}" at nodes[${index}].`);
      ids.add(node.id);
    }
  });
  return ids;
}

function validateEdges(model, ids, errors) {
  if (model.edges != null && !Array.isArray(model.edges)) return errors.push('edges must be an array.');
  (model.edges ?? []).forEach((edge, index) => {
    if (!isPlainObject(edge)) return errors.push(`edges[${index}] must be an object.`);
    if (!isValidId(edge.from) || !isValidId(edge.to)) return errors.push(`edges[${index}] needs from and to.`);
    if (edge.from === edge.to) return errors.push(`edges[${index}] is a self-loop on "${edge.from}"; self-loops are not supported.`);
    if (!ids.has(edge.from) || !ids.has(edge.to)) errors.push(`edges[${index}] ${edge.from} → ${edge.to} references an unknown node.`);
  });
}

function validateItems(model, errors) {
  const key = itemsKey(model);
  const source = model.items ?? model.rows ?? model.series;
  if (source != null && !Array.isArray(source)) return errors.push(`${key} must be an array.`);
  if (!itemsOf(model).length) return errors.push(`${model.type} needs items, rows, or series.`);
  if (source.length > MAX_ITEMS) errors.push(`${model.type} supports at most ${MAX_ITEMS} items.`);
  source.forEach((item, index) => {
    if (!isPlainObject(item)) return errors.push(`${key}[${index}] must be an object.`);
    if (item.value != null && !(typeof item.value === 'number' && Number.isFinite(item.value) && item.value >= 0)) errors.push(`${key}[${index}].value must be a finite number >= 0.`);
  });
}

export function validate(model) {
  if (!isPlainObject(model)) return ['Model must be a JSON object.'];
  const errors = [];
  if (!TYPES.has(model.type)) errors.push(`Unsupported type "${String(model.type)}". Supported: ${[...TYPES].join(', ')}.`);
  if (!String(model.title ?? '').trim()) errors.push('A title is required.');
  const ids = validateNodes(model, errors);
  validateEdges(model, ids, errors);
  if (GRAPH_TYPES.has(model.type) && (!Array.isArray(model.nodes) || model.nodes.length < 2)) errors.push(`${model.type} needs at least two nodes.`);
  if (EDITORIAL_TYPES.has(model.type)) validateItems(model, errors);
  return errors;
}

function describe(model) {
  const parts = [];
  if (model.subtitle) parts.push(String(model.subtitle));
  if (GRAPH_TYPES.has(model.type)) {
    const nodes = model.nodes ?? [];
    const labelById = new Map(nodes.map(node => [node.id, node.label]));
    parts.push(`${model.type} diagram. Nodes: ${nodes.map(node => node.label).join(', ')}.`);
    const edges = (model.edges ?? []).map(edge => `${labelById.get(edge.from)} → ${labelById.get(edge.to)}${edge.label ? ` (${edge.label})` : ''}`);
    if (edges.length) parts.push(`Connections: ${edges.join('; ')}.`);
  } else {
    const entries = itemsOf(model).map((item, index) => `${item.label ?? item.name ?? `Item ${index + 1}`}${item.detail ? `: ${item.detail}` : ''}`);
    parts.push(`${model.type} diagram. Items: ${entries.join('; ')}.`);
  }
  return parts.join(' ');
}

const HEADER_MAX_PX = 1060;
const TITLE_LINE_HEIGHT = 40;
const SUBTITLE_LINE_HEIGHT = 20;

function layoutHeader(model) {
  const title = wrapLines(model.title, HEADER_MAX_PX, CHAR_PX.title, 2).lines;
  const subtitle = wrapLines(model.subtitle || 'Diagram Forge · deterministic visual communication', HEADER_MAX_PX, CHAR_PX.subtitle, 2).lines;
  return { title, subtitle, offset: (title.length - 1) * TITLE_LINE_HEIGHT + (subtitle.length - 1) * SUBTITLE_LINE_HEIGHT };
}

function svgShell({ model, theme, body, header, width = 1200, height = 720, prefix, lang }) {
  const subtitleY = 123 + (header.title.length - 1) * TITLE_LINE_HEIGHT;
  const title = fittedText({ lines: header.title, textX: 76, textY: 92, lineHeight: TITLE_LINE_HEIGHT, room: HEADER_MAX_PX, pxPerChar: CHAR_PX.title, attributes: `font-family="Georgia, serif" font-size="34" fill="${theme.ink}" font-weight="700"` });
  const subtitle = fittedText({ lines: header.subtitle, textX: 78, textY: subtitleY, lineHeight: SUBTITLE_LINE_HEIGHT, room: HEADER_MAX_PX, pxPerChar: CHAR_PX.subtitle, attributes: `font-family="${FONT}" font-size="15" fill="${theme.muted}"` });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" lang="${esc(lang)}" xml:lang="${esc(lang)}" role="img" aria-labelledby="${prefix}-title ${prefix}-desc">
<title id="${prefix}-title">${esc(model.title)}</title><desc id="${prefix}-desc">${esc(describe(model))}</desc>
<rect width="${width}" height="${height}" fill="${theme.bg}"/><rect x="32" y="28" width="${width - 64}" height="${height - 56}" rx="26" fill="${theme.panel}" stroke="${theme.line}"/>
${title}
${subtitle}
${body}</svg>`;
}

function groupNodes(nodes) {
  const membersByGroup = new Map();
  for (const node of nodes) {
    const group = node.group || 'System';
    if (!membersByGroup.has(group)) membersByGroup.set(group, []);
    membersByGroup.get(group).push(node);
  }
  return [...membersByGroup.entries()];
}

function sizeCard(label, columnGap) {
  const maxWidth = Math.min(268, columnGap - 64);
  const { lines, truncated } = wrapLines(label, maxWidth - CARD_TEXT_INSET, CHAR_PX.card);
  const widest = Math.max(...lines.map(line => measure(line, CHAR_PX.card)));
  const w = Math.round(Math.max(132, Math.min(maxWidth, 51 + widest)) * 10) / 10;
  return { w, h: CARD_HEIGHT + (lines.length - 1) * CARD_LINE_HEIGHT, lines, truncated, label: String(label) };
}

function layoutGraph(nodes, theme, top) {
  const groups = groupNodes(nodes);
  const columns = Math.max(2, Math.min(4, groups.length));
  const columnGap = Math.min(400, 810 / Math.max(1, columns - 1));
  const sized = groups.map(([, members]) => members.map(node => ({ node, size: sizeCard(node.label, columnGap) })));
  const colWidths = Array(columns).fill(0);
  sized.forEach((members, index) => {
    for (const member of members) colWidths[index % columns] = Math.max(colWidths[index % columns], member.size.w);
  });
  const colX = Array.from({ length: columns }, (_, column) => 90 + column * columnGap);
  const positions = new Map();
  const groupLabels = [];
  let rowTop = top;
  for (let rowStart = 0; rowStart < groups.length; rowStart += columns) {
    const rowGroups = groups.slice(rowStart, rowStart + columns);
    let tallest = 0;
    rowGroups.forEach(([group, members], columnIndex) => {
      const x = colX[columnIndex];
      const groupIndex = rowStart + columnIndex;
      const width = colWidths[columnIndex];
      groupLabels.push({ group, x, y: rowTop - 25, color: palette(theme, groupIndex) });
      let y = rowTop;
      members.forEach((node, memberIndex) => {
        const size = sized[rowStart + columnIndex][memberIndex].size;
        positions.set(node.id, { ...size, x, y, w: width, color: palette(theme, groupIndex), column: columnIndex });
        y += size.h + CARD_GAP;
      });
      tallest = Math.max(tallest, y - CARD_GAP - rowTop);
    });
    rowTop += Math.max(ROW_MIN_PITCH, tallest + 90);
  }
  const colRight = colX.map((x, column) => x + colWidths[column]);
  return { positions, groupLabels, colX, colRight, width: 1200 };
}

const CORNER = 8;
const LANE = 9;
const ARROW_CLEARANCE = 22;
const round = value => Math.round(value * 10) / 10;

function elbowPath(points) {
  let d = `M${round(points[0][0])} ${round(points[0][1])}`;
  for (let index = 1; index < points.length - 1; index++) {
    const [px, py] = points[index - 1], [cx, cy] = points[index], [nx, ny] = points[index + 1];
    const r = Math.min(CORNER, Math.hypot(cx - px, cy - py) / 2, Math.hypot(nx - cx, ny - cy) / 2);
    if (r < 0.5) continue;
    const inX = cx - Math.sign(cx - px) * r, inY = cy - Math.sign(cy - py) * r;
    const outX = cx + Math.sign(nx - cx) * r, outY = cy + Math.sign(ny - cy) * r;
    d += ` L${round(inX)} ${round(inY)} Q${round(cx)} ${round(cy)}, ${round(outX)} ${round(outY)}`;
  }
  const [lx, ly] = points[points.length - 1];
  return `${d} L${round(lx)} ${round(ly)}`;
}

const segmentHitsCard = (cards, ignore, [x1, y1], [x2, y2]) => cards.some(card => {
  if (ignore.includes(card)) return false;
  const left = Math.min(x1, x2), right = Math.max(x1, x2), top = Math.min(y1, y2), bottom = Math.max(y1, y2);
  return left < card.x + card.w + 2 && right > card.x - 2 && top < card.y + card.h + 2 && bottom > card.y - 2;
});
const routeHits = (cards, ignore, points) => points.slice(1).reduce((hits, point, index) => hits + (segmentHitsCard(cards, ignore, points[index], point) ? 1 : 0), 0);

function labelSpot(points, text, cards, otherSegments, taken) {
  const width = String(text).length * 6.6 + 8;
  const box = spot => {
    const left = spot.anchor === 'middle' ? spot.x - width / 2 : spot.anchor === 'end' ? spot.x - width : spot.x;
    return { left, right: left + width, top: spot.y - 11, bottom: spot.y + 3 };
  };
  const area = (r, l, t, b) => Math.max(0, r - l) * Math.max(0, b - t);
  const penalty = spot => {
    const at = box(spot);
    const onCards = cards.reduce((sum, card) => sum + area(Math.min(at.right, card.x + card.w), Math.max(at.left, card.x), Math.max(at.top, card.y), Math.min(at.bottom, card.y + card.h)), 0);
    const onLabels = taken.reduce((sum, other) => sum + area(Math.min(at.right, other.right), Math.max(at.left, other.left), Math.max(at.top, other.top), Math.min(at.bottom, other.bottom)), 0);
    const onEdges = otherSegments.reduce((sum, [[x1, y1], [x2, y2]]) => {
      const inX = Math.min(at.right, Math.max(x1, x2)) - Math.max(at.left, Math.min(x1, x2));
      const inY = Math.min(at.bottom, Math.max(y1, y2)) - Math.max(at.top, Math.min(y1, y2));
      return sum + (inX >= 0 && inY >= 0 ? Math.max(inX, inY, 1) : 0);
    }, 0);
    return onCards * 4 + onLabels * 4 + onEdges * 30;
  };
  const spots = [];
  const segments = segmentsOf(points).sort(([p, q], [r, t]) => Math.hypot(t[0] - r[0], t[1] - r[1]) - Math.hypot(q[0] - p[0], q[1] - p[1]));
  for (const [[x1, y1], [x2, y2]] of segments) {
    if (y1 === y2 && Math.abs(x2 - x1) >= width) for (const t of [0.5, 0.3, 0.7]) spots.push({ x: x1 + (x2 - x1) * t, y: y1 - 7, anchor: 'middle' }, { x: x1 + (x2 - x1) * t, y: y1 + 15, anchor: 'middle' });
    if (x1 === x2 && Math.abs(y2 - y1) >= 18) for (const t of [0.5, 0.3, 0.7]) spots.push({ x: x1 + 7, y: y1 + (y2 - y1) * t + 4, anchor: 'start' }, { x: x1 - 7, y: y1 + (y2 - y1) * t + 4, anchor: 'end' });
  }
  const [first, last] = [points[0], points[points.length - 1]];
  spots.push({ x: (first[0] + last[0]) / 2, y: (first[1] + last[1]) / 2 - 8, anchor: 'middle' });
  const scored = spots.map(spot => ({ spot, cost: penalty(spot) }));
  const best = scored.reduce((pick, entry) => (entry.cost < pick.cost - 0.5 ? entry : pick)).spot;
  taken.push(box(best));
  return best;
}

function assignPorts(edges, positions, sideOf) {
  const bySide = new Map();
  edges.forEach((edge, index) => {
    for (const end of ['from', 'to']) {
      const side = sideOf[index][end];
      if (!side) continue;
      const key = `${edge[end]}|${side}`;
      if (!bySide.has(key)) bySide.set(key, { slots: [], out: null });
      const entry = bySide.get(key);
      const other = positions.get(end === 'from' ? edge.to : edge.from);
      const order = other.y + other.h / 2;
      if (end === 'from') {
        if (!entry.out) { entry.out = { members: [], order: 0 }; entry.slots.push(entry.out); }
        entry.out.members.push({ index, end });
        entry.out.order += (order - entry.out.order) / entry.out.members.length;
      } else entry.slots.push({ members: [{ index, end }], order });
    }
  });
  const ports = edges.map(() => ({}));
  const place = slot => {
    for (const member of slot.members) ports[member.index] = { ...ports[member.index], [member.end]: slot.y };
  };
  const sides = [...bySide.values()].map(entry => {
    const slots = capSlots(entry.slots, entry.out);
    const { index, end } = slots[0].members[0];
    const card = positions.get(edges[index][end]);
    return slots.map((slot, position) => {
      const placed = { ...slot, y: card.y + (card.h * (position + 1)) / (slots.length + 1) };
      place(placed);
      return placed;
    });
  });
  straightenPorts(edges, positions, sideOf, ports, sides, place);
  return ports;
}

function capSlots(slots, out) {
  const incoming = slots.filter(slot => slot !== out).sort((p, q) => p.order - q.order);
  const room = MAX_PORTS - (out ? 1 : 0);
  const buckets = incoming.length <= room ? incoming : Array.from({ length: room }, (_, bucket) => {
    const chunk = incoming.slice(Math.floor((bucket * incoming.length) / room), Math.floor(((bucket + 1) * incoming.length) / room));
    return { members: chunk.flatMap(slot => slot.members), order: chunk.reduce((sum, slot) => sum + slot.order, 0) / chunk.length };
  });
  return [...buckets, ...(out ? [out] : [])].sort((p, q) => p.order - q.order);
}

function straightenPorts(edges, positions, sideOf, ports, sides, place) {
  const straight = () => edges.reduce((count, edge, index) => count + (sideOf[index].from && ports[index].from === ports[index].to ? 1 : 0), 0);
  const onCard = (slot, y) => {
    const { index, end } = slot.members[0];
    const card = positions.get(edges[index][end]);
    return y > card.y + 4 && y < card.y + card.h - 4;
  };
  const move = (slots, position, y) => {
    const next = { ...slots[position], y };
    slots[position] = next;
    place(next);
  };
  for (const slots of sides) {
    for (let first = 0; first < slots.length; first++) {
      for (let second = first + 1; second < slots.length; second++) {
        const before = straight();
        const [ay, by] = [slots[first].y, slots[second].y];
        move(slots, first, by);
        move(slots, second, ay);
        if (straight() <= before) {
          move(slots, first, ay);
          move(slots, second, by);
        }
      }
    }
    for (let position = 0; position < slots.length; position++) {
      const slot = slots[position];
      if (slot.members.length !== 1) continue;
      const { index, end } = slot.members[0];
      const partnerY = ports[index][end === 'from' ? 'to' : 'from'];
      if (partnerY == null || partnerY === slot.y || !onCard(slot, partnerY)) continue;
      if (slots.some(other => other !== slot && Math.abs(other.y - partnerY) < 1)) continue;
      const before = straight();
      const previous = slot.y;
      move(slots, position, partnerY);
      if (straight() <= before) move(slots, position, previous);
    }
  }
}

const segmentsOf = points => points.slice(1).map((point, index) => [points[index], point]);
const pathLength = points => segmentsOf(points).reduce((sum, [p, q]) => sum + Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]), 0);
const boundsOf = points => ({
  left: Math.min(...points.map(point => point[0])), right: Math.max(...points.map(point => point[0])),
  top: Math.min(...points.map(point => point[1])), bottom: Math.max(...points.map(point => point[1]))
});

function tangle(points, placed, edge) {
  let crossings = 0, overlap = 0, touches = 0;
  const near = 8;
  const box = boundsOf(points), segments = segmentsOf(points);
  for (const other of placed) {
    if (other.box.left > box.right + near || other.box.right < box.left - near || other.box.top > box.bottom + near || other.box.bottom < box.top - near) continue;
    const sameBus = other.edge.from === edge.from || other.edge.to === edge.to;
    for (const [[ax, ay], [bx, by]] of segments) {
      for (const [[cx, cy], [dx, dy]] of other.segments) {
        const firstVertical = ax === bx, secondVertical = cx === dx;
        if (firstVertical === secondVertical) {
          if (sameBus) continue;
          const gap = firstVertical ? Math.abs(ax - cx) : Math.abs(ay - cy);
          if (gap >= near) continue;
          const [lo1, hi1] = firstVertical ? [Math.min(ay, by), Math.max(ay, by)] : [Math.min(ax, bx), Math.max(ax, bx)];
          const [lo2, hi2] = secondVertical ? [Math.min(cy, dy), Math.max(cy, dy)] : [Math.min(cx, dx), Math.max(cx, dx)];
          overlap += Math.max(0, Math.min(hi1, hi2) - Math.max(lo1, lo2) + near);
        } else {
          const [vx, vy1, vy2, hy, hx1, hx2] = firstVertical ? [ax, ay, by, cy, cx, dx] : [cx, cy, dy, ay, ax, bx];
          const [hLo, hHi, vLo, vHi] = [Math.min(hx1, hx2), Math.max(hx1, hx2), Math.min(vy1, vy2), Math.max(vy1, vy2)];
          if (vx > hLo + near && vx < hHi - near && hy > vLo + near && hy < vHi - near) { if (!sameBus) crossings++; }
          else if (!sameBus && vx >= hLo - near && vx <= hHi + near && hy >= vLo - near && hy <= vHi + near) touches++;
        }
      }
    }
  }
  return { crossings, overlap, touches };
}

const MAX_LANE_STEPS = 3;
const MAX_PORTS = 4;
const DETOUR_LANES = 3;

function laneOffsets(room) {
  const offsets = [0];
  for (let step = LANE; step <= room && offsets.length < 1 + 2 * MAX_LANE_STEPS; step += LANE) offsets.push(-step, step);
  return offsets;
}

function routeEdges(edges, positions, layout) {
  const cards = [...positions.values()];
  const kinds = edges.map(edge => {
    const a = positions.get(edge.from), b = positions.get(edge.to);
    if (a.x === b.x && b.y > a.y && b.y - (a.y + a.h) <= SAME_COLUMN_GAP) return { kind: 'drop' };
    if (a.x === b.x) return { kind: 'channel', from: 'right', to: 'right' };
    return b.x > a.x ? { kind: 'elbow', from: 'right', to: 'left' } : { kind: 'elbow', from: 'left', to: 'right' };
  });
  const ports = assignPorts(edges, positions, kinds);
  const columnCards = new Map();
  for (const card of cards) columnCards.set(card.x, [...(columnCards.get(card.x) ?? []), card]);
  const rowLanes = [...new Set([...columnCards.values()].flatMap(stack => {
    const sorted = [...stack].sort((p, q) => p.y - q.y);
    return sorted.map((card, index) => {
      const next = sorted[index + 1];
      const gap = next ? next.y - (card.y + card.h) : Infinity;
      return next && gap <= CARD_GAP ? (card.y + card.h + next.y) / 2 : card.y + card.h + CARD_GAP / 2;
    });
  }))].sort((p, q) => p - q);
  const candidatesFor = (edge, index) => {
    const a = positions.get(edge.from), b = positions.get(edge.to), kind = kinds[index];
    if (kind.kind === 'drop') {
      const x = a.x + a.w / 2;
      return { primary: [[[x, a.y + a.h], [x, b.y]]], detours: function* () {} };
    }
    const y1 = ports[index].from, y2 = ports[index].to;
    if (kind.kind === 'channel') {
      const start = layout.colRight[a.column] + ARROW_CLEARANCE;
      const limit = (layout.colX[a.column + 1] ?? layout.width - 32) - 14;
      return { primary: [0, 1, 2, 3].map(step => Math.min(start + step * LANE, limit)).map(x => [[a.x + a.w, y1], [x, y1], [x, y2], [b.x + b.w, y2]]), detours: function* () {} };
    }
    const forward = b.x > a.x;
    const x1 = forward ? a.x + a.w : a.x, x2 = forward ? b.x : b.x + b.w;
    const gutter = left => ({ mid: (layout.colRight[left] + layout.colX[left + 1]) / 2, room: (layout.colX[left + 1] - layout.colRight[left]) / 2 - ARROW_CLEARANCE });
    const nearTarget = gutter(forward ? b.column - 1 : b.column), nearSource = gutter(forward ? a.column : a.column - 1);
    const lanesIn = g => laneOffsets(g.room).map(offset => g.mid + offset);
    const primary = y1 === y2 ? [[[x1, y1], [x2, y2]]] : [];
    for (const g of nearTarget.mid === nearSource.mid ? [nearTarget] : [nearTarget, nearSource]) {
      for (const x of lanesIn(g)) primary.push([[x1, y1], [x, y1], [x, y2], [x2, y2]]);
    }
    const detours = function* () {
      if (nearTarget.mid === nearSource.mid) return;
      const nearest = y => [...rowLanes].sort((p, q) => Math.abs(p - y) - Math.abs(q - y) || p - q).slice(0, DETOUR_LANES);
      const lanes = [...new Set([...nearest(y1), ...nearest(y2)])];
      const near = g => lanesIn(g).slice(0, 3);
      for (const lane of lanes) for (const xa of near(nearSource)) for (const xb of near(nearTarget)) {
        yield [[x1, y1], [xa, y1], [xa, lane], [xb, lane], [xb, y2], [x2, y2]];
      }
    };
    return { primary, detours };
  };
  const dedupe = points => points.filter((point, index) => index === 0 || point[0] !== points[index - 1][0] || point[1] !== points[index - 1][1]);
  const placed = [];
  const routes = [];
  const order = edges.map((edge, index) => index).sort((p, q) => {
    const span = index => { const a = positions.get(edges[index].from), b = positions.get(edges[index].to); return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); };
    return span(p) - span(q) || p - q;
  });
  for (const index of order) {
    const edge = edges[index], a = positions.get(edge.from), b = positions.get(edge.to);
    let best = null, bestCost = Infinity, bestClean = false;
    const consider = raw => {
      const points = dedupe(raw);
      const hits = routeHits(cards, [a, b], points);
      const base = hits * 100000 + (points.length - 2) * 40 + pathLength(points);
      if (base >= bestCost) return;
      const { crossings, overlap, touches } = tangle(points, placed, edge);
      const cost = base + overlap * 40 + touches * 900 + crossings * 400;
      if (cost < bestCost) { best = points; bestCost = cost; bestClean = hits + crossings + overlap + touches === 0; }
    };
    const { primary, detours } = candidatesFor(edge, index);
    primary.forEach(consider);
    if (!bestClean) for (const points of detours()) consider(points);
    routes[index] = { points: best };
    placed.push({ edge, points: best, box: boundsOf(best), segments: segmentsOf(best) });
  }
  return routes;
}

// textLength is capped at the Arial estimate: Arial renders unchanged, a wider substitute font compresses instead of overflowing.
const fitAttributes = (line, pxPerChar, room) => `textLength="${Math.max(1, Math.min(measure(line, pxPerChar), room)).toFixed(1)}" lengthAdjust="spacingAndGlyphs"`;

function cardMarkup(card, theme) {
  const centerY = card.y + card.h / 2, textX = card.x + 35;
  const textAttributes = `font-family="${FONT}" font-size="15" fill="${theme.ink}" font-weight="700"`;
  const fit = line => fitAttributes(line, CHAR_PX.card, card.w - CARD_TEXT_INSET);
  const shape = `<rect x="${card.x}" y="${card.y}" width="${card.w}" height="${card.h}" rx="13" fill="${theme.panel}" stroke="${card.color}" stroke-width="2"/><circle cx="${card.x + 20}" cy="${centerY}" r="6" fill="${card.color}"/>`;
  const baseline = centerY + 5 - (card.lines.length - 1) * (CARD_LINE_HEIGHT / 2);
  const text = card.lines.length === 1
    ? `<text x="${textX}" y="${baseline}" ${textAttributes} ${fit(card.lines[0])}>${esc(card.lines[0])}</text>`
    : `<text x="${textX}" y="${baseline}" ${textAttributes}>${card.lines.map((line, index) => `<tspan x="${textX}"${index ? ` dy="${CARD_LINE_HEIGHT}"` : ''} ${fit(line)}>${esc(line)}</tspan>`).join('')}</text>`;
  return card.truncated ? `<g><title>${esc(card.label)}</title>${shape}${text}</g>` : `${shape}${text}`;
}

function graph(model, theme, prefix, lang) {
  const nodes = model.nodes ?? [];
  const header = layoutHeader(model);
  const layout = layoutGraph(nodes, theme, 205 + header.offset);
  const { positions, groupLabels } = layout;
  const edges = (model.edges ?? []).filter(edge => positions.has(edge.from) && positions.has(edge.to));
  const routes = routeEdges(edges, positions, layout);
  const takenLabels = [];
  const cardList = [...positions.values()];
  const routeSegments = routes.map(route => segmentsOf(route.points));
  const lines = edges.map((edge, index) => {
    const { points } = routes[index];
    const spot = edge.label ? labelSpot(points, edge.label, cardList, routeSegments.filter((segments, other) => other !== index).flat(), takenLabels) : null;
    const label = spot ? `<text x="${round(spot.x)}" y="${round(spot.y)}" text-anchor="${spot.anchor}" font-family="${FONT}" font-size="12" fill="${theme.muted}" stroke="${theme.panel}" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${esc(edge.label)}</text>` : '';
    return { path: `<path d="${elbowPath(points)}" fill="none" stroke="${theme.muted}" stroke-width="2.5" stroke-linejoin="round" marker-end="url(#${prefix}-arrow)"/>`, label };
  });
  const cards = nodes.map(node => cardMarkup(positions.get(node.id), theme)).join('');
  const labels = groupLabels.map(({ group, x, y, color }) => `<text x="${x}" y="${y}" font-family="${FONT}" font-size="12" font-weight="700" letter-spacing="1.4" fill="${color}">${esc(group.toUpperCase())}</text>`).join('');
  const contentBottom = [...positions.values()].reduce((most, card) => Math.max(most, card.y + card.h), 380 + header.offset);
  const defs = `<defs><marker id="${prefix}-arrow" viewBox="0 0 12 10" markerWidth="12" markerHeight="10" markerUnits="userSpaceOnUse" refX="11" refY="5" orient="auto"><path d="M0,0 L12,5 L0,10 z" fill="${theme.muted}"/></marker></defs>`;
  const body = `${defs}${labels}${lines.map(line => line.path).join('')}${cards}${lines.map(line => line.label).join('')}`;
  return svgShell({ model, theme, header, body, width: layout.width, height: Math.max(480, contentBottom + 65), prefix, lang });
}

const TIMELINE_TEXT_PX = 892;
const MATRIX_TEXT_PX = 380;
const BELOW_BAR_TEXT_PX = 850;

function timelineRow({ label, detail, y, color }, theme) {
  const labelWrap = wrapLines(label, TIMELINE_TEXT_PX, CHAR_PX.item);
  const detailWrap = wrapLines(detail, TIMELINE_TEXT_PX, CHAR_PX.detail);
  const ruleY = y + (labelWrap.lines.length - 1) * 20;
  const detailY = ruleY + 15;
  const labelText = fittedText({ lines: labelWrap.lines, textX: 158, textY: y - 3, lineHeight: 20, room: TIMELINE_TEXT_PX, pxPerChar: CHAR_PX.item, attributes: `font-family="${FONT}" font-size="16" fill="${theme.ink}" font-weight="700"` });
  const detailText = fittedText({ lines: detailWrap.lines, textX: 158, textY: detailY, lineHeight: 17, room: TIMELINE_TEXT_PX, pxPerChar: CHAR_PX.detail, attributes: `font-family="${FONT}" font-size="13" fill="${theme.muted}"` });
  const markup = `<circle cx="126" cy="${ruleY}" r="10" fill="${color}"/><line x1="126" y1="${ruleY}" x2="1050" y2="${ruleY}" stroke="${theme.line}"/>${withTitle(label, labelWrap.truncated, labelText)}${withTitle(detail, detailWrap.truncated, detailText)}`;
  return { markup, pitch: 47 + (labelWrap.lines.length - 1) * 20 + (detailWrap.lines.length - 1) * 17 };
}

// All-caps text measures up to ~1.12x the per-char estimate; only lines this close to overflowing are pinned with textLength.
const WIDE_TEXT_FACTOR = 1.15;

const withTitle = (full, truncated, markup) => (truncated ? `<g><title>${esc(full)}</title>${markup}</g>` : markup);

function fittedText({ lines, textX, textY, lineHeight, room, pxPerChar, attributes }) {
  const fit = line => (measure(line, pxPerChar) * WIDE_TEXT_FACTOR > room ? ` textLength="${measure(line, pxPerChar).toFixed(1)}" lengthAdjust="spacingAndGlyphs"` : '');
  if (lines.length === 1) return `<text x="${textX}" y="${textY}" ${attributes}${fit(lines[0])}>${esc(lines[0])}</text>`;
  return `<text x="${textX}" y="${textY}" ${attributes}>${lines.map((line, index) => `<tspan x="${textX}"${index ? ` dy="${lineHeight}"` : ''}${fit(line)}>${esc(line)}</tspan>`).join('')}</text>`;
}

function chartRow({ label, detail, value, max, y, color }, theme) {
  const width = (value / max) * 700;
  const labelWrap = wrapLines(label, 186, CHAR_PX.chartLabel);
  const isDetailBelow = measure(detail, CHAR_PX.detail) > 1150 - 315 - width;
  const detailAttributes = `font-family="${FONT}" font-size="13" fill="${theme.muted}"`;
  const detailWrap = isDetailBelow ? wrapLines(detail, BELOW_BAR_TEXT_PX, CHAR_PX.detail) : { lines: [detail], truncated: false };
  const detailMarkup = isDetailBelow
    ? fittedText({ lines: detailWrap.lines, textX: 300, textY: y + 29 + 17, lineHeight: 17, room: BELOW_BAR_TEXT_PX, pxPerChar: CHAR_PX.detail, attributes: detailAttributes })
    : fittedText({ lines: [detail], textX: 315 + width, textY: y + 20, lineHeight: 17, room: 1150 - 315 - width, pxPerChar: CHAR_PX.detail, attributes: detailAttributes });
  const labelText = fittedText({ lines: labelWrap.lines, textX: 102, textY: y + 18, lineHeight: 18, room: 186, pxPerChar: CHAR_PX.chartLabel, attributes: `font-family="${FONT}" font-size="14" fill="${theme.ink}" font-weight="700"` });
  const markup = `${withTitle(label, labelWrap.truncated, labelText)}<rect x="300" y="${y}" width="${width}" height="29" rx="${Math.min(14, width / 2)}" fill="${color}"/>${withTitle(detail, detailWrap.truncated, detailMarkup)}`;
  const belowPitch = isDetailBelow ? detailWrap.lines.length * 17 : 0;
  return { markup, pitch: Math.max(47, 29 + labelWrap.lines.length * 18) + belowPitch };
}

function stackRows(entries, rowFor, theme, top) {
  let y = top;
  const markup = entries.map(entry => {
    const row = rowFor({ ...entry, y }, theme);
    y += row.pitch;
    return row.markup;
  }).join('');
  return { body: markup, bottom: y };
}

function matrixCard({ label, detail, color }, cardX, cardY) {
  const labelWrap = wrapLines(label, MATRIX_TEXT_PX, CHAR_PX.item, 2);
  const detailWrap = wrapLines(detail, MATRIX_TEXT_PX, CHAR_PX.detail);
  const height = Math.max(114, 35 + labelWrap.lines.length * 20 + detailWrap.lines.length * 17 + 20);
  const detailY = cardY + 65 + (labelWrap.lines.length - 1) * 20;
  return { height, labelWrap, detailWrap, detailY, color, cardX, cardY, label, detail };
}

function matrixRows(entries, theme, top) {
  let rowTop = top, body = '';
  for (let start = 0; start < entries.length; start += 2) {
    const cards = entries.slice(start, start + 2).map((entry, offset) => {
      const itemIndex = start + offset;
      return matrixCard(entry, 100 + (itemIndex % 2) * 485, rowTop);
    });
    for (const card of cards) {
      const textX = card.cardX + 25;
      const labelText = fittedText({ lines: card.labelWrap.lines, textX, textY: card.cardY + 35, lineHeight: 20, room: MATRIX_TEXT_PX, pxPerChar: CHAR_PX.item, attributes: `font-family="${FONT}" font-size="16" fill="${theme.ink}" font-weight="700"` });
      const detailText = fittedText({ lines: card.detailWrap.lines, textX, textY: card.detailY, lineHeight: 17, room: MATRIX_TEXT_PX, pxPerChar: CHAR_PX.detail, attributes: `font-family="${FONT}" font-size="13" fill="${theme.muted}"` });
      body += `<rect x="${card.cardX}" y="${card.cardY}" width="430" height="${card.height}" rx="16" fill="${theme.bg}" stroke="${card.color}"/>${withTitle(card.label, card.labelWrap.truncated, labelText)}${withTitle(card.detail, card.detailWrap.truncated, detailText)}`;
    }
    rowTop += Math.max(...cards.map(card => card.height)) + 36;
  }
  return { body, bottom: rowTop };
}

function editorial(model, theme, prefix, lang) {
  const header = layoutHeader(model);
  const items = itemsOf(model).slice(0, MAX_ITEMS);
  const valueOf = (item, index) => item.value ?? index + 1;
  const max = items.reduce((most, item, index) => Math.max(most, valueOf(item, index)), 0) || 1;
  const entries = items.map((item, index) => {
    const value = valueOf(item, index);
    const label = String(item.label || item.name || `Item ${index + 1}`);
    const detail = String(model.type === 'timeline' || model.type === 'roadmap' ? item.detail || item.date || '' : model.type === 'matrix' ? item.detail || '' : item.detail || value);
    return { label, detail, value, max, color: palette(theme, index) };
  });
  const layout = model.type === 'matrix'
    ? matrixRows(entries, theme, 170 + header.offset)
    : stackRows(entries, model.type === 'timeline' || model.type === 'roadmap' ? timelineRow : chartRow, theme, 185 + header.offset);
  return svgShell({ model, theme, header, body: layout.body, height: Math.max(480, layout.bottom + 55), prefix, lang });
}

export function render(model, { theme: themeName = 'paper', lang = 'en' } = {}) {
  const theme = themeFor(themeName);
  const errors = validate(model);
  if (errors.length) throw new Error(errors.join('\n'));
  const prefix = `df-${hashText(JSON.stringify([model, themeName]))}`;
  return GRAPH_TYPES.has(model.type) ? graph(model, theme, prefix, lang) : editorial(model, theme, prefix, lang);
}

export function document(model, options = {}) {
  const svg = render(model, options);
  const theme = themeFor(options.theme ?? 'paper');
  const lang = esc(options.lang ?? 'en');
  const style = `body{margin:0;padding:16px;min-height:100vh;box-sizing:border-box;background:${theme.bg}}.frame{max-width:1200px;margin:0 auto;overflow-x:auto}svg{display:block;width:100%;min-width:760px;height:auto}@media print{body{background:#fff;padding:0}.frame{max-width:none;overflow:visible}svg{min-width:0}}`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(model.title)} · Diagram Forge</title><style>${style}</style></head><body><div class="frame">${svg}</div></body></html>`;
}

export const supportedTypes = () => [...TYPES];
