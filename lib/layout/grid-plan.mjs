import { groupBy } from './ordering.mjs';

const cellKey = (column, row) => `${column}:${row}`;
const isLevel = ({ source, target }) => source.row === target.row && target.column > source.column;
const reach = ({ source, target }) => Math.abs(target.column - source.column);

function cellClaims(cells) {
  const taken = new Set(cells.map(({ column, row }) => cellKey(column, row)));
  return (row, from, to) => {
    const between = Array.from({ length: Math.max(0, to - from - 1) }, (_, step) => cellKey(from + 1 + step, row));
    if (between.some(key => taken.has(key))) return false;
    between.forEach(key => taken.add(key));
    return true;
  };
}

function straightEdges(edges, claim) {
  const leaving = new Set(), entering = new Set();
  return new Set(edges.filter(edge => {
    const { source, target } = edge;
    if (!isLevel(edge) || leaving.has(source) || entering.has(target) || !claim(source.row, source.column, target.column)) return false;
    leaving.add(source);
    entering.add(target);
    return true;
  }));
}

/** A decision sends one branch out of its right corner and the next two out of its bottom and top corners. */
function cornerExits(edges, straight) {
  const exits = new Map();
  for (const [source, branches] of groupBy(edges, edge => edge.source)) {
    if (source.shape.kind !== 'diamond') continue;
    const main = branches.find(edge => straight.has(edge)) ?? branches[0];
    const free = ['bottom', 'top'];
    for (const edge of branches.filter(branch => branch !== main).slice(0, 2)) {
      const preferred = edge.target.row < edge.source.row ? 'top' : 'bottom';
      const exit = free.includes(preferred) ? preferred : free[0];
      free.splice(free.indexOf(exit), 1);
      exits.set(edge, exit);
    }
  }
  return exits;
}

function channelPicker() {
  const load = new Map();
  const loadOf = channel => load.get(channel) ?? 0;
  return ({ source, target }) => {
    const upper = Math.min(source.row, target.row), lower = Math.max(source.row, target.row);
    const [near, far] = upper === lower || target.row > source.row ? [upper + 1, upper === lower ? upper : lower] : [lower, upper + 1];
    const channel = loadOf(far) < loadOf(near) ? far : near;
    load.set(channel, loadOf(channel) + 1);
    return channel;
  };
}

/**
 * Chooses the gutters (vertical, gutter n is left of column n) and channel (horizontal, channel n is above row n) of each edge.
 * An edge only crosses a column through an empty cell, and each empty cell carries at most one edge.
 */
export function planRoutes(edges, cells) {
  const claim = cellClaims([...cells.values()]);
  const pickChannel = channelPicker();
  const linked = edges.map((edge, index) => ({ index, label: edge.label, source: cells.get(edge.from), target: cells.get(edge.to) }));
  const byReach = [...linked].sort((first, second) => reach(first) - reach(second) || first.index - second.index);
  const straight = straightEdges(byReach, claim);
  const exits = cornerExits(linked, straight);
  return byReach.map(edge => {
    const { source, target } = edge;
    const exit = exits.get(edge) ?? 'right';
    if (straight.has(edge)) return { ...edge, exit, isStraight: true };
    if (exit !== 'right') return { ...edge, exit, channel: exit === 'bottom' ? source.row + 1 : source.row };
    const isForward = target.column > source.column;
    if (isForward && claim(target.row, source.column, target.column)) return { ...edge, exit, gutter: source.column + 1 };
    if (isForward && claim(source.row, source.column, target.column)) return { ...edge, exit, gutter: target.column };
    return { ...edge, exit, channel: pickChannel(edge) };
  }).sort((first, second) => first.index - second.index);
}
