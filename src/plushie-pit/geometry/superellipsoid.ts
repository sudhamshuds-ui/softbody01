import * as THREE from 'three';
import type { SuperellipsoidShape } from '../types';

const geometryCache = new Map<string, THREE.BufferGeometry>();
const eyeGeometryCache = new Map<string, THREE.BufferGeometry>();

/**
 * Generates a uniform cube-sphere superellipsoid BufferGeometry (12–14 segments)
 * with zero polar pinching and exact analytical gradient normals (no cube-edge seams).
 */
export function getSuperellipsoidGeometry(
  shape: SuperellipsoidShape,
  radius: number,
): THREE.BufferGeometry {
  const seg = Math.max(12, Math.min(14, Math.round(shape.segments)));
  const p = Math.max(2.0, shape.exponent);
  const [ax, ay, az] = shape.aspect;
  const rx = radius * ax;
  const ry = radius * ay;
  const rz = radius * az;

  const key = `${seg}:${p.toFixed(3)}:${rx.toFixed(4)}:${ry.toFixed(4)}:${rz.toFixed(4)}`;
  const cached = geometryCache.get(key);
  if (cached) return cached;

  const geo = new THREE.BoxGeometry(2, 2, 2, seg, seg, seg);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const x2 = x * x;
    const y2 = y * y;
    const z2 = z * z;

    // Analytical cubed-sphere projection (uniform area distribution, no corner bunching)
    const sx = x * Math.sqrt(Math.max(0, 1 - y2 * 0.5 - z2 * 0.5 + (y2 * z2) / 3));
    const sy = y * Math.sqrt(Math.max(0, 1 - z2 * 0.5 - x2 * 0.5 + (z2 * x2) / 3));
    const sz = z * Math.sqrt(Math.max(0, 1 - x2 * 0.5 - y2 * 0.5 + (x2 * y2) / 3));

    // Lp superellipsoid radial projection: v / ||v||_p
    const lp = Math.pow(
      Math.pow(Math.abs(sx), p) + Math.pow(Math.abs(sy), p) + Math.pow(Math.abs(sz), p),
      1 / p,
    );
    const invLp = lp > 1e-6 ? 1 / lp : 1;

    const px = sx * invLp * rx;
    const py = sy * invLp * ry;
    const pz = sz * invLp * rz;

    pos.setXYZ(i, px, py, pz);

    // Exact analytical gradient of |x/rx|^p + |y/ry|^p + |z/rz|^p = 1
    // Guarantees 100% seamless smooth normals across all 6 cube-sphere faces
    const nx = Math.sign(px) * Math.pow(Math.abs(px / rx), p - 1) / rx;
    const ny = Math.sign(py) * Math.pow(Math.abs(py / ry), p - 1) / ry;
    const nz = Math.sign(pz) * Math.pow(Math.abs(pz / rz), p - 1) / rz;
    const nLen = Math.hypot(nx, ny, nz) || 1;

    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen);
  }

  pos.needsUpdate = true;
  norm.needsUpdate = true;
  geo.computeBoundingSphere();
  geo.computeBoundingBox();

  geometryCache.set(key, geo);
  return geo;
}

/**
 * Creates a lightweight merged pair of vertical pill eyes placed right on the
 * front (+Z) face of a superellipsoid plushie.
 */
export function getPillEyesGeometry(
  shape: SuperellipsoidShape,
  radius: number,
): THREE.BufferGeometry {
  const [ax, ay, az] = shape.aspect;
  const rx = radius * ax;
  const ry = radius * ay;
  const rz = radius * az;
  const key = `eyes:${rx.toFixed(4)}:${ry.toFixed(4)}:${rz.toFixed(4)}`;
  const cached = eyeGeometryCache.get(key);
  if (cached) return cached;

  const eyeRadius = radius * 0.068;
  const eyeLength = radius * 0.135;
  const eyeSpacing = rx * 0.24;
  const eyeY = ry * 0.04;
  // Slightly proud of the +Z surface so they sit cleanly on the jelly pillow
  const eyeZ = rz * 0.965;

  const single = new THREE.CapsuleGeometry(eyeRadius, eyeLength, 4, 8);
  const srcPos = single.attributes.position as THREE.BufferAttribute;
  const srcNorm = single.attributes.normal as THREE.BufferAttribute;
  const srcIndex = single.index;

  const vertCount = srcPos.count;
  const mergedPos = new Float32Array(vertCount * 2 * 3);
  const mergedNorm = new Float32Array(vertCount * 2 * 3);

  const offsets = [-eyeSpacing, eyeSpacing];
  for (let side = 0; side < 2; side++) {
    const ox = offsets[side];
    const base = side * vertCount * 3;
    for (let i = 0; i < vertCount; i++) {
      mergedPos[base + i * 3 + 0] = srcPos.getX(i) + ox;
      mergedPos[base + i * 3 + 1] = srcPos.getY(i) + eyeY;
      mergedPos[base + i * 3 + 2] = srcPos.getZ(i) * 0.65 + eyeZ;

      mergedNorm[base + i * 3 + 0] = srcNorm.getX(i);
      mergedNorm[base + i * 3 + 1] = srcNorm.getY(i);
      mergedNorm[base + i * 3 + 2] = srcNorm.getZ(i);
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(mergedNorm, 3));

  if (srcIndex) {
    const idxCount = srcIndex.count;
    const mergedIndices = new Uint16Array(idxCount * 2);
    for (let i = 0; i < idxCount; i++) {
      const v = srcIndex.getX(i);
      mergedIndices[i] = v;
      mergedIndices[idxCount + i] = v + vertCount;
    }
    merged.setIndex(new THREE.BufferAttribute(mergedIndices, 1));
  }

  single.dispose();
  merged.computeBoundingSphere();
  eyeGeometryCache.set(key, merged);
  return merged;
}
