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
  /**
   * Each vec4 stores (nx, ny, nz, planeDist) in local space:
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
uniform vec4 uLocalNeighbors[${MAX_SQUISH_NEIGHBORS}];
`;

const VERTEX_SQUISH_NORMAL_INJECT = /* glsl */ `
#include <beginnormal_vertex>
vec3 squishPos = vec3(position);
{
  // 1. Neighbor seam flattening with smooth C1 pillow bevel & volume-preserving rim bulge
  if (uNeighborSquish > 0.001) {
    for (int i = 0; i < ${MAX_SQUISH_NEIGHBORS}; i++) {
      if (i >= uNeighborCount) break;
      vec4 nb = uLocalNeighbors[i];
      vec3 nDir = nb.xyz;
      float planeDist = nb.w;
      float proj = dot(squishPos, nDir);
      float bevel = 0.095;
      float excess = proj - (planeDist - bevel);
      if (excess > 0.0) {
        // C1 smooth flattening onto contact plane
        float flatAmount = (excess * excess) / (excess + bevel);
        float squish = flatAmount * uNeighborSquish;
        squishPos -= nDir * squish;

        // Subtle perpendicular cushion bulge to preserve plushie volume
        vec3 perp = squishPos - nDir * dot(squishPos, nDir);
        float perpLen = length(perp);
        if (perpLen > 0.0001) {
          squishPos += (perp / perpLen) * (squish * 0.16);
        }

        // Blend surface normal toward contact seam plane for crisp-soft highlights
        float seamBlend = clamp(squish * 2.4, 0.0, 0.65);
        objectNormal = normalize(mix(objectNormal, nDir, seamBlend));
      }
    }
  }

  // 2. Cursor indentation dimple with smooth Gaussian-like falloff & rim bulge
  if (uCursorActive > 0.001 && uCursorIndent > 0.001) {
    vec3 toVert = squishPos - uLocalCursorPos;
    float dist = length(toVert);
    if (dist < uCursorRadius) {
      float t = 1.0 - dist / uCursorRadius;
      float falloff = t * t * (3.0 - 2.0 * t);
      vec3 awayDir = dist > 0.0001 ? (toVert / dist) : -objectNormal;
      float facing = smoothstep(-0.3, 0.5, dot(objectNormal, -awayDir));
      float depth = falloff * uCursorIndent * uCursorActive * facing;

      vec3 indentDir = normalize(mix(-objectNormal, awayDir, 0.48));
      squishPos += indentDir * depth;

      // Subtle rim swell around the pressed dimple
      float rim = sin(t * 3.14159265) * (1.0 - t) * uCursorIndent * 0.14 * uCursorActive;
      squishPos += objectNormal * rim;

      // Bend normal into the dimple so glossy clearcoat highlights curve realistically
      objectNormal = normalize(objectNormal - awayDir * (depth * 1.45));
    }
  }
}
`;

const VERTEX_BEGIN_INJECT = /* glsl */ `
vec3 transformed = squishPos;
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
 * Creates a lightweight glossy translucent jelly MeshPhysicalMaterial
 * (strictly no transmission FBO pass) enhanced with a custom vertex squish shader
 * for cursor indentation and neighbor seam flattening.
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

  const neighbors: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_SQUISH_NEIGHBORS; i++) {
    neighbors.push(new THREE.Vector4(0, 1, 0, 10));
  }

  const squishUniforms: SquishUniforms = {
    uLocalCursorPos: { value: new THREE.Vector3(0, 0, 10) },
    uCursorActive: { value: 0 },
    uCursorRadius: { value: 1.05 },
    uCursorIndent: { value: 0.34 },
    uNeighborSquish: { value: 0.82 },
    uNeighborCount: { value: 0 },
    uLocalNeighbors: { value: neighbors },
    uSubsurfaceColor: { value: new THREE.Color(preset.subsurfaceColor) },
    uFresnelStrength: { value: preset.fresnelStrength ?? 0.42 },
  };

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
    // Lightweight translucent jelly without expensive transmission FBO passes
    transmission: 0,
    transparent: true,
    opacity: effectiveOpacity,
    depthWrite: true,
  }) as SquishPhysicalMaterial;

  material.userData = {
    squishUniforms,
    baseOpacity,
  };

  material.customProgramCacheKey = () => 'plushie-squish-physical-v1';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLocalCursorPos = squishUniforms.uLocalCursorPos;
    shader.uniforms.uCursorActive = squishUniforms.uCursorActive;
    shader.uniforms.uCursorRadius = squishUniforms.uCursorRadius;
    shader.uniforms.uCursorIndent = squishUniforms.uCursorIndent;
    shader.uniforms.uNeighborSquish = squishUniforms.uNeighborSquish;
    shader.uniforms.uNeighborCount = squishUniforms.uNeighborCount;
    shader.uniforms.uLocalNeighbors = squishUniforms.uLocalNeighbors;
    shader.uniforms.uSubsurfaceColor = squishUniforms.uSubsurfaceColor;
    shader.uniforms.uFresnelStrength = squishUniforms.uFresnelStrength;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERTEX_COMMON_INJECT)
      .replace('#include <beginnormal_vertex>', VERTEX_SQUISH_NORMAL_INJECT)
      .replace('#include <begin_vertex>', VERTEX_BEGIN_INJECT);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAGMENT_COMMON_INJECT)
      .replace('#include <emissivemap_fragment>', FRAGMENT_EMISSIVE_INJECT);
  };

  material.needsUpdate = true;
  return material;
}
