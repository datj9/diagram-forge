import { hasText, isPlainObject, isValidId } from '../validation.mjs';

/** Validates a list of `{ id, label }` objects, calls check(entry, path) for each, and returns the set of ids. */
export function validateEntries(model, key, { min = 1, max, check = () => {}, isIdOptional = false }, errors) {
  const ids = new Set();
  const entries = model[key];
  if (!Array.isArray(entries)) {
    errors.push(`${key} must be an array.`);
    return ids;
  }
  if (entries.length < min) errors.push(`${model.type} needs at least ${min} ${key}.`);
  if (entries.length > max) {
    errors.push(`${model.type} supports at most ${max} ${key}, got ${entries.length}.`);
    return ids;
  }
  entries.forEach((entry, index) => {
    const path = `${key}[${index}]`;
    if (!isPlainObject(entry)) return errors.push(`${path} must be an object.`);
    if (!hasText(entry.label)) errors.push(`${path} needs a label.`);
    if (isValidId(entry.id)) {
      if (ids.has(entry.id)) errors.push(`Duplicate id "${entry.id}" at ${path}.`);
      ids.add(entry.id);
    } else if (!isIdOptional || entry.id != null) errors.push(`${path} needs an id.`);
    check(entry, path);
  });
  return ids;
}

/** Validates a list of `{ from, to }` objects against known ids. A missing list is fine. */
export function validateLinks(model, key, { ids, max, allowsSelf = false, check = () => {} }, errors) {
  const links = model[key];
  if (links == null) return;
  if (!Array.isArray(links)) return errors.push(`${key} must be an array.`);
  if (links.length > max) return errors.push(`${model.type} supports at most ${max} ${key}, got ${links.length}.`);
  links.forEach((link, index) => {
    const path = `${key}[${index}]`;
    if (!isPlainObject(link)) return errors.push(`${path} must be an object.`);
    for (const end of ['from', 'to']) {
      if (!isValidId(link[end])) errors.push(`${path} needs ${end}.`);
      else if (!ids.has(link[end])) errors.push(`${path}.${end} references unknown id "${link[end]}".`);
    }
    if (!allowsSelf && isValidId(link.from) && link.from === link.to) errors.push(`${path} links "${link.from}" to itself; self-links are not supported.`);
    check(link, path);
  });
}

export function checkOptionalText(entry, path, keys, errors) {
  for (const key of keys) {
    if (entry[key] != null && typeof entry[key] !== 'string' && !hasText(entry[key])) errors.push(`${path}.${key} must be text.`);
  }
}

export function checkChoice(value, path, choices, errors) {
  if (!choices.includes(value)) errors.push(`${path} must be one of: ${choices.join(', ')}.`);
}

export const labelsById = entries => new Map(entries.map(({ id, label }) => [id, label]));

/** First id found on a dependency cycle, or null. */
export function findCycle(ids, nextOf) {
  const state = new Map();
  for (const root of ids) {
    const stack = [{ id: root, isLeaving: false }];
    while (stack.length) {
      const { id, isLeaving } = stack.pop();
      if (isLeaving) {
        state.set(id, 'done');
        continue;
      }
      if (state.get(id) === 'open') return id;
      if (state.get(id) === 'done') continue;
      state.set(id, 'open');
      stack.push({ id, isLeaving: true }, ...nextOf(id).filter(next => state.get(next) !== 'done').map(next => ({ id: next, isLeaving: false })));
    }
  }
  return null;
}
