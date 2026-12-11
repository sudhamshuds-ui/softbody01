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
 * Per-(GLB URL + expression) geometries conformed directly onto each GLB Body
 * mesh's exact front surface using an O(triangles) heightmap (zero raycast hitch).
 */
const conformedCache = new Map<string, THREE.BufferGeometry>();

interface FaceHeightmap {
  cols: number;
  rows: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  data: Float32Array;
}

const faceHeightmapCache = new Map<string, FaceHeightmap>();

// Balanced bevel & curve density: crisp silhouettes at ~55% fewer triangles for mobile GPUs
const EXTRUDE_SETTINGS: THREE.ExtrudeGeometryOptions = {
  depth: 0.044,
  bevelEnabled: true,
  bevelThickness: 0.013,
  bevelSize: 0.01,
  bevelSegments: 2,
  curveSegments: 14,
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
  for (let k = 1; k <= 4; k++) {
    const a = endAngle - (Math.PI * k) / 4;
    shape.lineTo(last.x + Math.cos(a) * halfWidth, last.y + Math.sin(a) * halfWidth);
  }
  for (let i = n - 2; i >= 0; i--) {
    shape.lineTo(rightSide[i].x, rightSide[i].y);
  }
  const first = points[0];
  const startAngle = Math.atan2(rightSide[0].y - first.y, rightSide[0].x - first.x);
  for (let k = 1; k <= 4; k++) {
    const a = startAngle - (Math.PI * k) / 4;
    shape.lineTo(first.x + Math.cos(a) * halfWidth, first.y + Math.sin(a) * halfWidth);
  }
  shape.closePath();
  return shape;
}

/** 1. HAPPY: Big joyful curved rainbow arcs (^ ^) */
function createHappyFlat(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 14;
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
    const turns = 1.9;
    const steps = 28;
    const maxR = 0.152;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = dir * t * turns * Math.PI * 2;
      const rad = 0.018 + t * (maxR - 0.018);
      pts.push(new THREE.Vector2(Math.cos(angle) * rad, Math.sin(angle) * rad));
    }
    return makeRibbonShape(pts, 0.022);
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

/**
 * Rasterizes the front (+Z) face of a GLB Body mesh into a compact 40×32 heightmap
 * in a single O(triangles) pass (~0.3ms), eliminating expensive per-vertex Raycaster loops.
 */
function getFaceHeightmap(
  cacheKey: string,
  bodyMesh: THREE.Mesh,
  faceCenterY: number,
): FaceHeightmap {
  const key = `${cacheKey}::${faceCenterY.toFixed(3)}`;
  const cached = faceHeightmapCache.get(key);
  if (cached) return cached;

  const cols = 40;
  const rows = 32;
  const minX = -0.48;
  const maxX = 0.48;
  const minY = faceCenterY - 0.36;
  const maxY = faceCenterY + 0.36;
  const data = new Float32Array(cols * rows);
  data.fill(-1e9);

  const geo = bodyMesh.geometry;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const idx = geo.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;

  const stepX = (maxX - minX) / (cols - 1);
  const stepY = (maxY - minY) / (rows - 1);
  const invStepX = 1 / stepX;
  const invStepY = 1 / stepY;

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

    const az = pos.getZ(i0);
    const bz = pos.getZ(i1);
    const cz = pos.getZ(i2);
    // Ignore back-hemisphere triangles
    if (az <= 0 && bz <= 0 && cz <= 0) continue;

    const ax = pos.getX(i0);
    const ay = pos.getY(i0);
    const bx = pos.getX(i1);
    const by = pos.getY(i1);
    const cx = pos.getX(i2);
    const cy = pos.getY(i2);

    const tMinX = Math.min(ax, bx, cx);
    const tMaxX = Math.max(ax, bx, cx);
    const tMinY = Math.min(ay, by, cy);
    const tMaxY = Math.max(ay, by, cy);
    if (tMaxX < minX || tMinX > maxX || tMaxY < minY || tMinY > maxY) continue;

    const denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(denom) < 1e-8) continue;
    const invDenom = 1 / denom;

    const c0 = Math.max(0, Math.floor((tMinX - minX) * invStepX));
    const c1 = Math.min(cols - 1, Math.ceil((tMaxX - minX) * invStepX));
    const r0 = Math.max(0, Math.floor((tMinY - minY) * invStepY));
    const r1 = Math.min(rows - 1, Math.ceil((tMaxY - minY) * invStepY));

    for (let r = r0; r <= r1; r++) {
      const py = minY + r * stepY;
      for (let c = c0; c <= c1; c++) {
        const px = minX + c * stepX;
        const w0 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) * invDenom;
        if (w0 < -1e-4) continue;
        const w1 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) * invDenom;
        if (w1 < -1e-4) continue;
        const w2 = 1 - w0 - w1;
        if (w2 < -1e-4) continue;

        const z = w0 * az + w1 * bz + w2 * cz;
        const cell = r * cols + c;
        if (z > data[cell]) {
          data[cell] = z;
        }
      }
    }
  }

  const hm: FaceHeightmap = { cols, rows, minX, maxX, minY, maxY, data };
  faceHeightmapCache.set(key, hm);
  return hm;
}

