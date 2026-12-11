import { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { BallCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { getSuperellipsoidGeometry } from '../geometry/superellipsoid';
import {
  createSquishMaterial,
  createSquishUniforms,
  patchMaterialWithSquish,
  type SquishPhysicalMaterial,
  type SquishUniforms,
} from '../materials/squishMaterial';
import type {
  GlbModelSource,
  GrokExpression,
  PhysicsSquishConfig,
  PlushieDefinition,
  PlushieInstance,
  PlushieMaterialPreset,
} from '../types';

export interface ExpressionRig {
  neutral?: THREE.Mesh;
  squish?: THREE.Mesh;
  surprised?: THREE.Mesh;
  dizzy?: THREE.Mesh;
  sleepy?: THREE.Mesh;
  blinkIndex: number;
}

export interface PlushieRuntimeHandle {
  id: number;
  body: RapierRigidBody;
  visualGroup: THREE.Group;
  squishUniforms: SquishUniforms;
  /** Translucent materials whose opacity should respond to the Jelly Translucency slider. */
  translucentMaterials: THREE.Material[];
  /** Scale factor between visualGroup space and mesh vertex space (visualRadius for unit-radius GLBs, 1.0 for procedural). */
  meshScale: number;
  visualRadius: number;
  spawnedAt: number;
  /** Reactive 3D expression rig populated when GLB mounts (mutable ref container). */
  expressionRigRef: { current: ExpressionRig | null };
  currentExpr: GrokExpression;
  exprHoldUntil: number;
  nextBlinkAt: number;
  blinkStart: number;
  stillSeconds: number;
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
  preset,
  squishUniforms,
  fallbackMaterial,
  globalOpacity,
  meshScale,
  expressionRigRef,
  translucentMaterialsRef,
}: {
  source: GlbModelSource;
  preset: PlushieMaterialPreset;
  squishUniforms: SquishUniforms;
  fallbackMaterial: SquishPhysicalMaterial | null;
  globalOpacity: number;
  meshScale: number;
  expressionRigRef: { current: ExpressionRig | null };
  translucentMaterialsRef: { current: THREE.Material[] };
}) {
  const gltf = useGLTF(source.url);

  const built = useMemo(() => {
    const root = source.nodeName
      ? gltf.scene.getObjectByName(source.nodeName)?.clone(true) ?? gltf.scene.clone(true)
      : gltf.scene.clone(true);

    const preserve = source.preserveMaterials !== false;
    const clonedMaterials: THREE.Material[] = [];
    const translucentMaterials: THREE.Material[] = [];
    const rig: ExpressionRig = { blinkIndex: -1 };

    root.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      const lowerName = mesh.name.toLowerCase();

      const isEye = lowerName.includes('eyes_');
      mesh.castShadow = !isEye;
      mesh.receiveShadow = true;

      // Wire reactive 3D expression meshes by Blender name convention
      if (lowerName.includes('eyes_neutral')) {
        rig.neutral = mesh;
        const dict = mesh.morphTargetDictionary;
        if (dict && typeof dict.Blink === 'number') {
          rig.blinkIndex = dict.Blink;
        } else if (mesh.morphTargetInfluences && mesh.morphTargetInfluences.length > 0) {
          rig.blinkIndex = 0;
        }
        // Start with neutral hidden briefly if surprised pop-in activates on frame 1
        mesh.visible = true;
      } else if (lowerName.includes('eyes_squish')) {
        rig.squish = mesh;
        mesh.visible = false;
      } else if (lowerName.includes('eyes_surprised')) {
        rig.surprised = mesh;
        mesh.visible = false;
      } else if (lowerName.includes('eyes_dizzy')) {
        rig.dizzy = mesh;
        mesh.visible = false;
      } else if (lowerName.includes('eyes_sleepy')) {
        rig.sleepy = mesh;
        mesh.visible = false;
      }

      if (preserve && mesh.material) {
        const applyMaterial = (srcMat: THREE.Material): THREE.Material => {
          const isTranslucent = !isEye && Boolean(source.translucent);
          const std = srcMat as THREE.MeshStandardMaterial;
          const isMetallic = typeof std.metalness === 'number' && std.metalness > 0.7;
          const applyJellyGlow =
            !isEye && !isMetallic && (preset.fresnelStrength ?? 0) > 0.01;

          const patched = patchMaterialWithSquish(srcMat, squishUniforms, {
            applyJellyGlow,
            translucent: isTranslucent,
            baseOpacity: preset.opacity ?? 0.9,
            globalOpacity,
          });
          clonedMaterials.push(patched);
          if (isTranslucent) {
            translucentMaterials.push(patched);
          }
          return patched;
        };

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(applyMaterial);
        } else {
          mesh.material = applyMaterial(mesh.material);
        }
      } else if (fallbackMaterial) {
        mesh.material = fallbackMaterial;
      }
    });

    return { root, clonedMaterials, translucentMaterials, rig };
    // Recreate only when gltf scene or definition identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gltf.scene, source, preset, squishUniforms, fallbackMaterial]);

  // Publish rig & translucent material list into runtime handle refs, and dispose cloned materials on unmount
  useEffect(() => {
    expressionRigRef.current = built.rig;
    translucentMaterialsRef.current = built.translucentMaterials;
    return () => {
      expressionRigRef.current = null;
      translucentMaterialsRef.current = [];
      for (const m of built.clonedMaterials) {
        m.dispose();
      }
    };
  }, [built, expressionRigRef, translucentMaterialsRef]);

  return (
    <primitive
      object={built.root}
      scale={meshScale}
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
  const expressionRigRef = useRef<ExpressionRig | null>(null);
  const translucentMaterialsRef = useRef<THREE.Material[]>([]);

  const visualRadius = definition.baseRadius * instance.scaleJitter;
  const colliderRadius = visualRadius * definition.colliderRatio;

  const isPreservedGlb =
    definition.source.type === 'glb' && definition.source.preserveMaterials !== false;

  const meshScale =
    definition.source.type === 'glb'
      ? visualRadius * (definition.source.scale ?? 1)
      : 1.0;

  const geometry = useMemo(() => {
    if (definition.source.type === 'superellipsoid') {
      return getSuperellipsoidGeometry(definition.source, visualRadius);
    }
    return null;
  }, [definition.source, visualRadius]);

  const proceduralMaterial = useMemo(() => {
    if (isPreservedGlb) return null;
    return createSquishMaterial(definition.material, config.jellyOpacity);
    // Recreate only if definition changes; opacity updates live via PlushieScene
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [definition, isPreservedGlb]);

  const squishUniforms = useMemo(() => {
    if (proceduralMaterial) {
      return proceduralMaterial.userData.squishUniforms;
    }
    return createSquishUniforms(definition.material);
  }, [proceduralMaterial, definition.material]);

  useEffect(() => {
    if (!proceduralMaterial) return;
    translucentMaterialsRef.current = [proceduralMaterial];
    return () => {
      translucentMaterialsRef.current = [];
      proceduralMaterial.dispose();
    };
  }, [proceduralMaterial]);

  // Register handle with PlushieScene's physics, squish, and reactive expression loop
  useEffect(() => {
    const body = bodyRef.current;
    const visualGroup = visualGroupRef.current;
    if (!body || !visualGroup) return;

    const nowSec = performance.now() * 0.001;
    const handle: PlushieRuntimeHandle = {
      id: instance.id,
      body,
      visualGroup,
      squishUniforms,
      get translucentMaterials() {
        return translucentMaterialsRef.current;
      },
      meshScale,
      visualRadius,
      spawnedAt: instance.spawnedAt,
      expressionRigRef,
      currentExpr: 'neutral',
      exprHoldUntil: 0,
      nextBlinkAt: nowSec + 1.4 + ((instance.id * 1.37) % 3.8),
      blinkStart: -1,
      stillSeconds: 0,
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
    squishUniforms,
    meshScale,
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
        {definition.source.type === 'superellipsoid' && geometry && proceduralMaterial ? (
          <mesh
            geometry={geometry}
            material={proceduralMaterial}
            castShadow
            receiveShadow
          />
        ) : definition.source.type === 'glb' ? (
          <Suspense fallback={null}>
            <GlbPlushieMesh
              source={definition.source}
              preset={definition.material}
              squishUniforms={squishUniforms}
              fallbackMaterial={proceduralMaterial}
              globalOpacity={config.jellyOpacity}
              meshScale={meshScale}
              expressionRigRef={expressionRigRef}
              translucentMaterialsRef={translucentMaterialsRef}
            />
          </Suspense>
        ) : null}
      </group>
    </RigidBody>
  );
}
