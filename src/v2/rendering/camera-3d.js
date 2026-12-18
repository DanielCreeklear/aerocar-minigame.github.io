import * as THREE from "three";
import { clamp } from "../../utils/math.js";
import { sampleTrackAtS } from "../tracks/geometry.js";

export function createChaseCamera(aspect = 16 / 9, initialMode = "chase") {
  const camera = new THREE.PerspectiveCamera(58, aspect, 0.4, 2800);
  return {
    camera,
    mode: initialMode === "hood" ? "hood" : "chase",
    currentPos: new THREE.Vector3(0, 3, 150),
    currentLookAt: new THREE.Vector3(0, 1, 130),
    currentFov: 58,
    currentRoll: 0,
    initialized: false,
  };
}

export function toggleCameraMode(camRig) {
  camRig.mode = camRig.mode === "chase" ? "hood" : "chase";
  return camRig.mode;
}

export function updateChaseCamera(camRig, playerCar, track, dt, elapsedTime) {
  const { camera } = camRig;
  const speedRatio = clamp(playerCar.speed / 90, 0, 1.15);

  const fwdX = Math.sin(playerCar.yaw);
  const fwdZ = -Math.cos(playerCar.yaw);

  const aheadSample = sampleTrackAtS(track, playerCar.s + 18 + speedRatio * 12);
  const trackYaw = Math.atan2(aheadSample.tangent.x, -aheadSample.tangent.z);
  let yawDiff = trackYaw - playerCar.yaw;
  while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
  while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

  const targetYaw = playerCar.yaw + clamp(yawDiff * 0.35, -0.35, 0.35);
  const camFwdX = Math.sin(targetYaw);
  const camFwdZ = -Math.cos(targetYaw);

  const targetPos = new THREE.Vector3();
  const targetLookAt = new THREE.Vector3();

  if (camRig.mode === "hood") {
    targetPos.set(playerCar.x + fwdX * 0.4, playerCar.y + 1.02, playerCar.z + fwdZ * 0.4);
    targetLookAt.set(playerCar.x + fwdX * 28, playerCar.y + 0.95, playerCar.z + fwdZ * 28);
  } else {
    const distance =
      6.2 +
      speedRatio * 0.95 -
      (playerCar.isBraking ? 0.55 : 0) +
      (playerCar.isBoosting ? 0.45 : 0);
    const height = 2.35 + speedRatio * 0.15;

    targetPos.set(
      playerCar.x - camFwdX * distance,
      playerCar.y + height,
      playerCar.z - camFwdZ * distance,
    );
    targetLookAt.set(
      playerCar.x + camFwdX * 16 + fwdX * 4,
      playerCar.y + 0.95,
      playerCar.z + camFwdZ * 16 + fwdZ * 4,
    );
  }

  if (!camRig.initialized) {
    camRig.currentPos.copy(targetPos);
    camRig.currentLookAt.copy(targetLookAt);
    camRig.initialized = true;
  } else {
    const posLerp = 1 - Math.exp(-(camRig.mode === "hood" ? 28 : 11) * dt);
    const lookLerp = 1 - Math.exp(-14 * dt);
    camRig.currentPos.lerp(targetPos, posLerp);
    camRig.currentLookAt.lerp(targetLookAt, lookLerp);
  }

  const kerbShake =
    playerCar.kerbIntensity > 0 ? Math.sin(elapsedTime * 55) * 0.04 * playerCar.kerbIntensity : 0;
  const hitShake =
    playerCar.wallHitTimer > 0 || playerCar.carHitTimer > 0
      ? Math.sin(elapsedTime * 70) * 0.16 * Math.max(playerCar.wallHitTimer, playerCar.carHitTimer)
      : 0;

  camera.position.copy(camRig.currentPos);
  camera.position.y += kerbShake + hitShake;
  camera.lookAt(camRig.currentLookAt);

  const targetRoll = clamp(-playerCar.roll * 0.35, -0.032, 0.032);
  camRig.currentRoll += (targetRoll - camRig.currentRoll) * (1 - Math.exp(-8 * dt));
  camera.rotateZ(camRig.currentRoll);

  const targetFov = 58 + speedRatio * 8 + (playerCar.isBoosting ? 3.5 : 0);
  camRig.currentFov += (targetFov - camRig.currentFov) * (1 - Math.exp(-6 * dt));
  if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
    camera.fov = camRig.currentFov;
    camera.updateProjectionMatrix();
  }
}
