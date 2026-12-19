import * as THREE from "three";
import { clamp, wrapAngle } from "../../utils/math.js";
import { sampleTrackAtS } from "../tracks/geometry.js";

export function createChaseCamera(aspect = 16 / 9, initialMode = "chase") {
  const camera = new THREE.PerspectiveCamera(58, aspect, 0.4, 2800);
  return {
    camera,
    mode: initialMode === "hood" ? "hood" : "chase",
    currentPos: new THREE.Vector3(0, 3, 150),
    currentLookAt: new THREE.Vector3(0, 1, 130),
    smoothCamYaw: 0,
    smoothLookYaw: 0,
    smoothDist: 5.95,
    smoothHeight: 2.2,
    currentFov: 58,
    currentRoll: 0,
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

  // Follow actual car velocity partially while smoothly anticipating corners without whipping laterally
  const velYaw = playerCar.speed > 6 ? Math.atan2(playerCar.vx, -playerCar.vz) : playerCar.yaw;
  const slipDiff = wrapAngle(velYaw - playerCar.yaw);
  const inertiaYaw = playerCar.yaw + slipDiff * 0.35;

  const aheadSample = sampleTrackAtS(track, playerCar.s + 16 + speedRatio * 10);
  const trackYaw = Math.atan2(aheadSample.tangent.x, -aheadSample.tangent.z);
  const yawDiff = wrapAngle(trackYaw - inertiaYaw);

  const targetCamYaw = inertiaYaw + clamp(yawDiff * 0.14, -0.14, 0.14);
  const targetLookYaw = playerCar.yaw + clamp(yawDiff * 0.22, -0.22, 0.22);

  const desiredDip = playerCar.isBraking ? -0.12 : playerCar.isBoosting ? 0.06 : 0;
  camRig.currentPitchDip += (desiredDip - camRig.currentPitchDip) * (1 - Math.exp(-8.5 * dt));

  if (!camRig.initialized) {
    camRig.smoothCamYaw = targetCamYaw;
    camRig.smoothLookYaw = targetLookYaw;
    camRig.smoothDist = phase === "countdown" ? 7.6 : 5.95;
    camRig.smoothHeight = phase === "countdown" ? 1.95 : 2.22;
    camRig.initialized = true;
  }

  let camRightX = Math.cos(camRig.smoothCamYaw);
  let camRightZ = Math.sin(camRig.smoothCamYaw);
  const targetPos = new THREE.Vector3();
  const targetLookAt = new THREE.Vector3();

  if (phase === "countdown" && camRig.mode !== "hood") {
    camRig.smoothCamYaw =
      camRig.smoothCamYaw +
      wrapAngle(playerCar.yaw - camRig.smoothCamYaw) * (1 - Math.exp(-8 * dt));
    camRig.smoothLookYaw =
      camRig.smoothLookYaw +
      wrapAngle(playerCar.yaw - camRig.smoothLookYaw) * (1 - Math.exp(-8 * dt));
    camRig.smoothDist += (7.6 - camRig.smoothDist) * (1 - Math.exp(-8 * dt));
    camRig.smoothHeight += (1.95 - camRig.smoothHeight) * (1 - Math.exp(-8 * dt));
    const sy = Math.sin(camRig.smoothCamYaw);
    const cz = -Math.cos(camRig.smoothCamYaw);
    targetPos.set(
      playerCar.x - sy * camRig.smoothDist,
      playerCar.y + camRig.smoothHeight,
      playerCar.z - cz * camRig.smoothDist,
    );
    targetLookAt.set(playerCar.x + sy * 18, playerCar.y + 3.8, playerCar.z + cz * 18);
  } else if (camRig.mode === "hood") {
    targetPos.set(playerCar.x + fwdX * 0.42, playerCar.y + 1.0, playerCar.z + fwdZ * 0.42);
    targetLookAt.set(playerCar.x + fwdX * 28, playerCar.y + 0.94, playerCar.z + fwdZ * 28);
  } else {
    const kickOffset =
      camRig.launchKickTimer > 0 ? Math.sin((camRig.launchKickTimer / 0.42) * Math.PI) * 1.2 : 0;
    const goalDist =
      5.85 +
      kickOffset +
      speedRatio * 0.85 -
      (playerCar.isBraking ? 0.52 : 0) +
      (playerCar.isBoosting ? 0.45 : 0);
    const goalHeight = 2.18 + speedRatio * 0.12 + camRig.currentPitchDip;

    camRig.smoothCamYaw += wrapAngle(targetCamYaw - camRig.smoothCamYaw) * (1 - Math.exp(-10 * dt));
    camRig.smoothLookYaw +=
      wrapAngle(targetLookYaw - camRig.smoothLookYaw) * (1 - Math.exp(-13 * dt));
    camRig.smoothDist += (goalDist - camRig.smoothDist) * (1 - Math.exp(-8 * dt));
    camRig.smoothHeight += (goalHeight - camRig.smoothHeight) * (1 - Math.exp(-8.5 * dt));

    const cx = Math.sin(camRig.smoothCamYaw);
    const cz = -Math.cos(camRig.smoothCamYaw);
    const lx = Math.sin(camRig.smoothLookYaw);
    const lz = -Math.cos(camRig.smoothLookYaw);
    camRightX = Math.cos(camRig.smoothCamYaw);
    camRightZ = Math.sin(camRig.smoothCamYaw);

    targetPos.set(
      playerCar.x - cx * camRig.smoothDist,
      playerCar.y + camRig.smoothHeight,
      playerCar.z - cz * camRig.smoothDist,
    );
    targetLookAt.set(playerCar.x + lx * 15, playerCar.y + 0.92, playerCar.z + lz * 15);
  }

  camRig.currentPos.copy(targetPos);
  camRig.currentLookAt.copy(targetLookAt);

  const kerbShake =
    playerCar.kerbIntensity > 0 ? Math.sin(elapsedTime * 24) * 0.012 * playerCar.kerbIntensity : 0;
  const hitIntensity = Math.max(playerCar.wallHitTimer || 0, playerCar.carHitTimer || 0);
  const hitSideKick = (playerCar.hitRollImpulse || 0) * 4.8;
  const hitBackKick = Math.abs(playerCar.hitPitchImpulse || 0) * 8.5 + hitIntensity * 0.22;
  const hitBounceY = hitIntensity > 0 ? Math.sin(elapsedTime * 36) * 0.08 * hitIntensity : 0;

  camera.position.copy(camRig.currentPos);
  camera.position.x += camRightX * hitSideKick - Math.sin(camRig.smoothCamYaw) * hitBackKick;
  camera.position.z += camRightZ * hitSideKick + Math.cos(camRig.smoothCamYaw) * hitBackKick;
  camera.position.y += kerbShake + hitBounceY;
  camera.lookAt(camRig.currentLookAt);

  const targetRoll = clamp(
    playerCar.roll * 0.14 + (playerCar.hitRollImpulse || 0) * 0.55,
    -0.028,
    0.028,
  );
  camRig.currentRoll += (targetRoll - camRig.currentRoll) * (1 - Math.exp(-9 * dt));
  camera.rotateZ(camRig.currentRoll);

  const apexPunch = (playerCar.apexXFlashTimer || 0) > 0.72 ? 3.5 : 0;
  const launchPunch = (playerCar.launchFlashTimer || 0) > 0 ? 3.2 : 0;
  const impactFov = hitIntensity > 0 ? -hitIntensity * 3.5 : 0;
  const targetFov =
    58 + speedRatio * 9.5 + (playerCar.isBoosting ? 5.0 : 0) + apexPunch + launchPunch + impactFov;
  camRig.currentFov += (targetFov - camRig.currentFov) * (1 - Math.exp(-7 * dt));
  if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
    camera.fov = camRig.currentFov;
    camera.updateProjectionMatrix();
  }
}
