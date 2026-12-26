import { checkOptionalText, hasText, isPlainObject } from '../validation.mjs';
import { EXTENDED_SCHEMAS } from './schemas.mjs';

const MAX_ITEMS = 10;
const MAX_POINTS = 8;
const ITEM_KEYS = ['items', 'rows', 'series'];

const itemsKey = model => ITEM_KEYS.find(key => model[key] != null) ?? 'items';
const itemsOf = model => model[itemsKey(model)] ?? [];

const validateItems = check => (model, errors) => {
  const key = itemsKey(model);
  const items = itemsOf(model);
  if (!Array.isArray(items)) return errors.push(`${key} must be an array.`);
  if (!items.length) return errors.push(`${model.type} needs items, rows, or series.`);
  if (items.length > MAX_ITEMS) errors.push(`${model.type} supports at most ${MAX_ITEMS} items.`);
  items.forEach((item, index) => {
    if (!isPlainObject(item)) return errors.push(`${key}[${index}] must be an object.`);
    checkOptionalText(item, `${key}[${index}]`, ['label', 'name', 'detail', 'date'], errors);
    if (item.value != null && !(typeof item.value === 'number' && Number.isFinite(item.value) && item.value >= 0)) errors.push(`${key}[${index}].value must be a finite number >= 0.`);
    check?.(item, `${key}[${index}]`, errors);
  });
};

export function checkPhase(item, at, errors) {
  if (item.phase != null && typeof item.phase !== 'string') errors.push(`${at}.phase must be a string.`);
}

export function checkPoints(item, at, errors) {
  if (item.points == null) return;
  if (!Array.isArray(item.points) || !item.points.every(hasText)) errors.push(`${at}.points must be an array of strings.`);
  else if (item.points.length > MAX_POINTS) errors.push(`${at} supports at most ${MAX_POINTS} points.`);
}

const describeItem = (item, index) => {
  const notes = [item.phase, item.date].filter(hasText);
  const texts = [item.detail, ...(Array.isArray(item.points) ? item.points : [])].filter(Boolean);
  return `${item.label ?? item.name ?? `Item ${index + 1}`}${notes.length ? ` (${notes.join(', ')})` : ''}${texts.length ? `: ${texts.join(', ')}` : ''}`;
};

function describeItems(model) {
  const entries = itemsOf(model).map(describeItem);
  return `${model.type} diagram. Items: ${entries.join('; ')}.`;
}

export const editorialType = (id, layoutItems, check) => ({
  id,
  family: 'editorial',
  schema: EXTENDED_SCHEMAS[id],
  validate: validateItems(check),
  layout: (model, frame) => layoutItems(itemsOf(model), frame),
  describe: describeItems
});
