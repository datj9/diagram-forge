import { layoutQuadrant } from '../layout/quadrant.mjs';
import { hasText, isPlainObject } from '../validation.mjs';
import { checkOptionalText, validateEntries } from './entries.mjs';
import { quadrantSchema } from './schemas.mjs';

const MAX_ITEMS = 20;
const QUADRANT_ORDER = 'top left, top right, bottom left, bottom right';

function checkAxis(axis, path, errors) {
  if (!isPlainObject(axis)) return errors.push(`${path} must be an object with low and high.`);
  for (const end of ['low', 'high']) if (!hasText(axis[end])) errors.push(`${path} needs ${end}.`);
  checkOptionalText(axis, path, ['label'], errors);
}

function validateQuadrant(model, errors) {
  checkAxis(model.xAxis, 'xAxis', errors);
  checkAxis(model.yAxis, 'yAxis', errors);
  if (!Array.isArray(model.quadrants) || model.quadrants.length !== 4 || !model.quadrants.every(hasText)) errors.push(`quadrants must be 4 names in this order: ${QUADRANT_ORDER}.`);
  validateEntries(model, 'items', {
    max: MAX_ITEMS,
    isIdOptional: true,
    check: (item, path) => {
      for (const axis of ['x', 'y']) if (!(typeof item[axis] === 'number' && item[axis] >= 0 && item[axis] <= 1)) errors.push(`${path}.${axis} must be a number from 0 to 1.`);
    }
  }, errors);
}

/** 0 top left, 1 top right, 2 bottom left, 3 bottom right; a point on a midline counts as high. */
export const quadrantIndex = ({ x, y }) => (y >= 0.5 ? 0 : 2) + (x >= 0.5 ? 1 : 0);

function describeQuadrant({ xAxis, yAxis, quadrants, items }) {
  const axisText = ({ label, low, high }) => `${label ? `${label}, ` : ''}${low} to ${high}`;
  const groups = quadrants.map((name, index) => {
    const members = items.filter(item => quadrantIndex(item) === index).map(({ label, x, y }) => `${label} (${x}, ${y})`);
    return `${name}: ${members.join(', ') || 'none'}`;
  });
  return `quadrant diagram. Horizontal axis: ${axisText(xAxis)}. Vertical axis: ${axisText(yAxis)}. ${groups.join('; ')}.`;
}

const layout = (model, frame) => layoutQuadrant({ ...model, items: model.items.map(item => ({ ...item, quadrant: quadrantIndex(item) })) }, frame);

export const quadrantType = { id: 'quadrant', family: 'quadrant', schema: quadrantSchema, validate: validateQuadrant, layout, describe: describeQuadrant };
