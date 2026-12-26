export const DAY_MS = 86400000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Strict UTC day number of a YYYY-MM-DD string, or null when it is not a real date. */
export function dayOf(value) {
  const match = typeof value === 'string' ? ISO_DATE.exec(value) : null;
  if (!match) return null;
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return isoOf(time / DAY_MS) === value ? time / DAY_MS : null;
}

export const isoOf = day => new Date(day * DAY_MS).toISOString().slice(0, 10);

/**
 * Resolves every task to { start, finish } day numbers; finish is exclusive, so the last day is finish - 1.
 * A missing start follows its `after` task. The model must already have valid dates and no `after` cycle.
 */
export function scheduleTasks(tasks) {
  const indexById = new Map(tasks.flatMap((task, index) => (task.id == null ? [] : [[task.id, index]])));
  const spans = new Map();
  const spanOf = index => {
    const chain = [index];
    while (!spans.has(chain.at(-1)) && tasks[chain.at(-1)].start == null) chain.push(indexById.get(tasks[chain.at(-1)].after));
    for (const current of chain.reverse()) {
      if (!spans.has(current)) spans.set(current, resolveSpan(tasks[current], spans.get(indexById.get(tasks[current].after))));
    }
    return spans.get(index);
  };
  return tasks.map((task, index) => ({ ...spanOf(index), afterIndex: task.after == null ? null : indexById.get(task.after) }));
}

// A milestone closes its day, so a task may end and its milestone fall on the same date.
function resolveSpan({ start, end, days, milestone }, previous) {
  if (milestone) {
    const moment = start == null ? previous.finish : dayOf(start) + 1;
    return { start: moment, finish: moment };
  }
  const first = start == null ? previous.finish : dayOf(start);
  return { start: first, finish: end == null ? first + days : dayOf(end) + 1 };
}
