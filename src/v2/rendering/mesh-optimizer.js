import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const _invRoot = new THREE.Matrix4();
const _relMatrix = new THREE.Matrix4();

function normalizeGeometryForMerge(geometry) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  if (!geo.getAttribute("normal")) {
    geo.computeVertexNormals();
  }
  const posCount = geo.getAttribute("position").count;
  if (!geo.getAttribute("uv")) {
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }
  // Keep uniform attribute layout so BufferGeometryUtils.mergeGeometries succeeds cleanly
  for (const attrName of Object.keys(geo.attributes)) {
    if (attrName !== "position" && attrName !== "normal" && attrName !== "uv") {
      geo.deleteAttribute(attrName);
    }
  }
  return geo;
}

const _chunkCenter = new THREE.Vector3();

/**
 * Merges static child meshes sharing the same Material inside `group` into one Mesh per material,
 * drastically reducing WebGL draw calls while preserving transforms and `castShadow`.
 * When `spatialGridSize > 0`, smaller meshes are bucketed by world-space XZ cell so Three.js
 * can frustum-cull off-screen scenery instead of rendering the whole circuit every frame.
 */
export function mergeStaticMeshesByMaterial(group, { exclude = null, spatialGridSize = 0 } = {}) {
  group.updateMatrixWorld(true);
  _invRoot.copy(group.matrixWorld).invert();

  const buckets = new Map();
  const toRemove = [];

  function isExcluded(obj) {
    if (!exclude) return false;
    let cur = obj;
    while (cur && cur !== group) {
      if (exclude.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  }

  group.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj === group) return;
    if (isExcluded(obj)) return;
    if (Array.isArray(obj.material)) return;
    if (obj.material?.vertexColors || obj.geometry?.getAttribute?.("color")) return;

    const normalized = normalizeGeometryForMerge(obj.geometry);
    _relMatrix.multiplyMatrices(_invRoot, obj.matrixWorld);
    normalized.applyMatrix4(_relMatrix);

    let cellKey = "global";
    if (spatialGridSize > 0) {
      normalized.computeBoundingSphere();
      const sphere = normalized.boundingSphere;
      if (sphere && sphere.radius < spatialGridSize * 0.75) {
        _chunkCenter.copy(sphere.center);
        const cx = Math.floor(_chunkCenter.x / spatialGridSize);
        const cz = Math.floor(_chunkCenter.z / spatialGridSize);
        cellKey = `${cx},${cz}`;
      }
    }

    const bucketKey = `${obj.material.uuid}:${cellKey}`;
    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = { material: obj.material, geos: [], castShadow: false, receiveShadow: false };
      buckets.set(bucketKey, bucket);
    }

    bucket.geos.push(normalized);
    if (obj.castShadow) bucket.castShadow = true;
    if (obj.receiveShadow) bucket.receiveShadow = true;
    toRemove.push(obj);
  });

  if (toRemove.length === 0) return;

  for (const mesh of toRemove) {
    mesh.parent?.remove(mesh);
    mesh.geometry?.dispose?.();
  }

  for (const bucket of buckets.values()) {
    if (bucket.geos.length === 0) continue;
    const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (bucket.geos.length > 1) {
      for (const g of bucket.geos) g.dispose();
    }
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mergedMesh = new THREE.Mesh(merged, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.frustumCulled = true;
    group.add(mergedMesh);
  }
}

/**
 * Freezes world transforms on static scenery hierarchies so Three.js skips per-frame matrix math.
 */
export function freezeStaticTransforms(root) {
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    obj.matrixAutoUpdate = false;
    obj.matrixWorldAutoUpdate = false;
  });
}

/**
 * Populates a single InstancedMesh draw call from an array of position/rotation/scale transforms.
 */
export function addInstancedCollection(group, geometry, material, transforms) {
  if (transforms.length === 0) return;
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  const dummy = new THREE.Object3D();
  dummy.rotation.order = "YXZ";
  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
    dummy.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  group.add(mesh);
}
