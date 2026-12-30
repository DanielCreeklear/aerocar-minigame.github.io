import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { sampleTrackAtS } from "../tracks/geometry.js";

const GATE_LEFT_COLOR = 0x2d9d5f; // matte green (d < 0, NORMAL)
const GATE_RIGHT_COLOR = 0xd92638; // matte red (d >= 0, ANOMALIA)
const GATE_START_S = -18;
const GATE_END_S = 12;
const GATE_STEP_S = 2;
const GATE_HEIGHT_OFFSET = 0.04;

const CHECKER_START_S = -48;
const CHECKER_END_S = 132;
const CHECKER_STEP_S = 3;
const CHECKER_HEIGHT_OFFSET = 0.025;

const MIRROR_DELAY_SEC = 0.4;
const MIRROR_MIN_FALLBACK_OFFSET_M = 12;
const POSE_BUFFER_CAP = 96;

/**
 * Pure helper returning exact environment overrides for environment-3d.js.
 * Guarantees 100% deterministic neutral reset when directives?.anomalyId == null (Gate H1).
 */
function resolveEnvOverrides(directives) {
  if (!directives || directives.anomalyId == null) {
    return {
      rainTint: null,
      rainDirection: 1,
      rainForceActive: false,
      skyMode: null,
    };
  }
  return {
    rainTint: typeof directives.rainTint === "string" ? directives.rainTint : null,
    rainDirection: directives.rainDirection === -1 ? -1 : 1,
    rainForceActive: Boolean(directives.rainForceActive),
    skyMode:
      directives.skyMode === "blackout" || directives.skyMode === "eclipse"
        ? directives.skyMode
        : null,
  };
}

