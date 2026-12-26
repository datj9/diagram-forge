import { accentFor } from '../scene.mjs';

const textOf = value => String(value ?? '');

/** The shared reading of an item: a label with a fallback, and every other text field as a string. */
export const entriesOf = items => items.map((item, index) => ({
  label: String(item.label || item.name || `Item ${index + 1}`),
  detail: textOf(item.detail),
  date: textOf(item.date),
  phase: textOf(item.phase).trim(),
  value: item.value,
  points: item.points ?? [],
  color: accentFor(index)
}));
