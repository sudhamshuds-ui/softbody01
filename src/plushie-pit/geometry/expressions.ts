import * as THREE from 'three';

export type ExtraGrokExpression =
  | 'happy'
  | 'heart'
  | 'sparkle'
  | 'spiral'
  | 'fierce'
  | 'wink';

/**
 * Unwrapped flat base geometries centered around (0, 0, 0) in local face space.
 */
const baseFlatCache = new Map<ExtraGrokExpression, THREE.BufferGeometry>();

/**
 * Per-(GLB URL + expression) geometries raycast-conformed directly onto the
 * actual GLB Body mesh's front surface so eyes never clip into flat squircles,
 * indented clovers, clouds, or curved orbs.
 */
const conformedCache = new Map<string, THREE.BufferGeometry>();

const EXTRUDE_SETTINGS: THREE.ExtrudeGeometryOptions = {
  depth: 0.044,
  bevelEnabled: true,
  bevelThickness: 0.013,
  bevelSize: 0.01,
  bevelSegments: 3,
  curveSegments: 24,
};

function mergeFlatGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g;
    if (ni !== g) g.dispose();
    return ni;
  });

  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of nonIndexed) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      positions[offset++] = pos.getX(i);
      positions[offset++] = pos.getY(i);
      positions[offset++] = pos.getZ(i);
    }
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.computeVertexNormals();
  return merged;
}

function extrudeAt(
  shape: THREE.Shape,
  tx: number,
  ty: number,
  rotZ = 0,
  scaleX = 1,
  scaleY = 1,
): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, EXTRUDE_SETTINGS);
  geo.center();
  if (scaleX !== 1 || scaleY !== 1) geo.scale(scaleX, scaleY, 1);
  if (rotZ !== 0) geo.rotateZ(rotZ);
  geo.translate(tx, ty, 0);
  return geo;
}

/**
 * Builds a thick stroked ribbon shape from a 2D polyline with rounded endcaps.
 */
function makeRibbonShape(points: THREE.Vector2[], halfWidth: number): THREE.Shape {
  const n = points.length;
  const leftSide: THREE.Vector2[] = [];
  const rightSide: THREE.Vector2[] = [];

  for (let i = 0; i < n; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;

    leftSide.push(new THREE.Vector2(points[i].x + nx * halfWidth, points[i].y + ny * halfWidth));
    rightSide.push(new THREE.Vector2(points[i].x - nx * halfWidth, points[i].y - ny * halfWidth));
  }

  const shape = new THREE.Shape();
  shape.moveTo(leftSide[0].x, leftSide[0].y);
  for (let i = 1; i < n; i++) {
    shape.lineTo(leftSide[i].x, leftSide[i].y);
  }
  const last = points[n - 1];
  const endAngle = Math.atan2(leftSide[n - 1].y - last.y, leftSide[n - 1].x - last.x);
  for (let k = 1; k <= 6; k++) {
    const a = endAngle - (Math.PI * k) / 6;
    shape.lineTo(last.x + Math.cos(a) * halfWidth, last.y + Math.sin(a) * halfWidth);
  }
  for (let i = n - 2; i >= 0; i--) {
    shape.lineTo(rightSide[i].x, rightSide[i].y);
  }
  const first = points[0];
  const startAngle = Math.atan2(rightSide[0].y - first.y, rightSide[0].x - first.x);
  for (let k = 1; k <= 6; k++) {
    const a = startAngle - (Math.PI * k) / 6;
    shape.lineTo(first.x + Math.cos(a) * halfWidth, first.y + Math.sin(a) * halfWidth);
  }
  shape.closePath();
  return shape;
}

/** 1. HAPPY: Big joyful curved rainbow arcs (^ ^) */
function createHappyFlat(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 18;
  const rx = 0.145;
  const ry = 0.125;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = Math.PI * 0.12 + t * Math.PI * 0.76;
    pts.push(new THREE.Vector2(Math.cos(angle) * rx, Math.sin(angle) * ry));
  }
  const arc = makeRibbonShape(pts, 0.038);
  return mergeFlatGeometries([
    extrudeAt(arc, -0.22, 0.015),
    extrudeAt(arc, 0.22, 0.015),
  ]);
}

