function visitOrder(count, neighbours) {
  const seen = new Set();
  const finished = [];
  for (let start = 0; start < count; start++) {
    const stack = seen.has(start) ? [] : [{ node: start, next: 0 }];
    seen.add(start);
    while (stack.length) {
      const frame = stack.at(-1);
      const target = neighbours[frame.node][frame.next++];
      if (target === undefined) finished.push(stack.pop().node);
      else if (!seen.has(target)) {
        seen.add(target);
        stack.push({ node: target, next: 0 });
      }
    }
  }
  return finished;
}

function stronglyConnected(count, links) {
  const outgoing = Array.from({ length: count }, () => []);
  const incoming = Array.from({ length: count }, () => []);
  for (const { from, to } of links) {
    outgoing[from].push(to);
    incoming[to].push(from);
  }
  const componentOf = new Array(count).fill(-1);
  for (const root of visitOrder(count, outgoing).reverse()) {
    const pending = componentOf[root] === -1 ? [root] : [];
    while (pending.length) {
      const node = pending.pop();
      if (componentOf[node] !== -1) continue;
      componentOf[node] = root;
      pending.push(...incoming[node].filter(source => componentOf[source] === -1));
    }
  }
  return componentOf;
}

// Only links on a cycle that run against the model's order count as backward, so an acyclic graph keeps its own flow.
export function backwardLinks(count, links) {
  const componentOf = stronglyConnected(count, links);
  return links.filter(({ from, to }) => from > to && componentOf[from] === componentOf[to]);
}
