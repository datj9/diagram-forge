import { CARD_GAP } from './constants.mjs';

const CORNER = 8;
const LANE = 9;
const ARROW_CLEARANCE = 22;
export const round = value => Math.round(value * 10) / 10;

export function elbowPath(points) {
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

export function labelSpot(points, text, cards, otherSegments, taken) {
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

export const segmentsOf = points => points.slice(1).map((point, index) => [points[index], point]);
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

export function routeEdges(edges, positions, layout) {
  const cards = [...positions.values()];
  const kinds = edges.map(edge => {
    const a = positions.get(edge.from), b = positions.get(edge.to);
    if (a.x === b.x && b.y > a.y && b.y - (a.y + a.h) <= CARD_GAP) return { kind: 'drop' };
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
