import * as THREE from 'three';

export type ExtraGrokExpression =
  | 'happy'
  | 'heart'
  | 'sparkle'
  | 'spiral'
  | 'fierce'
  | 'wink';

const extraExpressionCache = new Map<ExtraGrokExpression, THREE.BufferGeometry>();

const EYE_CENTER_Y = 0.06;
const EYE_BASE_Z = 0.92;
const WRAP_CURVATURE = 0.44;

const EXTRUDE_SETTINGS: THREE.ExtrudeGeometryOptions = {
  depth: 0.046,
  bevelEnabled: true,
  bevelThickness: 0.015,
  bevelSize: 0.011,
  bevelSegments: 3,
  curveSegments: 20,
};

/**
 * Merges an array of non-indexed BufferGeometries into a single BufferGeometry
 * and curves the front face onto the unit-radius Grok body so big eyes hug
 * the silhouette seamlessly without floating corners.
 */
function mergeAndWrapGeometries(
  parts: THREE.BufferGeometry[],
  centerY = EYE_CENTER_Y,
  baseZ = EYE_BASE_Z,
): THREE.BufferGeometry {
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
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const dy = y - centerY;
      // Spherical wrap onto front +Z face
      const wrappedZ = z + baseZ - (x * x + dy * dy) * WRAP_CURVATURE;
      positions[offset++] = x;
      positions[offset++] = y;
      positions[offset++] = wrappedZ;
    }
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Extrudes a 2D shape centered at (0,0), translates it to (tx, ty), and returns BufferGeometry.
 */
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
  // Rounded endcap at tail
  const last = points[n - 1];
  const endAngle = Math.atan2(leftSide[n - 1].y - last.y, leftSide[n - 1].x - last.x);
  for (let k = 1; k <= 6; k++) {
    const a = endAngle - (Math.PI * k) / 6;
    shape.lineTo(last.x + Math.cos(a) * halfWidth, last.y + Math.sin(a) * halfWidth);
  }
  for (let i = n - 2; i >= 0; i--) {
    shape.lineTo(rightSide[i].x, rightSide[i].y);
  }
  // Rounded endcap at start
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
function createHappyGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 16;
  const rx = 0.145;
  const ry = 0.125;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = Math.PI * 0.12 + t * Math.PI * 0.76;
    pts.push(new THREE.Vector2(Math.cos(angle) * rx, Math.sin(angle) * ry));
  }
  const arc = makeRibbonShape(pts, 0.038);
  return mergeAndWrapGeometries([
    extrudeAt(arc, -0.225, EYE_CENTER_Y + 0.015),
    extrudeAt(arc, 0.225, EYE_CENTER_Y + 0.015),
  ]);
}

/** 2. HEART: Big plump cartoon hearts (♥ ♥) */
function createHeartGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.145);
  s.bezierCurveTo(-0.04, -0.09, -0.165, -0.02, -0.165, 0.075);
  s.bezierCurveTo(-0.165, 0.155, -0.095, 0.185, -0.04, 0.145);
  s.bezierCurveTo(-0.015, 0.125, 0, 0.095, 0, 0.085);
  s.bezierCurveTo(0, 0.095, 0.015, 0.125, 0.04, 0.145);
  s.bezierCurveTo(0.095, 0.185, 0.165, 0.155, 0.165, 0.075);
  s.bezierCurveTo(0.165, -0.02, 0.04, -0.09, 0, -0.145);
  s.closePath();

  return mergeAndWrapGeometries([
    extrudeAt(s, -0.225, EYE_CENTER_Y + 0.005, 0.07),
    extrudeAt(s, 0.225, EYE_CENTER_Y + 0.005, -0.07),
  ]);
}

/** 3. SPARKLE: Big bold 4-point star sparkles (✦ ✦) */
function createSparkleGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const r = 0.185;
  const c = 0.048;
  s.moveTo(0, r);
  s.quadraticCurveTo(c, c, r, 0);
  s.quadraticCurveTo(c, -c, 0, -r);
  s.quadraticCurveTo(-c, -c, -r, 0);
  s.quadraticCurveTo(-c, c, 0, r);
  s.closePath();

  return mergeAndWrapGeometries([
    extrudeAt(s, -0.225, EYE_CENTER_Y + 0.005, 0.08),
    extrudeAt(s, 0.225, EYE_CENTER_Y + 0.005, -0.08),
  ]);
}

/** 4. SPIRAL: Big hypnotic swirling dizzy spirals (@ @) */
function createSpiralGeometry(): THREE.BufferGeometry {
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

  return mergeAndWrapGeometries([
    extrudeAt(buildSpiral(1), -0.23, EYE_CENTER_Y + 0.005),
    extrudeAt(buildSpiral(-1), 0.23, EYE_CENTER_Y + 0.005),
  ]);
}

/** 5. FIERCE: Big slanted mischievous/determined crescents */
function createFierceGeometry(): THREE.BufferGeometry {
  // Bold inward-slanted almond/crescent eye (left eye, mirrored for right)
  const makeEye = (mirror: 1 | -1) => {
    const s = new THREE.Shape();
    s.moveTo(-0.155 * mirror, 0.105);
    // Sharp inner brow edge sweeping down-inward
    s.quadraticCurveTo(0.02 * mirror, 0.045, 0.145 * mirror, -0.075);
    // Full plump lower curve sweeping back up
    s.bezierCurveTo(0.095 * mirror, -0.155, -0.115 * mirror, -0.105, -0.155 * mirror, 0.105);
    s.closePath();
    return s;
  };

  return mergeAndWrapGeometries([
    extrudeAt(makeEye(1), -0.225, EYE_CENTER_Y + 0.005),
    extrudeAt(makeEye(-1), 0.225, EYE_CENTER_Y + 0.005),
  ]);
}

/** 6. WINK: Big plump oval left eye + bold cheeky `<` right wink */
function createWinkGeometry(): THREE.BufferGeometry {
  // Plump expressive left oval
  const oval = new THREE.Shape();
  oval.absellipse(0, 0, 0.115, 0.155, 0, Math.PI * 2, false, 0);

  // Bold cheeky `<` chevron wink on the right
  const chevPts = [
    new THREE.Vector2(0.115, 0.115),
    new THREE.Vector2(-0.085, 0.0),
    new THREE.Vector2(0.115, -0.115),
  ];
  const chevron = makeRibbonShape(chevPts, 0.038);

  return mergeAndWrapGeometries([
    extrudeAt(oval, -0.225, EYE_CENTER_Y + 0.008),
    extrudeAt(chevron, 0.225, EYE_CENTER_Y + 0.008),
  ]);
}

/**
 * Returns a shared, cached bold 3D BufferGeometry for any extra expressive eye shape.
 */
export function getExtraExpressionGeometry(
  expr: ExtraGrokExpression,
): THREE.BufferGeometry {
  const cached = extraExpressionCache.get(expr);
  if (cached) return cached;

  let geo: THREE.BufferGeometry;
  switch (expr) {
    case 'happy':
      geo = createHappyGeometry();
      break;
    case 'heart':
      geo = createHeartGeometry();
      break;
    case 'sparkle':
      geo = createSparkleGeometry();
      break;
    case 'spiral':
      geo = createSpiralGeometry();
      break;
    case 'fierce':
      geo = createFierceGeometry();
      break;
    case 'wink':
      geo = createWinkGeometry();
      break;
  }

  extraExpressionCache.set(expr, geo);
  return geo;
}
