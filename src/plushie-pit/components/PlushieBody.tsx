import { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { BallCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { getSuperellipsoidGeometry } from '../geometry/superellipsoid';
import {
  createSquishMaterial,
  type SquishPhysicalMaterial,
} from '../materials/squishMaterial';
import type {
  GlbModelSource,
  PhysicsSquishConfig,
  PlushieDefinition,
  PlushieInstance,
} from '../types';

export interface PlushieRuntimeHandle {
  id: number;
  body: RapierRigidBody;
  visualGroup: THREE.Group;
  material: SquishPhysicalMaterial;
  visualRadius: number;
  spawnedAt: number;
  /** Reusable per-plushie scratch state (zero GC pressure in useFrame). */
  worldPos: THREE.Vector3;
  worldQuat: THREE.Quaternion;
  invQuat: THREE.Quaternion;
  prevVel: THREE.Vector3;
  squashAmount: number;
  squashVelocity: number;
  squashAxis: THREE.Vector3;
}

interface PlushieBodyProps {
  instance: PlushieInstance;
  definition: PlushieDefinition;
  config: PhysicsSquishConfig;
  registerHandle: (id: number, handle: PlushieRuntimeHandle) => void;
  unregisterHandle: (id: number) => void;
}

function GlbPlushieMesh({
  source,
  material,
}: {
  source: GlbModelSource;
  material: SquishPhysicalMaterial;
}) {
  const gltf = useGLTF(source.url);

  const clonedScene = useMemo(() => {
    const root = source.nodeName
      ? gltf.scene.getObjectByName(source.nodeName)?.clone(true) ?? gltf.scene.clone(true)
      : gltf.scene.clone(true);

    root.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.material = material;
      }
    });
    return root;
  }, [gltf.scene, source.nodeName, material]);

  return (
    <primitive
      object={clonedScene}
      scale={source.scale ?? 1}
      rotation={source.rotationOffset ?? [0, 0, 0]}
    />
  );
}

export function PlushieBody({
  instance,
  definition,
  config,
  registerHandle,
  unregisterHandle,
}: PlushieBodyProps) {
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const visualGroupRef = useRef<THREE.Group | null>(null);

  const visualRadius = definition.baseRadius * instance.scaleJitter;
  const colliderRadius = visualRadius * definition.colliderRatio;

  const geometry = useMemo(() => {
    if (definition.source.type === 'superellipsoid') {
      return getSuperellipsoidGeometry(definition.source, visualRadius);
    }
    return null;
  }, [definition.source, visualRadius]);

  const material = useMemo(
    () => createSquishMaterial(definition.material, config.jellyOpacity),
    // Recreate only if definition changes; opacity updates live via effect/frame
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [definition],
  );

  // Cleanly dispose per-instance material on unmount
  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  // Register handle with PlushieScene's physics & squish simulation loop
  useEffect(() => {
    const body = bodyRef.current;
    const visualGroup = visualGroupRef.current;
    if (!body || !visualGroup) return;

    const handle: PlushieRuntimeHandle = {
      id: instance.id,
      body,
      visualGroup,
      material,
      visualRadius,
      spawnedAt: instance.spawnedAt,
      worldPos: new THREE.Vector3(...instance.spawnPosition),
      worldQuat: new THREE.Quaternion(),
      invQuat: new THREE.Quaternion(),
      prevVel: new THREE.Vector3(...instance.spawnVelocity),
      squashAmount: 0,
      squashVelocity: 0,
      squashAxis: new THREE.Vector3(0, 1, 0),
    };

    registerHandle(instance.id, handle);
    return () => {
      unregisterHandle(instance.id);
    };
  }, [
    instance.id,
    instance.spawnPosition,
    instance.spawnVelocity,
    instance.spawnedAt,
    material,
    visualRadius,
    registerHandle,
    unregisterHandle,
  ]);

  // Keep damping synced dynamically when user adjusts the Physics Tuner
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    body.setLinearDamping(config.linearDamping);
    body.setAngularDamping(config.angularDamping);
  }, [config.linearDamping, config.angularDamping]);

  return (
    <RigidBody
      ref={bodyRef}
      type="dynamic"
      colliders={false}
      position={instance.spawnPosition}
      rotation={instance.spawnRotation}
      linearVelocity={instance.spawnVelocity}
      linearDamping={config.linearDamping}
      angularDamping={config.angularDamping}
      canSleep={false}
      ccd={false}
    >
      <BallCollider
        args={[colliderRadius]}
        restitution={0.28}
        friction={0.26}
        density={1.0}
      />
      <group ref={visualGroupRef} scale={0.01}>
        {definition.source.type === 'superellipsoid' && geometry ? (
          <mesh
            geometry={geometry}
            material={material}
            castShadow
            receiveShadow
          />
        ) : definition.source.type === 'glb' ? (
          <Suspense fallback={null}>
            <GlbPlushieMesh source={definition.source} material={material} />
          </Suspense>
        ) : null}
      </group>
    </RigidBody>
  );
}
