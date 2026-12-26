import { layoutBars, layoutMatrix, layoutTimeline } from '../layout/editorial.mjs';
import { editorialType } from './editorial.mjs';
import { graphType } from './graph.mjs';

/**
 * One row per diagram type:
 *   validate(model, errors)      pushes messages onto errors
 *   layout(model, { offset })    pure; returns { width, height, elements } (see scene.mjs)
 *   describe(model)              text for the SVG <desc>
 *   schema                       optional JSON Schema fragment; defaults to the family's (see schema.mjs)
 */
const DEFINITIONS = [
  graphType('architecture'),
  graphType('dataflow'),
  graphType('workflow'),
  graphType('sequence'),
  graphType('lifecycle'),
  editorialType('timeline', layoutTimeline),
  editorialType('roadmap', layoutTimeline),
  graphType('hierarchy'),
  graphType('journey'),
  editorialType('comparison', layoutBars),
  editorialType('matrix', layoutMatrix),
  editorialType('chart', layoutBars)
];

const REGISTRY = new Map(DEFINITIONS.map(definition => [definition.id, definition]));

export const typeFor = id => REGISTRY.get(id);
export const supportedTypes = () => [...REGISTRY.keys()];
