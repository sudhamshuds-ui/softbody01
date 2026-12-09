import type { PlushieDefinition } from './types';

/**
 * Default Phase 1 procedural plushie catalog.
 * Shapes use uniform 12–14 segment cube-sphere superellipsoids styled as
 * glossy translucent jelly cushions, plus a modular schema ready for Phase 3
 * Blender `.glb` models (`source: { type: 'glb', url: '...' }`).
 */
export const DEFAULT_PLUSHIE_REGISTRY: PlushieDefinition[] = [
  {
    id: 'cherry-cushion',
    label: 'Cherry Cushion',
    weight: 1.3,
    baseRadius: 0.48,
    colliderRatio: 0.89,
    source: {
      type: 'superellipsoid',
      segments: 14,
      exponent: 3.35,
      aspect: [1.04, 1.0, 0.92],
    },
    material: {
      color: '#ef3b32',
      subsurfaceColor: '#ff7b66',
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      sheenColor: '#ffd4cc',
      fresnelStrength: 0.42,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'cobalt-puff',
    label: 'Cobalt Puff',
    weight: 1.25,
    baseRadius: 0.49,
    colliderRatio: 0.89,
    source: {
      type: 'superellipsoid',
      segments: 14,
      exponent: 3.15,
      aspect: [1.02, 1.02, 0.94],
    },
    material: {
      color: '#2c5ee8',
      subsurfaceColor: '#76a4ff',
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      sheenColor: '#cce0ff',
      fresnelStrength: 0.45,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'butter-pillow',
    label: 'Butter Pillow',
    weight: 1.25,
    baseRadius: 0.47,
    colliderRatio: 0.89,
    source: {
      type: 'superellipsoid',
      segments: 14,
      exponent: 3.45,
      aspect: [1.06, 0.98, 0.9],
    },
    material: {
      color: '#ffd452',
      subsurfaceColor: '#fff0a6',
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      sheenColor: '#fffbe6',
      fresnelStrength: 0.36,
      eyeColor: '#24211e',
    },
  },
  {
    id: 'bubblegum-mochi',
    label: 'Bubblegum Mochi',
    weight: 1.15,
    baseRadius: 0.47,
    colliderRatio: 0.9,
    source: {
      type: 'superellipsoid',
      segments: 12,
      exponent: 2.35,
      aspect: [1.04, 1.0, 0.95],
    },
    material: {
      color: '#f24395',
      subsurfaceColor: '#ff96c9',
      roughness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      sheenColor: '#ffd9eb',
      fresnelStrength: 0.44,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'emerald-jelly',
    label: 'Emerald Jelly',
    weight: 1.15,
    baseRadius: 0.48,
    colliderRatio: 0.89,
    source: {
      type: 'superellipsoid',
      segments: 14,
      exponent: 3.3,
      aspect: [1.02, 1.02, 0.92],
    },
    material: {
      color: '#2eb86b',
      subsurfaceColor: '#7ff0ab',
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      sheenColor: '#d4ffe6',
      fresnelStrength: 0.45,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'tangerine-bun',
    label: 'Tangerine Bun',
    weight: 1.15,
    baseRadius: 0.46,
    colliderRatio: 0.9,
    source: {
      type: 'superellipsoid',
      segments: 12,
      exponent: 2.55,
      aspect: [1.05, 0.97, 0.95],
    },
    material: {
      color: '#ff7a29',
      subsurfaceColor: '#ffba75',
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      sheenColor: '#ffe6cc',
      fresnelStrength: 0.42,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'grape-drop',
    label: 'Grape Drop',
    weight: 1.05,
    baseRadius: 0.46,
    colliderRatio: 0.9,
    source: {
      type: 'superellipsoid',
      segments: 12,
      exponent: 2.25,
      aspect: [1.0, 1.02, 0.96],
    },
    material: {
      color: '#9558e8',
      subsurfaceColor: '#cba6ff',
      roughness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      sheenColor: '#eadbff',
      fresnelStrength: 0.46,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'glacial-cube',
    label: 'Glacial Cube',
    weight: 1.1,
    baseRadius: 0.47,
    colliderRatio: 0.89,
    source: {
      type: 'superellipsoid',
      segments: 14,
      exponent: 3.6,
      aspect: [1.02, 1.0, 0.92],
    },
    material: {
      color: '#7ccdf2',
      subsurfaceColor: '#c9f0ff',
      opacity: 0.82,
      roughness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      sheenColor: '#eefaff',
      fresnelStrength: 0.56,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'marshmallow-squircle',
    label: 'Marshmallow Squircle',
    weight: 1.05,
    baseRadius: 0.48,
    colliderRatio: 0.89,
    source: {
      type: 'superellipsoid',
      segments: 14,
      exponent: 3.45,
      aspect: [1.03, 1.01, 0.9],
    },
    material: {
      color: '#f7f5f0',
      subsurfaceColor: '#ffffff',
      opacity: 0.94,
      roughness: 0.18,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      sheenColor: '#ffffff',
      fresnelStrength: 0.25,
      eyeColor: '#232220',
    },
  },
  {
    id: 'pistachio-pebble',
    label: 'Pistachio Pebble',
    weight: 0.95,
    baseRadius: 0.45,
    colliderRatio: 0.9,
    source: {
      type: 'superellipsoid',
      segments: 12,
      exponent: 2.4,
      aspect: [1.06, 0.96, 0.95],
    },
    material: {
      color: '#7ed35b',
      subsurfaceColor: '#c4f7a6',
      roughness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      sheenColor: '#e9ffdb',
      fresnelStrength: 0.4,
      eyeColor: '#232220',
    },
  },
  {
    id: 'coral-bean',
    label: 'Coral Bean',
    weight: 0.95,
    baseRadius: 0.46,
    colliderRatio: 0.9,
    source: {
      type: 'superellipsoid',
      segments: 12,
      exponent: 2.8,
      aspect: [0.98, 1.06, 0.92],
    },
    material: {
      color: '#ff6659',
      subsurfaceColor: '#ffa89e',
      roughness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      sheenColor: '#ffe0dc',
      fresnelStrength: 0.42,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'licorice-gem',
    label: 'Licorice Gem',
    weight: 0.65,
    baseRadius: 0.46,
    colliderRatio: 0.89,
    source: {
      type: 'superellipsoid',
      segments: 14,
      exponent: 3.3,
      aspect: [1.01, 1.01, 0.94],
    },
    material: {
      color: '#22242a',
      subsurfaceColor: '#545b70',
      opacity: 0.94,
      roughness: 0.11,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      sheenColor: '#98a0b8',
      fresnelStrength: 0.38,
      eyeColor: '#fffdf9',
    },
  },
];

/**
 * Picks a plushie definition from a registry using weighted random selection,
 * optionally avoiding immediate repetition of the last spawned ID.
 */
export function pickWeightedPlushie(
  registry: PlushieDefinition[],
  avoidId?: string,
): PlushieDefinition {
  const candidates =
    registry.length > 1 && avoidId
      ? registry.filter((item) => item.id !== avoidId)
      : registry;

  let totalWeight = 0;
  for (let i = 0; i < candidates.length; i++) {
    totalWeight += Math.max(0.01, candidates[i].weight);
  }

  let r = Math.random() * totalWeight;
  for (let i = 0; i < candidates.length; i++) {
    r -= Math.max(0.01, candidates[i].weight);
    if (r <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

export function getPlushieById(
  registry: PlushieDefinition[],
  id: string,
): PlushieDefinition {
  return registry.find((item) => item.id === id) ?? registry[0];
}

/**
 * Helper to extend the default registry with custom procedural or Phase 3 `.glb` models.
 */
export function extendPlushieRegistry(
  extras: PlushieDefinition[],
  base: PlushieDefinition[] = DEFAULT_PLUSHIE_REGISTRY,
): PlushieDefinition[] {
  const map = new Map<string, PlushieDefinition>();
  for (const item of base) map.set(item.id, item);
  for (const item of extras) map.set(item.id, item);
  return Array.from(map.values());
}
