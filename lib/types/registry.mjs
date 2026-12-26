import { layoutComparison } from '../layout/comparison.mjs';
import { layoutBars, layoutMatrix } from '../layout/editorial.mjs';
import { layoutRoadmap } from '../layout/roadmap.mjs';
import { layoutTimeline } from '../layout/timeline.mjs';
import { checkPhase, checkPoints, editorialType } from './editorial.mjs';
import { graphType } from './graph.mjs';

/**
 * One row per diagram type:
 *   validate(model, errors)      pushes messages onto errors
 *   layout(model, { offset })    pure; returns { width, height, elements } (see scene.mjs)
 *   describe(model)              text for the SVG <desc>
 */
const DEFINITIONS = [
  graphType('architecture'),
  graphType('dataflow'),
  graphType('workflow'),
  graphType('sequence'),
  graphType('lifecycle'),
  editorialType('timeline', layoutTimeline),
  editorialType('roadmap', layoutRoadmap, checkPhase),
  graphType('hierarchy'),
  graphType('journey'),
  editorialType('comparison', layoutComparison, checkPoints),
  editorialType('matrix', layoutMatrix),
  editorialType('chart', layoutBars)
];

const REGISTRY = new Map(DEFINITIONS.map(definition => [definition.id, definition]));

export const typeFor = id => REGISTRY.get(id);
export const supportedTypes = () => [...REGISTRY.keys()];
