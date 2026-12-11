import type { ContainerDimensions, PhysicsSquishConfig } from './types';

export const DEFAULT_CONTAINER: ContainerDimensions = {
  width: 5.4,
  height: 6.4,
  depth: 1.95,
};

export const DEFAULT_MAX_PLUSHIES = 48;

export const DEFAULT_BACKGROUND = '#f6f5f2';

export const DEFAULT_PHYSICS_SQUISH_CONFIG: PhysicsSquishConfig = {
  gravity: 0,
  turbulence: 1.35,
  linearDamping: 2.35,
  angularDamping: 2.4,
  cozyPull: 2.8,
  cursorPush: 11.0,
  cursorIndent: 0.34,
  neighborSquish: 0.82,
  squashStretch: 0.22,
  jellyOpacity: 0.9,
};

export interface TunerField {
  key: keyof PhysicsSquishConfig;
  label: string;
  group: 'physics' | 'squish';
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}

export const TUNER_FIELDS: TunerField[] = [
  {
    key: 'turbulence',
    label: 'Float & Drift',
    group: 'physics',
    min: 0,
    max: 3.5,
    step: 0.05,
    format: (v) => v.toFixed(2),
  },
  {
    key: 'linearDamping',
    label: 'Balloon Damping',
    group: 'physics',
    min: 0.6,
    max: 6.0,
    step: 0.1,
    format: (v) => v.toFixed(1),
  },
  {
    key: 'cozyPull',
    label: 'Cozy Packing Pull',
    group: 'physics',
    min: 0,
    max: 7.0,
    step: 0.1,
    format: (v) => v.toFixed(1),
  },
  {
    key: 'cursorPush',
    label: 'Cursor Force',
    group: 'physics',
    min: 2.0,
    max: 24.0,
    step: 0.5,
    format: (v) => v.toFixed(1),
  },
  {
    key: 'cursorIndent',
    label: 'Cursor Indent',
    group: 'squish',
    min: 0,
    max: 0.6,
    step: 0.01,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'neighborSquish',
    label: 'Seam Flattening',
    group: 'squish',
    min: 0,
    max: 1.25,
    step: 0.02,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'squashStretch',
    label: 'Squash & Stretch',
    group: 'squish',
    min: 0,
    max: 0.45,
    step: 0.01,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'jellyOpacity',
    label: 'Soft Rim Glow',
    group: 'squish',
    min: 0.7,
    max: 1.0,
    step: 0.01,
    format: (v) => `${Math.round((1.0 - v) * 333)}%`,
  },
];
