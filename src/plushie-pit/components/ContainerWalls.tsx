import { CuboidCollider, RigidBody } from '@react-three/rapier';
import type { ContainerDimensions } from '../types';

interface ContainerWallsProps {
  container: ContainerDimensions;
}

/**
 * Six invisible static Rapier cuboid walls enclosing the portrait 3D cavity
 * (default 4.4 × 5.4 × 1.55). Thick walls prevent tunneling even under fast
 * cursor swipes or Boop impulses.
 */
export function ContainerWalls({ container }: ContainerWallsProps) {
  const halfW = container.width * 0.5;
  const halfH = container.height * 0.5;
  const halfD = container.depth * 0.5;
  const t = 0.6; // Wall half-thickness (1.2 units thick)

  return (
    <RigidBody
      type="fixed"
      colliders={false}
      restitution={0.82}
      friction={0.04}
    >
      {/* Floor */}
      <CuboidCollider
        args={[halfW + t * 2, t, halfD + t * 2]}
        position={[0, -halfH - t, 0]}
      />
      {/* Ceiling */}
      <CuboidCollider
        args={[halfW + t * 2, t, halfD + t * 2]}
        position={[0, halfH + t, 0]}
      />
      {/* Left wall */}
      <CuboidCollider
        args={[t, halfH + t * 2, halfD + t * 2]}
        position={[-halfW - t, 0, 0]}
      />
      {/* Right wall */}
      <CuboidCollider
        args={[t, halfH + t * 2, halfD + t * 2]}
        position={[halfW + t, 0, 0]}
      />
      {/* Back wall */}
      <CuboidCollider
        args={[halfW + t * 2, halfH + t * 2, t]}
        position={[0, 0, -halfD - t]}
      />
      {/* Front invisible glass */}
      <CuboidCollider
        args={[halfW + t * 2, halfH + t * 2, t]}
        position={[0, 0, halfD + t]}
      />
    </RigidBody>
  );
}