function sampleHeightmap(hm: FaceHeightmap, x: number, y: number, fallbackZ: number): number {
  const fx = ((x - hm.minX) / (hm.maxX - hm.minX)) * (hm.cols - 1);
  const fy = ((y - hm.minY) / (hm.maxY - hm.minY)) * (hm.rows - 1);

  const c0 = THREE.MathUtils.clamp(Math.floor(fx), 0, hm.cols - 2);
  const r0 = THREE.MathUtils.clamp(Math.floor(fy), 0, hm.rows - 2);
  const tx = THREE.MathUtils.clamp(fx - c0, 0, 1);
  const ty = THREE.MathUtils.clamp(fy - r0, 0, 1);

  const z00 = hm.data[r0 * hm.cols + c0];
  const z10 = hm.data[r0 * hm.cols + c0 + 1];
  const z01 = hm.data[(r0 + 1) * hm.cols + c0];
  const z11 = hm.data[(r0 + 1) * hm.cols + c0 + 1];

  const v00 = z00 > -1e8 ? z00 : fallbackZ;
  const v10 = z10 > -1e8 ? z10 : fallbackZ;
  const v01 = z01 > -1e8 ? z01 : fallbackZ;
  const v11 = z11 > -1e8 ? z11 : fallbackZ;

  const top = v00 + (v10 - v00) * tx;
  const bot = v01 + (v11 - v01) * tx;
  return top + (bot - top) * ty;
}

/**
 * Conforms a bold 3D expression geometry directly onto the exact front (+Z)
 * surface of a specific GLB Body mesh in O(vertices) using a cached face heightmap.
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

  const hm =
    bodyMesh && bodyMesh.geometry
      ? getFaceHeightmap(cacheKey, bodyMesh, faceCenterY)
      : null;

  // Proud offset so back sits slightly embedded (-0.015) and front sits cleanly proud (+0.055)
  const proudOffset = 0.02;

  for (let i = 0; i < srcPos.count; i++) {
    const x = srcPos.getX(i) * widthScale;
    const y = srcPos.getY(i) * widthScale + faceCenterY;
    const zLocal = srcPos.getZ(i);

    const surfaceZ = hm ? sampleHeightmap(hm, x, y, fallbackFrontZ) : fallbackFrontZ;

    outPos[i * 3 + 0] = x;
    outPos[i * 3 + 1] = y;
    outPos[i * 3 + 2] = surfaceZ + zLocal + proudOffset;
  }

  const conformed = new THREE.BufferGeometry();
  conformed.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  conformed.computeVertexNormals();
  conformed.computeBoundingBox();
  conformed.computeBoundingSphere();

  conformedCache.set(fullKey, conformed);
  return conformed;
}
