import { layoutComparison } from '../layout/comparison.mjs';
import { layoutBars, layoutMatrix } from '../layout/editorial.mjs';
import { layoutRoadmap } from '../layout/roadmap.mjs';
import { layoutTimeline } from '../layout/timeline.mjs';
import { checkPhase, checkPoints, editorialType } from './editorial.mjs';
import { graphType } from './graph.mjs';
import { ganttType } from './gantt.mjs';
import { quadrantType } from './quadrant.mjs';
import { sankeyType } from './sankey.mjs';
import { erType } from './er.mjs';
import { classType } from './class.mjs';
import { c4Type } from './c4.mjs';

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
  editorialType('roadmap', layoutRoadmap, checkPhase),
  graphType('hierarchy'),
  graphType('journey'),
  editorialType('comparison', layoutComparison, checkPoints),
  editorialType('matrix', layoutMatrix),
  editorialType('chart', layoutBars),
  ganttType,
  quadrantType,
  sankeyType,
  erType,
  classType,
  c4Type
];

const REGISTRY = new Map(DEFINITIONS.map(definition => [definition.id, definition]));

export const typeFor = id => REGISTRY.get(id);
export const supportedTypes = () => [...REGISTRY.keys()];
