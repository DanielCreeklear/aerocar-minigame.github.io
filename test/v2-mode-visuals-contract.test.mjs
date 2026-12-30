import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { createTrack } from "../src/v2/tracks/index.js";
import { createLiveCutVisuals } from "../src/v2/rendering/live-cut-visuals.js";
import { createVolta8Visuals } from "../src/v2/rendering/volta8-visuals.js";

function assertGeometryFinite(geometry, label) {
  assert.ok(geometry, `${label} geometry should exist`);
  const pos = geometry.getAttribute("position");
  assert.ok(pos && pos.count > 0, `${label} should have vertices`);

  for (const attrName of Object.keys(geometry.attributes)) {
    const attr = geometry.getAttribute(attrName);
    for (let i = 0; i < attr.array.length; i++) {
      assert.ok(
        Number.isFinite(attr.array[i]),
        `${label} attribute "${attrName}" contains non-finite value at index ${i}`,
      );
    }
  }
}

function countMeshes(group) {
  let count = 0;
  group.traverse((obj) => {
    if (obj.isMesh) count++;
  });
  return count;
}

function countVisibleMeshes(group) {
  if (!group.visible) return 0;
  let count = 0;
  group.traverse((obj) => {
    if (obj.isMesh && obj.visible) count++;
  });
  return count;
}

test("live-cut-fx stays within <= 3 meshes/draw calls and animates target rings safely", () => {
  const scene = new Scene();
  const visuals = createLiveCutVisuals(scene);
  const fxGroup = scene.getObjectByName("live-cut-fx");

  assert.ok(fxGroup, "live-cut-fx group should be attached to scene");
  assert.equal(fxGroup.visible, false, "live-cut-fx starts hidden");
  assert.ok(countMeshes(fxGroup) <= 3, "live-cut-fx must have <= 3 meshes total");

  fxGroup.traverse((obj) => {
    if (obj.isMesh) {
      assert.equal(obj.castShadow, false, `${obj.name} must not cast shadows`);
      assert.equal(obj.receiveShadow, false, `${obj.name} must not receive shadows`);
      assert.equal(obj.material.depthWrite, false, `${obj.name} must use depthWrite: false`);
      assert.equal(obj.geometry.type, "RingGeometry", `${obj.name} should be low RingGeometry`);
    }
  });

  const cars = [
    { id: "player", x: 0, y: 0, z: 10, yaw: 0, eliminated: false },
    { id: "r1", x: 2, y: 0, z: -4, yaw: 0, eliminated: false },
  ];

  visuals.setActive(true);
  assert.equal(fxGroup.visible, true);

  // Rival on target during cut phase: only target ring visible
  visuals.update({
    model: {
      phase: "cut",
      warningActive: false,
      onTargetCarId: "r1",
      isPlayerOnTarget: false,
    },
    cars,
    dt: 0.016,
  });
  assert.equal(countVisibleMeshes(fxGroup), 1);

  // Player on target during warning window: both rings visible (still <= 3)
  visuals.update({
    model: {
      phase: "cut",
      warningActive: true,
      onTargetCarId: "player",
      isPlayerOnTarget: true,
    },
    cars,
    dt: 0.05,
  });
  const targetRing = fxGroup.getObjectByName("live-cut-target-ring");
  const alertRing = fxGroup.getObjectByName("live-cut-player-alert-ring");
  assert.ok(targetRing.visible);
  assert.ok(alertRing.visible);
  assert.equal(targetRing.material.color.getHex(), 0xe63946);
  assert.ok(countVisibleMeshes(fxGroup) <= 3);
  assert.ok(Number.isFinite(targetRing.position.x) && targetRing.position.y > 0);
  assert.ok(targetRing.position.y < 0.25, "target ring must hug the ground");

  // Verify pulse changes opacity/scale across frames
  const opacity0 = targetRing.material.opacity;
  visuals.update({
    model: {
      phase: "cut",
      warningActive: true,
      onTargetCarId: "player",
      isPlayerOnTarget: true,
    },
    cars,
    dt: 0.18,
  });
  assert.notEqual(targetRing.material.opacity, opacity0, "ring should pulse during warning");

  // End phase hides rings cleanly
  visuals.update({
    model: {
      phase: "lost_cut",
      warningActive: false,
      onTargetCarId: "player",
      isPlayerOnTarget: true,
    },
    cars,
    dt: 0.016,
  });
  assert.equal(countVisibleMeshes(fxGroup), 0);

  // Dispose is clean and idempotent
  assert.doesNotThrow(() => visuals.dispose());
  assert.equal(scene.getObjectByName("live-cut-fx"), undefined);
  assert.doesNotThrow(() => visuals.dispose());
});

