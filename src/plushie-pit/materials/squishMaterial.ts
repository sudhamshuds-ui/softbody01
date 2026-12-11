import * as THREE from 'three';
import type { PlushieMaterialPreset } from '../types';

export const MAX_SQUISH_NEIGHBORS = 6;

export interface SquishUniforms {
  uLocalCursorPos: { value: THREE.Vector3 };
  uCursorActive: { value: number };
  uCursorRadius: { value: number };
  uCursorIndent: { value: number };
  uNeighborSquish: { value: number };
  uNeighborCount: { value: number };
  /** Contact seam bevel radius in mesh-local space (scales cleanly with meshScale). */
  uSquishBevel: { value: number };
  /**
   * Each vec4 stores (nx, ny, nz, planeDist) in mesh-local space:
   * - n = unit vector pointing from this plushie toward the touching neighbor
   * - planeDist = signed distance to the contact seam plane along n
   */
  uLocalNeighbors: { value: THREE.Vector4[] };
  uSubsurfaceColor: { value: THREE.Color };
  uFresnelStrength: { value: number };
}

export interface SquishPhysicalMaterial extends THREE.MeshPhysicalMaterial {
  userData: {
    squishUniforms: SquishUniforms;
    baseOpacity: number;
    isTranslucent?: boolean;
  };
}

const VERTEX_COMMON_INJECT = /* glsl */ `
#include <common>
uniform vec3 uLocalCursorPos;
uniform float uCursorActive;
uniform float uCursorRadius;
uniform float uCursorIndent;
uniform float uNeighborSquish;
uniform int uNeighborCount;
uniform float uSquishBevel;
uniform vec4 uLocalNeighbors[${MAX_SQUISH_NEIGHBORS}];
`;

/**
 * Bend objectNormal smoothly for neighbor contact seams and cursor indentation.
 * Runs right after morphnormal_vertex so morphed meshes stay aligned.
 */
const VERTEX_SQUISH_NORMAL_INJECT = /* glsl */ `
#include <morphnormal_vertex>
{
  vec3 sqNormalPos = vec3(position);
  if (uNeighborSquish > 0.001) {
    for (int i = 0; i < ${MAX_SQUISH_NEIGHBORS}; i++) {
      if (i >= uNeighborCount) break;
      vec4 nb = uLocalNeighbors[i];
      vec3 nDir = nb.xyz;
      float planeDist = nb.w;
      float proj = dot(sqNormalPos, nDir);
      float bevel = max(0.01, uSquishBevel);
      float excess = proj - (planeDist - bevel);
      if (excess > 0.0) {
        float flatAmount = (excess * excess) / (excess + bevel);
        float squish = flatAmount * uNeighborSquish;
        sqNormalPos -= nDir * squish;
        float seamBlend = clamp((squish / max(bevel, 0.05)) * 0.24, 0.0, 0.62);
        objectNormal = normalize(mix(objectNormal, nDir, seamBlend));
      }
    }
  }
  if (uCursorActive > 0.001 && uCursorIndent > 0.001) {
    vec3 toVert = sqNormalPos - uLocalCursorPos;
    float dist = length(toVert);
    if (dist < uCursorRadius) {
      float t = 1.0 - dist / uCursorRadius;
      float falloff = t * t * (3.0 - 2.0 * t);
      vec3 awayDir = dist > 0.0001 ? (toVert / dist) : -objectNormal;
      float facing = smoothstep(-0.3, 0.5, dot(objectNormal, -awayDir));
      float depth = falloff * uCursorIndent * uCursorActive * facing;
      float normBend = clamp((depth / max(uCursorRadius, 0.1)) * 2.8, 0.0, 0.9);
      objectNormal = normalize(objectNormal - awayDir * normBend);
    }
  }
}
`;

/**
 * Displace transformed position AFTER morphtarget_vertex so Blink shape keys
 * evaluate first and then squish in 100% mathematical lockstep with the body!
 */
