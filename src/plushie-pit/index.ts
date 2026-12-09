export { PlushiePit } from './components/PlushiePit';
export {
  DEFAULT_BACKGROUND,
  DEFAULT_CONTAINER,
  DEFAULT_MAX_PLUSHIES,
  DEFAULT_PHYSICS_SQUISH_CONFIG,
  TUNER_FIELDS,
} from './config';
export {
  DEFAULT_PLUSHIE_REGISTRY,
  extendPlushieRegistry,
  getPlushieById,
  pickWeightedPlushie,
} from './registry';
export { getSuperellipsoidGeometry } from './geometry/superellipsoid';
export { createSquishMaterial } from './materials/squishMaterial';
export type {
  ContainerDimensions,
  GlbModelSource,
  PhysicsSquishConfig,
  PlushieDefinition,
  PlushieGeometrySource,
  PlushieInstance,
  PlushieMaterialPreset,
  PlushiePitProps,
  SuperellipsoidShape,
} from './types';
