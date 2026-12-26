import { layoutClass } from '../layout/class.mjs';
import { hasText } from '../validation.mjs';
import { checkChoice, checkOptionalText, labelsById, validateEntries, validateLinks } from './entries.mjs';
import { classSchema } from './schemas.mjs';

const MAX_CLASSES = 24;
const MAX_MEMBERS = 20;
const MAX_RELATIONS = 48;
const RELATION_PHRASES = {
  inheritance: 'inherits from',
  implementation: 'implements',
  composition: 'is composed of',
  aggregation: 'aggregates',
  association: 'is associated with',
  dependency: 'depends on'
};

function checkMembers(entry, path, key, errors) {
  const members = entry[key];
  if (members == null) return;
  if (!Array.isArray(members)) return errors.push(`${path}.${key} must be an array.`);
  if (members.length > MAX_MEMBERS) return errors.push(`${path} supports at most ${MAX_MEMBERS} ${key}, got ${members.length}.`);
  members.forEach((member, index) => {
    if (typeof member !== 'string' || !hasText(member)) errors.push(`${path}.${key}[${index}] must be a non-empty string.`);
  });
}

function validateClass(model, errors) {
  const ids = validateEntries(model, 'classes', {
    max: MAX_CLASSES,
    check: (entry, path) => {
      checkOptionalText(entry, path, ['stereotype'], errors);
      checkMembers(entry, path, 'attributes', errors);
      checkMembers(entry, path, 'methods', errors);
    }
  }, errors);
  validateLinks(model, 'relations', {
    ids,
    max: MAX_RELATIONS,
    allowsSelf: true,
    check: (relation, path) => {
      checkOptionalText(relation, path, ['label'], errors);
      checkChoice(relation.kind, `${path}.kind`, Object.keys(RELATION_PHRASES), errors);
      if (['inheritance', 'implementation'].includes(relation.kind) && relation.from === relation.to) errors.push(`${path} cannot make a class its own parent.`);
    }
  }, errors);
}

function describeClassBox({ label, stereotype, attributes, methods }) {
  const members = [...(attributes?.length ? [`attributes ${attributes.join(', ')}`] : []), ...(methods?.length ? [`methods ${methods.join(', ')}`] : [])];
  return `${label}${stereotype ? ` [${stereotype}]` : ''}${members.length ? ` (${members.join('; ')})` : ''}`;
}

function describeClass({ classes, relations }) {
  const labels = labelsById(classes);
  const relationTexts = (relations ?? []).map(({ from, to, kind, label }) => `${labels.get(from)} ${RELATION_PHRASES[kind]} ${labels.get(to)}${label ? ` (${label})` : ''}`);
  return `class diagram. Classes: ${classes.map(describeClassBox).join('; ')}.${relationTexts.length ? ` Relations: ${relationTexts.join('; ')}.` : ''}`;
}

export const classType = { id: 'class', family: 'class', schema: classSchema, validate: validateClass, layout: layoutClass, describe: describeClass };
