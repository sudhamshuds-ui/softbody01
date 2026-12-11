import { useCallback, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { MAX_SQUISH_NEIGHBORS } from '../materials/squishMaterial';
import { getPlushieById } from '../registry';
import type {
  ContainerDimensions,
  CursorTracker,
  GrokExpression,
  PhysicsSquishConfig,
  PlushieDefinition,
  PlushieInstance,
} from '../types';
import { ContainerWalls } from './ContainerWalls';
import { PlushieBody, type PlushieRuntimeHandle } from './PlushieBody';

interface PlushieSceneProps {
  container: ContainerDimensions;
  registry: PlushieDefinition[];
  plushies: PlushieInstance[];
  maxCount: number;
  config: PhysicsSquishConfig;
  backgroundColor: string;
  darkMode: boolean;
  clearing?: boolean;
  onSpawnAt: (x: number, y: number, z?: number) => void;
  onTapRipple?: (clientX: number, clientY: number) => void;
}

// Reusable scratch vectors (zero allocations in useFrame)
const _tmpDir = new THREE.Vector3();
const _tmpLocal = new THREE.Vector3();
const _tmpVel = new THREE.Vector3();
const _tmpAccel = new THREE.Vector3();
const _tmpForce = new THREE.Vector3();
const _tmpTorque = new THREE.Vector3();
const _tmpCursorDelta = new THREE.Vector3();
const _tmpGrabTarget = new THREE.Vector3();
const _tmpForward = new THREE.Vector3();
const _tmpUp = new THREE.Vector3();
const _tmpCross = new THREE.Vector3();
const _worldForward = new THREE.Vector3(0, 0, 1);
const _worldUp = new THREE.Vector3(0, 1, 0);
const _tmpBounceDir = new THREE.Vector3();
const _tmpBounceColor = new THREE.Color();
const _lightBgColor = new THREE.Color('#f6f5f2');
const _darkBgColor = new THREE.Color('#090a10');

const DARK_AURA_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DARK_AURA_FRAG = /* glsl */ `
uniform float uDarkMode;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r2 = dot(p, p);
  float glow = exp(-r2 * 2.4) * uDarkMode;
  // Subtle dreamy indigo-violet-coral nebula aura behind the floating cluster in dark mode
  vec3 c1 = vec3(0.32, 0.22, 0.78);
  vec3 c2 = vec3(0.75, 0.24, 0.56);
  vec3 c3 = vec3(0.14, 0.58, 0.72);
  vec3 tint = mix(c1, c2, smoothstep(-0.6, 0.7, p.x));
  tint = mix(tint, c3, smoothstep(-0.7, 0.7, -p.y) * 0.45);
  gl_FragColor = vec4(tint * glow * 0.34, glow * 0.34);
}
`;
const _neighborScratch = Array.from({ length: MAX_SQUISH_NEIGHBORS }, () => ({
  distSq: Infinity,
  index: -1,
}));
const _handlesScratch: PlushieRuntimeHandle[] = [];

const DRAG_THRESHOLD_WORLD = 0.14;

/**
 * Keeps the portrait container (5.4 × 6.4) comfortably framed across desktop
 * and narrow mobile screens with generous breathing room above the floating dock.
 */
function ResponsiveCameraRig({ container }: { container: ContainerDimensions }) {
  const { camera, size } = useThree();

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const aspect = Math.max(0.45, size.width / Math.max(1, size.height));
    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const halfTanV = Math.tan(vFovRad * 0.5);
    const halfTanH = halfTanV * aspect;

    // Comfortable gallery margins with extra bottom room for the floating dock
    const targetH = container.height * 1.48;
    const targetW = container.width * 1.4;

    const distV = (targetH * 0.5) / halfTanV;
    const distH = (targetW * 0.5) / halfTanH;
    const zDist = Math.max(distV, distH, 11.8);

    camera.position.set(0, -0.32, zDist);
    camera.lookAt(0, -0.36, 0);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, container.height, container.width]);

  return null;
}

