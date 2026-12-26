export const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isValidId = id => (typeof id === 'string' && id.trim() !== '') || (typeof id === 'number' && Number.isFinite(id));
export const hasText = value => (typeof value === 'string' && value.trim() !== '') || (typeof value === 'number' && Number.isFinite(value));

export function checkOptionalText(entry, path, keys, errors) {
  for (const key of keys) {
    if (entry[key] != null && typeof entry[key] !== 'string' && !hasText(entry[key])) errors.push(`${path}.${key} must be text.`);
  }
}

export function validateNodes(model, errors) {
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

export function validateEdges(model, ids, errors, { allowsSelfLoops = false, maxEdges = Infinity } = {}) {
  if (model.edges != null && !Array.isArray(model.edges)) return errors.push('edges must be an array.');
  if (model.edges?.length > maxEdges) return errors.push(`${model.type} supports at most ${maxEdges} edges, got ${model.edges.length}.`);
  (model.edges ?? []).forEach((edge, index) => {
    if (!isPlainObject(edge)) return errors.push(`edges[${index}] must be an object.`);
    checkOptionalText(edge, `edges[${index}]`, ['label'], errors);
    if (!isValidId(edge.from) || !isValidId(edge.to)) return errors.push(`edges[${index}] needs from and to.`);
    if (edge.from === edge.to && !allowsSelfLoops) return errors.push(`edges[${index}] is a self-loop on "${edge.from}"; self-loops are not supported.`);
    if (!ids.has(edge.from) || !ids.has(edge.to)) errors.push(`edges[${index}] ${edge.from} → ${edge.to} references an unknown node.`);
  });
}

const quotedList = values => values.map(value => `"${value}"`).join(', ');

/** Checks an optional `kind` on every entry of model[key] against the names a type can draw. */
export function validateKinds(model, key, kinds, errors) {
  if (!Array.isArray(model[key])) return;
  model[key].forEach((entry, index) => {
    if (isPlainObject(entry) && entry.kind != null && !kinds.includes(entry.kind)) errors.push(`${key}[${index}].kind must be one of ${quotedList(kinds)}.`);
  });
}