test("volta8-fx builds valid geometries on aurora-prototype with upward winding and <= 3 draw calls", () => {
  const track = createTrack("aurora-prototype");
  const scene = new Scene();
  const visuals = createVolta8Visuals(scene, track);
  const fxGroup = scene.getObjectByName("volta8-fx");

  assert.ok(fxGroup, "volta8-fx group should be attached to scene");
  assert.equal(fxGroup.visible, false, "volta8-fx starts hidden");
  assert.ok(countMeshes(fxGroup) <= 3, "volta8-fx total meshes must be <= 3");

  const gateMesh = fxGroup.getObjectByName("volta8-binary-gate");
  const checkerMesh = fxGroup.getObjectByName("volta8-checker-grid");
  const mirrorMesh = fxGroup.getObjectByName("volta8-mirror-clone");

  assert.ok(gateMesh && checkerMesh && mirrorMesh);
  assertGeometryFinite(gateMesh.geometry, "volta8-binary-gate");
  assertGeometryFinite(checkerMesh.geometry, "volta8-checker-grid");
  assertGeometryFinite(mirrorMesh.geometry, "volta8-mirror-clone");

  // Gate bounds: positive width matching track (~14m), y above road (0.04)
  gateMesh.geometry.computeBoundingBox();
  const gateBox = gateMesh.geometry.boundingBox;
  assert.ok(gateBox.max.x - gateBox.min.x >= 13.0, "gate width should match track width");
  assert.ok(gateBox.min.y > 0.0, "gate must sit strictly above road surface");
  assert.ok(gateBox.max.y < 0.2, "gate should stay flat on the straight road");

  // Gate winding check: every triangle geometric normal points upward (+Y)
  const gPos = gateMesh.geometry.getAttribute("position");
  const v0 = new Vector3();
  const v1 = new Vector3();
  const v2 = new Vector3();
  const e1 = new Vector3();
  const e2 = new Vector3();
  const triN = new Vector3();
  for (let i = 0; i < gPos.count; i += 3) {
    v0.fromBufferAttribute(gPos, i);
    v1.fromBufferAttribute(gPos, i + 1);
    v2.fromBufferAttribute(gPos, i + 2);
    e1.subVectors(v1, v0);
    e2.subVectors(v2, v0);
    triN.crossVectors(e1, e2);
    assert.ok(triN.y > 0, `gate triangle ${i / 3} must wind outward facing +Y`);
  }

  // Gate vertex colors must include green (left) and red (right)
  const gCol = gateMesh.geometry.getAttribute("color");
  let sawGreen = false;
  let sawRed = false;
  for (let i = 0; i < gCol.count; i++) {
    const r = gCol.getX(i);
    const g = gCol.getY(i);
    if (g > r * 1.5) sawGreen = true;
    if (r > g * 1.5) sawRed = true;
  }
  assert.ok(sawGreen, "gate should have green left lane vertices");
  assert.ok(sawRed, "gate should have red right lane vertices");

  // Checker grid bounds: valid positive width & above asphalt even without DOM canvas
  checkerMesh.geometry.computeBoundingBox();
  const checkerBox = checkerMesh.geometry.boundingBox;
  assert.ok(checkerBox.max.x - checkerBox.min.x >= 12.0, "checker width should be positive");
  assert.ok(checkerBox.min.y > 0.0, "checker decal must sit above road surface");

  // Mirror clone casts/receives no shadows
  assert.equal(mirrorMesh.castShadow, false);
  assert.equal(mirrorMesh.receiveShadow, false);

  // Active draw calls <= 3 across every single anomaly state (Gate H5)
  visuals.setActive(true);
  const states = [
    { anomalyId: null, checkerOverlay: false, carBehavior: null },
    { anomalyId: "checker_grid", checkerOverlay: true, carBehavior: null },
    { anomalyId: "mirror_clone", checkerOverlay: false, carBehavior: "mirror_clone" },
    { anomalyId: "red_rain", checkerOverlay: false, carBehavior: null },
    { anomalyId: "blackout_night", checkerOverlay: false, carBehavior: null },
    { anomalyId: "eclipse_sky", checkerOverlay: false, carBehavior: null },
  ];
  const playerCar = { x: 0, y: 0, z: 0, yaw: 0 };
  for (const directives of states) {
    visuals.update({ directives, playerCar, rivalCars: [], elapsedTime: 1.0, dt: 0.016 });
    const visible = countVisibleMeshes(fxGroup);
    assert.ok(
      visible <= 3,
      `visible meshes (${visible}) exceeded 3 for anomaly ${directives.anomalyId}`,
    );
  }

  assert.doesNotThrow(() => visuals.dispose());
  assert.equal(scene.getObjectByName("volta8-fx"), undefined);
  assert.doesNotThrow(() => visuals.dispose());
});