export function PlushieScene({
  container,
  registry,
  plushies,
  maxCount,
  config,
  backgroundColor,
  darkMode,
  clearing = false,
  onSpawnAt,
  onTapRipple,
}: PlushieSceneProps) {
  const handlesRef = useRef<Map<number, PlushieRuntimeHandle>>(new Map());
  const configRef = useRef(config);
  const darkModeTargetRef = useRef(darkMode ? 1 : 0);
  const darkModeSmoothRef = useRef(darkMode ? 1 : 0);
  const clearingRef = useRef(clearing);
  const clearScaleRef = useRef(1);
  const bgRef = useRef<THREE.Color | null>(null);
  const auraMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const auraInitialUniforms = useMemo(() => ({ uDarkMode: { value: 0 } }), []);
  const isFullRef = useRef(plushies.length >= maxCount);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    darkModeTargetRef.current = darkMode ? 1 : 0;
  }, [darkMode]);

  useEffect(() => {
    clearingRef.current = clearing;
    if (!clearing) {
      clearScaleRef.current = 1;
    }
  }, [clearing]);

  useEffect(() => {
    _lightBgColor.set(backgroundColor);
  }, [backgroundColor]);

  useEffect(() => {
    isFullRef.current = plushies.length >= maxCount;
  }, [plushies.length, maxCount]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const onChange = (ev: MediaQueryListEvent) => {
      reducedMotionRef.current = ev.matches;
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const lastSpawnTimeRef = useRef(0);
  const lastSpawnPosRef = useRef(new THREE.Vector2(999, 999));

  const cursorRef = useRef<CursorTracker>({
    active: false,
    position: new THREE.Vector3(0, 0, 0.35),
    target: new THREE.Vector3(0, 0, 0.35),
    velocity: new THREE.Vector3(),
    activity: 0,
    pokePulse: 0,
    activePointerId: null,
    isPointerDown: false,
    isDragging: false,
    downPos: new THREE.Vector3(),
    downTime: 0,
    velHistory: [
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ],
    velHistoryIndex: 0,
    grabbedId: null,
    grabOffset: new THREE.Vector3(),
  });

  const registerHandle = useCallback((id: number, handle: PlushieRuntimeHandle) => {
    handlesRef.current.set(id, handle);
  }, []);

  const unregisterHandle = useCallback((id: number) => {
    handlesRef.current.delete(id);
  }, []);

  // Soft radial spread burst on tap (replaces Boop button with direct spatial interaction)
  const triggerTapSpread = useCallback((tapX: number, tapY: number, tapZ: number) => {
    const spreadRadius = 3.8;
    handlesRef.current.forEach((h) => {
      try {
        const pos = h.body.translation();
        const dx = pos.x - tapX;
        const dy = pos.y - tapY;
        const dz = (pos.z - tapZ) * 0.65;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > spreadRadius) return;

        const falloff = Math.pow(1 - dist / spreadRadius, 1.35);
        const mass = Math.max(0.15, h.body.mass());
        const invDist = dist > 1e-4 ? 1 / dist : 0;

        // If tapped dead-center on a plushie, pick a soft random radial direction
        const dirX = dist > 1e-4 ? dx * invDist : Math.cos(h.id * 2.399);
        const dirY = dist > 1e-4 ? dy * invDist : Math.sin(h.id * 2.399);
        const dirZ = dist > 1e-4 ? dz * invDist : (Math.random() - 0.5) * 0.5;

        const strength = (1.15 + falloff * 1.85) * falloff * mass;
        h.body.applyImpulse(
          {
            x: dirX * strength,
            y: dirY * strength,
            z: dirZ * strength * 0.45,
          },
          true,
        );
        h.body.applyTorqueImpulse(
          {
            x: -dirY * 0.08 * falloff * mass,
            y: dirX * 0.08 * falloff * mass,
            z: (Math.random() - 0.5) * 0.07 * falloff * mass,
          },
          true,
        );
        h.squashVelocity += 2.6 * falloff;
        // Immediate expressive surprise/squish pop on tap spread!
        if (falloff > 0.22) {
          h.currentExpr = falloff > 0.62 ? 'squish' : 'surprised';
          h.exprHoldUntil = performance.now() * 0.001 + 0.55;
        }
      } catch {
        // Ignore bodies in teardown
      }
    });
  }, []);

  // Global pointerup safeguard matching the active pointerId
  useEffect(() => {
    const handleWindowPointerUp = (ev: PointerEvent) => {
      const c = cursorRef.current;
      if (c.activePointerId !== null && ev.pointerId !== c.activePointerId) return;
      c.activePointerId = null;
      c.isPointerDown = false;
      c.isDragging = false;
      c.grabbedId = null;
      if (ev.pointerType === 'touch') {
        c.active = false;
      }
    };
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);
    return () => {
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
    };
  }, []);

  // Clamp spawn coordinates safely inside the invisible portrait cavity
  const clampToContainer = useCallback(
    (x: number, y: number): [number, number] => {
      const padX = Math.max(0.58, container.width * 0.11);
      const padY = Math.max(0.58, container.height * 0.095);
      return [
        THREE.MathUtils.clamp(x, -container.width * 0.5 + padX, container.width * 0.5 - padX),
        THREE.MathUtils.clamp(y, -container.height * 0.5 + padY, container.height * 0.5 - padY),
      ];
    },
    [container.width, container.height],
  );

  const handlePointerEnter = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const c = cursorRef.current;
      if (c.activePointerId !== null && e.pointerId !== c.activePointerId) return;
      c.active = true;
      c.target.set(e.point.x, e.point.y, container.depth * 0.18);
      c.position.copy(c.target);

      // Immediate juicy spawn on first hover when only the starter hero bot is present
      if (!isFullRef.current && handlesRef.current.size <= 1) {
        const [sx, sy] = clampToContainer(e.point.x, e.point.y);
        lastSpawnTimeRef.current = performance.now();
        lastSpawnPosRef.current.set(sx, sy);
        onSpawnAt(sx, sy);
      }
    },
    [clampToContainer, container.depth, onSpawnAt],
  );

  const handlePointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const c = cursorRef.current;
      // Multi-touch protection: ignore secondary touches while a drag/press is active
      if (c.activePointerId !== null && e.pointerId !== c.activePointerId) return;

      const isTouch = e.pointerType === 'touch';
      c.active = true;
      c.target.set(e.point.x, e.point.y, container.depth * 0.18);

      // On touch while NOT full: dragging paints a smooth stream of plushies along the finger
      if (isTouch && c.isPointerDown && !isFullRef.current) {
        const now = performance.now();
        const dtMs = now - lastSpawnTimeRef.current;
        const distMoved = Math.hypot(
          e.point.x - lastSpawnPosRef.current.x,
          e.point.y - lastSpawnPosRef.current.y,
        );

        if ((dtMs >= 85 && distMoved >= 0.22) || dtMs >= 210) {
          const [sx, sy] = clampToContainer(
            e.point.x + (Math.random() - 0.5) * 0.2,
            e.point.y + (Math.random() - 0.5) * 0.2,
          );
          lastSpawnTimeRef.current = now;
          lastSpawnPosRef.current.set(e.point.x, e.point.y);
          onSpawnAt(sx, sy);
        }
        return;
      }

      // Disambiguate click-drag from tap after small hysteresis threshold
      if (c.isPointerDown && !c.isDragging) {
        const moved = Math.hypot(
          e.point.x - c.downPos.x,
          e.point.y - c.downPos.y,
        );
        if (moved >= DRAG_THRESHOLD_WORLD) {
          c.isDragging = true;
        }
      }

      // Pause hover-spawning while actively dragging plushies around or when full
      if (isTouch || c.isDragging || isFullRef.current) return;

      const now = performance.now();
      const dtMs = now - lastSpawnTimeRef.current;
      const distMoved = Math.hypot(
        e.point.x - lastSpawnPosRef.current.x,
        e.point.y - lastSpawnPosRef.current.y,
      );

      if ((dtMs >= 95 && distMoved >= 0.24) || dtMs >= 260) {
        const [sx, sy] = clampToContainer(
          e.point.x + (Math.random() - 0.5) * 0.22,
          e.point.y + (Math.random() - 0.5) * 0.22,
        );
        lastSpawnTimeRef.current = now;
        lastSpawnPosRef.current.set(e.point.x, e.point.y);
        onSpawnAt(sx, sy);
      }
    },
    [clampToContainer, container.depth, onSpawnAt],
  );

  const handlePointerLeave = useCallback(() => {
    const c = cursorRef.current;
    if (!c.isDragging) {
      c.active = false;
    }
  }, []);

  const handlePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const c = cursorRef.current;
      // Ignore secondary touch points while primary pointer is active
      if (c.isPointerDown && c.activePointerId !== e.pointerId) return;

      const isTouch = e.pointerType === 'touch';
      const px = e.point.x;
      const py = e.point.y;
      const pz = container.depth * 0.18;

      c.activePointerId = e.pointerId;
      c.active = true;
      c.target.set(px, py, pz);
      c.position.set(px, py, pz);
      c.isPointerDown = true;
      c.isDragging = false;
      c.downPos.set(px, py, pz);
      c.downTime = performance.now();
      c.grabbedId = null;

      // On touch when NOT full: respond instantly on finger-down by spawning a plushie
      if (isTouch && !isFullRef.current) {
        const [sx, sy] = clampToContainer(px, py);
        lastSpawnTimeRef.current = performance.now();
        lastSpawnPosRef.current.set(px, py);
        onSpawnAt(sx, sy);
        onTapRipple?.(e.nativeEvent.clientX, e.nativeEvent.clientY);
        return;
      }

      // Find nearest plushie within grab radius and preserve its grab offset (1:1 tracking)
      let bestId: number | null = null;
      let bestDistSq = 1.45 * 1.45;
      handlesRef.current.forEach((h) => {
        const dx = h.worldPos.x - px;
        const dy = h.worldPos.y - py;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestId = h.id;
          c.grabOffset.set(dx, dy, h.worldPos.z - pz);
        }
      });
      c.grabbedId = bestId;
    },
    [clampToContainer, container.depth, onSpawnAt, onTapRipple],
  );

  const handlePointerUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const c = cursorRef.current;
      if (c.activePointerId !== null && e.pointerId !== c.activePointerId) return;

      const isTouch = e.pointerType === 'touch';
      const wasDown = c.isPointerDown;
      const wasDragging = c.isDragging;
      const elapsed = performance.now() - c.downTime;

      c.activePointerId = null;
      c.isPointerDown = false;
      c.isDragging = false;
      c.grabbedId = null;

      // Release touch cursor activity when finger lifts so shader dimple fades cleanly
      if (isTouch) {
        c.active = false;
      }

      // Clean tap: spread bubbles outward (on touch when full, or on mouse anytime)
      const shouldSpread =
        wasDown && !wasDragging && elapsed < 360 && (!isTouch || isFullRef.current);

      if (shouldSpread) {
        c.pokePulse = 1.0;
        triggerTapSpread(e.point.x, e.point.y, container.depth * 0.12);
        onTapRipple?.(e.nativeEvent.clientX, e.nativeEvent.clientY);

        if (!isTouch && !isFullRef.current && handlesRef.current.size < 3) {
          const [sx, sy] = clampToContainer(e.point.x, e.point.y);
          lastSpawnTimeRef.current = performance.now();
          lastSpawnPosRef.current.set(sx, sy);
          onSpawnAt(sx, sy);
        }
      }
    },
    [clampToContainer, container.depth, onSpawnAt, onTapRipple, triggerTapSpread],
  );

  // Main 60fps zero-G physics, wind/turbulence, drag, squash & stretch, and squish shader loop
  useFrame((_state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const nowSec = performance.now() * 0.001;
    const cfg = configRef.current;
    const cursor = cursorRef.current;
    const reduceMotion = reducedMotionRef.current;

    // 0. Smoothly transition dark mode factor (ease brightness even under reduced motion)
    const dmAlpha = 1 - Math.exp(-8.5 * dt);
    darkModeSmoothRef.current = THREE.MathUtils.lerp(
      darkModeSmoothRef.current,
      darkModeTargetRef.current,
      dmAlpha,
    );
    const darkFactor = darkModeSmoothRef.current;
    if (auraMatRef.current) {
      auraMatRef.current.uniforms.uDarkMode.value = darkFactor;
    }
    if (bgRef.current) {
      bgRef.current.copy(_lightBgColor).lerp(_darkBgColor, darkFactor);
    }

    // Smooth organic deflate on Clear (140ms)
    if (clearingRef.current) {
      const clearAlpha = reduceMotion ? 1 : 1 - Math.exp(-24 * dt);
      clearScaleRef.current = THREE.MathUtils.lerp(clearScaleRef.current, 0.01, clearAlpha);
    } else {
      clearScaleRef.current = 1;
    }

    // 1. Smoothly update cursor tracker & 3-sample rolling pointer velocity window
    const prevX = cursor.position.x;
    const prevY = cursor.position.y;
    const prevZ = cursor.position.z;
    const lerpAlpha = 1 - Math.exp(-(cursor.isDragging ? 30 : 22) * dt);
    cursor.position.lerp(cursor.target, lerpAlpha);
    const invDt = dt > 1e-4 ? 1 / dt : 60;

    const sample = cursor.velHistory[cursor.velHistoryIndex];
    sample.set(
      THREE.MathUtils.clamp((cursor.position.x - prevX) * invDt, -16, 16),
      THREE.MathUtils.clamp((cursor.position.y - prevY) * invDt, -16, 16),
      THREE.MathUtils.clamp((cursor.position.z - prevZ) * invDt, -6, 6),
    );
    cursor.velHistoryIndex = (cursor.velHistoryIndex + 1) % cursor.velHistory.length;

    cursor.velocity.set(0, 0, 0);
    for (let s = 0; s < cursor.velHistory.length; s++) {
      cursor.velocity.add(cursor.velHistory[s]);
    }
    cursor.velocity.divideScalar(cursor.velHistory.length);

    const targetActivity = cursor.active ? 1 : 0;
    cursor.activity = THREE.MathUtils.lerp(
      cursor.activity,
      targetActivity,
      1 - Math.exp(-12 * dt),
    );
    cursor.pokePulse = Math.max(0, cursor.pokePulse - dt * 3.8);

    // 2. Snapshot live handles once per frame (reusing module scratch array — zero GC)
    _handlesScratch.length = 0;
    const handles = _handlesScratch;
    handlesRef.current.forEach((h) => {
      try {
        const t = h.body.translation();
        const r = h.body.rotation();
        h.worldPos.set(t.x, t.y, t.z);
        h.worldQuat.set(r.x, r.y, r.z, r.w);
        h.invQuat.copy(h.worldQuat).invert();
        handles.push(h);
      } catch {
        // Skip handles in teardown
      }
    });

    const count = handles.length;
    if (count === 0) return;

    const cursorPushRadius = 1.22;
    const cursorPushRadiusSq = cursorPushRadius * cursorPushRadius;
    const dragClusterRadius = 2.0;
    const dragClusterRadiusSq = dragClusterRadius * dragClusterRadius;

    // Calm dual wandering counter-rotating eddies (upper & lower cavity) so bots drift
    // smoothly in figure-8 currents across the portrait frame without aggressive rushing
    const eddyShiftX = Math.sin(nowSec * 0.16) * 0.72;
    const eddyShiftY = Math.cos(nowSec * 0.12) * 0.38;
    const topEddyX = eddyShiftX;
    const topEddyY = 1.25 + eddyShiftY;
    const botEddyX = -eddyShiftX;
    const botEddyY = -1.25 - eddyShiftY;
    // Slowly breathes eddy circulation over ~40s for serene, organic motion
    const swirlSign = Math.sin(nowSec * 0.15);
    const swirlEnvelope =
      (swirlSign >= 0 ? 1 : -1) * (0.45 + 0.55 * Math.abs(swirlSign));

    const wallHalfW = container.width * 0.5;
    const wallHalfH = container.height * 0.5;
    const wallHalfD = container.depth * 0.5;
    const wallCushionDepth = 0.62;

    // 3. Per-plushie calm zero-G drift, pillow shock absorption, face-to-camera spring, and reactive expressions
    for (let i = 0; i < count; i++) {
      const h = handles[i];
      const uniforms = h.squishUniforms;
      const mass = Math.max(0.15, h.body.mass());
      const invMeshScale = 1 / Math.max(0.05, h.meshScale);
      const lvInit = h.body.linvel();
      _tmpVel.set(lvInit.x, lvInit.y, lvInit.z);

      // 3a. Soft zero-G centering breath (keeps family harmonious without locking into a central clump)
      _tmpForce.set(
        -h.worldPos.x * cfg.cozyPull * 0.28,
        -h.worldPos.y * cfg.cozyPull * 0.24,
        -h.worldPos.z * Math.max(0.45, cfg.cozyPull) * 0.9,
      );

      // 3a-2. Soft pillow air-cushion near all 6 invisible walls (shock-absorbs wall bumps smoothly)
      {
        const marginX = wallHalfW - h.visualRadius * 0.85;
        const marginY = wallHalfH - h.visualRadius * 0.85;
        const marginZ = wallHalfD - h.visualRadius * 0.75;

        const overX = Math.abs(h.worldPos.x) - (marginX - wallCushionDepth);
        if (overX > 0) {
          const signX = h.worldPos.x >= 0 ? 1 : -1;
          const depth = Math.min(1.2, overX / wallCushionDepth);
          const outwardV = _tmpVel.x * signX;
          // Absorb outward impact momentum + soft inward pillow cushion
          _tmpForce.x -= signX * (depth * depth * 1.9 + Math.max(0, outwardV) * depth * 3.8);
        }

        const overY = Math.abs(h.worldPos.y) - (marginY - wallCushionDepth);
        if (overY > 0) {
          const signY = h.worldPos.y >= 0 ? 1 : -1;
          const depth = Math.min(1.2, overY / wallCushionDepth);
          const outwardV = _tmpVel.y * signY;
          _tmpForce.y -= signY * (depth * depth * 1.9 + Math.max(0, outwardV) * depth * 3.8);
        }

        const overZ = Math.abs(h.worldPos.z) - (marginZ - wallCushionDepth * 0.7);
        if (overZ > 0) {
          const signZ = h.worldPos.z >= 0 ? 1 : -1;
          const depth = Math.min(1.2, overZ / (wallCushionDepth * 0.7));
          const outwardV = _tmpVel.z * signZ;
          _tmpForce.z -= signZ * (depth * depth * 1.6 + Math.max(0, outwardV) * depth * 3.2);
        }
      }

      // 3b. Calm zero-G dual-eddy drift + gentle cruise governor (softened under reduced motion)
      const effectiveTurbulence = reduceMotion ? cfg.turbulence * 0.14 : cfg.turbulence;
      if (effectiveTurbulence > 0.001) {
        const phase = h.id * 1.6180339;
        const px = h.worldPos.x * 0.52;
        const py = h.worldPos.y * 0.46;
        const pz = h.worldPos.z * 0.8;

        // 1) Gentle upper + lower counter-rotating eddies -> serene figure-8 currents
        const tdx = h.worldPos.x - topEddyX;
        const tdy = h.worldPos.y - topEddyY;
        const tDist = Math.hypot(tdx, tdy) + 0.65;
        const tWeight = 1 / (1 + tDist * tDist * 0.16);

        const bdx = h.worldPos.x - botEddyX;
        const bdy = h.worldPos.y - botEddyY;
        const bDist = Math.hypot(bdx, bdy) + 0.65;
        const bWeight = 1 / (1 + bDist * bDist * 0.16);

        const eddyX =
          ((-tdy / tDist) * tWeight + (bdy / bDist) * bWeight) * swirlEnvelope;
        const eddyY =
          ((tdx / tDist) * tWeight + (-bdx / bDist) * bWeight) * swirlEnvelope;

        // 2) Slow buoyant breathing waves so bots gently weave past one another
        const waveX =
          Math.sin(nowSec * 0.48 + py * 1.15 + phase * 0.7) * 0.62 +
          Math.cos(nowSec * 0.76 - pz + phase * 1.1) * 0.34;
        const waveY =
          Math.cos(nowSec * 0.44 + px * 1.15 + phase * 0.85) * 0.62 +
          Math.sin(nowSec * 0.71 + pz - phase * 0.95) * 0.34;
        const waveZ =
          Math.sin(nowSec * 0.52 + px - py + phase * 0.9) * 0.32;

        // 3) Very gentle center decompression when cozyPull is low so 48 bots don't freeze in a dense core
        let radialX = 0;
        let radialY = 0;
        if (count > 6 && cfg.cozyPull < 1.2) {
          const coreDist = Math.hypot(h.worldPos.x, h.worldPos.y);
          if (coreDist > 0.05 && coreDist < 1.45) {
            const spread = (1 - coreDist / 1.45) * (1 - cfg.cozyPull / 1.2) * 0.28;
            radialX = (h.worldPos.x / coreDist) * spread;
            radialY = (h.worldPos.y / coreDist) * spread;
          }
        }

        const curX = eddyX * 0.82 + waveX * 0.62 + radialX;
        const curY = eddyY * 0.82 + waveY * 0.62 + radialY;
        const curZ = waveZ * 0.4;

        // 4) Calm cruise-speed envelope (target ~0.28–0.85 u/s: always floating, never aggressive)
        const curSpeed = _tmpVel.length();
        const speedGain =
          curSpeed < 0.38
            ? 1.0 + (0.38 - curSpeed) * 0.9
            : curSpeed > 0.95
              ? Math.max(0.12, 1.0 - (curSpeed - 0.95) * 0.75)
              : 1.0;

        _tmpForce.x += curX * effectiveTurbulence * 0.66 * speedGain;
        _tmpForce.y += curY * effectiveTurbulence * 0.66 * speedGain;
        _tmpForce.z += curZ * effectiveTurbulence * 0.36 * speedGain;

        // Subtle, charming floating head-tilt torque (±10–18° sway without flipping eyes away)
        const tiltTx = Math.sin(nowSec * 0.55 + phase * 1.3) * 0.022 * effectiveTurbulence;
        const tiltTy = Math.cos(nowSec * 0.48 + phase * 0.85) * 0.026 * effectiveTurbulence;
        const tiltTz = Math.sin(nowSec * 0.42 - phase * 1.1) * 0.024 * effectiveTurbulence;
        h.body.applyTorqueImpulse(
          {
            x: tiltTx * mass * dt,
            y: tiltTy * mass * dt,
            z: tiltTz * mass * dt,
          },
          true,
        );
      }

      // 3b-2. Critically-damped face-to-camera PD spring so ~90%+ of bots smoothly face the viewer
      // with readable eyes, gently tilting on bumps/drags and rolling right back from any 180° flip
      {
        const av = h.body.angvel();
        _tmpForward.set(0, 0, 1).applyQuaternion(h.worldQuat);
        _tmpCross.crossVectors(_tmpForward, _worldForward);

        // Escape 180° rear-facing dead-spot smoothly when a bot is turned directly away
        const facingBack = _tmpForward.z < 0;
        if (facingBack && _tmpCross.lengthSq() < 0.06) {
          _tmpCross.y += h.id % 2 === 0 ? 0.85 : -0.85;
        }

        const frontStrength = facingBack ? 5.2 : 3.2;
        const upStrength = 1.65;
        const rotDamp = 0.55;

        _tmpUp.set(0, 1, 0).applyQuaternion(h.worldQuat);
        const upAlignZ = _tmpUp.x * _worldUp.y - _tmpUp.y * _worldUp.x;

        h.body.applyTorqueImpulse(
          {
            x: (_tmpCross.x * frontStrength - av.x * rotDamp) * mass * dt,
            y: (_tmpCross.y * frontStrength - av.y * rotDamp) * mass * dt,
            z: (_tmpCross.z * frontStrength + upAlignZ * upStrength - av.z * rotDamp) * mass * dt,
          },
          true,
        );
      }

      // 3c. Cursor interaction: Click-Drag (direct 1:1 move) vs Hover (push & stir)
      let cursorProximity = 0;

      if (cursor.isDragging && cursor.activity > 0.05) {
        if (cursor.grabbedId === h.id) {
          // Primary grabbed plushie tracks cursor 1:1 respecting grab offset
          _tmpGrabTarget.addVectors(cursor.position, cursor.grabOffset);
          const springK = 28.0;
          const springD = 5.2;
          _tmpForce.x += (_tmpGrabTarget.x - h.worldPos.x) * springK - _tmpVel.x * springD;
          _tmpForce.y += (_tmpGrabTarget.y - h.worldPos.y) * springK - _tmpVel.y * springD;
          _tmpForce.z += (_tmpGrabTarget.z - h.worldPos.z) * (springK * 0.5) - _tmpVel.z * springD;
          cursorProximity = 0.85;
        } else {
          // Nearby plushies softly follow/swirl with the drag motion
          _tmpCursorDelta.subVectors(h.worldPos, cursor.position);
          const distSq =
            _tmpCursorDelta.x * _tmpCursorDelta.x +
            _tmpCursorDelta.y * _tmpCursorDelta.y +
            _tmpCursorDelta.z * _tmpCursorDelta.z * 0.5;
          if (distSq < dragClusterRadiusSq) {
            const dist = Math.sqrt(distSq);
            const falloff = Math.pow(1 - dist / dragClusterRadius, 1.5);
            cursorProximity = falloff * 0.65;
            const dragFollow = cfg.cursorPush * 0.24 * falloff;
            _tmpForce.x += cursor.velocity.x * dragFollow;
            _tmpForce.y += cursor.velocity.y * dragFollow;
          }
        }
      } else if (cursor.activity > 0.01) {
        // Hover push & stir
        _tmpCursorDelta.subVectors(h.worldPos, cursor.position);
        const distSq =
          _tmpCursorDelta.x * _tmpCursorDelta.x +
          _tmpCursorDelta.y * _tmpCursorDelta.y +
          _tmpCursorDelta.z * _tmpCursorDelta.z * 0.55;

        if (distSq < cursorPushRadiusSq) {
          const dist = Math.sqrt(distSq);
          const falloff = Math.pow(1 - dist / cursorPushRadius, 2.1);
          cursorProximity = falloff * cursor.activity;

          const pushGain = cfg.cursorPush * falloff * cursor.activity;
          if (dist > 1e-4) {
            _tmpForce.x += (_tmpCursorDelta.x / dist) * pushGain;
            _tmpForce.y += (_tmpCursorDelta.y / dist) * pushGain;
            _tmpForce.z += (_tmpCursorDelta.z / dist) * pushGain * 0.25;
          }

          // Tangential stir impulse following cursor swipe velocity
          const stirGain = cfg.cursorPush * 0.16 * falloff * cursor.activity;
          _tmpForce.x += cursor.velocity.x * stirGain;
          _tmpForce.y += cursor.velocity.y * stirGain;

          // Subtle rolling torque when stirred
          _tmpTorque.set(
            -cursor.velocity.y * 0.032 * falloff,
            cursor.velocity.x * 0.032 * falloff,
            (_tmpCursorDelta.x * cursor.velocity.y - _tmpCursorDelta.y * cursor.velocity.x) *
              0.016 *
              falloff,
          );
          h.body.applyTorqueImpulse(
            {
              x: _tmpTorque.x * mass * dt,
              y: _tmpTorque.y * mass * dt,
              z: _tmpTorque.z * mass * dt,
            },
            true,
          );
        }
      }

      // Apply mass-normalized continuous force scaled by dt
      h.body.applyImpulse(
        {
          x: _tmpForce.x * mass * dt,
          y: _tmpForce.y * mass * dt,
          z: _tmpForce.z * mass * dt,
        },
        true,
      );

      // Soft containment safeguard so no plushie ever tunnels outside the invisible cavity
      const limX = container.width * 0.5 - h.visualRadius * 0.72;
      const limY = container.height * 0.5 - h.visualRadius * 0.72;
      const limZ = container.depth * 0.5 - h.visualRadius * 0.65;
      if (
        Math.abs(h.worldPos.x) > limX + 0.15 ||
        Math.abs(h.worldPos.y) > limY + 0.15 ||
        Math.abs(h.worldPos.z) > limZ + 0.15
      ) {
        h.body.setTranslation(
          {
            x: THREE.MathUtils.clamp(h.worldPos.x, -limX, limX),
            y: THREE.MathUtils.clamp(h.worldPos.y, -limY, limY),
            z: THREE.MathUtils.clamp(h.worldPos.z, -limZ, limZ),
          },
          true,
        );
        h.body.setLinvel(
          {
            x: _tmpVel.x * 0.5,
            y: _tmpVel.y * 0.5,
            z: _tmpVel.z * 0.5,
          },
          true,
        );
      }

      // 3d. Elastic pop-in curve (critically damped under reduced motion)
      const age = Math.max(0, nowSec - h.spawnedAt);
      const popScale =
        age >= 0.95
          ? 1.0
          : reduceMotion
            ? THREE.MathUtils.clamp(1 - Math.exp(-9.5 * age), 0.15, 1.0)
            : THREE.MathUtils.clamp(
                1 - Math.exp(-7.2 * age) * Math.cos(13.8 * age),
                0.01,
                1.22,
              );

      // 3e. Volume-preserving squash & stretch driven by acceleration + cursor pressure
      _tmpAccel.subVectors(_tmpVel, h.prevVel);
      h.prevVel.copy(_tmpVel);

      const impactMag = _tmpAccel.length();
      const speedMag = _tmpVel.length();
      // Small deadzone on impactMag eliminates Rapier resting-contact micro-jitter while keeping juicy bounces
      const cleanImpact = Math.max(0, impactMag - 0.18);
      const targetSquash = THREE.MathUtils.clamp(
        (speedMag * 0.036 + cleanImpact * 0.16 + cursorProximity * 0.15) *
          (cfg.squashStretch / 0.22),
        0,
        0.34,
      );

      const springK = 145;
      const springD = 13.5;
      const springAccel = (targetSquash - h.squashAmount) * springK - h.squashVelocity * springD;
      h.squashVelocity += springAccel * dt;
      h.squashAmount = THREE.MathUtils.clamp(
        h.squashAmount + h.squashVelocity * dt,
        -0.18,
        0.34,
      );

      // Exact volume preservation: sx * sy * sz === 1.0 (multiplied by pop-in & Clear deflate)
      const clearMul = clearScaleRef.current;
      const stretchFactor = 1 + h.squashAmount * 0.65;
      const invSqrtStretch = 1 / Math.sqrt(Math.max(0.55, stretchFactor));
      const sy = popScale * clearMul * invSqrtStretch;
      const sx = popScale * clearMul * Math.sqrt(stretchFactor);
      const sz = popScale * clearMul * Math.sqrt(stretchFactor);
      h.visualGroup.scale.set(sx, sy, sz);

      // 3f. Update cursor indentation, dark-mode glow, & rim softness uniforms in mesh-local space
      _tmpLocal
        .subVectors(cursor.position, h.worldPos)
        .applyQuaternion(h.invQuat)
        .multiplyScalar(invMeshScale);
      uniforms.uLocalCursorPos.value.copy(_tmpLocal);
      const hoverGain = cursor.isDragging || cursor.pokePulse > 0.05 ? 1.0 : 0.72;
      uniforms.uCursorActive.value =
        cursor.activity * hoverGain * (1 + cursor.pokePulse * 0.45);
      uniforms.uCursorRadius.value = h.visualRadius * 1.45 * invMeshScale;
      uniforms.uCursorIndent.value = cfg.cursorIndent * invMeshScale;
      uniforms.uNeighborSquish.value = cfg.neighborSquish;
      uniforms.uSquishBevel.value = 0.068 * invMeshScale;
      uniforms.uDarkMode.value = darkFactor;
      // Map the softness/glow tuner (0.7..1.0) smoothly onto restrained rim & SSS glow
      uniforms.uFresnelStrength.value = THREE.MathUtils.clamp(
        0.14 + (1.0 - cfg.jellyOpacity) * 1.35 + 0.14,
        0.12,
        0.65,
      );

      // 3g. Find up to 6 closest touching neighbors for geometric seam flattening
      //     AND smoothly accumulate ALL nearby neighbors into a flicker-free color bounce field!
      let foundCount = 0;
      for (let k = 0; k < MAX_SQUISH_NEIGHBORS; k++) {
        _neighborScratch[k].distSq = Infinity;
        _neighborScratch[k].index = -1;
      }

      _tmpBounceDir.set(0, 0, 0);
      let bounceR = 0;
      let bounceG = 0;
      let bounceB = 0;
      let totalBounceW = 0;
      let absorbX = 0;
      let absorbY = 0;
      let absorbZ = 0;

      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const other = handles[j];
        const sumR = h.visualRadius + other.visualRadius;
        const dx = other.worldPos.x - h.worldPos.x;
        const dy = other.worldPos.y - h.worldPos.y;
        const dz = other.worldPos.z - h.worldPos.z;
        const distSq = dx * dx + dy * dy + dz * dz;

        // Smooth C2 uncapped color bounce across ALL nearby neighbors (zero 6-slot swap flicker!)
        const bounceCutoff = sumR * 1.65;
        if (distSq < bounceCutoff * bounceCutoff && distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const t = 1 - dist / bounceCutoff;
          const w = t * t * (3 - 2 * t);
          const invD = 1 / dist;
          const nx = dx * invD;
          const ny = dy * invD;
          const nz = dz * invD;
          _tmpBounceDir.x += nx * w;
          _tmpBounceDir.y += ny * w;
          _tmpBounceDir.z += nz * w;
          bounceR += other.bounceColor.r * w;
          bounceG += other.bounceColor.g * w;
          bounceB += other.bounceColor.b * w;
          totalBounceW += w;

          // Grok-to-grok pillow shock absorption: viscously cushions approaching contact speed
          const cushionRange = sumR * 1.08;
          if (dist < cushionRange) {
            const closing =
              (_tmpVel.x - other.prevVel.x) * nx +
              (_tmpVel.y - other.prevVel.y) * ny +
              (_tmpVel.z - other.prevVel.z) * nz;
            if (closing > 0.04) {
              const overlap = 1 - dist / cushionRange;
              const damp = Math.min(closing * 3.2, 4.5) * (0.35 + overlap * 0.65);
              absorbX -= nx * damp;
              absorbY -= ny * damp;
              absorbZ -= nz * damp;
            }
          }
        }

        // Cutoff strictly beyond (1.0 + bevel) so excess is guaranteed 0.0 before entering/leaving array (zero snapping!)
        const squishThreshold = sumR * 1.28;
        if (distSq < squishThreshold * squishThreshold && distSq > 1e-6) {
          if (foundCount < MAX_SQUISH_NEIGHBORS) {
            _neighborScratch[foundCount].distSq = distSq;
            _neighborScratch[foundCount].index = j;
            foundCount++;
          } else {
            let maxSlot = 0;
            for (let k = 1; k < MAX_SQUISH_NEIGHBORS; k++) {
              if (_neighborScratch[k].distSq > _neighborScratch[maxSlot].distSq) {
                maxSlot = k;
              }
            }
            if (distSq < _neighborScratch[maxSlot].distSq) {
              _neighborScratch[maxSlot].distSq = distSq;
              _neighborScratch[maxSlot].index = j;
            }
          }
        }
      }

      if (absorbX !== 0 || absorbY !== 0 || absorbZ !== 0) {
        h.body.applyImpulse(
          {
            x: absorbX * mass * dt,
            y: absorbY * mass * dt,
            z: absorbZ * mass * dt,
          },
          true,
        );
      }

      uniforms.uNeighborCount.value = foundCount;
      for (let k = 0; k < foundCount; k++) {
        const other = handles[_neighborScratch[k].index];
        const dist = Math.sqrt(_neighborScratch[k].distSq);
        _tmpDir
          .subVectors(other.worldPos, h.worldPos)
          .divideScalar(dist)
          .applyQuaternion(h.invQuat)
          .normalize();

        const ratio = h.visualRadius / (h.visualRadius + other.visualRadius);
        const planeDist = dist * ratio * invMeshScale;
        uniforms.uLocalNeighbors.value[k].set(_tmpDir.x, _tmpDir.y, _tmpDir.z, planeDist);
      }

      // Temporally smooth bounce direction, color, and strength so highlights NEVER jump or flicker
      const bounceLerp = 1 - Math.exp(-5.5 * dt);
      if (totalBounceW > 1e-4) {
        _tmpBounceColor.setRGB(
          bounceR / totalBounceW,
          bounceG / totalBounceW,
          bounceB / totalBounceW,
        );
        if (_tmpBounceDir.lengthSq() > 1e-5) {
          _tmpBounceDir.normalize();
          uniforms.uBounceDir.value.lerp(_tmpBounceDir, bounceLerp);
        }
        uniforms.uBounceColor.value.lerp(_tmpBounceColor, bounceLerp);
        const targetStrength = THREE.MathUtils.clamp(totalBounceW * 0.42, 0, 1);
        uniforms.uBounceStrength.value = THREE.MathUtils.lerp(
          uniforms.uBounceStrength.value,
          targetStrength,
          bounceLerp,
        );
      } else {
        uniforms.uBounceStrength.value = THREE.MathUtils.lerp(
          uniforms.uBounceStrength.value,
          0,
          bounceLerp,
        );
      }

      // 3h. Reactive 3D Expressions (11 shapes) + Varied Floating Moods + Organic Blink
      const rig = h.expressionRigRef.current;
      if (rig) {
        const av = h.body.angvel();
        const angSpeed = Math.hypot(av.x, av.y, av.z);
        const isGrabbed = cursor.isDragging && cursor.grabbedId === h.id;
        // Direct close poke vs gentle petting hover
        const isPoked = cursor.activity > 0.25 && cursorProximity > 0.56;
        const isPetted = cursor.activity > 0.25 && cursorProximity > 0.24 && !isPoked;

        // Gently cycle each bot's ambient floating mood every 4.5..10.5s for rich character variety
        if (nowSec >= h.nextIdleMoodAt) {
          const r = Math.random();
          if (r < 0.28) {
            h.idleExpr = 'neutral';
          } else if (r < 0.45) {
            h.idleExpr = 'happy';
          } else if (r < 0.58) {
            h.idleExpr = 'wink';
          } else if (r < 0.69) {
            h.idleExpr = 'heart';
          } else if (r < 0.79) {
            h.idleExpr = 'sparkle';
          } else if (r < 0.88) {
            h.idleExpr = 'sleepy';
          } else if (r < 0.94) {
            h.idleExpr = 'fierce';
          } else {
            h.idleExpr = 'surprised';
          }
          h.nextIdleMoodAt = nowSec + 4.5 + Math.random() * 6.0;
        }

        let desiredExpr: GrokExpression = h.currentExpr;
        let holdDur = 0;

        if (age < 0.52) {
          // Big starry or wide-eyed pop-in reaction
          desiredExpr = h.id % 2 === 0 ? 'sparkle' : 'surprised';
          holdDur = 0.35;
        } else if (isGrabbed) {
          // Squeezed > < or cheeky fierce when picked up
          desiredExpr = h.id % 3 === 0 ? 'fierce' : 'squish';
          holdDur = 0.28;
        } else if (isPoked) {
          desiredExpr = 'squish';
          holdDur = 0.25;
        } else if (angSpeed > 3.6) {
          // Big hypnotic @ @ spirals (or X X dizzy) when spinning fast
          desiredExpr = h.id % 3 === 0 ? 'dizzy' : 'spiral';
          holdDur = 0.9;
        } else if (impactMag > 2.2) {
          // Feisty fierce or dizzy X X after a strong bump / tap spread
          desiredExpr = h.id % 2 === 0 ? 'fierce' : 'dizzy';
          holdDur = 0.7;
        } else if (speedMag > 2.6) {
          // Wide O O or sparkle when flung fast across the cavity
          desiredExpr = h.id % 3 === 0 ? 'sparkle' : 'surprised';
          holdDur = 0.45;
        } else if (isPetted && nowSec >= h.exprHoldUntil) {
          // Gentle hover petting turns bots into big hearts or happy arcs
          desiredExpr = h.id % 2 === 0 ? 'heart' : 'happy';
          holdDur = 0.45;
        } else if (nowSec >= h.exprHoldUntil) {
          desiredExpr = h.idleExpr;
        }

        const isUrgent =
          isGrabbed ||
          isPoked ||
          desiredExpr === 'dizzy' ||
          desiredExpr === 'spiral' ||
          (desiredExpr === 'fierce' && impactMag > 2.2) ||
          ((desiredExpr === 'surprised' || desiredExpr === 'sparkle') &&
            (age < 0.52 || speedMag > 2.6));

        if (desiredExpr !== h.currentExpr && (isUrgent || nowSec >= h.exprHoldUntil)) {
          h.currentExpr = desiredExpr;
          // Elastic spring-pop kick on every expression swap (critically damped under reduced motion)
          h.exprPopScale = reduceMotion ? 0.94 : 0.74;
          h.exprPopVel = reduceMotion ? 0 : 4.2;
          if (holdDur > 0) {
            h.exprHoldUntil = Math.max(h.exprHoldUntil, nowSec + holdDur);
          }
        }

        // Integrate damped spring for expression swap pop (0.74 -> 1.09 -> 1.0 over ~160ms)
        const popK = reduceMotion ? 160 : 260;
        const popD = reduceMotion ? 26 : 17.5;
        const popAcc = (1.0 - h.exprPopScale) * popK - h.exprPopVel * popD;
        h.exprPopVel += popAcc * dt;
        h.exprPopScale = THREE.MathUtils.clamp(h.exprPopScale + h.exprPopVel * dt, 0.5, 1.25);

        const activeExpr = h.currentExpr;
        if (rig.neutral) rig.neutral.visible = activeExpr === 'neutral';
        if (rig.squish) rig.squish.visible = activeExpr === 'squish';
        if (rig.surprised) rig.surprised.visible = activeExpr === 'surprised';
        if (rig.dizzy) rig.dizzy.visible = activeExpr === 'dizzy';
        if (rig.sleepy) rig.sleepy.visible = activeExpr === 'sleepy';
        if (rig.happy) rig.happy.visible = activeExpr === 'happy';
        if (rig.heart) rig.heart.visible = activeExpr === 'heart';
        if (rig.sparkle) rig.sparkle.visible = activeExpr === 'sparkle';
        if (rig.spiral) rig.spiral.visible = activeExpr === 'spiral';
        if (rig.fierce) rig.fierce.visible = activeExpr === 'fierce';
        if (rig.wink) rig.wink.visible = activeExpr === 'wink';

        // Living expression-specific micro-motion (paused under prefers-reduced-motion)
        let exprSX = h.exprPopScale;
        let exprSY = h.exprPopScale;
        let spinRad = 0;
        let spinCenterX = 0;

        if (!reduceMotion) {
          const tPhase = nowSec + h.id * 0.91;
          switch (activeExpr) {
            case 'heart': {
              // Double-beat warm heartbeat pulse
              const beat =
                Math.pow(Math.max(0, Math.sin(tPhase * 4.4)), 4) * 0.095 +
                Math.pow(Math.max(0, Math.sin(tPhase * 4.4 - 0.65)), 6) * 0.05;
              exprSX *= 1 + beat;
              exprSY *= 1 + beat;
              break;
            }
            case 'sparkle': {
              // Crisp star twinkle pulse
              const tw = Math.sin(tPhase * 7.2) * 0.085;
              exprSX *= 1 + tw;
              exprSY *= 1 - tw * 0.45 + 0.03;
              break;
            }
            case 'spiral': {
              // Continuous dual counter-rotating hypnotic spirals
              spinRad = tPhase * 4.8;
              spinCenterX = rig.eyeHalfOffset;
              break;
            }
            case 'sleepy': {
              // Slow cozy breathing droop
              const breath = Math.sin(tPhase * 1.9) * 0.08;
              exprSX *= 1 + breath * 0.35;
              exprSY *= 1 - breath;
              break;
            }
            case 'happy':
            case 'wink': {
              // Gentle joyful bob
              const joy = Math.sin(tPhase * 4.2) * 0.04;
              exprSX *= 1 - joy * 0.4;
              exprSY *= 1 + joy;
              break;
            }
            case 'fierce':
            case 'squish': {
              // Subtle high-energy tension micro-pulse
              const tense = Math.sin(tPhase * 11.5) * 0.025;
              exprSX *= 1 + tense;
              exprSY *= 1 - tense;
              break;
            }
            default:
              break;
          }
        }
        uniforms.uEyeAnim.value.set(exprSX, exprSY, spinRad, spinCenterX);

        // Subtle cursor eye gaze (looks softly toward nearby cursor on expressive open-eye moods)
        const gazeEligible =
          !reduceMotion &&
          cursor.activity > 0.05 &&
          (activeExpr === 'neutral' ||
            activeExpr === 'happy' ||
            activeExpr === 'heart' ||
            activeExpr === 'wink' ||
            activeExpr === 'surprised' ||
            activeExpr === 'sparkle');
        let targetGazeX = 0;
        let targetGazeY = 0;
        if (gazeEligible) {
          const distToCursor = _tmpLocal.length();
          if (distToCursor < 5.2 && distToCursor > 0.01) {
            const gazeWeight = THREE.MathUtils.clamp(1 - distToCursor / 5.2, 0, 1) * cursor.activity;
            targetGazeX = THREE.MathUtils.clamp((_tmpLocal.x / distToCursor) * 0.034 * gazeWeight, -0.034, 0.034);
            targetGazeY = THREE.MathUtils.clamp((_tmpLocal.y / distToCursor) * 0.026 * gazeWeight, -0.026, 0.026);
          }
        }
        const gazeLerp = 1 - Math.exp(-10 * dt);
        h.eyeGazeX = THREE.MathUtils.lerp(h.eyeGazeX, targetGazeX, gazeLerp);
        h.eyeGazeY = THREE.MathUtils.lerp(h.eyeGazeY, targetGazeY, gazeLerp);
        uniforms.uEyeGaze.value.set(h.eyeGazeX, h.eyeGazeY);

        // Asymmetric organic blinking on Eyes_Neutral (fast 35% close, smooth 65% ease-out reopen)
        if (rig.neutral && rig.blinkIndex >= 0 && rig.neutral.morphTargetInfluences) {
          if (activeExpr !== 'neutral') {
            // Cleanly reset interrupted blink so returning to neutral never flashes half-closed
            h.blinkStart = -1;
            rig.neutral.morphTargetInfluences[rig.blinkIndex] = 0;
          } else {
            const blinkDur = 0.17;
            if (h.blinkStart < 0 && nowSec >= h.nextBlinkAt) {
              h.blinkStart = nowSec;
            }
            if (h.blinkStart >= 0) {
              const elapsed = nowSec - h.blinkStart;
              if (elapsed >= blinkDur) {
                rig.neutral.morphTargetInfluences[rig.blinkIndex] = 0;
                h.blinkStart = -1;
                const quickDouble = Math.sin(h.id * 12.9898 + nowSec * 4.1) > 0.82;
                h.nextBlinkAt = nowSec + (quickDouble ? 0.22 : 2.4 + Math.random() * 3.4);
              } else {
                const u = elapsed / blinkDur;
                const blinkVal =
                  u < 0.35
                    ? 1 - Math.pow(1 - u / 0.35, 2)
                    : Math.pow(1 - (u - 0.35) / 0.65, 1.85);
                rig.neutral.morphTargetInfluences[rig.blinkIndex] = blinkVal;
              }
            } else {
              rig.neutral.morphTargetInfluences[rig.blinkIndex] = 0;
            }
          }
        }
      }
    }
  });

  return (
    <>
      <color ref={bgRef} attach="background" args={[darkMode ? '#090a10' : backgroundColor]} />
      <ResponsiveCameraRig container={container} />

      {/* Subtle radial glow backdrop behind the cluster in Dark Mode */}
      <mesh position={[0, -0.1, -1.75]} renderOrder={-1}>
        <planeGeometry args={[container.width * 2.2, container.height * 2.0]} />
        <shaderMaterial
          ref={auraMatRef}
          vertexShader={DARK_AURA_VERT}
          fragmentShader={DARK_AURA_FRAG}
          uniforms={auraInitialUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Invisible portrait hover, click-drag & tap interaction plane */}
      <mesh
        position={[0, 0, container.depth * 0.28]}
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        <planeGeometry args={[container.width, container.height]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Zero-G Rapier physics world (fixed 1/60 step) */}
      <Physics gravity={[0, config.gravity, 0]} timeStep={1 / 60}>
        <ContainerWalls container={container} />
        {plushies.map((instance) => (
          <PlushieBody
            key={instance.id}
            instance={instance}
            definition={getPlushieById(registry, instance.definitionId)}
            config={config}
            registerHandle={registerHandle}
            unregisterHandle={unregisterHandle}
          />
        ))}
      </Physics>
    </>
  );
}
