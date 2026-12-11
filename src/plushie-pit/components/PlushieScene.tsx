import { useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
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
const _neighborScratch = Array.from({ length: MAX_SQUISH_NEIGHBORS }, () => ({
  distSq: Infinity,
  index: -1,
}));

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
  onSpawnAt,
  onTapRipple,
}: PlushieSceneProps) {
  const handlesRef = useRef<Map<number, PlushieRuntimeHandle>>(new Map());
  const configRef = useRef(config);
  const isFullRef = useRef(plushies.length >= maxCount);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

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

        const strength = (1.65 + falloff * 2.65) * falloff * mass;
        h.body.applyImpulse(
          {
            x: dirX * strength,
            y: dirY * strength,
            z: dirZ * strength * 0.55,
          },
          true,
        );
        h.body.applyTorqueImpulse(
          {
            x: -dirY * 0.14 * falloff * mass,
            y: dirX * 0.14 * falloff * mass,
            z: (Math.random() - 0.5) * 0.12 * falloff * mass,
          },
          true,
        );
        h.squashVelocity += 3.0 * falloff;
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

      // Immediate juicy spawn on first hover when pit is empty
      if (!isFullRef.current && handlesRef.current.size === 0) {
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

    // 2. Snapshot live handles once per frame
    const handles: PlushieRuntimeHandle[] = [];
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

    const cursorPushRadius = 1.65;
    const cursorPushRadiusSq = cursorPushRadius * cursorPushRadius;
    const dragClusterRadius = 2.0;
    const dragClusterRadiusSq = dragClusterRadius * dragClusterRadius;

    // 3. Per-plushie zero-G forces, turbulence, drag, squash & stretch, squish uniforms, and reactive expressions
    for (let i = 0; i < count; i++) {
      const h = handles[i];
      const uniforms = h.squishUniforms;
      const mass = Math.max(0.15, h.body.mass());
      const invMeshScale = 1 / Math.max(0.05, h.meshScale);

      // 3a. Cozy inward packing pull toward exact zero-G portrait center (0, 0, 0)
      _tmpForce.set(
        -h.worldPos.x * cfg.cozyPull * 0.42,
        -h.worldPos.y * cfg.cozyPull * 0.34,
        -h.worldPos.z * cfg.cozyPull * 1.05,
      );

      // 3b. Continuous ambient wind / zero-G turbulence (softened under reduced motion)
      const effectiveTurbulence = reduceMotion ? cfg.turbulence * 0.15 : cfg.turbulence;
      if (effectiveTurbulence > 0.001) {
        const phase = h.id * 1.6180339;
        const px = h.worldPos.x * 0.65;
        const py = h.worldPos.y * 0.65;
        const pz = h.worldPos.z * 0.85;

        const windX =
          Math.sin(nowSec * 0.85 + py + phase) * 0.62 +
          Math.cos(nowSec * 1.45 - pz + phase * 0.7) * 0.38;
        const windY =
          Math.cos(nowSec * 0.78 + px + phase * 1.13) * 0.62 +
          Math.sin(nowSec * 1.32 + pz - phase * 0.5) * 0.38;
        const windZ =
          Math.sin(nowSec * 0.92 + px - py + phase * 0.9) * 0.42;

        _tmpForce.x += windX * effectiveTurbulence * 0.95;
        _tmpForce.y += windY * effectiveTurbulence * 0.95;
        _tmpForce.z += windZ * effectiveTurbulence * 0.55;

        // Gentle continuous swirl torque so they slowly turn and catch highlights
        const swirlTx = Math.sin(nowSec * 0.62 + phase * 1.3) * 0.045 * effectiveTurbulence;
        const swirlTy = Math.cos(nowSec * 0.54 + phase * 0.85) * 0.055 * effectiveTurbulence;
        const swirlTz = Math.sin(nowSec * 0.48 - phase * 1.1) * 0.04 * effectiveTurbulence;
        h.body.applyTorqueImpulse(
          {
            x: swirlTx * mass * dt,
            y: swirlTy * mass * dt,
            z: swirlTz * mass * dt,
          },
          true,
        );
      }

      // 3b-2. Very gentle self-righting front-bias torque so bots softly drift back
      // toward showing their expressive faces to the viewer without fighting tumbles/spins
      {
        _tmpForward.set(0, 0, 1).applyQuaternion(h.worldQuat);
        _tmpCross.crossVectors(_tmpForward, _worldForward);
        const frontStrength = 0.24;
        _tmpUp.set(0, 1, 0).applyQuaternion(h.worldQuat);
        const upAlignZ = _tmpUp.x * _worldUp.y - _tmpUp.y * _worldUp.x;
        h.body.applyTorqueImpulse(
          {
            x: _tmpCross.x * frontStrength * mass * dt,
            y: _tmpCross.y * frontStrength * mass * dt,
            z: (_tmpCross.z * frontStrength + upAlignZ * 0.14) * mass * dt,
          },
          true,
        );
      }

      // 3c. Cursor interaction: Click-Drag (direct 1:1 move) vs Hover (push & stir)
      let cursorProximity = 0;
      const lv = h.body.linvel();
      _tmpVel.set(lv.x, lv.y, lv.z);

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
          const falloff = Math.pow(1 - dist / cursorPushRadius, 1.6);
          cursorProximity = falloff * cursor.activity;

          const pushGain = cfg.cursorPush * falloff * cursor.activity;
          if (dist > 1e-4) {
            _tmpForce.x += (_tmpCursorDelta.x / dist) * pushGain;
            _tmpForce.y += (_tmpCursorDelta.y / dist) * pushGain;
            _tmpForce.z += (_tmpCursorDelta.z / dist) * pushGain * 0.35;
          }

          // Tangential stir impulse following cursor swipe velocity
          const stirGain = cfg.cursorPush * 0.12 * falloff * cursor.activity;
          _tmpForce.x += cursor.velocity.x * stirGain;
          _tmpForce.y += cursor.velocity.y * stirGain;

          // Subtle rolling torque when stirred
          _tmpTorque.set(
            -cursor.velocity.y * 0.035 * falloff,
            cursor.velocity.x * 0.035 * falloff,
            (_tmpCursorDelta.x * cursor.velocity.y - _tmpCursorDelta.y * cursor.velocity.x) *
              0.018 *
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
      const targetSquash = THREE.MathUtils.clamp(
        (speedMag * 0.038 + impactMag * 0.16 + cursorProximity * 0.28) *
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

      // Exact volume preservation: sx * sy * sz === 1.0
      const stretchFactor = 1 + h.squashAmount * 0.65;
      const invSqrtStretch = 1 / Math.sqrt(Math.max(0.55, stretchFactor));
      const sy = popScale * invSqrtStretch;
      const sx = popScale * Math.sqrt(stretchFactor);
      const sz = popScale * Math.sqrt(stretchFactor);
      h.visualGroup.scale.set(sx, sy, sz);

      // 3f. Update cursor indentation & jelly opacity uniforms in mesh-local space
      _tmpLocal
        .subVectors(cursor.position, h.worldPos)
        .applyQuaternion(h.invQuat)
        .multiplyScalar(invMeshScale);
      uniforms.uLocalCursorPos.value.copy(_tmpLocal);
      uniforms.uCursorActive.value = cursor.activity * (1 + cursor.pokePulse * 0.45);
      uniforms.uCursorRadius.value = h.visualRadius * 2.15 * invMeshScale;
      uniforms.uCursorIndent.value = cfg.cursorIndent * invMeshScale;
      uniforms.uNeighborSquish.value = cfg.neighborSquish;
      uniforms.uSquishBevel.value = 0.095 * invMeshScale;

      const tMats = h.translucentMaterials;
      for (let mIdx = 0; mIdx < tMats.length; mIdx++) {
        const mat = tMats[mIdx] as THREE.MeshStandardMaterial;
        const baseOp = (mat.userData?.baseOpacity as number | undefined) ?? 0.9;
        mat.opacity = THREE.MathUtils.clamp(
          baseOp * (cfg.jellyOpacity / 0.9),
          0.66,
          0.98,
        );
      }

      // 3g. Find up to 6 closest touching neighbors for seam flattening (O(N^2), N <= 48)
      let foundCount = 0;
      let tightPressCount = 0;
      for (let k = 0; k < MAX_SQUISH_NEIGHBORS; k++) {
        _neighborScratch[k].distSq = Infinity;
        _neighborScratch[k].index = -1;
      }

      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const other = handles[j];
        const sumR = h.visualRadius + other.visualRadius;
        const threshold = sumR * 1.1;
        const dx = other.worldPos.x - h.worldPos.x;
        const dy = other.worldPos.y - h.worldPos.y;
        const dz = other.worldPos.z - h.worldPos.z;
        const distSq = dx * dx + dy * dy + dz * dz;

        if (distSq < threshold * threshold && distSq > 1e-6) {
          if (distSq < sumR * sumR * 0.84) {
            tightPressCount++;
          }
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

      // 3h. Reactive 3D Expressions + Organic Blink Shape Key
      const rig = h.expressionRigRef.current;
      if (rig) {
        const av = h.body.angvel();
        const angSpeed = Math.hypot(av.x, av.y, av.z);
        const isGrabbed = cursor.isDragging && cursor.grabbedId === h.id;
        const isPoked = cursor.activity > 0.18 && cursorProximity > 0.42;

        if (isGrabbed || isPoked || speedMag > 0.75 || impactMag > 0.45) {
          h.stillSeconds = 0;
        } else {
          h.stillSeconds += dt;
        }

        let desiredExpr: GrokExpression = h.currentExpr;
        let holdDur = 0;

        if (age < 0.55) {
          // Adorable wide-eyed pop-in reaction
          desiredExpr = 'surprised';
          holdDur = 0.25;
        } else if (isGrabbed || isPoked) {
          // Tight squeezed > < face when pressed, poked, or dragged
          desiredExpr = 'squish';
          holdDur = 0.28;
        } else if (angSpeed > 3.8 || impactMag > 2.05) {
          // Dizzy X X face when spinning fast or after a strong bounce
          desiredExpr = 'dizzy';
          holdDur = 0.85;
        } else if (speedMag > 2.65) {
          // Wide O O face when flung fast across the cavity
          desiredExpr = 'surprised';
          holdDur = 0.45;
        } else if (tightPressCount >= 3 && cfg.neighborSquish > 0.45) {
          // Cozy squished > < face when packed tightly between 3+ friends
          desiredExpr = 'squish';
          holdDur = 0.35;
        } else if (nowSec >= h.exprHoldUntil) {
          // Calm state: ~35% of long-resting bots drift into cozy sleepy - - eyes
          if (h.stillSeconds > 6.5 && h.id % 3 === 0) {
            desiredExpr = 'sleepy';
          } else {
            desiredExpr = 'neutral';
          }
        }

        // Priority override for high-intensity events even during an active hold
        const isUrgent =
          isGrabbed ||
          isPoked ||
          desiredExpr === 'dizzy' ||
          (desiredExpr === 'surprised' && (age < 0.55 || speedMag > 2.65));

        if (desiredExpr !== h.currentExpr && (isUrgent || nowSec >= h.exprHoldUntil)) {
          h.currentExpr = desiredExpr;
          if (holdDur > 0) {
            h.exprHoldUntil = Math.max(h.exprHoldUntil, nowSec + holdDur);
          }
        }

        const activeExpr = h.currentExpr;
        if (rig.neutral) rig.neutral.visible = activeExpr === 'neutral';
        if (rig.squish) rig.squish.visible = activeExpr === 'squish';
        if (rig.surprised) rig.surprised.visible = activeExpr === 'surprised';
        if (rig.dizzy) rig.dizzy.visible = activeExpr === 'dizzy';
        if (rig.sleepy) rig.sleepy.visible = activeExpr === 'sleepy';

        // Smooth organic blinking on Eyes_Neutral via the Blender Blink Shape Key
        if (
          activeExpr === 'neutral' &&
          rig.neutral &&
          rig.blinkIndex >= 0 &&
          rig.neutral.morphTargetInfluences
        ) {
          const blinkDur = 0.16;
          if (h.blinkStart < 0 && nowSec >= h.nextBlinkAt) {
            h.blinkStart = nowSec;
          }
          if (h.blinkStart >= 0) {
            const elapsed = nowSec - h.blinkStart;
            if (elapsed >= blinkDur) {
              rig.neutral.morphTargetInfluences[rig.blinkIndex] = 0;
              h.blinkStart = -1;
              // Occasional cute double-blink (18% chance), otherwise 2.4s..5.8s interval
              const quickDouble = Math.sin(h.id * 12.9898 + nowSec * 4.1) > 0.82;
              h.nextBlinkAt = nowSec + (quickDouble ? 0.22 : 2.4 + Math.random() * 3.4);
            } else {
              // Smooth sin(pi * t) blink envelope
              rig.neutral.morphTargetInfluences[rig.blinkIndex] = Math.sin(
                (elapsed / blinkDur) * Math.PI,
              );
            }
          } else {
            rig.neutral.morphTargetInfluences[rig.blinkIndex] = 0;
          }
        }
      }
    }
  });

  return (
    <>
      <color attach="background" args={[backgroundColor]} />
      <ResponsiveCameraRig container={container} />

      {/* Baked-once 128px studio softbox environment for glossy jelly highlights */}
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={2.4}
          position={[0, 6, 4]}
          rotation={[Math.PI / 3, 0, 0]}
          scale={[10, 6, 1]}
          color="#ffffff"
        />
        <Lightformer
          form="rect"
          intensity={1.5}
          position={[-6, 1, 3]}
          rotation={[0, Math.PI / 2.6, 0]}
          scale={[6, 8, 1]}
          color="#f4f7ff"
        />
        <Lightformer
          form="rect"
          intensity={1.35}
          position={[6, -1, 3]}
          rotation={[0, -Math.PI / 2.6, 0]}
          scale={[6, 8, 1]}
          color="#fff4eb"
        />
        <Lightformer
          form="circle"
          intensity={1.1}
          position={[0, -5, 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={8}
          color="#f6f5f2"
        />
      </Environment>

      {/* Soft studio lighting + 512px soft plushie-to-plushie shadows in clear open space */}
      <hemisphereLight args={['#ffffff', '#ebe7df', 0.92]} />
      <directionalLight
        position={[4.6, 7.2, 7.2]}
        intensity={1.45}
        color="#fffdf9"
        castShadow
        shadow-mapSize={[512, 512]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.03}
        shadow-radius={4}
        shadow-camera-left={-4.4}
        shadow-camera-right={4.4}
        shadow-camera-top={4.8}
        shadow-camera-bottom={-4.8}
        shadow-camera-near={1}
        shadow-camera-far={22}
      />
      <directionalLight position={[-5.2, 2.4, -3.5]} intensity={0.46} color="#fff6ec" />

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
