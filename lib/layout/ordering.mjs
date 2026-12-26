const outgoing = (nodes, edges) => {
  const links = new Map(nodes.map(node => [node.id, []]));
  edges.forEach((edge, index) => links.get(edge.from)?.push({ to: edge.to, index }));
  return links;
};

/** Depth-first walk in model order; an edge back into the open path closes a cycle. */
function walk(nodes, edges) {
  const links = outgoing(nodes, edges);
  const state = new Map();
  const backEdges = new Set();
  let cycle = null;
  for (const { id: root } of nodes) {
    if (state.has(root)) continue;
    const open = [{ id: root, next: 0 }];
    state.set(root, 'open');
    while (open.length) {
      const frame = open.at(-1);
      const link = links.get(frame.id)[frame.next++];
      if (!link) {
        state.set(frame.id, 'done');
        open.pop();
      } else if (state.get(link.to) === 'open') {
        backEdges.add(link.index);
        cycle ??= [...open.slice(open.findIndex(({ id }) => id === link.to)).map(({ id }) => id), link.to];
      } else if (!state.has(link.to) && links.has(link.to)) {
        state.set(link.to, 'open');
        open.push({ id: link.to, next: 0 });
      }
    }
  }
  return { backEdges, cycle };
}

export const findCycle = (nodes, edges) => walk(nodes, edges).cycle;

/** Longest-path depth of every node, ignoring the edges that close a cycle. */
export function dependencyDepths(nodes, edges) {
  const { backEdges } = walk(nodes, edges);
  const forward = edges.filter((edge, index) => !backEdges.has(index));
  const links = outgoing(nodes, forward);
  const waiting = new Map(nodes.map(node => [node.id, 0]));
  for (const edge of forward) waiting.set(edge.to, waiting.get(edge.to) + 1);
  const depths = new Map(nodes.map(node => [node.id, 0]));
  const ready = nodes.filter(node => waiting.get(node.id) === 0).map(node => node.id);
  for (let index = 0; index < ready.length; index++) {
    const id = ready[index];
    for (const { to } of links.get(id)) {
      depths.set(to, Math.max(depths.get(to), depths.get(id) + 1));
      waiting.set(to, waiting.get(to) - 1);
      if (waiting.get(to) === 0) ready.push(to);
    }
  }
  return depths;
}

export function dependencyOrder(nodes, edges) {
  const depths = dependencyDepths(nodes, edges);
  return nodes.map((node, index) => ({ node, index })).sort((first, second) => depths.get(first.node.id) - depths.get(second.node.id) || first.index - second.index).map(({ node }) => node);
}

/** Drops states that cannot be on a cycle because nothing leads into them or nothing leads out. */
function trimDeadEnds(nodes, edges) {
  let kept = nodes, links = edges;
  for (;;) {
    const sources = new Set(links.map(edge => edge.from)), targets = new Set(links.map(edge => edge.to));
    const next = kept.filter(({ id }) => sources.has(id) && targets.has(id));
    if (next.length === kept.length) return { kept, links };
    const ids = new Set(next.map(({ id }) => id));
    kept = next;
    links = links.filter(edge => ids.has(edge.from) && ids.has(edge.to));
  }
}

const CYCLE_SEARCH_STEPS = 5000;

/** Longest simple cycle as node ids, or [] when there is none. The search is capped, so on very dense graphs it is the longest one found. */
export function longestCycle(nodes, edges) {
  const { kept, links: usefulEdges } = trimDeadEnds(nodes, edges);
  const links = outgoing(kept, usefulEdges);
  const rank = new Map(kept.map((node, index) => [node.id, index]));
  let best = [];
  let steps = 0;
  const extend = (trail, visited) => {
    if (steps++ > CYCLE_SEARCH_STEPS || best.length === kept.length) return;
    const start = trail[0];
    for (const { to } of links.get(trail.at(-1))) {
      if (to === start && trail.length > best.length) best = [...trail];
      if (visited.has(to) || rank.get(to) < rank.get(start)) continue;
      visited.add(to);
      trail.push(to);
      extend(trail, visited);
      trail.pop();
      visited.delete(to);
    }
  };
  for (const { id } of kept) extend([id], new Set([id]));
  return best;
}

export function groupBy(entries, keyOf) {
  const groups = new Map();
  for (const entry of entries) {
    const key = keyOf(entry);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return groups;
}
