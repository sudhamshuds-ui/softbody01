import { useGLTF } from '@react-three/drei';
import type { PlushieDefinition } from './types';

/**
 * Default Grok Bot .glb catalog authored in Blender (6 core silhouettes × 9 tactile finishes).
 * Each GLB includes clean quad topology, baked PBR textures where applicable, and 5 reactive
 * 3D expression meshes (Eyes_Neutral + Blink morph target, Eyes_Squish, Eyes_Surprised,
 * Eyes_Dizzy, Eyes_Sleepy) conformed to the exact curved front surface.
 */
export const DEFAULT_PLUSHIE_REGISTRY: PlushieDefinition[] = [
  {
    id: 'grok-orb-obsidian',
    label: 'Obsidian Orb',
    weight: 1.35,
    baseRadius: 0.48,
    colliderRatio: 0.89,
    source: {
      type: 'glb',
      url: '/models/grok_orb_obsidian.glb',
      scale: 1.0,
      preserveMaterials: true,
      translucent: false,
    },
    material: {
      color: '#12141a',
      subsurfaceColor: '#39466a',
      fresnelStrength: 0.28,
      eyeColor: '#fffdf8',
    },
  },
  {
    id: 'grok-orb-plush',
    label: 'Cobalt Plush Orb',
    weight: 1.15,
    baseRadius: 0.48,
    colliderRatio: 0.89,
    source: {
      type: 'glb',
      url: '/models/grok_orb_plush.glb',
      scale: 1.0,
      preserveMaterials: true,
      translucent: false,
    },
    material: {
      color: '#2960f0',
      subsurfaceColor: '#78a8ff',
      fresnelStrength: 0.42,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'grok-squircle-knit',
    label: 'Cable-Knit Squircle',
    weight: 1.2,
    baseRadius: 0.49,
    colliderRatio: 0.88,
    source: {
      type: 'glb',
      url: '/models/grok_squircle_knit.glb',
      scale: 1.0,
      preserveMaterials: true,
      translucent: false,
    },
    material: {
      color: '#346ef0',
      subsurfaceColor: '#8eb8ff',
      fresnelStrength: 0.34,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'grok-squircle-terrazzo',
    label: 'Terrazzo Squircle',
    weight: 1.15,
    baseRadius: 0.48,
    colliderRatio: 0.88,
    source: {
      type: 'glb',
      url: '/models/grok_squircle_terrazzo.glb',
      scale: 1.0,
      preserveMaterials: true,
      translucent: false,
    },
    material: {
      color: '#f3f1ec',
      subsurfaceColor: '#ffffff',
      fresnelStrength: 0.12,
      eyeColor: '#1b1c20',
    },
  },
  {
    id: 'grok-squircle-mint',
    label: 'Frosted Mint Squircle',
    weight: 1.25,
    baseRadius: 0.48,
    colliderRatio: 0.88,
    source: {
      type: 'glb',
      url: '/models/grok_squircle_mint.glb',
      scale: 1.0,
      preserveMaterials: true,
      translucent: true,
    },
    material: {
      color: '#38cc9b',
      subsurfaceColor: '#98ffe0',
      opacity: 0.88,
      fresnelStrength: 0.48,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'grok-triangle-berry',
    label: 'Berry Triangle',
    weight: 1.25,
    baseRadius: 0.49,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_triangle_berry.glb',
      scale: 1.0,
      preserveMaterials: true,
      translucent: true,
    },
    material: {
      color: '#f23292',
      subsurfaceColor: '#ff96ce',
      opacity: 0.92,
      fresnelStrength: 0.44,
      eyeColor: '#fffdf9',
    },
  },
  {
    id: 'grok-cloud-tangerine',
    label: 'Tangerine Cloud',
    weight: 1.25,
    baseRadius: 0.5,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_cloud_tangerine.glb',
      scale: 1.0,
      preserveMaterials: true,
      translucent: false,
    },
    material: {
      color: '#ff7828',
      subsurfaceColor: '#ffca78',
      fresnelStrength: 0.42,
      eyeColor: '#fffdf8',
    },
  },
  {
    id: 'grok-teardrop-chrome',
    label: 'Chrome Teardrop',
    weight: 1.1,
    baseRadius: 0.48,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_teardrop_chrome.glb',
      scale: 1.0,
      preserveMaterials: true,
      translucent: false,
    },
    material: {
      color: '#eef2f7',
      subsurfaceColor: '#ffffff',
      fresnelStrength: 0.0,
      eyeColor: '#ffffff',
    },
  },
  {
    id: 'grok-clover-walnut',
    label: 'Walnut Clover',
    weight: 1.1,
    baseRadius: 0.49,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_clover_walnut.glb',
      scale: 1.0,
      preserveMaterials: true,
      translucent: false,
    },
    material: {
      color: '#7c4926',
      subsurfaceColor: '#c48654',
      fresnelStrength: 0.14,
      eyeColor: '#fffbf2',
    },
  },
];

// Preload all Grok Bot GLB assets so hover/tap spawning is instant with zero hitch
for (const def of DEFAULT_PLUSHIE_REGISTRY) {
  if (def.source.type === 'glb') {
    useGLTF.preload(def.source.url);
  }
}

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
 * Helper to extend the default registry with custom procedural or .glb models.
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
