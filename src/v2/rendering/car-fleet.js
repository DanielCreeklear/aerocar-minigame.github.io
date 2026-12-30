import { wrapAngle } from "../../utils/math.js";
import { sampleTrackAtS } from "../tracks/geometry.js";
import { createFormulaCarMesh, updateFormulaCarVisual } from "./formula-car-3d.js";

function fillInterpolatedPose(car, alpha, target) {
  if (alpha >= 0.999 || car.prevX === undefined) return car;

  target.x = car.prevX + (car.x - car.prevX) * alpha;
  target.y = car.prevY + (car.y - car.prevY) * alpha;
  target.z = car.prevZ + (car.z - car.prevZ) * alpha;
  target.yaw = (car.prevYaw ?? car.yaw) + wrapAngle(car.yaw - (car.prevYaw ?? car.yaw)) * alpha;
  target.pitch = (car.prevPitch ?? car.pitch) + (car.pitch - (car.prevPitch ?? car.pitch)) * alpha;
  target.roll = (car.prevRoll ?? car.roll) + (car.roll - (car.prevRoll ?? car.roll)) * alpha;
  target.wheelSpin =
    (car.prevWheelSpin ?? car.wheelSpin) +
    wrapAngle(car.wheelSpin - (car.prevWheelSpin ?? car.wheelSpin)) * alpha;
  return target;
}

// The pool is bounded by the team catalog. Reuse meshes across menu, retries and practice.
export function createCarFleet(scene, { compactRivals = false, quality = {}, playerLivery } = {}) {
  const pool = new Map();
  const active = new Map();
  let ghost;

  function acquire(team, role) {
    const key = role + ":" + team;
    if (!pool.has(key)) {
      const rig = createFormulaCarMesh(team, role === "player", {
        ghostMode: role === "ghost",
        compact: compactRivals && role === "rival",
        quality,
      });
      if (role === "player" && playerLivery?.teamId === team) rig.setLivery(playerLivery);
      pool.set(key, rig);
    }
    const rig = pool.get(key);
    scene.add(rig.root);
    return rig;
  }

  function syncCars(cars) {
    for (const rig of active.values()) scene.remove(rig.root);
    active.clear();
    if (ghost) scene.remove(ghost.root);
    ghost = null;
    for (const car of cars) {
      const rig = acquire(car.teamId, car.isPlayer ? "player" : "rival");
      // Inherit current simulation fields; only interpolated coordinates need writes.
      rig.pose = Object.create(car);
      rig.susp.lastTime = null;
      rig.shadeTime = null;
      rig.shade = 0;
      active.set(car.id, rig);
    }
  }

  function update(race, countdownState, blend, simTime) {
    const isMenu = countdownState.phase === "menu";
    const isCountdown = countdownState.phase === "countdown";
    let interpolatedPlayer = race.player;
    for (const car of race.cars) {
      const rig = active.get(car.id);
      if (!rig) continue;
      if (car.eliminated) {
        rig.root.visible = false;
        continue;
      }
      rig.root.visible = true;
      const scale = car.volta8Scale || 1;
      if (rig.root.scale.x !== scale) rig.root.scale.set(scale, scale, scale);
      const pose = fillInterpolatedPose(car, blend, rig.pose);
      if (car.isPlayer) interpolatedPlayer = pose;
      const sample = sampleTrackAtS(race.track, pose.s);
      updateFormulaCarVisual(
        rig,
        pose,
        sample,
        simTime,
        isCountdown,
        countdownState.beatPulse || 0,
      );
    }

    if (!isMenu && race.ghostSample) {
      ghost ??= acquire(race.player.teamId, "ghost");
      ghost.root.visible = true;
      updateFormulaCarVisual(ghost, race.ghostSample, null, race.elapsedTime, false);
    } else if (ghost) ghost.root.visible = false;
    return interpolatedPlayer;
  }

  function dispose() {
    const resources = new Set();
    for (const rig of pool.values()) {
      scene.remove(rig.root);
      rig.root.traverse((node) => {
        if (node.geometry) resources.add(node.geometry);
        if (!node.material) return;
        for (const mat of [node.material].flat()) {
          resources.add(mat);
          if (mat.map) resources.add(mat.map);
        }
      });
    }
    for (const resource of resources) resource.dispose();
    pool.clear();
    active.clear();
  }
  return { syncCars, update, dispose };
}
