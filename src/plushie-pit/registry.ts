import { useGLTF } from '@react-three/drei';
import type { PlushieDefinition } from './types';

/**
 * Default Grok Bot catalog: 6 ultra-smooth Blender core silhouettes paired with
 * 9 vibrant, subsurface-glowing gradients inspired by the electric multi-color
 * Universe palette (sunset orange, neon emerald, hyper cobalt, cyber violet,
 * candy sakura pink, cosmic indigo, seafoam-cobalt, coral-berry, orchid-lilac).
 * All bots feature crisp white reactive 3D eyes (no white-body / black-eye bots).
 */
export const DEFAULT_PLUSHIE_REGISTRY: PlushieDefinition[] = [
  {
    id: 'grok-orb-indigo',
    label: 'Cosmic Indigo Orb',
    weight: 1.2,
    baseRadius: 0.48,
    colliderRatio: 0.89,
    source: {
      type: 'glb',
      url: '/models/grok_orb.glb',
      scale: 1.0,
    },
    material: {
      color: '#2a1b66',
      subsurfaceColor: '#8f63ff',
      fresnelStrength: 0.46,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#6448d6',
        mid: '#28185e',
        bottom: '#7d246e',
        shadow: '#170d3b',
        rim: '#c7a6ff',
      },
    },
  },
  {
    id: 'grok-orb-violet',
    label: 'Cyber Violet Orb',
    weight: 1.25,
    baseRadius: 0.48,
    colliderRatio: 0.89,
    source: {
      type: 'glb',
      url: '/models/grok_orb.glb',
      scale: 1.0,
    },
    material: {
      color: '#6e4fff',
      subsurfaceColor: '#b894ff',
      fresnelStrength: 0.48,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#c9a6ff',
        mid: '#6d4dff',
        bottom: '#2f19bf',
        shadow: '#211094',
        rim: '#e8d4ff',
      },
    },
  },
  {
    id: 'grok-squircle-emerald',
    label: 'Electric Mint Squircle',
    weight: 1.3,
    baseRadius: 0.49,
    colliderRatio: 0.88,
    source: {
      type: 'glb',
      url: '/models/grok_squircle.glb',
      scale: 1.0,
    },
    material: {
      color: '#34e88c',
      subsurfaceColor: '#7dffba',
      fresnelStrength: 0.46,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#9effc8',
        mid: '#32e68a',
        bottom: '#0c9c72',
        shadow: '#08755a',
        rim: '#d4ffe8',
      },
    },
  },
  {
    id: 'grok-squircle-cobalt',
    label: 'Hyper Cobalt Squircle',
    weight: 1.25,
    baseRadius: 0.48,
    colliderRatio: 0.88,
    source: {
      type: 'glb',
      url: '/models/grok_squircle.glb',
      scale: 1.0,
    },
    material: {
      color: '#3d6eff',
      subsurfaceColor: '#78b2ff',
      fresnelStrength: 0.46,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#add6ff',
        mid: '#3e6eff',
        bottom: '#1429bf',
        shadow: '#0d1c91',
        rim: '#dbedff',
      },
    },
  },
  {
    id: 'grok-squircle-seafoam',
    label: 'Aqua Cobalt Squircle',
    weight: 1.15,
    baseRadius: 0.48,
    colliderRatio: 0.88,
    source: {
      type: 'glb',
      url: '/models/grok_squircle.glb',
      scale: 1.0,
    },
    material: {
      color: '#29c7f0',
      subsurfaceColor: '#78f5ff',
      fresnelStrength: 0.46,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#85ffe0',
        mid: '#28c4f2',
        bottom: '#2246e6',
        shadow: '#172eb5',
        rim: '#ccfff5',
      },
    },
  },
  {
    id: 'grok-triangle-sakura',
    label: 'Candy Sakura Triangle',
    weight: 1.25,
    baseRadius: 0.49,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_triangle.glb',
      scale: 1.0,
    },
    material: {
      color: '#ff66cc',
      subsurfaceColor: '#ffa8e6',
      fresnelStrength: 0.48,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#ffd1f5',
        mid: '#ff66cc',
        bottom: '#c9269c',
        shadow: '#991878',
        rim: '#ffebfc',
      },
    },
  },
  {
    id: 'grok-cloud-sunset',
    label: 'Sunset Flame Cloud',
    weight: 1.35,
    baseRadius: 0.5,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_cloud.glb',
      scale: 1.0,
    },
    material: {
      color: '#ff6f2e',
      subsurfaceColor: '#ffaa47',
      fresnelStrength: 0.48,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#ffc95c',
        mid: '#ff6f2e',
        bottom: '#d9282b',
        shadow: '#a81822',
        rim: '#ffe49e',
      },
    },
  },
  {
    id: 'grok-teardrop-orchid',
    label: 'Orchid Lilac Teardrop',
    weight: 1.15,
    baseRadius: 0.48,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_teardrop.glb',
      scale: 1.0,
    },
    material: {
      color: '#a85cff',
      subsurfaceColor: '#de9eff',
      fresnelStrength: 0.48,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#e6c2ff',
        mid: '#a85cff',
        bottom: '#6722d9',
        shadow: '#4a15a8',
        rim: '#f5e0ff',
      },
    },
  },
  {
    id: 'grok-clover-coral',
    label: 'Coral Berry Clover',
    weight: 1.2,
    baseRadius: 0.49,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_clover.glb',
      scale: 1.0,
    },
    material: {
      color: '#ff5266',
      subsurfaceColor: '#ff96a8',
      fresnelStrength: 0.46,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#ffb8c4',
        mid: '#ff5266',
        bottom: '#c71a54',
        shadow: '#961040',
        rim: '#ffe0e6',
      },
    },
  },
];

// Preload the 6 core smooth Grok Bot GLB assets so spawning is instant
const preloadedUrls = new Set<string>();
for (const def of DEFAULT_PLUSHIE_REGISTRY) {
  if (def.source.type === 'glb' && !preloadedUrls.has(def.source.url)) {
    preloadedUrls.add(def.source.url);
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
