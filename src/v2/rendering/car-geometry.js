import * as THREE from "three";

function catmullRomScalar(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Densifies control cross-section stations using Catmull-Rom splines
 * so monocoques, noses, and sidepods flow continuously without faceted steps.
 */
export function subdivideHullStations(controlStations, stepsPerSpan = 3) {
  if (controlStations.length < 2 || stepsPerSpan <= 1) return controlStations;
  const n = controlStations.length;
  const out = [];

  for (let i = 0; i < n - 1; i++) {
    const s0 = controlStations[Math.max(0, i - 1)];
    const s1 = controlStations[i];
    const s2 = controlStations[i + 1];
    const s3 = controlStations[Math.min(n - 1, i + 2)];
    const subCount = i === n - 2 ? stepsPerSpan : stepsPerSpan - 1;

    for (let k = 0; k <= subCount; k++) {
      const t = k / stepsPerSpan;
      out.push({
        z: catmullRomScalar(s0.z, s1.z, s2.z, s3.z, t),
        halfW: Math.max(0.015, catmullRomScalar(s0.halfW, s1.halfW, s2.halfW, s3.halfW, t)),
        topY: catmullRomScalar(s0.topY, s1.topY, s2.topY, s3.topY, t),
        chineY: catmullRomScalar(s0.chineY, s1.chineY, s2.chineY, s3.chineY, t),
        bottomY: catmullRomScalar(s0.bottomY, s1.bottomY, s2.bottomY, s3.bottomY, t),
        offsetX: catmullRomScalar(
          s0.offsetX ?? 0,
          s1.offsetX ?? 0,
          s2.offsetX ?? 0,
          s3.offsetX ?? 0,
          t,
        ),
        crownExp: catmullRomScalar(
          s0.crownExp ?? 0.72,
          s1.crownExp ?? 0.72,
          s2.crownExp ?? 0.72,
          s3.crownExp ?? 0.72,
          t,
        ),
      });
    }
  }
  return out;
}

/**
 * Builds a smooth lofted 3D hull from longitudinal cross-section stations.
 * Each station: { z, halfW, topY, bottomY, chineY, offsetX, crownExp }
 */
export function createLoftedHullGeometry(stations, radialSegments = 18) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const ringVerts = radialSegments + 1;

  for (let sIdx = 0; sIdx < stations.length; sIdx++) {
    const st = stations[sIdx];
    const v = sIdx / Math.max(1, stations.length - 1);
    const ox = st.offsetX ?? 0;
    const crownExp = st.crownExp ?? 0.72;

    for (let r = 0; r <= radialSegments; r++) {
      const u = r / radialSegments;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const x = ox + Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.76) * st.halfW;
      let y;
      if (sinT >= 0) {
        const crown = Math.pow(sinT, crownExp);
        y = st.chineY + (st.topY - st.chineY) * crown;
      } else {
        const belly = Math.pow(-sinT, 0.58);
        y = st.chineY - (st.chineY - st.bottomY) * belly;
      }

      positions.push(x, y, st.z);
      uvs.push(u, v);
    }
  }

  for (let sIdx = 0; sIdx < stations.length - 1; sIdx++) {
    for (let r = 0; r < radialSegments; r++) {
      const a = sIdx * ringVerts + r;
      const b = a + ringVerts;
      const c = b + 1;
      const d = a + 1;
      // Outward CCW winding: (d - a) x (b - a) points away from hull centerline
      indices.push(a, d, b, b, d, c);
    }
  }

  // Watertight front & rear end caps so tubes never appear hollow from 360-degree showcase views
  const front = stations[0];
  const centerFrontIdx = positions.length / 3;
  positions.push(front.offsetX ?? 0, (front.topY + front.bottomY) * 0.5, front.z);
  uvs.push(0.5, 0);
  for (let r = 0; r < radialSegments; r++) {
    indices.push(centerFrontIdx, r + 1, r);
  }

  const rear = stations[stations.length - 1];
  const centerRearIdx = positions.length / 3;
  const lastRingOffset = (stations.length - 1) * ringVerts;
  positions.push(rear.offsetX ?? 0, (rear.topY + rear.bottomY) * 0.5, rear.z);
  uvs.push(0.5, 1);
  for (let r = 0; r < radialSegments; r++) {
    indices.push(centerRearIdx, lastRingOffset + r, lastRingOffset + r + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Lofts a swept, cambered aerodynamic wing foil across lateral span stations.
 * Each section: { x, y, z, chord, thickness, camber }
 */
export function createLoftedWingGeometry(sections, chordSegments = 10) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const ringPts = chordSegments * 2 + 1;

  for (let sIdx = 0; sIdx < sections.length; sIdx++) {
    const sec = sections[sIdx];
    const uSpan = sIdx / Math.max(1, sections.length - 1);
    const camber = sec.camber ?? 0.025;

    for (let k = 0; k < ringPts; k++) {
      const closedT = k / (ringPts - 1);
      const isBottom = closedT > 0.5;
      const chordT = isBottom ? (1 - closedT) * 2 : closedT * 2;

      const thickness = sec.thickness * Math.sin(Math.pow(chordT, 0.65) * Math.PI);
      const meanY = camber * Math.sin(chordT * Math.PI);
      const localY = isBottom ? meanY - thickness * 0.35 : meanY + thickness * 0.65;
      const localZ = (chordT - 0.5) * sec.chord;

      positions.push(sec.x, sec.y + localY, sec.z + localZ);
      uvs.push(uSpan, chordT);
    }
  }

  for (let sIdx = 0; sIdx < sections.length - 1; sIdx++) {
    for (let k = 0; k < ringPts - 1; k++) {
      const a = sIdx * ringPts + k;
      const b = a + ringPts;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  // Watertight airfoil end caps built as top-to-bottom vertical strips (zero folding on cambered foils)
  const lastSpanOffset = (sections.length - 1) * ringPts;
  for (let i = 0; i < chordSegments; i++) {
    const lt0 = i;
    const lt1 = i + 1;
    const lb0 = ringPts - 1 - i;
    const lb1 = ringPts - 1 - (i + 1);
    indices.push(lt0, lb0, lt1, lb0, lb1, lt1);

    const rt0 = lastSpanOffset + i;
    const rt1 = lastSpanOffset + i + 1;
    const rb0 = lastSpanOffset + ringPts - 1 - i;
    const rb1 = lastSpanOffset + ringPts - 1 - (i + 1);
    indices.push(rt0, rt1, rb0, rb0, rt1, rb1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a watertight tubular teardrop Formula Halo following a smooth 3D spline.
 */
export function createCurvedHaloGeometry(points, tubularSegments = 24, radius = 0.03) {
  const vectors = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(vectors);
  const radialSegments = 8;
  const tube = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  const posAttr = tube.getAttribute("position");
  const uvAttr = tube.getAttribute("uv");
  const positions = Array.from(posAttr.array);
  const uvs = Array.from(uvAttr.array);
  const indices = Array.from(tube.getIndex().array);

  const ringVerts = radialSegments + 1;
  const startCenter = curve.getPoint(0);
  const startIdx = positions.length / 3;
  positions.push(startCenter.x, startCenter.y, startCenter.z);
  uvs.push(0, 0.5);
  for (let j = 0; j < radialSegments; j++) {
    indices.push(startIdx, j, j + 1);
  }

  const endCenter = curve.getPoint(1);
  const endIdx = positions.length / 3;
  const lastOffset = tubularSegments * ringVerts;
  positions.push(endCenter.x, endCenter.y, endCenter.z);
  uvs.push(1, 0.5);
  for (let j = 0; j < radialSegments; j++) {
    indices.push(endIdx, lastOffset + j + 1, lastOffset + j);
  }

  tube.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  tube.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  tube.setIndex(indices);
  tube.computeVertexNormals();
  return tube;
}

/**
 * Builds a watertight Formula 2026 18-inch low-profile slick tire via LatheGeometry:
 * recessed bead flange, taut slight-bulge sidewall, firm rounded shoulder, and wide flat tread.
 */
export function createSculptedTireGeometry(radius, width, radialSegments = 28) {
  const halfW = width * 0.5;
  const rimR = radius * 0.64; // Authentic 18-inch rim-to-OD ratio
  const bulgeR = radius * 0.815;
  const shoulderR = radius * 0.968;
  const outerBulgeX = halfW * 1.015;

  const pts = [
    // Inner bead seat (closes cleanly against the rim barrel)
    new THREE.Vector2(rimR, -halfW * 0.86),
    new THREE.Vector2(rimR * 1.045, -halfW * 0.91),
    // Taut low-profile sidewall with subtle radial load bulge
    new THREE.Vector2(bulgeR, -outerBulgeX),
    new THREE.Vector2(radius * 0.91, -halfW * 0.985),
    // Crisp motorsport shoulder transition into wide flat contact patch
    new THREE.Vector2(shoulderR, -halfW * 0.88),
    new THREE.Vector2(radius * 0.996, -halfW * 0.72),
    new THREE.Vector2(radius, -halfW * 0.48),
    new THREE.Vector2(radius, halfW * 0.48),
    new THREE.Vector2(radius * 0.996, halfW * 0.72),
    new THREE.Vector2(shoulderR, halfW * 0.88),
    new THREE.Vector2(radius * 0.91, halfW * 0.985),
    new THREE.Vector2(bulgeR, outerBulgeX),
    new THREE.Vector2(rimR * 1.045, halfW * 0.91),
    new THREE.Vector2(rimR, halfW * 0.86),
    new THREE.Vector2(rimR, -halfW * 0.86),
  ];

  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a recessed motorsport rim barrel & machined outer lip flange facing outward (`side`).
 */
export function createWheelRimGeometry(radius, width, side = 1, radialSegments = 28) {
  const rimR = radius * 0.645;
  const innerBarrelR = rimR * 0.84;
  const lipOut = width * 0.455 * side;
  const lipEdge = width * 0.425 * side;
  const dishDepth = width * 0.24 * side;

  const pts = [
    new THREE.Vector2(innerBarrelR * 0.88, -width * 0.36 * side),
    new THREE.Vector2(rimR * 0.98, -width * 0.38 * side),
    new THREE.Vector2(rimR * 1.015, lipEdge),
    new THREE.Vector2(rimR * 1.025, lipOut),
    new THREE.Vector2(rimR * 0.945, lipOut),
    new THREE.Vector2(innerBarrelR * 1.04, lipEdge * 0.86),
    new THREE.Vector2(innerBarrelR * 0.96, dishDepth),
    new THREE.Vector2(innerBarrelR * 0.42, dishDepth * 0.88),
  ];
  if (side < 0) pts.reverse();

  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createExtrudedProfile(points, depth, bevel = 0.02) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

export function createStrutMesh(from, to, radius, material) {
  const start = new THREE.Vector3(from[0], from[1], from[2]);
  const end = new THREE.Vector3(to[0], to[1], to[2]);
  const diff = end.clone().sub(start);
  const length = diff.length();
  const mid = start.clone().addScaledVector(diff, 0.5);

  const geo = new THREE.CylinderGeometry(radius, radius * 0.9, length, 6);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(mid);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
  return mesh;
}

/**
 * Builds a flattened F1 airfoil suspension wishbone blade that catches crisp highlights
 * instead of reading like a thin round stick.
 */
export function createAeroWishboneMesh(from, to, halfChord, halfThick, material) {
  const start = new THREE.Vector3(from[0], from[1], from[2]);
  const end = new THREE.Vector3(to[0], to[1], to[2]);
  const diff = end.clone().sub(start);
  const length = diff.length();
  const mid = start.clone().addScaledVector(diff, 0.5);

  const geo = new THREE.CylinderGeometry(1, 0.92, length, 8);
  geo.scale(halfChord, 1, halfThick);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(mid);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
  return mesh;
}