/** 2. HEART: Big plump cartoon hearts (♥ ♥) */
function createHeartFlat(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.145);
  s.bezierCurveTo(-0.04, -0.09, -0.165, -0.02, -0.165, 0.075);
  s.bezierCurveTo(-0.165, 0.155, -0.095, 0.185, -0.04, 0.145);
  s.bezierCurveTo(-0.015, 0.125, 0, 0.095, 0, 0.085);
  s.bezierCurveTo(0, 0.095, 0.015, 0.125, 0.04, 0.145);
  s.bezierCurveTo(0.095, 0.185, 0.165, 0.155, 0.165, 0.075);
  s.bezierCurveTo(0.165, -0.02, 0.04, -0.09, 0, -0.145);
  s.closePath();

  return mergeFlatGeometries([
    extrudeAt(s, -0.22, 0.005, 0.07),
    extrudeAt(s, 0.22, 0.005, -0.07),
  ]);
}

/** 3. SPARKLE: Big bold 4-point star sparkles (✦ ✦) */
function createSparkleFlat(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const r = 0.185;
  const c = 0.048;
  s.moveTo(0, r);
  s.quadraticCurveTo(c, c, r, 0);
  s.quadraticCurveTo(c, -c, 0, -r);
  s.quadraticCurveTo(-c, -c, -r, 0);
  s.quadraticCurveTo(-c, c, 0, r);
  s.closePath();

  return mergeFlatGeometries([
    extrudeAt(s, -0.22, 0.005, 0.08),
    extrudeAt(s, 0.22, 0.005, -0.08),
  ]);
}

/** 4. SPIRAL: Big hypnotic swirling dizzy spirals (@ @) */
function createSpiralFlat(): THREE.BufferGeometry {
  const buildSpiral = (dir: 1 | -1) => {
    const pts: THREE.Vector2[] = [];
    const turns = 1.95;
    const steps = 42;
    const maxR = 0.155;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = dir * t * turns * Math.PI * 2;
      const rad = 0.016 + t * (maxR - 0.016);
      pts.push(new THREE.Vector2(Math.cos(angle) * rad, Math.sin(angle) * rad));
    }
    return makeRibbonShape(pts, 0.021);
  };

  return mergeFlatGeometries([
    extrudeAt(buildSpiral(1), -0.225, 0.005),
    extrudeAt(buildSpiral(-1), 0.225, 0.005),
  ]);
}

/** 5. FIERCE: Big slanted mischievous/determined crescents */
function createFierceFlat(): THREE.BufferGeometry {
  const makeEye = (mirror: 1 | -1) => {
    const s = new THREE.Shape();
    s.moveTo(-0.155 * mirror, 0.105);
    s.quadraticCurveTo(0.02 * mirror, 0.045, 0.145 * mirror, -0.075);
    s.bezierCurveTo(0.095 * mirror, -0.155, -0.115 * mirror, -0.105, -0.155 * mirror, 0.105);
    s.closePath();
    return s;
  };

  return mergeFlatGeometries([
    extrudeAt(makeEye(1), -0.22, 0.005),
    extrudeAt(makeEye(-1), 0.22, 0.005),
  ]);
}

/** 6. WINK: Big plump oval left eye + bold cheeky `<` right wink */
function createWinkFlat(): THREE.BufferGeometry {
  const oval = new THREE.Shape();
  oval.absellipse(0, 0, 0.115, 0.155, 0, Math.PI * 2, false, 0);

  const chevPts = [
    new THREE.Vector2(0.115, 0.115),
    new THREE.Vector2(-0.085, 0.0),
    new THREE.Vector2(0.115, -0.115),
  ];
  const chevron = makeRibbonShape(chevPts, 0.038);

  return mergeFlatGeometries([
    extrudeAt(oval, -0.22, 0.008),
    extrudeAt(chevron, 0.22, 0.008),
  ]);
}