const VERTEX_SQUISH_POS_INJECT = /* glsl */ `
#include <morphtarget_vertex>
{
  vec3 sqN = normalize(objectNormal);
  // 1. Neighbor seam flattening with smooth C1 pillow bevel & volume-preserving rim bulge
  if (uNeighborSquish > 0.001) {
    for (int i = 0; i < ${MAX_SQUISH_NEIGHBORS}; i++) {
      if (i >= uNeighborCount) break;
      vec4 nb = uLocalNeighbors[i];
      vec3 nDir = nb.xyz;
      float planeDist = nb.w;
      float proj = dot(transformed, nDir);
      float bevel = max(0.01, uSquishBevel);
      float excess = proj - (planeDist - bevel);
      if (excess > 0.0) {
        float flatAmount = (excess * excess) / (excess + bevel);
        float squish = flatAmount * uNeighborSquish;
        transformed -= nDir * squish;

        // Subtle perpendicular cushion bulge to preserve plushie volume
        vec3 perp = transformed - nDir * dot(transformed, nDir);
        float perpLen = length(perp);
        if (perpLen > 0.0001) {
          transformed += (perp / perpLen) * (squish * 0.16);
        }
      }
    }
  }

  // 2. Cursor indentation dimple with smooth Gaussian-like falloff & rim bulge
  if (uCursorActive > 0.001 && uCursorIndent > 0.001) {
    vec3 toVert = transformed - uLocalCursorPos;
    float dist = length(toVert);
    if (dist < uCursorRadius) {
      float t = 1.0 - dist / uCursorRadius;
      float falloff = t * t * (3.0 - 2.0 * t);
      vec3 awayDir = dist > 0.0001 ? (toVert / dist) : -sqN;
      float facing = smoothstep(-0.3, 0.5, dot(sqN, -awayDir));
      float depth = falloff * uCursorIndent * uCursorActive * facing;

      vec3 indentDir = normalize(mix(-sqN, awayDir, 0.48));
      transformed += indentDir * depth;

      // Subtle rim swell around the pressed dimple
      float rim = sin(t * 3.14159265) * (1.0 - t) * uCursorIndent * 0.14 * uCursorActive;
      transformed += sqN * rim;
    }
  }
}
`;

const FRAGMENT_COMMON_INJECT = /* glsl */ `
#include <common>
uniform vec3 uSubsurfaceColor;
uniform float uFresnelStrength;
`;

const FRAGMENT_EMISSIVE_INJECT = /* glsl */ `
#include <emissivemap_fragment>
{
  // Lightweight translucent jelly inner glow + Fresnel rim (zero transmission FBO pass)
  vec3 jellyN = normalize(vNormal);
  vec3 jellyV = normalize(vViewPosition);
  float ndotv = clamp(abs(dot(jellyN, jellyV)), 0.0, 1.0);
  float fresnel = pow(1.0 - ndotv, 2.35);
  float coreGlow = 0.065 + (1.0 - ndotv) * 0.06;
  totalEmissiveRadiance += uSubsurfaceColor * (coreGlow + fresnel * uFresnelStrength);
}
`;

/**
 * Creates a fresh per-instance SquishUniforms bag shared across a bot's body & eye meshes.
 */
export function createSquishUniforms(preset: PlushieMaterialPreset): SquishUniforms {
  const neighbors: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_SQUISH_NEIGHBORS; i++) {
    neighbors.push(new THREE.Vector4(0, 1, 0, 10));
  }

  return {
    uLocalCursorPos: { value: new THREE.Vector3(0, 0, 10) },
    uCursorActive: { value: 0 },
    uCursorRadius: { value: 1.05 },
    uCursorIndent: { value: 0.34 },
    uNeighborSquish: { value: 0.82 },
    uNeighborCount: { value: 0 },
    uSquishBevel: { value: 0.095 },
    uLocalNeighbors: { value: neighbors },
    uSubsurfaceColor: { value: new THREE.Color(preset.subsurfaceColor) },
    uFresnelStrength: { value: preset.fresnelStrength ?? 0.32 },
  };
}

export interface PatchSquishOptions {
  /** Inject subsurface inner glow + Fresnel rim in fragment shader (great for jelly/silicone/vinyl). */
  applyJellyGlow?: boolean;
  /** Allow the Jelly Translucency slider to modulate this material's opacity. */
  translucent?: boolean;
  baseOpacity?: number;
  globalOpacity?: number;
}

/**
 * Clones an authored GLB PBR material (preserving its albedo/normal/roughness maps,
 * metalness, clearcoat, sheen, and emissive) and injects the live vertex squish shader.
 */
