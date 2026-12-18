import * as THREE from "three";

/**
 * Builds a smooth lofted 3D hull from longitudinal cross-section stations.
 * Each station: { z, halfW, topY, bottomY, chineY, offsetX }
 */
export function createLoftedHullGeometry(stations, radialSegments = 14) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const ringVerts = radialSegments + 1;

  for (let sIdx = 0; sIdx < stations.length; sIdx++) {
    const st = stations[sIdx];
    const v = sIdx / Math.max(1, stations.length - 1);
    const ox = st.offsetX ?? 0;

    for (let r = 0; r <= radialSegments; r++) {
      const u = r / radialSegments;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const x = ox + Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.78) * st.halfW;
      let y;
      if (sinT >= 0) {
        const crown = Math.pow(sinT, 0.75);
        y = st.chineY + (st.topY - st.chineY) * crown;
      } else {
        const belly = Math.pow(-sinT, 0.65);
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
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic Formula tire with rounded shoulders and concave rim recess via LatheGeometry.
 */
export function createSculptedTireGeometry(radius, width, radialSegments = 22) {
  const halfW = width * 0.5;
  const shoulder = radius * 0.92;
  const rimR = radius * 0.58;

  const pts = [
    new THREE.Vector2(rimR, -halfW * 0.88),
    new THREE.Vector2(shoulder * 0.94, -halfW),
    new THREE.Vector2(radius * 0.985, -halfW * 0.82),
    new THREE.Vector2(radius, -halfW * 0.45),
    new THREE.Vector2(radius, halfW * 0.45),
    new THREE.Vector2(radius * 0.985, halfW * 0.82),
    new THREE.Vector2(shoulder * 0.94, halfW),
    new THREE.Vector2(rimR, halfW * 0.88),
  ];

  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createExtrudedProfile(points, depth, bevel = 0.025) {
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

  const geo = new THREE.CylinderGeometry(radius, radius, length, 6);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(mid);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
  return mesh;
}
