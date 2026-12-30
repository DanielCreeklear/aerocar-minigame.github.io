import * as THREE from "three";

const TARGET_COLOR = 0xe63946;
const ALERT_COLOR = 0xff4d5a;

function isEndPhase(phase) {
  return (
    phase === "lost_audience" || phase === "lost_cut" || phase === "lost_sp" || phase === "won"
  );
}

function findCarById(cars, targetId) {
  if (!cars || targetId == null) return null;
  if (Array.isArray(cars)) {
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (car && car.id === targetId) return car;
    }
    return null;
  }
  if (typeof cars.get === "function") {
    return cars.get(targetId) ?? null;
  }
  return cars[targetId] ?? null;
}

function readCoord(car, axis) {
  if (typeof car[axis] === "number" && Number.isFinite(car[axis])) {
    return car[axis];
  }
  const pos = car.position;
  if (pos && typeof pos[axis] === "number" && Number.isFinite(pos[axis])) {
    return pos[axis];
  }
  return NaN;
}

/**
 * Lightweight broadcast visual controller for CORTE AO VIVO ("live_cut").
 * Uses a dynamic group "live-cut-fx" with at most 2 draw calls (<= 3 budget):
 * - Low ground target ring under the current on-target car
 * - Subtle outer alert ring pulse when the player is on target
 */
export function createLiveCutVisuals(scene) {
  const group = new THREE.Group();
  group.name = "live-cut-fx";
  group.visible = false;

  // 1) Low ground target ring under the active onTarget car (no floating cone)
  const targetRingGeo = new THREE.RingGeometry(2.15, 2.75, 32);
  targetRingGeo.rotateX(-Math.PI / 2);
  const targetRingMat = new THREE.MeshBasicMaterial({
    color: TARGET_COLOR,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const targetRing = new THREE.Mesh(targetRingGeo, targetRingMat);
  targetRing.name = "live-cut-target-ring";
  targetRing.castShadow = false;
  targetRing.receiveShadow = false;
  targetRing.visible = false;
  targetRing.renderOrder = 3;
  group.add(targetRing);

  // 2) Subtle outer alert ring pulse when the player is the active target
  const alertRingGeo = new THREE.RingGeometry(2.85, 3.2, 32);
  alertRingGeo.rotateX(-Math.PI / 2);
  const alertRingMat = new THREE.MeshBasicMaterial({
    color: ALERT_COLOR,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const alertRing = new THREE.Mesh(alertRingGeo, alertRingMat);
  alertRing.name = "live-cut-player-alert-ring";
  alertRing.castShadow = false;
  alertRing.receiveShadow = false;
  alertRing.visible = false;
  alertRing.renderOrder = 4;
  group.add(alertRing);

  if (scene && typeof scene.add === "function") {
    scene.add(group);
  }

  let active = false;
  let disposed = false;
  let pulsePhase = 0;

  function hideAll() {
    targetRing.visible = false;
    alertRing.visible = false;
  }

  function setActive(nextActive) {
    if (disposed) return;
    active = Boolean(nextActive);
    group.visible = active;
    if (!active) {
      hideAll();
      pulsePhase = 0;
    }
  }

  function update({ model, cars, dt = 0 } = {}) {
    if (disposed || !active || !model || isEndPhase(model.phase)) {
      hideAll();
      return;
    }

    const safeDt = typeof dt === "number" && Number.isFinite(dt) && dt > 0 ? dt : 0;
    const isUrgent = Boolean(model.warningActive);
    const isCutPhase = model.phase === "cut";
    const pulseRate = isUrgent ? 9.0 : isCutPhase ? 4.8 : 2.6;
    pulsePhase += safeDt * pulseRate;
    if (pulsePhase > Math.PI * 200) {
      pulsePhase %= Math.PI * 2;
    }

    const targetId = model.onTargetCarId ?? null;
    const targetCar = findCarById(cars, targetId);
    if (!targetCar || targetCar.eliminated) {
      hideAll();
      return;
    }

    const tx = readCoord(targetCar, "x");
    const ty = readCoord(targetCar, "y");
    const tz = readCoord(targetCar, "z");
    if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(tz)) {
      hideAll();
      return;
    }

    const wave = 0.5 + 0.5 * Math.sin(pulsePhase);
    targetRing.position.set(tx, ty + 0.08, tz);
    if (isUrgent || isCutPhase) {
      const scale = 1.0 + (isUrgent ? 0.14 : 0.07) * wave;
      targetRing.scale.set(scale, 1, scale);
      targetRingMat.opacity = isUrgent ? 0.42 + 0.48 * wave : 0.3 + 0.36 * wave;
    } else {
      targetRing.scale.set(1, 1, 1);
      targetRingMat.opacity = 0.22 + 0.12 * wave;
    }
    targetRing.visible = true;

    if (model.isPlayerOnTarget === true) {
      const alertWave = 0.5 + 0.5 * Math.sin(pulsePhase * (isUrgent ? 1.35 : 1.0) + 0.8);
      const alertScale = 1.0 + 0.22 * alertWave;
      alertRing.position.set(tx, ty + 0.085, tz);
      alertRing.scale.set(alertScale, 1, alertScale);
      alertRingMat.opacity = (isUrgent ? 0.52 : 0.28) * (1.0 - 0.55 * alertWave);
      alertRing.visible = true;
    } else {
      alertRing.visible = false;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    active = false;
    hideAll();
    group.parent?.remove(group);
    targetRingGeo.dispose();
    targetRingMat.dispose();
    alertRingGeo.dispose();
    alertRingMat.dispose();
  }

  return {
    group,
    setActive,
    update,
    dispose,
  };
}
