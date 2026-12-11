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
  /** Rigid face anchor point in mesh-local space so eyes ride the body without cloth warping. */
  uFaceAnchor: { value: THREE.Vector3 };
  uSubsurfaceColor: { value: THREE.Color };
  uFresnelStrength: { value: number };
  uOpacity: { value: number };
}

export interface SquishPhysicalMaterial extends THREE.MeshPhysicalMaterial {
  userData: {
    squishUniforms: SquishUniforms;
    baseOpacity: number;
    isTranslucent?: boolean;
  };
}

/**
 * Shared GLSL helper that computes smooth neighbor seam flattening & cursor dimple
 * displacement at any mesh-local point `pos` with outward unit normal `nrm`.
 * Returns vec4(displacedPosition.xyz, squishAmount01).
 */
const SQUISH_EVAL_GLSL = /* glsl */ `
uniform vec3 uLocalCursorPos;
uniform float uCursorActive;
uniform float uCursorRadius;
uniform float uCursorIndent;
uniform float uNeighborSquish;
uniform int uNeighborCount;
uniform float uSquishBevel;
uniform vec4 uLocalNeighbors[${MAX_SQUISH_NEIGHBORS}];

vec4 evalSquish(vec3 pos, vec3 nrm) {
  vec3 p = pos;
  float totalSquish = 0.0;

  // 1. Neighbor seam flattening with smooth C1 pillow bevel & gentle volume-preserving bulge
  if (uNeighborSquish > 0.001) {
    float bevel = max(0.02, uSquishBevel);
    for (int i = 0; i < ${MAX_SQUISH_NEIGHBORS}; i++) {
      if (i >= uNeighborCount) break;
      vec4 nb = uLocalNeighbors[i];
      vec3 nDir = nb.xyz;
      float planeDist = nb.w;
      float proj = dot(p, nDir);
      float excess = proj - (planeDist - bevel);
      if (excess > 0.0) {
        float flatAmount = (excess * excess) / (excess + bevel);
        float squish = flatAmount * uNeighborSquish;
        p -= nDir * squish;

        // Subtle perpendicular cushion bulge to preserve volume
        vec3 perp = p - nDir * dot(p, nDir);
        float perpLen = length(perp);
        if (perpLen > 0.0001) {
          p += (perp / perpLen) * (squish * 0.14);
        }

        totalSquish += clamp(squish / max(bevel * 1.4, 0.08), 0.0, 1.0);
      }
    }
  }

  // 2. Cursor indentation dimple with smooth Gaussian-like falloff & soft rim swell
  if (uCursorActive > 0.001 && uCursorIndent > 0.001) {
    vec3 toVert = p - uLocalCursorPos;
    float dist = length(toVert);
    if (dist < uCursorRadius) {
      float t = 1.0 - dist / uCursorRadius;
      float falloff = t * t * (3.0 - 2.0 * t);
      vec3 awayDir = dist > 0.0001 ? (toVert / dist) : -nrm;
      float facing = smoothstep(-0.25, 0.5, dot(nrm, -awayDir));
      float depth = falloff * uCursorIndent * uCursorActive * facing;

      vec3 indentDir = normalize(mix(-nrm, awayDir, 0.42));
      p += indentDir * depth;

      // Gentle rim swell around the pressed dimple
      float rim = sin(t * 3.14159265) * (1.0 - t) * uCursorIndent * 0.12 * uCursorActive;
      p += nrm * rim;

      totalSquish += clamp(depth / max(uCursorRadius * 0.28, 0.08), 0.0, 1.0);
    }
  }

  return vec4(p, clamp(totalSquish, 0.0, 1.0));
}
`;

