import * as THREE from 'three';
import type { PlushieMaterialPreset } from '../types';

export const MAX_SQUISH_NEIGHBORS = 10;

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
   * Each vec4 stores (nx, ny, nz, planeDist) in mesh-local space for geometric contact flattening.
   */
  uLocalNeighbors: { value: THREE.Vector4[] };
  /**
   * Temporally-smoothed directional + ambient color bounce accumulated across ALL neighbors
   * (zero 6-slot swap popping -> zero idle highlight flickering!).
   */
  uBounceDir: { value: THREE.Vector3 };
  uBounceColor: { value: THREE.Color };
  uBounceStrength: { value: number };
  /** Smoothly animated dark mode factor (0 = light gallery, 1 = glowing dark mode). */
  uDarkMode: { value: number };
  /** Rigid face anchor point in mesh-local space so eyes ride the body without cloth warping. */
  uFaceAnchor: { value: THREE.Vector3 };
  /** Expressive eye spring-pop & idle animation: (scaleX, scaleY, spinRad, perEyeCenterX). */
  uEyeAnim: { value: THREE.Vector4 };
  /** Subtle local XY gaze shift toward the nearby cursor. */
  uEyeGaze: { value: THREE.Vector2 };
  uSubsurfaceColor: { value: THREE.Color };
  uFresnelStrength: { value: number };
  uOpacity: { value: number };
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

  // 1. Neighbor seam flattening with smooth C1 pillow bevel & plump sideways cushion bulge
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
        // Smooth C1 boundary fade so deformation is guaranteed 0.0 well before array cutoff (zero idle popping!)
        float entryFade = smoothstep(1.24, 1.02, planeDist);
        float flatAmount = (excess * excess) / (excess + bevel);
        float squish = flatAmount * uNeighborSquish * entryFade;
        p -= nDir * squish;

        // Plump sideways cushion bulge helps fill triangular air pockets between neighbors
        vec3 perp = p - nDir * dot(p, nDir);
        float perpLen = length(perp);
        if (perpLen > 0.0001) {
          p += (perp / perpLen) * (squish * 0.24);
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

  // Keep shading normals ultra-stable (only tiny soft blend on deep contact) to prevent any idle shimmer
  vec3 smoothN = baseNormal;
  if (uNeighborSquish > 0.001 && vSquish > 0.05) {
    float bevel = max(0.02, uSquishBevel);
    for (int i = 0; i < ${MAX_SQUISH_NEIGHBORS}; i++) {
      if (i >= uNeighborCount) break;
      vec4 nb = uLocalNeighbors[i];
      float excess = dot(position, nb.xyz) - (nb.w - bevel);
      if (excess > 0.0) {
        float entryFade = smoothstep(1.22, 1.02, nb.w);
        float w = clamp((excess / (excess + bevel)) * 0.20 * uNeighborSquish * entryFade, 0.0, 0.22);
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
uniform vec3 uSubsurfaceColor;
uniform float uFresnelStrength;
uniform float uOpacity;
uniform vec3 uBounceDir;
uniform vec3 uBounceColor;
uniform float uBounceStrength;
uniform float uDarkMode;

varying vec3 vWorldNormal;
varying vec3 vViewDir;
varying float vLocalY;
varying float vSquish;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(vViewDir);

  // 1. Rich, saturated 3-stop gradient (deep distinct colors, zero whitewash)
  float gradUp = clamp(mix(vLocalY * 0.5 + 0.5, N.y * 0.5 + 0.5, 0.55), 0.0, 1.0);
  vec3 gradColor = gradUp < 0.50
    ? mix(uColorBottom, uColorMid, smoothstep(0.0, 0.52, gradUp))
    : mix(uColorMid, uColorTop, smoothstep(0.46, 1.0, gradUp));

  // 2. Soft matte-toon lighting ramp (zero harsh specular highlights, zero black mud)
  vec3 keyDir = normalize(vec3(0.30, 0.72, 0.68));
  float ndotl = dot(N, keyDir) * 0.5 + 0.5;

  float shadowMask = 1.0 - smoothstep(0.18, 0.58, ndotl);
  float litBoost = smoothstep(0.66, 0.98, ndotl);

  // Deeper velvety core shadow in dark mode for luminous contrast
  float shadowAmt = mix(0.46, 0.58, uDarkMode);
  vec3 shaded = mix(gradColor, uShadowColor, shadowMask * shadowAmt);
  shaded = mix(shaded, uColorTop, litBoost * mix(0.14, 0.22, uDarkMode));

  // 3. Balanced, saturation-preserving Subsurface Scattering (SSS)
  //    ~20-25% luminous edge & terminator translucency in light mode (without whitewashing core colors),
  //    ramping smoothly into a soft lantern glow in dark mode!
  float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float terminatorSss = exp(-pow((ndotl - 0.36) * 3.1, 2.0));
  float edgeThin = pow(1.0 - ndotv, 1.95);
  float backLight = smoothstep(0.12, 0.90, 1.0 - ndotl);

  float glowScale = clamp(uFresnelStrength, 0.08, 0.72);
  float lightSss = (terminatorSss * 0.22 + edgeThin * (0.28 + backLight * 0.24)) * (0.68 + glowScale * 0.65);
  float darkSss = (terminatorSss * 0.24 + edgeThin * (0.42 + backLight * 0.28)) * (0.82 + glowScale * 0.85);
  float sssAmt = mix(lightSss, darkSss, uDarkMode);

  // Mix softly toward saturated subsurface hue + add controlled backlit radiance
  shaded = mix(shaded, uSubsurfaceColor, clamp(sssAmt * 0.48, 0.0, 0.34));
  shaded += uSubsurfaceColor * (sssAmt * mix(0.38, 0.66, uDarkMode));

  // Soft luminous Fresnel rim halo along curved edges
  float fresnelRim = pow(1.0 - ndotv, 2.35);
  float rimAmt = fresnelRim * mix(glowScale * 0.56 + 0.12, glowScale * 0.85 + 0.22, uDarkMode);
  shaded = mix(shaded, uRimColor, clamp(rimAmt, 0.0, mix(0.34, 0.56, uDarkMode)));
  // Extra soft emissive edge bloom in dark mode
  shaded += uRimColor * (fresnelRim * uDarkMode * 0.26);

  // 4. Flicker-free temporally-smoothed neighbor color bounce (computed in world space across ALL neighbors)
  if (uBounceStrength > 0.001) {
    float facingBounce = smoothstep(-0.25, 0.90, dot(N, normalize(uBounceDir + vec3(0.0, 0.0001, 0.0))));
    float bounceMix = uBounceStrength * (0.24 + facingBounce * 0.76);
    float modeBoost = mix(0.32, 0.48, uDarkMode);
    shaded = mix(shaded, mix(shaded, uBounceColor, 0.52), clamp(bounceMix * modeBoost, 0.0, 0.42));
    shaded += uBounceColor * (bounceMix * mix(0.04, 0.14, uDarkMode));
  }

  // 5. Soft colored contact crease (never black!)
  shaded = mix(shaded, uShadowColor, vSquish * 0.18);

  gl_FragColor = vec4(shaded, uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const EYE_COMMON_INJECT = /* glsl */ `
#include <common>
uniform vec3 uFaceAnchor;
uniform vec4 uEyeAnim;
uniform vec2 uEyeGaze;
${SQUISH_EVAL_GLSL}
`;

/**
 * Translates the entire eye mesh rigidly by the body's squish offset at uFaceAnchor,
 * while applying elastic spring-pop, living expression motion (heart pulse, sparkle twinkle,
 * dual-eye spiral spin, sleepy breathe), and subtle cursor gaze without warping Z depth!
 */
const EYE_RIGID_ANCHOR_INJECT = /* glsl */ `
#include <morphtarget_vertex>
{
  vec2 relXY = transformed.xy - uFaceAnchor.xy;
  if (uEyeAnim.w > 0.001) {
    float side = relXY.x >= 0.0 ? 1.0 : -1.0;
    vec2 eyeOrigin = vec2(side * uEyeAnim.w, 0.0);
    vec2 d = relXY - eyeOrigin;
    float a = uEyeAnim.z * side;
    float ca = cos(a);
    float sa = sin(a);
    relXY = eyeOrigin + vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);
  }
  relXY *= uEyeAnim.xy;
  transformed.xy = uFaceAnchor.xy + relXY + uEyeGaze;

  vec3 anchorN = normalize(uFaceAnchor + vec3(0.0, 0.0, 0.0001));
  vec4 anchorSq = evalSquish(uFaceAnchor, anchorN);
  vec3 rigidOffset = anchorSq.xyz - uFaceAnchor;
  float lift = anchorSq.w * 0.036;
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
    uCursorIndent: { value: 0.18 },
    uNeighborSquish: { value: 0.86 },
    uNeighborCount: { value: 0 },
    uSquishBevel: { value: 0.068 },
    uLocalNeighbors: { value: neighbors },
    uBounceDir: { value: new THREE.Vector3(0, 1, 0) },
    uBounceColor: { value: new THREE.Color(preset.color) },
    uBounceStrength: { value: 0 },
    uDarkMode: { value: 0 },
    uFaceAnchor: { value: new THREE.Vector3(0, 0.05, 0.94) },
    uEyeAnim: { value: new THREE.Vector4(1, 1, 0, 0) },
    uEyeGaze: { value: new THREE.Vector2(0, 0) },
    uSubsurfaceColor: { value: new THREE.Color(preset.subsurfaceColor) },
    uFresnelStrength: { value: preset.fresnelStrength ?? 0.32 },
    uOpacity: { value: preset.opacity ?? 1.0 },
  };
}

/**
 * Creates a rich, deeply saturated matte-toon gradient ShaderMaterial with
 * controlled SSS, flicker-free temporal neighbor color bounce, and dark-mode glow.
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
      uBounceDir: squishUniforms.uBounceDir,
      uBounceColor: squishUniforms.uBounceColor,
      uBounceStrength: squishUniforms.uBounceStrength,
      uDarkMode: squishUniforms.uDarkMode,
      uColorTop: { value: new THREE.Color(g.top) },
      uColorMid: { value: new THREE.Color(g.mid) },
      uColorBottom: { value: new THREE.Color(g.bottom) },
      uShadowColor: { value: new THREE.Color(g.shadow) },
      uRimColor: { value: new THREE.Color(g.rim) },
      uSubsurfaceColor: squishUniforms.uSubsurfaceColor,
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
 * face anchor during squish while supporting spring-pop, living expressions, gaze, and Blink!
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

  material.customProgramCacheKey = () => 'grok-rigid-eye-v2';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFaceAnchor = squishUniforms.uFaceAnchor;
    shader.uniforms.uEyeAnim = squishUniforms.uEyeAnim;
    shader.uniforms.uEyeGaze = squishUniforms.uEyeGaze;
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
