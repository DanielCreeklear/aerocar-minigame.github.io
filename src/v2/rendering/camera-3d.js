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
    currentLateralLag: 0,
    currentPitchDip: 0,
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
    camRig.launchKickTimer = 0.42;
  }
  camRig.lastPhase = phase;
  camRig.launchKickTimer = Math.max(0, camRig.launchKickTimer - dt);

  const { camera } = camRig;
  camera.clearViewOffset();

  const speedRatio = clamp(playerCar.speed / 90, 0, 1.15);
  const fwdX = Math.sin(playerCar.yaw);
  const fwdZ = -Math.cos(playerCar.yaw);

  // Follow actual velocity vector partially so cornering slides & counter-steer read clearly
  const velYaw = playerCar.speed > 6 ? Math.atan2(playerCar.vx, -playerCar.vz) : playerCar.yaw;
  let slipDiff = velYaw - playerCar.yaw;
  while (slipDiff > Math.PI) slipDiff -= Math.PI * 2;
  while (slipDiff < -Math.PI) slipDiff += Math.PI * 2;
  const inertiaYaw = playerCar.yaw + slipDiff * 0.55;

  const aheadSample = sampleTrackAtS(track, playerCar.s + 16 + speedRatio * 12);
  const trackYaw = Math.atan2(aheadSample.tangent.x, -aheadSample.tangent.z);
  let yawDiff = trackYaw - inertiaYaw;
  while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
  while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

  const targetYaw = inertiaYaw + clamp(yawDiff * 0.25, -0.28, 0.28);
  const camFwdX = Math.sin(targetYaw);
  const camFwdZ = -Math.cos(targetYaw);
  const camRightX = Math.cos(targetYaw);
  const camRightZ = Math.sin(targetYaw);

  // RRT4-style lateral camera swing: car shifts slightly across frame on turn-in and slides
  const desiredLatLag =
    clamp(-playerCar.steerInput * 0.46 + playerCar.slipAngle * 1.9, -0.82, 0.82) *
    clamp(speedRatio * 1.25, 0.15, 1.0);
  camRig.currentLateralLag +=
    (desiredLatLag - camRig.currentLateralLag) * (1 - Math.exp(-7.5 * dt));

  const desiredDip = playerCar.isBraking ? -0.14 : playerCar.isBoosting ? 0.08 : 0;
  camRig.currentPitchDip += (desiredDip - camRig.currentPitchDip) * (1 - Math.exp(-9 * dt));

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
      camRig.launchKickTimer > 0 ? Math.sin((camRig.launchKickTimer / 0.42) * Math.PI) * 1.5 : 0;
    const distance =
      5.95 +
      kickOffset +
      speedRatio * 0.85 -
      (playerCar.isBraking ? 0.58 : 0) +
      (playerCar.isBoosting ? 0.48 : 0);
    const height = 2.22 + speedRatio * 0.14 + camRig.currentPitchDip;

    targetPos.set(
      playerCar.x - camFwdX * distance + camRightX * camRig.currentLateralLag,
      playerCar.y + height,
      playerCar.z - camFwdZ * distance + camRightZ * camRig.currentLateralLag,
    );
    targetLookAt.set(
      playerCar.x + camFwdX * 14 + fwdX * 4 - camRightX * (camRig.currentLateralLag * 0.35),
      playerCar.y + 0.92,
      playerCar.z + camFwdZ * 14 + fwdZ * 4 - camRightZ * (camRig.currentLateralLag * 0.35),
    );
  }

  if (!camRig.initialized) {
    camRig.currentPos.copy(targetPos);
    camRig.currentLookAt.copy(targetLookAt);
    camRig.initialized = true;
  } else {
    const posLerp = 1 - Math.exp(-(camRig.mode === "hood" ? 28 : 10.5) * dt);
    const lookLerp = 1 - Math.exp(-14 * dt);
    camRig.currentPos.lerp(targetPos, posLerp);
    camRig.currentLookAt.lerp(targetLookAt, lookLerp);
  }

  const kerbOsc = Math.sin(elapsedTime * 58) * 0.65 + Math.cos(elapsedTime * 97) * 0.35;
  const kerbShake = playerCar.kerbIntensity > 0 ? kerbOsc * 0.048 * playerCar.kerbIntensity : 0;
  const hitIntensity = Math.max(playerCar.wallHitTimer || 0, playerCar.carHitTimer || 0);
  const hitShakeY =
    hitIntensity > 0
      ? (Math.sin(elapsedTime * 72) * 0.6 + Math.cos(elapsedTime * 113) * 0.4) * 0.18 * hitIntensity
      : 0;
  const hitShakeX = hitIntensity > 0 ? Math.sin(elapsedTime * 89) * 0.12 * hitIntensity : 0;

  camera.position.copy(camRig.currentPos);
  camera.position.x += camRightX * hitShakeX;
  camera.position.z += camRightZ * hitShakeX;
  camera.position.y += kerbShake + hitShakeY;
  camera.lookAt(camRig.currentLookAt);

  const targetRoll = clamp(-playerCar.roll * 0.72 + playerCar.steerInput * 0.012, -0.05, 0.05);
  camRig.currentRoll += (targetRoll - camRig.currentRoll) * (1 - Math.exp(-8.5 * dt));
  camera.rotateZ(camRig.currentRoll);

  const apexPunch = (playerCar.apexXFlashTimer || 0) > 0.72 ? 2.0 : 0;
  const targetFov = 58 + speedRatio * 9 + (playerCar.isBoosting ? 4.2 : 0) + apexPunch;
  camRig.currentFov += (targetFov - camRig.currentFov) * (1 - Math.exp(-7 * dt));
  if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
    camera.fov = camRig.currentFov;
    camera.updateProjectionMatrix();
  }
}