export function patchMaterialWithSquish(
  sourceMat: THREE.Material,
  squishUniforms: SquishUniforms,
  options: PatchSquishOptions = {},
): THREE.Material {
  const cloned = sourceMat.clone();
  const applyGlow = options.applyJellyGlow ?? false;
  const isTranslucent = options.translucent ?? false;
  const baseOpacity = options.baseOpacity ?? 0.92;
  const globalOpacity = options.globalOpacity ?? 0.9;

  if (isTranslucent && 'opacity' in cloned) {
    const std = cloned as THREE.MeshStandardMaterial;
    std.transparent = true;
    std.depthWrite = true;
    std.opacity = THREE.MathUtils.clamp(
      baseOpacity * (globalOpacity / 0.9),
      0.68,
      0.98,
    );
  }

  cloned.userData = {
    ...cloned.userData,
    squishUniforms,
    baseOpacity,
    isTranslucent,
  };

  const cacheTag = applyGlow ? 'grok-squish-pbr-glow-v2' : 'grok-squish-pbr-v2';
  cloned.customProgramCacheKey = () => `${cloned.type}-${cacheTag}`;

  cloned.onBeforeCompile = (shader) => {
    shader.uniforms.uLocalCursorPos = squishUniforms.uLocalCursorPos;
    shader.uniforms.uCursorActive = squishUniforms.uCursorActive;
    shader.uniforms.uCursorRadius = squishUniforms.uCursorRadius;
    shader.uniforms.uCursorIndent = squishUniforms.uCursorIndent;
    shader.uniforms.uNeighborSquish = squishUniforms.uNeighborSquish;
    shader.uniforms.uNeighborCount = squishUniforms.uNeighborCount;
    shader.uniforms.uSquishBevel = squishUniforms.uSquishBevel;
    shader.uniforms.uLocalNeighbors = squishUniforms.uLocalNeighbors;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERTEX_COMMON_INJECT)
      .replace('#include <morphnormal_vertex>', VERTEX_SQUISH_NORMAL_INJECT)
      .replace('#include <morphtarget_vertex>', VERTEX_SQUISH_POS_INJECT);

    if (applyGlow) {
      shader.uniforms.uSubsurfaceColor = squishUniforms.uSubsurfaceColor;
      shader.uniforms.uFresnelStrength = squishUniforms.uFresnelStrength;

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', FRAGMENT_COMMON_INJECT)
        .replace('#include <emissivemap_fragment>', FRAGMENT_EMISSIVE_INJECT);
    }
  };

  cloned.needsUpdate = true;
  return cloned;
}

/**
 * Creates a lightweight glossy translucent jelly MeshPhysicalMaterial
 * (used for procedural superellipsoid plushies or fallback).
 */
export function createSquishMaterial(
  preset: PlushieMaterialPreset,
  globalOpacity = 0.9,
): SquishPhysicalMaterial {
  const baseOpacity = preset.opacity ?? 0.9;
  const effectiveOpacity = THREE.MathUtils.clamp(
    baseOpacity * (globalOpacity / 0.9),
    0.68,
    0.98,
  );
  const squishUniforms = createSquishUniforms(preset);

  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(preset.color),
    roughness: preset.roughness ?? 0.15,
    metalness: 0.0,
    clearcoat: preset.clearcoat ?? 1.0,
    clearcoatRoughness: preset.clearcoatRoughness ?? 0.07,
    ior: 1.45,
    reflectivity: 0.85,
    sheen: 0.42,
    sheenRoughness: 0.38,
    sheenColor: new THREE.Color(preset.sheenColor ?? '#ffffff'),
    transmission: 0,
    transparent: true,
    opacity: effectiveOpacity,
    depthWrite: true,
  }) as SquishPhysicalMaterial;

  material.userData = {
    squishUniforms,
    baseOpacity,
    isTranslucent: true,
  };

  material.customProgramCacheKey = () => 'plushie-squish-physical-v2';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLocalCursorPos = squishUniforms.uLocalCursorPos;
    shader.uniforms.uCursorActive = squishUniforms.uCursorActive;
    shader.uniforms.uCursorRadius = squishUniforms.uCursorRadius;
    shader.uniforms.uCursorIndent = squishUniforms.uCursorIndent;
    shader.uniforms.uNeighborSquish = squishUniforms.uNeighborSquish;
    shader.uniforms.uNeighborCount = squishUniforms.uNeighborCount;
    shader.uniforms.uSquishBevel = squishUniforms.uSquishBevel;
    shader.uniforms.uLocalNeighbors = squishUniforms.uLocalNeighbors;
    shader.uniforms.uSubsurfaceColor = squishUniforms.uSubsurfaceColor;
    shader.uniforms.uFresnelStrength = squishUniforms.uFresnelStrength;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERTEX_COMMON_INJECT)
      .replace('#include <morphnormal_vertex>', VERTEX_SQUISH_NORMAL_INJECT)
      .replace('#include <morphtarget_vertex>', VERTEX_SQUISH_POS_INJECT);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAGMENT_COMMON_INJECT)
      .replace('#include <emissivemap_fragment>', FRAGMENT_EMISSIVE_INJECT);
  };

  material.needsUpdate = true;
  return material;
}