const TOON_BODY_VERTEX_SHADER = /* glsl */ `
${SQUISH_EVAL_GLSL}

varying vec3 vWorldNormal;
varying vec3 vViewDir;
varying float vLocalY;
varying float vSquish;

void main() {
  vec3 baseNormal = normalize(normal);
  vec4 sq = evalSquish(position, baseNormal);
  vec3 displaced = sq.xyz;
  vSquish = sq.w;

  // Gently soften normal near contact seams without ever inverting or creating dark artifacts
  vec3 smoothN = baseNormal;
  if (uNeighborSquish > 0.001 && vSquish > 0.001) {
    float bevel = max(0.02, uSquishBevel);
    for (int i = 0; i < ${MAX_SQUISH_NEIGHBORS}; i++) {
      if (i >= uNeighborCount) break;
      vec4 nb = uLocalNeighbors[i];
      float excess = dot(position, nb.xyz) - (nb.w - bevel);
      if (excess > 0.0) {
        float w = clamp((excess / (excess + bevel)) * 0.35 * uNeighborSquish, 0.0, 0.38);
        smoothN = normalize(mix(smoothN, nb.xyz, w));
      }
    }
  }

  vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * smoothN);
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  vLocalY = clamp(position.y, -1.0, 1.0);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const TOON_BODY_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColorTop;
uniform vec3 uColorMid;
uniform vec3 uColorBottom;
uniform vec3 uShadowColor;
uniform vec3 uRimColor;
uniform float uFresnelStrength;
uniform float uOpacity;

varying vec3 vWorldNormal;
varying vec3 vViewDir;
varying float vLocalY;
varying float vSquish;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(vViewDir);

  // 1. Bright 3-stop luminous gradient (blends world-up & local-up so colors stay lush as bots tumble)
  float gradUp = clamp(mix(vLocalY * 0.5 + 0.5, N.y * 0.5 + 0.5, 0.52), 0.0, 1.0);
  vec3 gradColor = gradUp < 0.52
    ? mix(uColorBottom, uColorMid, smoothstep(0.0, 0.52, gradUp))
    : mix(uColorMid, uColorTop, smoothstep(0.48, 1.0, gradUp));

  // 2. Soft matte-toon lighting ramp (ZERO specular highlights, ZERO muddy/black shadows!)
  vec3 keyDir = normalize(vec3(0.32, 0.72, 0.68));
  float ndotl = dot(N, keyDir) * 0.5 + 0.5;

  // Stylized soft-stepped cel/vinyl shading bands with silky transitions
  float shadowMask = 1.0 - smoothstep(0.18, 0.52, ndotl);
  float litBoost = smoothstep(0.58, 0.94, ndotl);

  vec3 shaded = mix(gradColor, uShadowColor, shadowMask * 0.44);
  shaded = mix(shaded, uColorTop * 1.06, litBoost * 0.22);

  // 3. Soft warm/colored crease blush where bots squish together or press on hover (replaces harsh dark shadows!)
  shaded = mix(shaded, uShadowColor, vSquish * 0.22);

  // 4. Luminous velvety vinyl Fresnel rim glow (soft inner glow like glowing soft-vinyl toys)
  float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float fresnel = pow(1.0 - ndotv, 2.35);
  float rimAmt = clamp(fresnel * uFresnelStrength, 0.0, 0.55);
  shaded = mix(shaded, uRimColor, rimAmt);

  // Subtle warm ambient lift so shadows never look dull
  shaded += uColorMid * 0.05;

  gl_FragColor = vec4(shaded, uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const EYE_COMMON_INJECT = /* glsl */ `
#include <common>
uniform vec3 uFaceAnchor;
${SQUISH_EVAL_GLSL}
`;

/**
 * Translates the entire eye mesh rigidly by the body's squish offset at uFaceAnchor.
 * Keeps every eye 100% crisp, un-inflated, and un-warped while riding the body surface
 * (and preserving the Blink morph target!).
 */
const EYE_RIGID_ANCHOR_INJECT = /* glsl */ `
#include <morphtarget_vertex>
{
  vec3 anchorN = normalize(uFaceAnchor + vec3(0.0, 0.0, 0.0001));
  vec4 anchorSq = evalSquish(uFaceAnchor, anchorN);
  vec3 rigidOffset = anchorSq.xyz - uFaceAnchor;
  // Tiny forward cushion lift when squished so crisp rigid eyes never clip into curved lips
  float lift = anchorSq.w * 0.022;
  transformed += rigidOffset + anchorN * lift;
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
    uFaceAnchor: { value: new THREE.Vector3(0, 0.05, 0.94) },
    uSubsurfaceColor: { value: new THREE.Color(preset.subsurfaceColor) },
    uFresnelStrength: { value: preset.fresnelStrength ?? 0.36 },
    uOpacity: { value: preset.opacity ?? 1.0 },
  };
}

