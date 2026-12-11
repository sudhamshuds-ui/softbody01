import type * as THREE from 'three';

/**
 * Container dimensions in world units (width × height × depth).
 */
export interface ContainerDimensions {
  width: number;
  height: number;
  depth: number;
}

/**
 * Procedural cube-sphere superellipsoid parameters.
 * `exponent` controls squareness: 2.0 = sphere, 2.8–3.8 = pillowy squircle.
 */
export interface SuperellipsoidShape {
  type: 'superellipsoid';
  /** Cube-sphere segments per face (12–14 recommended for uniform density & perf). */
  segments: number;
  /** Superellipsoid Lp norm exponent (2.0 = sphere, ~3.0–3.6 = plump cushion). */
  exponent: number;
  /** Relative half-extents multiplier on each axis before baseRadius scaling. */
  aspect: [number, number, number];
}

export type GrokExpression =
  | 'neutral'
  | 'squish'
  | 'surprised'
  | 'dizzy'
  | 'sleepy'
  | 'happy'
  | 'heart'
  | 'sparkle'
  | 'spiral'
  | 'fierce'
  | 'wink';

/**
 * Blender .glb model descriptor.
 * Preserves authored PBR materials & textures while injecting the live squish shader
 * and binding reactive 3D expressions (Eyes_Neutral + Blink morph, Squish, Surprised, Dizzy, Sleepy).
 */
export interface GlbModelSource {
  type: 'glb';
  url: string;
  /** Optional named mesh node inside the GLB scene graph. */
  nodeName?: string;
  /** Optional uniform scale multiplier (default 1.0 = unit radius normalized to visualRadius). */
  scale?: number;
  /** Optional initial Euler rotation [x, y, z] in radians. */
  rotationOffset?: [number, number, number];
  /**
   * When true (default), preserves each mesh's authored PBR material/textures from the GLB
   * and patches them with the live vertex squish shader instead of replacing them.
   */
  preserveMaterials?: boolean;
  /** Whether the body responds to the Jelly Translucency slider (e.g., frosted mint jelly). */
  translucent?: boolean;
}

export type PlushieGeometrySource = SuperellipsoidShape | GlbModelSource;

/**
 * Vibrant luminous matte-toon gradient palette (zero harsh specular highlights).
 */
export interface ToonGradientPalette {
  top: string;
  mid: string;
  bottom: string;
  shadow: string;
  rim: string;
}

/**
 * Material preset for Grok Bot toon-gradient bodies and eyes.
 */
export interface PlushieMaterialPreset {
  color: string;
  subsurfaceColor: string;
  /** Optional multi-stop luminous matte-toon gradient palette. */
  toonGradient?: ToonGradientPalette;
  opacity?: number;
  roughness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheenColor?: string;
  fresnelStrength?: number;
  /** Eye color for crisp 3D expression meshes (default '#fffef9'). */
  eyeColor?: string;
}

/**
 * Modular plushie definition stored in the registry.
 */
export interface PlushieDefinition {
  id: string;
  label: string;
  /** Relative spawn probability weight. */
  weight: number;
  /** Nominal visual radius in world units (used for collider & neighbor squish). */
  baseRadius: number;
  /** Collider radius ratio relative to visual radius (<1 lets seams press together). */
  colliderRatio: number;
  source: PlushieGeometrySource;
  material: PlushieMaterialPreset;
}

/**
 * Live spawned plushie instance in the pit.
 */
export interface PlushieInstance {
  id: number;
  definitionId: string;
  spawnPosition: [number, number, number];
  spawnRotation: [number, number, number];
  spawnVelocity: [number, number, number];
  scaleJitter: number;
  spawnedAt: number;
}

/**
 * Tunable Physics & Squish parameters exposed in the collapsible tuner.
 */
export interface PhysicsSquishConfig {
  /** Ambient gravity (0 = zero-G floating). */
  gravity: number;
  /** Continuous zero-G wind / turbulence drift & gentle rotation. */
  turbulence: number;
  /** Floaty balloon linear damping. */
  linearDamping: number;
  /** Floaty balloon angular damping. */
  angularDamping: number;
  /** Cozy inward packing pull strength toward portrait center. */
  cozyPull: number;
  /** Cursor push & stir force strength. */
  cursorPush: number;
  /** Vertex shader cursor indentation depth. */
  cursorIndent: number;
  /** Vertex shader neighbor seam flattening strength. */
  neighborSquish: number;
  /** Volume-preserving squash & stretch intensity. */
  squashStretch: number;
  /** Glossy jelly opacity (0.70–1.0). */
  jellyOpacity: number;
}

/**
 * Shared mutable cursor & drag state updated at 60fps without React re-renders.
 */
export interface CursorTracker {
  active: boolean;
  /** Smoothly interpolated world-space cursor position inside the pit. */
  position: THREE.Vector3;
  /** Target raw pointer position on the container plane. */
  target: THREE.Vector3;
  /** World-space pointer velocity for stirring & drag velocity handoff. */
  velocity: THREE.Vector3;
  /** Smooth 0..1 activity factor for shader fade-in/out. */
  activity: number;
  /** Brief tap ripple pulse (0..1 decaying). */
  pokePulse: number;
  /** Pointer-down tracking for click-drag vs tap disambiguation. */
  activePointerId: number | null;
  isPointerDown: boolean;
  isDragging: boolean;
  downPos: THREE.Vector3;
  downTime: number;
  /** Short rolling velocity history (3 samples) for smooth drag release handoff. */
  velHistory: THREE.Vector3[];
  velHistoryIndex: number;
  /** Primary grabbed plushie ID during click-drag (respects grab offset). */
  grabbedId: number | null;
  grabOffset: THREE.Vector3;
}

/**
 * Props for the self-contained <PlushiePit /> component so it can drop
 * cleanly into a standalone sandbox or an infinite-canvas portfolio later.
 */
export interface PlushiePitProps {
  /** Maximum number of plushies before hover-spawning stops automatically. */
  maxCount?: number;
  /** Invisible portrait 3D container dimensions (default 4.4 × 5.4 × 1.55). */
  container?: ContainerDimensions;
  /** Custom registry override (e.g. for Phase 3 .glb plushies). */
  registry?: PlushieDefinition[];
  /** Optional initial Physics & Squish config overrides. */
  initialConfig?: Partial<PhysicsSquishConfig>;
  /** Whether to render the floating dock & collapsible tuner UI. */
  showControls?: boolean;
  /** Optional stage background color (default #f6f5f2). */
  backgroundColor?: string;
  /**
   * When true, syncs document.body / html background and mobile <meta name="theme-color">
   * with the dark-mode toggle. Leave false (default) when embedding inside a portfolio.
   */
  syncPageTheme?: boolean;
  /** Optional callback fired whenever plushie count changes. */
  onCountChange?: (count: number, maxCount: number) => void;
  className?: string;
  style?: React.CSSProperties;
}