function buildTrackBandQuadVertices(
  samples,
  getLateralBounds,
  heightOffset,
  colorHex,
  uvRepeatLength,
) {
  const segCount = samples.length - 1;
  const vertCount = segCount * 6;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = colorHex != null ? new Float32Array(vertCount * 3) : null;
  const color = colorHex != null ? new THREE.Color(colorHex) : null;

  let vOffset = 0;
  let uvDist = 0;

  for (let i = 0; i < segCount; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const segLen = Math.hypot(
      b.position.x - a.position.x,
      b.position.y - a.position.y,
      b.position.z - a.position.z,
    );
    const v0Uv = uvDist / uvRepeatLength;
    const v1Uv = (uvDist + segLen) / uvRepeatLength;
    uvDist += segLen;

    const boundsA = getLateralBounds(a);
    const boundsB = getLateralBounds(b);
    const d0A = boundsA[0];
    const d1A = boundsA[1];
    const d0B = boundsB[0];
    const d1B = boundsB[1];

    const p0x = a.position.x + a.right.x * d0A + a.normal.x * heightOffset;
    const p0y = a.position.y + a.right.y * d0A + a.normal.y * heightOffset;
    const p0z = a.position.z + a.right.z * d0A + a.normal.z * heightOffset;

    const p1x = a.position.x + a.right.x * d1A + a.normal.x * heightOffset;
    const p1y = a.position.y + a.right.y * d1A + a.normal.y * heightOffset;
    const p1z = a.position.z + a.right.z * d1A + a.normal.z * heightOffset;

    const p2x = b.position.x + b.right.x * d0B + b.normal.x * heightOffset;
    const p2y = b.position.y + b.right.y * d0B + b.normal.y * heightOffset;
    const p2z = b.position.z + b.right.z * d0B + b.normal.z * heightOffset;

    const p3x = b.position.x + b.right.x * d1B + b.normal.x * heightOffset;
    const p3y = b.position.y + b.right.y * d1B + b.normal.y * heightOffset;
    const p3z = b.position.z + b.right.z * d1B + b.normal.z * heightOffset;

    // Winding: right x tangent = +normal (+Y on flat straight)
    const verts = [
      [p0x, p0y, p0z, a.normal, 0, v0Uv],
      [p1x, p1y, p1z, a.normal, 1, v0Uv],
      [p2x, p2y, p2z, b.normal, 0, v1Uv],
      [p1x, p1y, p1z, a.normal, 1, v0Uv],
      [p3x, p3y, p3z, b.normal, 1, v1Uv],
      [p2x, p2y, p2z, b.normal, 0, v1Uv],
    ];

    for (let k = 0; k < 6; k++) {
      const v = verts[k];
      const i3 = (vOffset + k) * 3;
      const i2 = (vOffset + k) * 2;
      positions[i3] = v[0];
      positions[i3 + 1] = v[1];
      positions[i3 + 2] = v[2];
      normals[i3] = v[3].x;
      normals[i3 + 1] = v[3].y;
      normals[i3 + 2] = v[3].z;
      uvs[i2] = v[4];
      uvs[i2 + 1] = v[5];
      if (colors && color) {
        colors[i3] = color.r;
        colors[i3 + 1] = color.g;
        colors[i3 + 2] = color.b;
      }
    }
    vOffset += 6;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  if (colors) {
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }
  geo.computeBoundingSphere();
  return geo;
}

function sampleRangeAlongTrack(track, startS, endS, stepS) {
  const result = [];
  for (let s = startS; s < endS; s += stepS) {
    result.push(sampleTrackAtS(track, s));
  }
  result.push(sampleTrackAtS(track, endS));
  return result;
}

function buildBinaryGateGeometry(track) {
  const samples = sampleRangeAlongTrack(track, GATE_START_S, GATE_END_S, GATE_STEP_S);
  const leftGeo = buildTrackBandQuadVertices(
    samples,
    (sample) => [-Math.max(1, sample.width || 14) * 0.5, 0],
    GATE_HEIGHT_OFFSET,
    GATE_LEFT_COLOR,
    10,
  );
  const rightGeo = buildTrackBandQuadVertices(
    samples,
    (sample) => [0, Math.max(1, sample.width || 14) * 0.5],
    GATE_HEIGHT_OFFSET,
    GATE_RIGHT_COLOR,
    10,
  );

  const merged = mergeGeometries([leftGeo, rightGeo], false);
  leftGeo.dispose();
  rightGeo.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function buildCheckerGridGeometry(track) {
  const samples = sampleRangeAlongTrack(track, CHECKER_START_S, CHECKER_END_S, CHECKER_STEP_S);
  return buildTrackBandQuadVertices(
    samples,
    (sample) => {
      const halfW = Math.max(1, sample.width || 14) * 0.48;
      return [-halfW, halfW];
    },
    CHECKER_HEIGHT_OFFSET,
    null,
    8,
  );
}

function createCheckerTexture() {
  if (typeof document === "undefined") return null;
  const size = 256;
  const cells = 4;
  const cellSize = size / cells;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? "#f2f2f2" : "#14161a";
      ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function stampColoredGeometry(rawGeo, hexColor, tx = 0, ty = 0, tz = 0, rx = 0, rz = 0) {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  rawGeo.dispose();

  if (rx !== 0) geo.rotateX(rx);
  if (rz !== 0) geo.rotateZ(rz);
  if (tx !== 0 || ty !== 0 || tz !== 0) geo.translate(tx, ty, tz);

  if (!geo.getAttribute("normal")) {
    geo.computeVertexNormals();
  }
  const posCount = geo.getAttribute("position").count;
  const colors = new Float32Array(posCount * 3);
  const c = new THREE.Color(hexColor);
  for (let i = 0; i < posCount; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  // Keep uniform attributes for clean mergeGeometries
  for (const attrName of Object.keys(geo.attributes)) {
    if (attrName !== "position" && attrName !== "normal" && attrName !== "color") {
      geo.deleteAttribute(attrName);
    }
  }
  return geo;
}

/**
 * Single draw-call low-poly F1 silhouette oriented with nose toward -Z.
 */
function buildMirrorCloneGeometry() {
  const bodyColor = 0xcad4e0;
  const accentColor = 0xe63946;
  const darkColor = 0x1a1e26;
  const parts = [
    // Monocoque & engine cover
    stampColoredGeometry(new THREE.BoxGeometry(0.68, 0.38, 2.55), bodyColor, 0, 0.44, 0.15),
    // Nose cone pointing toward -Z
    stampColoredGeometry(new THREE.BoxGeometry(0.42, 0.22, 1.45), bodyColor, 0, 0.31, -1.65),
    // Sidepods
    stampColoredGeometry(new THREE.BoxGeometry(0.42, 0.26, 1.5), accentColor, -0.55, 0.34, 0.12),
    stampColoredGeometry(new THREE.BoxGeometry(0.42, 0.26, 1.5), accentColor, 0.55, 0.34, 0.12),
    // Front wing & rear wing
    stampColoredGeometry(new THREE.BoxGeometry(1.9, 0.08, 0.46), accentColor, 0, 0.16, -2.28),
    stampColoredGeometry(new THREE.BoxGeometry(1.12, 0.08, 0.38), accentColor, 0, 0.86, 1.72),
    stampColoredGeometry(new THREE.BoxGeometry(0.12, 0.46, 0.26), darkColor, 0, 0.62, 1.62),
    // Airbox & halo / helmet silhouette
    stampColoredGeometry(new THREE.BoxGeometry(0.32, 0.34, 0.72), darkColor, 0, 0.74, 0.32),
    stampColoredGeometry(new THREE.BoxGeometry(0.28, 0.24, 0.28), bodyColor, 0, 0.72, -0.18),
    // Underbody floor
    stampColoredGeometry(new THREE.BoxGeometry(1.48, 0.08, 2.75), darkColor, 0, 0.14, 0.1),
    // 4 wheels (rotated so cylinder axis aligns with X)
    stampColoredGeometry(
      new THREE.CylinderGeometry(0.34, 0.34, 0.34, 12),
      darkColor,
      -0.88,
      0.34,
      -1.45,
      0,
      Math.PI / 2,
    ),
    stampColoredGeometry(
      new THREE.CylinderGeometry(0.34, 0.34, 0.34, 12),
      darkColor,
      0.88,
      0.34,
      -1.45,
      0,
      Math.PI / 2,
    ),
    stampColoredGeometry(
      new THREE.CylinderGeometry(0.36, 0.36, 0.42, 12),
      darkColor,
      -0.9,
      0.36,
      1.35,
      0,
      Math.PI / 2,
    ),
    stampColoredGeometry(
      new THREE.CylinderGeometry(0.36, 0.36, 0.42, 12),
      darkColor,
      0.9,
      0.36,
      1.35,
      0,
      Math.PI / 2,
    ),
  ];

  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose();
  }
  merged.computeBoundingSphere();
  return merged;
}

function readCarAxis(car, axis) {
  if (typeof car[axis] === "number" && Number.isFinite(car[axis])) {
    return car[axis];
  }
  const pos = car.position;
  if (pos && typeof pos[axis] === "number" && Number.isFinite(pos[axis])) {
    return pos[axis];
  }
  return NaN;
}

function shortestAngleDiff(a, b) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Dynamic visual controller for Volta 8 ("volta8").
 * Leaves static track meshes untouched and enforces <= 3 active extra draw calls (Gate H5):
 * 1) Binary painted gate on start straight (left matte green / right matte red, 1 draw call)
 * 2) Procedural checker_grid overlay decal (1 draw call, visible only during anomaly)
 * 3) Simplified F1 mirror_clone silhouette driven by a ~0.4s pose buffer (1 draw call)
 */
