import { isPlainObject } from '../validation.mjs';

const MAX_ITEMS = 10;
const ITEM_KEYS = ['items', 'rows', 'series'];

const itemsKey = model => ITEM_KEYS.find(key => model[key] != null) ?? 'items';
const itemsOf = model => model[itemsKey(model)] ?? [];

function validateItems(model, errors) {
  const key = itemsKey(model);
  const items = itemsOf(model);
  if (!Array.isArray(items)) return errors.push(`${key} must be an array.`);
  if (!items.length) return errors.push(`${model.type} needs items, rows, or series.`);
  if (items.length > MAX_ITEMS) errors.push(`${model.type} supports at most ${MAX_ITEMS} items.`);
  items.forEach((item, index) => {
    if (!isPlainObject(item)) return errors.push(`${key}[${index}] must be an object.`);
    if (item.value != null && !(typeof item.value === 'number' && Number.isFinite(item.value) && item.value >= 0)) errors.push(`${key}[${index}].value must be a finite number >= 0.`);
  });
}

function describeItems(model) {
  const entries = itemsOf(model).map((item, index) => `${item.label ?? item.name ?? `Item ${index + 1}`}${item.detail ? `: ${item.detail}` : ''}`);
  return `${model.type} diagram. Items: ${entries.join('; ')}.`;
}

export const editorialType = (id, layoutItems) => ({
  id,
  family: 'editorial',
  validate: validateItems,
  layout: (model, frame) => layoutItems(itemsOf(model), frame),
  describe: describeItems
});
