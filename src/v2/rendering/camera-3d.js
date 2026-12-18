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
    menuAngle: 0.55,
    lastPhase: "menu",
    launchKickTimer: 0,
  };
}

export function toggleCameraMode(camRig) {
  camRig.mode = camRig.mode === "chase" ? "hood" : "chase";
  return camRig.mode;
}

function updateMenuShowcaseCamera(camRig, playerCar, dt, showcaseRect) {
  const { camera } = camRig;
  camRig.menuAngle = (camRig.menuAngle + dt * 0.32) % (Math.PI * 2);

  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(42 * 0.5));
  let radius = 7.4;
  if (showcaseRect && showcaseRect.vh > 0) {
    const horizSpanPerMeter = 2 * tanHalfV * (showcaseRect.width / showcaseRect.vh);
    const vertSpanPerMeter = 2 * tanHalfV * (showcaseRect.height / showcaseRect.vh);
    radius = Math.max(
      6.8,
      5.6 / Math.max(0.18, horizSpanPerMeter),
      2.5 / Math.max(0.18, vertSpanPerMeter),
    );
  }
  const height = radius * 0.28;
  const orbitYaw = playerCar.yaw + camRig.menuAngle;
  camera.position.set(
    playerCar.x + Math.sin(orbitYaw) * radius,
    playerCar.y + height,
    playerCar.z - Math.cos(orbitYaw) * radius,
  );
  camera.lookAt(playerCar.x, playerCar.y + 0.45, playerCar.z);

  if (Math.abs(camera.fov - 42) > 0.05) {
    camera.fov = 42;
    camera.updateProjectionMatrix();
  }

  if (showcaseRect && showcaseRect.vw > 0 && showcaseRect.vh > 0) {
    const cx = showcaseRect.left + showcaseRect.width * 0.5;
    const cy = showcaseRect.top + showcaseRect.height * 0.5;
    camera.setViewOffset(
      showcaseRect.vw,
      showcaseRect.vh,
      showcaseRect.vw * 0.5 - cx,
      showcaseRect.vh * 0.5 - cy,
      showcaseRect.vw,
      showcaseRect.vh,
    );
  } else {
    camera.clearViewOffset();
  }
}

export function updateChaseCamera(
  camRig,
  playerCar,
  track,
  dt,
  elapsedTime,
  phase = "racing",
  showcaseRect = null,
) {
  if (phase === "menu") {
    camRig.lastPhase = "menu";
    updateMenuShowcaseCamera(camRig, playerCar, dt, showcaseRect);
    camRig.initialized = false;
    return;
  }

  if (camRig.lastPhase === "countdown" && phase === "racing") {
    camRig.launchKickTimer = 0.36;
  }
  camRig.lastPhase = phase;
  camRig.launchKickTimer = Math.max(0, camRig.launchKickTimer - dt);

  const { camera } = camRig;
  camera.clearViewOffset();

  const speedRatio = clamp(playerCar.speed / 90, 0, 1.15);
  const fwdX = Math.sin(playerCar.yaw);
  const fwdZ = -Math.cos(playerCar.yaw);

  // Blend heading toward actual velocity vector during slides so drift angles read viscerally
  const velYaw = playerCar.speed > 6 ? Math.atan2(playerCar.vx, -playerCar.vz) : playerCar.yaw;
  let slipDiff = velYaw - playerCar.yaw;
  while (slipDiff > Math.PI) slipDiff -= Math.PI * 2;
  while (slipDiff < -Math.PI) slipDiff += Math.PI * 2;
  const inertiaYaw = playerCar.yaw + slipDiff * 0.45;

  const aheadSample = sampleTrackAtS(track, playerCar.s + 18 + speedRatio * 12);
  const trackYaw = Math.atan2(aheadSample.tangent.x, -aheadSample.tangent.z);
  let yawDiff = trackYaw - inertiaYaw;
  while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
  while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

  const targetYaw = inertiaYaw + clamp(yawDiff * 0.35, -0.35, 0.35);
  const camFwdX = Math.sin(targetYaw);
  const camFwdZ = -Math.cos(targetYaw);

  const targetPos = new THREE.Vector3();
  const targetLookAt = new THREE.Vector3();

  if (phase === "countdown" && camRig.mode !== "hood") {
    targetPos.set(playerCar.x - fwdX * 7.8, playerCar.y + 1.95, playerCar.z - fwdZ * 7.8);
    targetLookAt.set(playerCar.x + fwdX * 18, playerCar.y + 3.8, playerCar.z + fwdZ * 18);
  } else if (camRig.mode === "hood") {
    targetPos.set(playerCar.x + fwdX * 0.4, playerCar.y + 1.02, playerCar.z + fwdZ * 0.4);
    targetLookAt.set(playerCar.x + fwdX * 28, playerCar.y + 0.95, playerCar.z + fwdZ * 28);
  } else {
    const kickOffset =
      camRig.launchKickTimer > 0 ? Math.sin((camRig.launchKickTimer / 0.36) * Math.PI) * 1.35 : 0;
    const distance =
      6.2 +
      kickOffset +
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
    const posLerp = 1 - Math.exp(-(camRig.mode === "hood" ? 28 : 9.5) * dt);
    const lookLerp = 1 - Math.exp(-13 * dt);
    camRig.currentPos.lerp(targetPos, posLerp);
    camRig.currentLookAt.lerp(targetLookAt, lookLerp);
  }

  const kerbShake =
    playerCar.kerbIntensity > 0 ? Math.sin(elapsedTime * 55) * 0.045 * playerCar.kerbIntensity : 0;
  const hitShake =
    playerCar.wallHitTimer > 0 || playerCar.carHitTimer > 0
      ? Math.sin(elapsedTime * 70) * 0.16 * Math.max(playerCar.wallHitTimer, playerCar.carHitTimer)
      : 0;

  camera.position.copy(camRig.currentPos);
  camera.position.y += kerbShake + hitShake;
  camera.lookAt(camRig.currentLookAt);

  const targetRoll = clamp(-playerCar.roll * 0.55, -0.042, 0.042);
  camRig.currentRoll += (targetRoll - camRig.currentRoll) * (1 - Math.exp(-8 * dt));
  camera.rotateZ(camRig.currentRoll);

  const targetFov = 58 + speedRatio * 8 + (playerCar.isBoosting ? 3.5 : 0);
  camRig.currentFov += (targetFov - camRig.currentFov) * (1 - Math.exp(-6 * dt));
  if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
    camera.fov = camRig.currentFov;
    camera.updateProjectionMatrix();
  }
}