export function createVolta8Visuals(scene, track) {
  const group = new THREE.Group();
  group.name = "volta8-fx";
  group.visible = false;

  // 1) Binary painted gate on start straight (vertex-colored, 1 draw call)
  const gateGeo = buildBinaryGateGeometry(track);
  const gateMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const gateMesh = new THREE.Mesh(gateGeo, gateMat);
  gateMesh.name = "volta8-binary-gate";
  gateMesh.castShadow = false;
  gateMesh.receiveShadow = false;
  gateMesh.renderOrder = 2;
  group.add(gateMesh);

  // 2) Checker grid overlay decal (1 draw call, CanvasTexture guarded for Node.js)
  const checkerGeo = buildCheckerGridGeometry(track);
  const checkerTexture = createCheckerTexture();
  const checkerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: checkerTexture,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const checkerMesh = new THREE.Mesh(checkerGeo, checkerMat);
  checkerMesh.name = "volta8-checker-grid";
  checkerMesh.castShadow = false;
  checkerMesh.receiveShadow = false;
  checkerMesh.visible = false;
  checkerMesh.renderOrder = 1;
  group.add(checkerMesh);

  // 3) Mirror clone simplified low-poly F1 silhouette (1 draw call, no shadows)
  const mirrorGeo = buildMirrorCloneGeometry();
  const mirrorMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.28,
    transparent: true,
    opacity: 0.86,
  });
  const mirrorMesh = new THREE.Mesh(mirrorGeo, mirrorMat);
  mirrorMesh.name = "volta8-mirror-clone";
  mirrorMesh.castShadow = false;
  mirrorMesh.receiveShadow = false;
  mirrorMesh.visible = false;
  group.add(mirrorMesh);

  if (scene && typeof scene.add === "function") {
    scene.add(group);
  }

  // Pre-allocated circular pose buffer (zero allocations in update())
  const bufT = new Float64Array(POSE_BUFFER_CAP);
  const bufX = new Float64Array(POSE_BUFFER_CAP);
  const bufY = new Float64Array(POSE_BUFFER_CAP);
  const bufZ = new Float64Array(POSE_BUFFER_CAP);
  const bufYaw = new Float64Array(POSE_BUFFER_CAP);
  let bufHead = 0;
  let bufCount = 0;
  let internalTime = 0;
  let active = false;
  let disposed = false;

  function resetPoseBuffer() {
    bufHead = 0;
    bufCount = 0;
    internalTime = 0;
  }

  function pushPose(t, x, y, z, yaw) {
    if (bufCount > 0) {
      const prevIdx = (bufHead - 1 + POSE_BUFFER_CAP) % POSE_BUFFER_CAP;
      // Avoid duplicate timestamps from zero-dt calls
      if (t <= bufT[prevIdx]) {
        bufX[prevIdx] = x;
        bufY[prevIdx] = y;
        bufZ[prevIdx] = z;
        bufYaw[prevIdx] = yaw;
        return;
      }
    }
    bufT[bufHead] = t;
    bufX[bufHead] = x;
    bufY[bufHead] = y;
    bufZ[bufHead] = z;
    bufYaw[bufHead] = yaw;
    bufHead = (bufHead + 1) % POSE_BUFFER_CAP;
    if (bufCount < POSE_BUFFER_CAP) {
      bufCount++;
    }
  }

  function applyMirrorPose(playerCar, now) {
    const px = readCarAxis(playerCar, "x");
    const py = readCarAxis(playerCar, "y");
    const pz = readCarAxis(playerCar, "z");
    const pyaw =
      typeof playerCar.yaw === "number" && Number.isFinite(playerCar.yaw) ? playerCar.yaw : 0;

    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
      mirrorMesh.visible = false;
      return;
    }

    pushPose(now, px, py, pz, pyaw);

    const targetTime = now - MIRROR_DELAY_SEC;
    const oldestIdx = (bufHead - bufCount + POSE_BUFFER_CAP) % POSE_BUFFER_CAP;

    let outX = bufX[oldestIdx];
    let outY = bufY[oldestIdx];
    let outZ = bufZ[oldestIdx];
    let outYaw = bufYaw[oldestIdx];

    if (bufCount > 1 && targetTime > bufT[oldestIdx]) {
      for (let step = 0; step < bufCount - 1; step++) {
        const idx0 = (oldestIdx + step) % POSE_BUFFER_CAP;
        const idx1 = (oldestIdx + step + 1) % POSE_BUFFER_CAP;
        const t0 = bufT[idx0];
        const t1 = bufT[idx1];
        if (targetTime >= t0 && targetTime <= t1) {
          const span = t1 - t0;
          const alpha = span > 1e-6 ? (targetTime - t0) / span : 0;
          outX = bufX[idx0] + (bufX[idx1] - bufX[idx0]) * alpha;
          outY = bufY[idx0] + (bufY[idx1] - bufY[idx0]) * alpha;
          outZ = bufZ[idx0] + (bufZ[idx1] - bufZ[idx0]) * alpha;
          outYaw = bufYaw[idx0] + shortestAngleDiff(bufYaw[idx0], bufYaw[idx1]) * alpha;
          break;
        }
      }
    }

    // If player is nearly stationary or buffer is still warming up, push clone cleanly behind player
    const dist = Math.hypot(px - outX, pz - outZ);
    if (dist < 4.0) {
      const blend = 1.0 - dist / 4.0;
      const backX = px - Math.sin(pyaw) * MIRROR_MIN_FALLBACK_OFFSET_M;
      const backZ = pz + Math.cos(pyaw) * MIRROR_MIN_FALLBACK_OFFSET_M;
      outX += (backX - outX) * blend;
      outZ += (backZ - outZ) * blend;
      outY += (py - outY) * blend;
      outYaw += shortestAngleDiff(outYaw, pyaw) * blend;
    }

    if (
      !Number.isFinite(outX) ||
      !Number.isFinite(outY) ||
      !Number.isFinite(outZ) ||
      !Number.isFinite(outYaw)
    ) {
      mirrorMesh.visible = false;
      return;
    }

    mirrorMesh.position.set(outX, outY, outZ);
    mirrorMesh.rotation.set(0, -outYaw, 0);
    mirrorMesh.visible = true;
  }

  function setActive(nextActive) {
    if (disposed) return;
    active = Boolean(nextActive);
    group.visible = active;
    gateMesh.visible = active;
    if (!active) {
      checkerMesh.visible = false;
      mirrorMesh.visible = false;
      resetPoseBuffer();
    }
  }

  function getEnvOverrides(directives) {
    return resolveEnvOverrides(directives);
  }

  function update({ directives, playerCar, elapsedTime, dt = 0 } = {}) {
    if (disposed || !active) {
      checkerMesh.visible = false;
      mirrorMesh.visible = false;
      return;
    }

    const safeDt = typeof dt === "number" && Number.isFinite(dt) && dt > 0 ? dt : 0;
    const now =
      typeof elapsedTime === "number" && Number.isFinite(elapsedTime)
        ? elapsedTime
        : (internalTime += safeDt);
    internalTime = now;

    // Record player pose continuously so mirror_clone has immediate history when triggered
    if (playerCar && directives?.carBehavior !== "mirror_clone") {
      const px = readCarAxis(playerCar, "x");
      const py = readCarAxis(playerCar, "y");
      const pz = readCarAxis(playerCar, "z");
      if (Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz)) {
        const pyaw =
          typeof playerCar.yaw === "number" && Number.isFinite(playerCar.yaw) ? playerCar.yaw : 0;
        pushPose(now, px, py, pz, pyaw);
      }
    }

    // Binary painted gate always visible while Volta 8 is active
    gateMesh.visible = true;

    // Reset all anomaly visuals deterministically when anomalyId is null
    if (!directives || directives.anomalyId == null) {
      checkerMesh.visible = false;
      mirrorMesh.visible = false;
      return;
    }

    if (directives.checkerOverlay) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 6.0);
      checkerMat.opacity = 0.48 + 0.36 * pulse;
      checkerMesh.visible = true;
    } else {
      checkerMesh.visible = false;
    }

    if (directives.carBehavior === "mirror_clone" && playerCar) {
      applyMirrorPose(playerCar, now);
    } else {
      mirrorMesh.visible = false;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    active = false;
    checkerMesh.visible = false;
    mirrorMesh.visible = false;
    gateMesh.visible = false;
    resetPoseBuffer();
    group.parent?.remove(group);
    gateGeo.dispose();
    gateMat.dispose();
    checkerGeo.dispose();
    checkerMat.dispose();
    checkerTexture?.dispose();
    mirrorGeo.dispose();
    mirrorMat.dispose();
  }

  return {
    group,
    setActive,
    getEnvOverrides,
    update,
    dispose,
  };
}
