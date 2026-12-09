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
  boopSignal: number;
  onSpawnAt: (x: number, y: number, z?: number) => void;
}

// Reusable scratch vectors (zero allocations in useFrame)
const _tmpDir = new THREE.Vector3();
const _tmpLocal = new THREE.Vector3();
const _tmpVel = new THREE.Vector3();
const _tmpAccel = new THREE.Vector3();
const _tmpForce = new THREE.Vector3();
const _tmpTorque = new THREE.Vector3();
const _tmpCursorDelta = new THREE.Vector3();
const _neighborScratch = Array.from({ length: MAX_SQUISH_NEIGHBORS }, () => ({
  distSq: Infinity,
  index: -1,
}));

/**
 * Keeps the portrait container (4.4 × 5.4) comfortably framed across desktop
 * and narrow mobile screens with room for the floating dock below.
 */
function ResponsiveCameraRig({ container }: { container: ContainerDimensions }) {
  const { camera, size } = useThree();

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const aspect = Math.max(0.45, size.width / Math.max(1, size.height));
    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const halfTanV = Math.tan(vFovRad * 0.5);
    const halfTanH = halfTanV * aspect;

    // Leave comfortable gallery margins (extra bottom breathing room for the dock)
    const targetH = container.height * 1.52;
    const targetW = container.width * 1.42;

    const distV = (targetH * 0.5) / halfTanV;
    const distH = (targetW * 0.5) / halfTanH;
    const zDist = Math.max(distV, distH, 10.4);

    // Shift camera target slightly downward so the portrait pile floats cleanly above the dock
    camera.position.set(0, -0.28, zDist);
    camera.lookAt(0, -0.34, 0);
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
  boopSignal,
  onSpawnAt,
}: PlushieSceneProps) {
  const handlesRef = useRef<Map<number, PlushieRuntimeHandle>>(new Map());
  const configRef = useRef(config);
  const isFullRef = useRef(plushies.length >= maxCount);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    isFullRef.current = plushies.length >= maxCount;
  }, [plushies.length, maxCount]);

  const lastSpawnTimeRef = useRef(0);
  const lastSpawnPosRef = useRef(new THREE.Vector2(999, 999));

  const cursorRef = useRef<CursorTracker>({
    active: false,
    position: new THREE.Vector3(0, 0, 0.35),
    target: new THREE.Vector3(0, 0, 0.35),
    velocity: new THREE.Vector3(),
    activity: 0,
    pokePulse: 0,
  });

  const registerHandle = useCallback((id: number, handle: PlushieRuntimeHandle) => {
    handlesRef.current.set(id, handle);
  }, []);

  const unregisterHandle = useCallback((id: number) => {
    handlesRef.current.delete(id);
  }, []);

  // Boop button: playful mass-normalized upward/outward wave impulse + gentle spin
  const lastBoopRef = useRef(boopSignal);
  useEffect(() => {
    if (boopSignal === lastBoopRef.current) return;
    lastBoopRef.current = boopSignal;

    handlesRef.current.forEach((h) => {
      try {
        const pos = h.body.translation();
        const mass = Math.max(0.15, h.body.mass());
        const radialLen = Math.hypot(pos.x, pos.y) || 1;
        const ix = ((pos.x / radialLen) * 0.85 + (Math.random() - 0.5) * 0.9) * mass;
        const iy = (2.1 + Math.random() * 1.1) * mass;
        const iz = (Math.random() - 0.5) * 0.45 * mass;
        h.body.applyImpulse({ x: ix, y: iy, z: iz }, true);
        h.body.applyTorqueImpulse(
          {
            x: (Math.random() - 0.5) * 0.16 * mass,
            y: (Math.random() - 0.5) * 0.16 * mass,
            z: (Math.random() - 0.5) * 0.16 * mass,
          },
          true,
        );
        h.squashVelocity += 3.2;
      } catch {
        // Ignore if body was just unmounted
      }
    });
  }, [boopSignal]);

  // Clamp spawn coordinates safely inside the invisible portrait cavity
  const clampToContainer = useCallback(
    (x: number, y: number): [number, number] => {
      const padX = Math.max(0.55, container.width * 0.12);
      const padY = Math.max(0.55, container.height * 0.1);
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
      c.active = true;
      c.target.set(e.point.x, e.point.y, container.depth * 0.24);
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
      c.active = true;
      c.target.set(e.point.x, e.point.y, container.depth * 0.24);

      if (isFullRef.current) return;

      const now = performance.now();
      const dtMs = now - lastSpawnTimeRef.current;
      const distMoved = Math.hypot(
        e.point.x - lastSpawnPosRef.current.x,
        e.point.y - lastSpawnPosRef.current.y,
      );

      // Smooth hover-to-spawn rhythm: spawn as cursor glides across the frame
      if ((dtMs >= 95 && distMoved >= 0.24) || dtMs >= 260) {
        const [sx, sy] = clampToContainer(
          e.point.x + (Math.random() - 0.5) * 0.18,
          e.point.y + (Math.random() - 0.5) * 0.18,
        );
        lastSpawnTimeRef.current = now;
        lastSpawnPosRef.current.set(e.point.x, e.point.y);
        onSpawnAt(sx, sy);
      }
    },
    [clampToContainer, container.depth, onSpawnAt],
  );

  const handlePointerLeave = useCallback(() => {
    cursorRef.current.active = false;
  }, []);

  const handlePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const c = cursorRef.current;
      c.active = true;
      c.target.set(e.point.x, e.point.y, container.depth * 0.24);
      c.pokePulse = 1.0;

      // Also spawn on tap/click (great for touch devices) if not yet full
      if (!isFullRef.current) {
        const [sx, sy] = clampToContainer(e.point.x, e.point.y);
        lastSpawnTimeRef.current = performance.now();
        lastSpawnPosRef.current.set(sx, sy);
        onSpawnAt(sx, sy);
      }
    },
    [clampToContainer, container.depth, onSpawnAt],
  );

  // Main 60fps physics, squash & stretch, and vertex squish shader loop
  useFrame((_state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const nowSec = performance.now() * 0.001;
    const cfg = configRef.current;
    const cursor = cursorRef.current;

    // 1. Smoothly update cursor tracker & pointer velocity
    const prevX = cursor.position.x;
    const prevY = cursor.position.y;
    const prevZ = cursor.position.z;
    const lerpAlpha = 1 - Math.exp(-22 * dt);
    cursor.position.lerp(cursor.target, lerpAlpha);
    const invDt = dt > 1e-4 ? 1 / dt : 60;
    cursor.velocity.set(
      THREE.MathUtils.clamp((cursor.position.x - prevX) * invDt, -14, 14),
      THREE.MathUtils.clamp((cursor.position.y - prevY) * invDt, -14, 14),
      THREE.MathUtils.clamp((cursor.position.z - prevZ) * invDt, -6, 6),
    );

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

    const cursorPushRadius = 1.55;
    const cursorPushRadiusSq = cursorPushRadius * cursorPushRadius;
    const cozyCenterY = -0.18;

    // 3. Per-plushie forces, pop-in, squash & stretch, and squish shader uniforms
    for (let i = 0; i < count; i++) {
      const h = handles[i];
      const uniforms = h.material.userData.squishUniforms;

      // 3a. Cozy inward packing pull (gently nests plushies into the portrait frame)
      const dxC = -h.worldPos.x;
      const dyC = cozyCenterY - h.worldPos.y;
      const dzC = -h.worldPos.z;
      _tmpForce.set(
        dxC * cfg.cozyPull * 0.48,
        dyC * cfg.cozyPull * 0.34,
        dzC * cfg.cozyPull * 1.15,
      );

      // 3b. Cursor push, stir & poke forces
      let cursorProximity = 0;
      if (cursor.activity > 0.01) {
        _tmpCursorDelta.subVectors(h.worldPos, cursor.position);
        // Weight Z slightly less so hovering near the front plane reaches the back layer too
        const distSq =
          _tmpCursorDelta.x * _tmpCursorDelta.x +
          _tmpCursorDelta.y * _tmpCursorDelta.y +
          _tmpCursorDelta.z * _tmpCursorDelta.z * 0.55;

        if (distSq < cursorPushRadiusSq) {
          const dist = Math.sqrt(distSq);
          const falloff = Math.pow(1 - dist / cursorPushRadius, 1.6);
          cursorProximity = falloff * cursor.activity;

          const pushGain = cfg.cursorPush * falloff * cursor.activity * (1 + cursor.pokePulse * 1.35);
          if (dist > 1e-4) {
            _tmpForce.x += (_tmpCursorDelta.x / dist) * pushGain;
            _tmpForce.y += (_tmpCursorDelta.y / dist) * pushGain;
            _tmpForce.z += (_tmpCursorDelta.z / dist) * pushGain * 0.35;
          }

          // Tangential stir impulse following cursor swipe velocity
          const stirGain = cfg.cursorPush * 0.11 * falloff * cursor.activity;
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
              x: _tmpTorque.x * dt,
              y: _tmpTorque.y * dt,
              z: _tmpTorque.z * dt,
            },
            true,
          );
        }
      }

      // Apply mass-normalized continuous force scaled by dt
      const mass = Math.max(0.15, h.body.mass());
      h.body.applyImpulse(
        {
          x: _tmpForce.x * mass * dt,
          y: _tmpForce.y * mass * dt,
          z: _tmpForce.z * mass * dt,
        },
        true,
      );

      // Soft containment safeguard so no plushie ever tunnels outside the 4.4 × 5.4 × 1.55 cavity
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
        const curV = h.body.linvel();
        h.body.setLinvel(
          {
            x: curV.x * 0.5,
            y: curV.y * 0.5,
            z: curV.z * 0.5,
          },
          true,
        );
      }

      // 3c. Elastic pop-in curve (0 -> ~1.16 -> 1.0)
      const age = Math.max(0, nowSec - h.spawnedAt);
      const popScale =
        age >= 0.95
          ? 1.0
          : THREE.MathUtils.clamp(
              1 - Math.exp(-7.2 * age) * Math.cos(13.8 * age),
              0.01,
              1.22,
            );

      // 3d. Volume-preserving squash & stretch driven by acceleration + cursor pressure
      const lv = h.body.linvel();
      _tmpVel.set(lv.x, lv.y, lv.z);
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

      // Damped harmonic spring for juicy jiggle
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
      // Squash along Y under impact/cursor, bulge in X & Z (or stretch along motion)
      const sy = popScale * invSqrtStretch;
      const sx = popScale * Math.sqrt(stretchFactor);
      const sz = popScale * Math.sqrt(stretchFactor);
      h.visualGroup.scale.set(sx, sy, sz);

      // 3e. Update cursor indentation & jelly opacity uniforms in plushie local space
      _tmpLocal.subVectors(cursor.position, h.worldPos).applyQuaternion(h.invQuat);
      uniforms.uLocalCursorPos.value.copy(_tmpLocal);
      uniforms.uCursorActive.value = cursor.activity * (1 + cursor.pokePulse * 0.45);
      uniforms.uCursorRadius.value = h.visualRadius * 2.15;
      uniforms.uCursorIndent.value = cfg.cursorIndent;
      uniforms.uNeighborSquish.value = cfg.neighborSquish;
      const baseOp = h.material.userData.baseOpacity ?? 0.9;
      h.material.opacity = THREE.MathUtils.clamp(
        baseOp * (cfg.jellyOpacity / 0.9),
        0.66,
        0.98,
      );

      // 3f. Find up to 6 closest touching neighbors for seam flattening (O(N^2), N <= 48)
      let foundCount = 0;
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
          // Insert into small top-6 closest array
          if (foundCount < MAX_SQUISH_NEIGHBORS) {
            _neighborScratch[foundCount].distSq = distSq;
            _neighborScratch[foundCount].index = j;
            foundCount++;
          } else {
            // Replace farthest slot if this neighbor is closer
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

        // Weighted mid-plane distance between touching plushie surfaces
        const ratio = h.visualRadius / (h.visualRadius + other.visualRadius);
        const planeDist = dist * ratio;
        uniforms.uLocalNeighbors.value[k].set(_tmpDir.x, _tmpDir.y, _tmpDir.z, planeDist);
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

      {/* Soft gallery lighting + 512px PCF soft shadows (no per-frame ContactShadows) */}
      <hemisphereLight args={['#ffffff', '#ebe7df', 0.88]} />
      <directionalLight
        position={[4.2, 6.8, 6.8]}
        intensity={1.45}
        color="#fffdf9"
        castShadow
        shadow-mapSize={[512, 512]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.03}
        shadow-radius={4}
        shadow-camera-left={-3.6}
        shadow-camera-right={3.6}
        shadow-camera-top={4.0}
        shadow-camera-bottom={-4.0}
        shadow-camera-near={1}
        shadow-camera-far={19}
      />
      <directionalLight position={[-4.8, 2.4, -3.5]} intensity={0.42} color="#fff6ec" />

      {/* Soft shadow-receiving gallery planes (back & floor) */}
      <mesh
        position={[0, 0, -container.depth * 0.5 - 0.04]}
        receiveShadow
      >
        <planeGeometry args={[12, 12]} />
        <shadowMaterial transparent opacity={0.1} color="#3a332d" />
      </mesh>
      <mesh
        position={[0, -container.height * 0.5 - 0.04, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[12, 8]} />
        <shadowMaterial transparent opacity={0.09} color="#3a332d" />
      </mesh>

      {/* Invisible portrait hover & pointer interaction plane (4.4 × 5.4) */}
      <mesh
        position={[0, 0, container.depth * 0.35]}
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
      >
        <planeGeometry args={[container.width, container.height]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Rapier physics world (fixed 1/60 step prevents tunneling on variable frame rates) */}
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