function getBaseFlatGeometry(expr: ExtraGrokExpression): THREE.BufferGeometry {
  const cached = baseFlatCache.get(expr);
  if (cached) return cached;

  let geo: THREE.BufferGeometry;
  switch (expr) {
    case 'happy':
      geo = createHappyFlat();
      break;
    case 'heart':
      geo = createHeartFlat();
      break;
    case 'sparkle':
      geo = createSparkleFlat();
      break;
    case 'spiral':
      geo = createSpiralFlat();
      break;
    case 'fierce':
      geo = createFierceFlat();
      break;
    case 'wink':
      geo = createWinkFlat();
      break;
  }

  baseFlatCache.set(expr, geo);
  return geo;
}

const _raycaster = new THREE.Raycaster();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3(0, 0, -1);

/**
 * Conforms a bold 3D expression geometry directly onto the exact front (+Z)
 * surface of a specific GLB Body mesh via raycasting, cached per (cacheKey, expr).
 * Guarantees zero body-mesh clipping on flat squircles, curved orbs, clouds,
 * clovers, teardrops, and narrow triangles.
 */
export function getConformedExpressionGeometry(
  cacheKey: string,
  expr: ExtraGrokExpression,
  bodyMesh: THREE.Mesh | null,
  faceCenterY: number,
  fallbackFrontZ: number,
  widthScale = 1.0,
): THREE.BufferGeometry {
  const fullKey = `${cacheKey}::${expr}`;
  const cached = conformedCache.get(fullKey);
  if (cached) return cached;

  const base = getBaseFlatGeometry(expr);
  const srcPos = base.attributes.position as THREE.BufferAttribute;
  const outPos = new Float32Array(srcPos.count * 3);

  // Prepare an isolated double-sided temp mesh in local geometry space for exact raycasting
  let rayMesh: THREE.Mesh | null = null;
  let rayStartZ = fallbackFrontZ + 1.5;
  if (bodyMesh && bodyMesh.geometry) {
    bodyMesh.geometry.computeBoundingBox();
    if (bodyMesh.geometry.boundingBox) {
      rayStartZ = bodyMesh.geometry.boundingBox.max.z + 1.5;
    }
    const rayMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    rayMesh = new THREE.Mesh(bodyMesh.geometry, rayMat);
    rayMesh.updateMatrixWorld(true);
  }

  // Memoize surface Z lookups per quantized (x, y) since front & back extruded verts share (x, y)
  const zSampleCache = new Map<string, number>();
  // Proud offset so back sits slightly embedded (-0.015) and front sits cleanly proud (+0.055)
  const proudOffset = 0.02;

  for (let i = 0; i < srcPos.count; i++) {
    const x = srcPos.getX(i) * widthScale;
    const y = srcPos.getY(i) * widthScale + faceCenterY;
    const zLocal = srcPos.getZ(i);

    let surfaceZ = fallbackFrontZ;
    if (rayMesh) {
      const qKey = `${Math.round(x * 2000)},${Math.round(y * 2000)}`;
      const cachedZ = zSampleCache.get(qKey);
      if (cachedZ !== undefined) {
        surfaceZ = cachedZ;
      } else {
        _rayOrigin.set(x, y, rayStartZ);
        _raycaster.set(_rayOrigin, _rayDir);
        const hits = _raycaster.intersectObject(rayMesh, false);
        if (hits.length > 0) {
          surfaceZ = hits[0].point.z;
        }
        zSampleCache.set(qKey, surfaceZ);
      }
    }

    outPos[i * 3 + 0] = x;
    outPos[i * 3 + 1] = y;
    outPos[i * 3 + 2] = surfaceZ + zLocal + proudOffset;
  }

  if (rayMesh) {
    (rayMesh.material as THREE.Material).dispose();
  }

  const conformed = new THREE.BufferGeometry();
  conformed.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  conformed.computeVertexNormals();
  conformed.computeBoundingBox();
  conformed.computeBoundingSphere();

  conformedCache.set(fullKey, conformed);
  return conformed;
}