test("volta8 getEnvOverrides guarantees 100% neutral reset when anomalyId is null (Gate H1)", () => {
  const track = createTrack("aurora-prototype");
  const scene = new Scene();
  const visuals = createVolta8Visuals(scene, track);

  assert.deepStrictEqual(
    visuals.getEnvOverrides({
      anomalyId: null,
      rainTint: "#d91f2e",
      rainDirection: -1,
      rainForceActive: true,
      skyMode: "eclipse",
    }),
    {
      rainTint: null,
      rainDirection: 1,
      rainForceActive: false,
      skyMode: null,
    },
  );

  assert.deepStrictEqual(visuals.getEnvOverrides(null), {
    rainTint: null,
    rainDirection: 1,
    rainForceActive: false,
    skyMode: null,
  });

  assert.deepStrictEqual(
    visuals.getEnvOverrides({
      anomalyId: "red_rain",
      rainTint: "#d91f2e",
      rainDirection: 1,
      rainForceActive: true,
      skyMode: null,
    }),
    {
      rainTint: "#d91f2e",
      rainDirection: 1,
      rainForceActive: true,
      skyMode: null,
    },
  );

  assert.deepStrictEqual(
    visuals.getEnvOverrides({
      anomalyId: "upward_rain",
      rainTint: null,
      rainDirection: -1,
      rainForceActive: true,
      skyMode: "blackout",
    }),
    {
      rainTint: null,
      rainDirection: -1,
      rainForceActive: true,
      skyMode: "blackout",
    },
  );

  visuals.dispose();
});

test("mirror_clone trails player smoothly through circular pose buffer without NaN", () => {
  const track = createTrack("aurora-prototype");
  const scene = new Scene();
  const visuals = createVolta8Visuals(scene, track);
  const mirrorMesh = scene.getObjectByName("volta8-mirror-clone");

  visuals.setActive(true);
  const directives = {
    anomalyId: "mirror_clone",
    checkerOverlay: false,
    carBehavior: "mirror_clone",
  };

  // Advance player along -Z at 30 m/s for 0.6s (yaw = 0 -> forward is -Z)
  let t = 0;
  const dt = 0.05;
  for (let i = 0; i <= 12; i++) {
    t = i * dt;
    const playerCar = { x: Math.sin(t * 2) * 0.8, y: 0.1, z: 40 - 30 * t, yaw: 0.05 * t };
    visuals.update({ directives, playerCar, rivalCars: [], elapsedTime: t, dt });

    assert.equal(mirrorMesh.visible, true);
    assert.ok(Number.isFinite(mirrorMesh.position.x));
    assert.ok(Number.isFinite(mirrorMesh.position.y));
    assert.ok(Number.isFinite(mirrorMesh.position.z));
    assert.ok(Number.isFinite(mirrorMesh.rotation.y));
  }

  // At t=0.6s player is at z=22. Delayed ~0.4s pose is t=0.2s -> z=34 (12m behind).
  const expectedZ = 40 - 30 * 0.2;
  assert.ok(
    Math.abs(mirrorMesh.position.z - expectedZ) < 0.5,
    `expected mirror clone near z=${expectedZ}, got ${mirrorMesh.position.z}`,
  );
  assert.ok(mirrorMesh.position.z > 22, "mirror clone must trail behind player");

  // Switching back to normal hides mirror_clone and checker_grid immediately
  visuals.update({
    directives: { anomalyId: null, checkerOverlay: false, carBehavior: null },
    playerCar: { x: 0, y: 0, z: 20, yaw: 0 },
    rivalCars: [],
    elapsedTime: 0.65,
    dt,
  });
  assert.equal(mirrorMesh.visible, false);

  visuals.dispose();
});