/**
 * Creates a bright, luminous matte-toon gradient ShaderMaterial for Grok Bot bodies:
 * - Zero specular highlights or harsh reflections
 * - Zero shadow-map self-shadowing black glitches
 * - Smooth vertex squish + soft colored contact-seam blush
 */
export function createToonSquishMaterial(
  preset: PlushieMaterialPreset,
  squishUniforms: SquishUniforms,
): THREE.ShaderMaterial {
  const g = preset.toonGradient ?? {
    top: preset.subsurfaceColor,
    mid: preset.color,
    bottom: preset.color,
    shadow: preset.color,
    rim: preset.subsurfaceColor,
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: TOON_BODY_VERTEX_SHADER,
    fragmentShader: TOON_BODY_FRAGMENT_SHADER,
    uniforms: {
      uLocalCursorPos: squishUniforms.uLocalCursorPos,
      uCursorActive: squishUniforms.uCursorActive,
      uCursorRadius: squishUniforms.uCursorRadius,
      uCursorIndent: squishUniforms.uCursorIndent,
      uNeighborSquish: squishUniforms.uNeighborSquish,
      uNeighborCount: squishUniforms.uNeighborCount,
      uSquishBevel: squishUniforms.uSquishBevel,
      uLocalNeighbors: squishUniforms.uLocalNeighbors,
      uColorTop: { value: new THREE.Color(g.top) },
      uColorMid: { value: new THREE.Color(g.mid) },
      uColorBottom: { value: new THREE.Color(g.bottom) },
      uShadowColor: { value: new THREE.Color(g.shadow) },
      uRimColor: { value: new THREE.Color(g.rim) },
      uFresnelStrength: squishUniforms.uFresnelStrength,
      uOpacity: squishUniforms.uOpacity,
    },
    transparent: false,
    depthWrite: true,
    toneMapped: true,
  });

  material.userData = {
    squishUniforms,
    baseOpacity: preset.opacity ?? 1.0,
    isTranslucent: false,
  };

  return material;
}

/**
 * Creates a clean, un-warped, zero-specular eye material that rigidly follows the bot's
 * face anchor during squish while preserving the Blink morph target!
 */
export function createRigidEyeMaterial(
  eyeColor: string,
  squishUniforms: SquishUniforms,
): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(eyeColor),
    toneMapped: true,
  });

  material.userData = {
    squishUniforms,
    baseOpacity: 1.0,
    isTranslucent: false,
  };

  material.customProgramCacheKey = () => 'grok-rigid-eye-v1';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFaceAnchor = squishUniforms.uFaceAnchor;
    shader.uniforms.uLocalCursorPos = squishUniforms.uLocalCursorPos;
    shader.uniforms.uCursorActive = squishUniforms.uCursorActive;
    shader.uniforms.uCursorRadius = squishUniforms.uCursorRadius;
    shader.uniforms.uCursorIndent = squishUniforms.uCursorIndent;
    shader.uniforms.uNeighborSquish = squishUniforms.uNeighborSquish;
    shader.uniforms.uNeighborCount = squishUniforms.uNeighborCount;
    shader.uniforms.uSquishBevel = squishUniforms.uSquishBevel;
    shader.uniforms.uLocalNeighbors = squishUniforms.uLocalNeighbors;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', EYE_COMMON_INJECT)
      .replace('#include <morphtarget_vertex>', EYE_RIGID_ANCHOR_INJECT);
  };

  material.needsUpdate = true;
  return material;
}

/**
 * Backwards-compatible helper for procedural superellipsoid plushies.
 */
export function createSquishMaterial(
  preset: PlushieMaterialPreset,
): THREE.ShaderMaterial {
  const squishUniforms = createSquishUniforms(preset);
  return createToonSquishMaterial(preset, squishUniforms);
}
