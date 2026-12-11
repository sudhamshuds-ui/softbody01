import { useGLTF } from '@react-three/drei';
import type { PlushieDefinition } from './types';

/**
 * Default Grok Bot .glb catalog authored in Blender (6 core silhouettes × 9 vibrant
 * luminous matte-toon gradient finishes inspired by glowing soft-vinyl characters).
 * Each GLB includes 5 reactive 3D expressions + a Blink morph target on Eyes_Neutral.
 */
export const DEFAULT_PLUSHIE_REGISTRY: PlushieDefinition[] = [
  {
    id: 'grok-orb-obsidian',
    label: 'Twilight Indigo Orb',
    weight: 1.2,
    baseRadius: 0.48,
    colliderRatio: 0.89,
    source: {
      type: 'glb',
      url: '/models/grok_orb_obsidian.glb',
      scale: 1.0,
    },
    material: {
      color: '#251e4a',
      subsurfaceColor: '#8d7dff',
      fresnelStrength: 0.42,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#524696',
        mid: '#261e4d',
        bottom: '#6e2c5c',
        shadow: '#171133',
        rim: '#a698ff',
      },
    },
  },
  {
    id: 'grok-orb-plush',
    label: 'Periwinkle Violet Orb',
    weight: 1.2,
    baseRadius: 0.48,
    colliderRatio: 0.89,
    source: {
      type: 'glb',
      url: '/models/grok_orb_plush.glb',
      scale: 1.0,
    },
    material: {
      color: '#5b5eff',
      subsurfaceColor: '#b5b8ff',
      fresnelStrength: 0.44,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#9fa6ff',
        mid: '#5a5eff',
        bottom: '#3a2ee0',
        shadow: '#2a1fb5',
        rim: '#d4d8ff',
      },
    },
  },
  {
    id: 'grok-squircle-knit',
    label: 'Sky Cerulean Squircle',
    weight: 1.2,
    baseRadius: 0.49,
    colliderRatio: 0.88,
    source: {
      type: 'glb',
      url: '/models/grok_squircle_knit.glb',
      scale: 1.0,
    },
    material: {
      color: '#4ab4ff',
      subsurfaceColor: '#bce8ff',
      fresnelStrength: 0.42,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#b0ecff',
        mid: '#4fb8ff',
        bottom: '#2b7cf5',
        shadow: '#1e58c7',
        rim: '#e0f7ff',
      },
    },
  },
  {
    id: 'grok-squircle-terrazzo',
    label: 'Peach Cream Squircle',
    weight: 1.1,
    baseRadius: 0.48,
    colliderRatio: 0.88,
    source: {
      type: 'glb',
      url: '/models/grok_squircle_terrazzo.glb',
      scale: 1.0,
    },
    material: {
      color: '#ffece0',
      subsurfaceColor: '#ffffff',
      fresnelStrength: 0.38,
      eyeColor: '#1b1922',
      toonGradient: {
        top: '#fffcf7',
        mid: '#ffede3',
        bottom: '#ffd2bd',
        shadow: '#f2b194',
        rim: '#ffffff',
      },
    },
  },
  {
    id: 'grok-squircle-mint',
    label: 'Aqua Mint Squircle',
    weight: 1.2,
    baseRadius: 0.48,
    colliderRatio: 0.88,
    source: {
      type: 'glb',
      url: '/models/grok_squircle_mint.glb',
      scale: 1.0,
    },
    material: {
      color: '#34deb0',
      subsurfaceColor: '#a8ffea',
      fresnelStrength: 0.44,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#adffea',
        mid: '#39dfb2',
        bottom: '#14b38e',
        shadow: '#0e8a70',
        rim: '#dcfff6',
      },
    },
  },
  {
    id: 'grok-triangle-berry',
    label: 'Berry Pink Triangle',
    weight: 1.25,
    baseRadius: 0.49,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_triangle_berry.glb',
      scale: 1.0,
    },
    material: {
      color: '#f73b98',
      subsurfaceColor: '#ffb3dd',
      fresnelStrength: 0.42,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#ff96cf',
        mid: '#f73b98',
        bottom: '#d4176e',
        shadow: '#a30f55',
        rim: '#ffd1ea',
      },
    },
  },
  {
    id: 'grok-cloud-tangerine',
    label: 'Mango Tangerine Cloud',
    weight: 1.35,
    baseRadius: 0.5,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_cloud_tangerine.glb',
      scale: 1.0,
    },
    material: {
      color: '#ff9a2e',
      subsurfaceColor: '#fff0a6',
      fresnelStrength: 0.46,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#ffee78',
        mid: '#ffa638',
        bottom: '#ff5c24',
        shadow: '#de3b12',
        rim: '#fff8c4',
      },
    },
  },
  {
    id: 'grok-teardrop-chrome',
    label: 'Lilac Dream Teardrop',
    weight: 1.15,
    baseRadius: 0.48,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_teardrop_chrome.glb',
      scale: 1.0,
    },
    material: {
      color: '#916bff',
      subsurfaceColor: '#dfc9ff',
      fresnelStrength: 0.44,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#dcc4ff',
        mid: '#946eff',
        bottom: '#623ae8',
        shadow: '#4723ba',
        rim: '#f2e6ff',
      },
    },
  },
  {
    id: 'grok-clover-walnut',
    label: 'Cherry Coral Clover',
    weight: 1.25,
    baseRadius: 0.49,
    colliderRatio: 0.86,
    source: {
      type: 'glb',
      url: '/models/grok_clover_walnut.glb',
      scale: 1.0,
    },
    material: {
      color: '#f2302e',
      subsurfaceColor: '#ffad99',
      fresnelStrength: 0.4,
      eyeColor: '#fffef9',
      toonGradient: {
        top: '#ff7b54',
        mid: '#f22e2e',
        bottom: '#c71228',
        shadow: '#990b1e',
        rim: '#ffc2b0',
      },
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
