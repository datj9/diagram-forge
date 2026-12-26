import { layoutEr } from '../layout/er.mjs';
import { hasText, isPlainObject } from '../validation.mjs';
import { checkOptionalText, checkChoice, labelsById, validateEntries, validateLinks } from './entries.mjs';
import { erSchema } from './schemas.mjs';

const MAX_ENTITIES = 24;
const MAX_ATTRIBUTES = 24;
const MAX_RELATIONS = 48;
const KEYS = ['PK', 'FK', 'UK'];
const MEANINGS = {
  1: 'exactly one',
  '0..1': 'zero or one',
  N: 'many',
  M: 'many',
  '1..N': 'one or more',
  '1..M': 'one or more',
  '0..N': 'zero or more',
  '0..M': 'zero or more'
};

/** "1:0..N" -> ['1', '0..N'], or null when either side is unknown. */
function cardinalitySides(cardinality) {
  if (typeof cardinality !== 'string') return null;
  const sides = cardinality.split(':');
  return sides.length === 2 && sides.every(side => Object.hasOwn(MEANINGS, side)) ? sides : null;
}

function checkAttributes(entity, path, errors) {
  const { attributes } = entity;
  if (attributes == null) return;
  if (!Array.isArray(attributes)) return errors.push(`${path}.attributes must be an array.`);
  if (attributes.length > MAX_ATTRIBUTES) return errors.push(`${path} supports at most ${MAX_ATTRIBUTES} attributes, got ${attributes.length}.`);
  attributes.forEach((attribute, index) => {
    const attributePath = `${path}.attributes[${index}]`;
    if (!isPlainObject(attribute)) return errors.push(`${attributePath} must be an object.`);
    if (!hasText(attribute.name)) errors.push(`${attributePath} needs a name.`);
    checkOptionalText(attribute, attributePath, ['type'], errors);
    if (attribute.key != null) checkChoice(attribute.key, `${attributePath}.key`, KEYS, errors);
  });
}

function checkRelation(relation, path, errors) {
  checkOptionalText(relation, path, ['label'], errors);
  if (!cardinalitySides(relation.cardinality)) errors.push(`${path}.cardinality must be two sides joined by ":", each 1, 0..1, N, 1..N or 0..N (for example "1:N").`);
}

function validateEr(model, errors) {
  const ids = validateEntries(model, 'entities', { max: MAX_ENTITIES, check: (entity, path) => checkAttributes(entity, path, errors) }, errors);
  validateLinks(model, 'relations', { ids, max: MAX_RELATIONS, allowsSelf: true, check: (relation, path) => checkRelation(relation, path, errors) }, errors);
}

const describeAttribute = ({ name, type, key }) => [name, type, key].filter(Boolean).join(' ');

function describeEr({ entities, relations }) {
  const labels = labelsById(entities);
  const entityTexts = entities.map(({ label, attributes }) => (attributes?.length ? `${label} (${attributes.map(describeAttribute).join(', ')})` : label));
  const relationTexts = (relations ?? []).map(({ from, to, label, cardinality }) => {
    const [fromSide, toSide] = cardinalitySides(cardinality).map(side => MEANINGS[side]);
    return `${labels.get(from)} (${fromSide}) to ${labels.get(to)} (${toSide})${label ? `: ${label}` : ''}`;
  });
  return `er diagram. Entities: ${entityTexts.join('; ')}.${relationTexts.length ? ` Relations: ${relationTexts.join('; ')}.` : ''}`;
}

const layout = ({ entities, relations }, frame) => layoutEr({
  entities,
  relations: (relations ?? []).map(relation => ({ ...relation, sides: cardinalitySides(relation.cardinality) }))
}, frame);

export const erType = { id: 'er', family: 'er', schema: erSchema, validate: validateEr, layout, describe: describeEr };
