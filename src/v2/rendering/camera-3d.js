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
    smoothLatOffset: 0,
    currentFov: 58,
    currentRoll: 0,
    currentPitchDip: 0,
    initialized: false,
    menuAngle: 0.55,
    lastPhase: "menu",
    launchKickTimer: 0,
    shiftKickTimer: 0,
    shiftKickDir: 0,
    lastGear: 1,
    nearMissKickTimer: 0,
    prevNearMissTimer: 0,
    overtakeKickTimer: 0,
    lastRank: null,
    swoopTimer: 0,
    swoopStartPos: new THREE.Vector3(),
    swoopStartLookAt: new THREE.Vector3(),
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
  const height = radius * 0.28 + Math.sin(camRig.menuAngle * 2) * 0.12;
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
  countdownState = null,
) {
  if (phase === "menu") {
    camRig.lastPhase = "menu";
    updateMenuShowcaseCamera(camRig, playerCar, dt, showcaseRect);
    camRig.initialized = false;
    camRig.swoopTimer = 0;
    camRig.lastRank = null;
    camRig.lastGear = playerCar.gear || 1;
    camRig.prevNearMissTimer = 0;
    return;
  }

  const { camera } = camRig;

  if (phase === "finished" || phase === "paused") {
    camRig.lastPhase = phase;
    camRig.launchKickTimer = 0;
    camRig.shiftKickTimer = 0;
    camRig.nearMissKickTimer = 0;
    camRig.overtakeKickTimer = 0;
    camRig.swoopTimer = 0;
    camera.clearViewOffset();

    if (phase === "finished") {
      // Calm, shake-free finish framing behind the car.
      camRig.menuAngle = (camRig.menuAngle + dt * 0.14) % (Math.PI * 2);
      const orbitYaw = playerCar.yaw + Math.PI * 0.78 + Math.sin(camRig.menuAngle) * 0.25;
      const dist = 7.4;
      const targetPos = new THREE.Vector3(
        playerCar.x + Math.sin(orbitYaw) * dist,
        playerCar.y + 2.35,
        playerCar.z - Math.cos(orbitYaw) * dist,
      );
      const targetLook = new THREE.Vector3(playerCar.x, playerCar.y + 0.6, playerCar.z);
      const blend = 1 - Math.exp(-3.2 * Math.min(dt, 0.05));
      camRig.currentPos.lerp(targetPos, blend);
      camRig.currentLookAt.lerp(targetLook, blend);
      camera.position.copy(camRig.currentPos);
      camera.lookAt(camRig.currentLookAt);
      if (Math.abs(camera.fov - 52) > 0.1) {
        camRig.currentFov += (52 - camRig.currentFov) * blend;
        camera.fov = camRig.currentFov;
        camera.updateProjectionMatrix();
      }
    }
    return;
  }

  // Smooth RRT4/GT-style dolly swoop coming out of the rotating menu showcase
  if (camRig.lastPhase === "menu") {
    camRig.swoopStartPos.copy(camera.position);
    camRig.swoopStartLookAt.set(playerCar.x, playerCar.y + 0.45, playerCar.z);
    camRig.swoopTimer = 0.68;
  }
  if (camRig.lastPhase === "countdown" && phase === "racing") {
    camRig.launchKickTimer = 0.52;
  }
  camRig.lastPhase = phase;

  camRig.launchKickTimer = Math.max(0, camRig.launchKickTimer - dt);
  camRig.shiftKickTimer = Math.max(0, camRig.shiftKickTimer - dt);
  camRig.nearMissKickTimer = Math.max(0, camRig.nearMissKickTimer - dt);
  camRig.overtakeKickTimer = Math.max(0, camRig.overtakeKickTimer - dt);
  camRig.swoopTimer = Math.max(0, camRig.swoopTimer - dt);

  camera.clearViewOffset();

  // Event-driven physical camera reactions (read-only from VehicleState)
  const currGear = playerCar.gear || 1;
  if (phase === "racing" && playerCar.speed > 10 && currGear !== camRig.lastGear) {
    camRig.shiftKickDir = currGear > camRig.lastGear ? 1 : -1;
    camRig.shiftKickTimer = currGear > camRig.lastGear ? 0.14 : 0.12;
  }
  camRig.lastGear = currGear;

  const nm = playerCar.nearMissTimer || 0;
  if (nm > camRig.prevNearMissTimer + 0.05) {
    camRig.nearMissKickTimer = 0.22;
  }
  camRig.prevNearMissTimer = nm;

  const rank = playerCar.positionRank || null;
  if (phase === "racing" && elapsedTime > 0.8 && rank !== null) {
    if (camRig.lastRank !== null && rank < camRig.lastRank) {
      camRig.overtakeKickTimer = 0.34;
    }
    camRig.lastRank = rank;
  }

  const speedRatio = clamp(playerCar.speed / 90, 0, 1.15);
  const aspect = camera.aspect || 16 / 9;
  const portraitPullBack = aspect < 0.9 ? clamp((0.9 - aspect) * 5.8, 0, 2.55) : 0;
  const portraitHeightBoost = aspect < 0.9 ? clamp((0.9 - aspect) * 2.1, 0, 0.92) : 0;
  const portraitFovBoost = aspect < 0.9 ? clamp((0.9 - aspect) * 60, 0, 26) : 0;
  const fwdX = Math.sin(playerCar.yaw);
  const fwdZ = -Math.cos(playerCar.yaw);

  // Follow actual car velocity partially while smoothly anticipating corners
  const velYaw = playerCar.speed > 6 ? Math.atan2(playerCar.vx, -playerCar.vz) : playerCar.yaw;
  const slipDiff = wrapAngle(velYaw - playerCar.yaw);
  const inertiaYaw = playerCar.yaw + slipDiff * 0.42;

  const aheadSample = sampleTrackAtS(track, playerCar.s + 16 + speedRatio * 11);
  const trackYaw = Math.atan2(aheadSample.tangent.x, -aheadSample.tangent.z);
  const yawDiff = wrapAngle(trackYaw - inertiaYaw);

  const targetCamYaw = inertiaYaw + clamp(yawDiff * 0.16, -0.17, 0.17);
  const targetLookYaw = playerCar.yaw + clamp(yawDiff * 0.25, -0.25, 0.25);

  const desiredDip = playerCar.isBraking ? -0.18 : playerCar.isBoosting ? 0.08 : 0;
  const shiftDip =
    camRig.shiftKickTimer > 0 && camRig.shiftKickDir < 0
      ? -0.06 * (camRig.shiftKickTimer / 0.12)
      : 0;
  camRig.currentPitchDip +=
    (desiredDip + shiftDip - camRig.currentPitchDip) * (1 - Math.exp(-9 * dt));

  if (!camRig.initialized) {
    camRig.smoothCamYaw = targetCamYaw;
    camRig.smoothLookYaw = targetLookYaw;
    camRig.smoothDist = phase === "countdown" ? 8.1 : 5.85;
    camRig.smoothHeight = phase === "countdown" ? 2.05 : 2.18;
    camRig.smoothLatOffset = 0;
    camRig.initialized = true;
  }

  let camRightX = Math.cos(camRig.smoothCamYaw);
  let camRightZ = Math.sin(camRig.smoothCamYaw);
  const targetPos = new THREE.Vector3();
  const targetLookAt = new THREE.Vector3();

  // Dynamic G-force lateral swing reveals rear wing & tire drift angle in corners
  const targetLatOffset = clamp(
    (playerCar.slipAngle || 0) * -1.45 + (playerCar.roll || 0) * 1.15,
    -0.68,
    0.68,
  );
  camRig.smoothLatOffset += (targetLatOffset - camRig.smoothLatOffset) * (1 - Math.exp(-7.5 * dt));

  const shiftKickDist =
    camRig.shiftKickTimer > 0
      ? Math.sin((camRig.shiftKickTimer / (camRig.shiftKickDir > 0 ? 0.14 : 0.12)) * Math.PI) *
        (camRig.shiftKickDir > 0 ? 0.22 : -0.14)
      : 0;

  if (phase === "countdown" && camRig.mode !== "hood") {
    const litRatio = clamp((countdownState?.litCount || 0) / 5, 0, 1);
    const beatPulse = clamp(countdownState?.beatPulse || 0, 0, 1);
    const progress = clamp(countdownState?.progress ?? litRatio, 0, 1);
    // 3-act beat-synced sweep: wide heroic P6 flank -> crossing dolly-in -> tight tension hold!
    const sweepEase = Math.pow(1 - progress, 1.35);
    const sideSwing = sweepEase * 3.1 - (progress > 0.7 ? (progress - 0.7) * 0.45 : 0);
    const tensionDist = 6.2 + sweepEase * 3.15 - beatPulse * 0.16;
    const tensionHeight = 1.92 - progress * 0.24 + beatPulse * 0.03;
    camRig.smoothCamYaw =
      camRig.smoothCamYaw +
      wrapAngle(playerCar.yaw - camRig.smoothCamYaw) * (1 - Math.exp(-7.5 * dt));
    camRig.smoothLookYaw =
      camRig.smoothLookYaw +
      wrapAngle(playerCar.yaw - camRig.smoothLookYaw) * (1 - Math.exp(-7.5 * dt));
    camRig.smoothDist += (tensionDist - camRig.smoothDist) * (1 - Math.exp(-6.0 * dt));
    camRig.smoothHeight += (tensionHeight - camRig.smoothHeight) * (1 - Math.exp(-6.0 * dt));
    const sy = Math.sin(camRig.smoothCamYaw);
    const cz = -Math.cos(camRig.smoothCamYaw);
    camRightX = Math.cos(camRig.smoothCamYaw);
    camRightZ = Math.sin(camRig.smoothCamYaw);
    const revBuzz = 0.005 + litRatio * 0.015 + beatPulse * 0.012;
    targetPos.set(
      playerCar.x -
        sy * camRig.smoothDist +
        camRightX * (sideSwing + Math.sin(elapsedTime * 52) * revBuzz),
      playerCar.y + camRig.smoothHeight + Math.cos(elapsedTime * 58) * revBuzz,
      playerCar.z -
        cz * camRig.smoothDist +
        camRightZ * (sideSwing + Math.sin(elapsedTime * 52) * revBuzz),
    );
    targetLookAt.set(
      playerCar.x + sy * 22 - camRightX * sweepEase * 1.1,
      playerCar.y + 3.05 - progress * 0.85,
      playerCar.z + cz * 22 - camRightZ * sweepEase * 1.1,
    );
  } else if (camRig.mode === "hood") {
    const hoodDip = camRig.currentPitchDip * 0.32;
    targetPos.set(
      playerCar.x + fwdX * (0.42 - shiftKickDist * 0.25),
      playerCar.y + 1.0 + hoodDip,
      playerCar.z + fwdZ * (0.42 - shiftKickDist * 0.25),
    );
    targetLookAt.set(
      playerCar.x + fwdX * 28,
      playerCar.y + 0.94 + hoodDip * 0.9,
      playerCar.z + fwdZ * 28,
    );
  } else {
    const kickOffset =
      camRig.launchKickTimer > 0 ? Math.sin((camRig.launchKickTimer / 0.52) * Math.PI) * 1.45 : 0;
    const apexPull =
      (playerCar.apexXFlashTimer || 0) > 0
        ? Math.sin(clamp((playerCar.apexXFlashTimer || 0) / 0.9, 0, 1) * Math.PI) * 0.55
        : 0;
    const goalDist =
      5.55 +
      portraitPullBack +
      kickOffset +
      apexPull +
      shiftKickDist +
      speedRatio * 0.72 -
      (playerCar.isBraking ? 0.55 : 0) +
      (playerCar.isBoosting ? 0.45 : 0);
    // Drop camera closer to tarmac at high speed for visceral RRT4 velocity sensation
    const goalHeight = 2.12 + portraitHeightBoost - speedRatio * 0.34 + camRig.currentPitchDip;

    camRig.smoothCamYaw +=
      wrapAngle(targetCamYaw - camRig.smoothCamYaw) * (1 - Math.exp(-9.5 * dt));
    camRig.smoothLookYaw +=
      wrapAngle(targetLookYaw - camRig.smoothLookYaw) * (1 - Math.exp(-12.5 * dt));
    camRig.smoothDist += (goalDist - camRig.smoothDist) * (1 - Math.exp(-8.5 * dt));
    camRig.smoothHeight += (goalHeight - camRig.smoothHeight) * (1 - Math.exp(-8.5 * dt));

    const cx = Math.sin(camRig.smoothCamYaw);
    const cz = -Math.cos(camRig.smoothCamYaw);
    const lx = Math.sin(camRig.smoothLookYaw);
    const lz = -Math.cos(camRig.smoothLookYaw);
    camRightX = Math.cos(camRig.smoothCamYaw);
    camRightZ = Math.sin(camRig.smoothCamYaw);

    targetPos.set(
      playerCar.x - cx * camRig.smoothDist + camRightX * camRig.smoothLatOffset,
      playerCar.y + camRig.smoothHeight,
      playerCar.z - cz * camRig.smoothDist + camRightZ * camRig.smoothLatOffset,
    );
    targetLookAt.set(playerCar.x + lx * 15, playerCar.y + 0.92, playerCar.z + lz * 15);
  }

  // Blend cleanly out of the menu showcase orbit instead of a hard cut
  if (camRig.swoopTimer > 0) {
    const raw = 1 - camRig.swoopTimer / 0.68;
    const ease = 1 - Math.pow(1 - raw, 3);
    camRig.currentPos.lerpVectors(camRig.swoopStartPos, targetPos, ease);
    camRig.currentLookAt.lerpVectors(camRig.swoopStartLookAt, targetLookAt, ease);
  } else {
    camRig.currentPos.copy(targetPos);
    camRig.currentLookAt.copy(targetLookAt);
  }

  // Layered physical vibrations (kerb rumble, boost shimmer, near-miss buffet, multi-axis impact)
  const kerbAmp = playerCar.kerbIntensity > 0 ? 0.02 * playerCar.kerbIntensity : 0;
  const kerbShakeY = kerbAmp > 0 ? Math.sin(elapsedTime * 34) * kerbAmp : 0;
  const kerbShakeX = kerbAmp > 0 ? Math.cos(elapsedTime * 27) * kerbAmp * 0.6 : 0;
  const boostVib =
    phase === "racing" && (playerCar.isBoosting || speedRatio > 0.66)
      ? playerCar.isBoosting
        ? 0.015
        : (speedRatio - 0.66) * 0.028
      : 0;
  const boostShakeX = boostVib > 0 ? Math.sin(elapsedTime * 57) * boostVib : 0;
  const boostShakeY = boostVib > 0 ? Math.cos(elapsedTime * 49) * boostVib * 0.8 : 0;

  const nmEnv = camRig.nearMissKickTimer > 0 ? camRig.nearMissKickTimer / 0.22 : 0;
  const nmShake = nmEnv * Math.sin(elapsedTime * 52) * 0.095;

  const hitIntensity = Math.max(playerCar.wallHitTimer || 0, playerCar.carHitTimer || 0);
  const hitSideKick =
    (playerCar.hitRollImpulse || 0) * 5.6 + Math.sin(elapsedTime * 44) * hitIntensity * 0.09;
  const hitBackKick = Math.abs(playerCar.hitPitchImpulse || 0) * 9.5 + hitIntensity * 0.26;
  const hitBounceY = hitIntensity > 0 ? Math.sin(elapsedTime * 39) * 0.11 * hitIntensity : 0;

  const totalSide = hitSideKick + kerbShakeX + boostShakeX + nmShake;
  camera.position.copy(camRig.currentPos);
  camera.position.x += camRightX * totalSide - Math.sin(camRig.smoothCamYaw) * hitBackKick;
  camera.position.z += camRightZ * totalSide + Math.cos(camRig.smoothCamYaw) * hitBackKick;
  camera.position.y += kerbShakeY + boostShakeY + hitBounceY;
  camera.lookAt(camRig.currentLookAt);

  // Noticeable yet comfortable dynamic banking roll into corners & impact twist
  const maxRoll = camRig.mode === "hood" ? 0.036 : 0.052;
  const targetRoll = clamp(
    playerCar.roll * 0.24 + (playerCar.hitRollImpulse || 0) * 0.85 + nmEnv * 0.014,
    -maxRoll,
    maxRoll,
  );
  camRig.currentRoll += (targetRoll - camRig.currentRoll) * (1 - Math.exp(-9 * dt));
  camera.rotateZ(camRig.currentRoll);

  // Responsive FOV: dynamic speed/event punches (portraitFovBoost computed above)
  const litZoom =
    phase === "countdown"
      ? -clamp((countdownState?.litCount || 0) / 5, 0, 1) * 5.2 +
        clamp(countdownState?.beatPulse || 0, 0, 1) * 2.2
      : 0;
  const apexEnv =
    (playerCar.apexXFlashTimer || 0) > 0
      ? Math.sin(clamp((playerCar.apexXFlashTimer || 0) / 0.9, 0, 1) * Math.PI)
      : 0;
  const launchEnv =
    (playerCar.launchFlashTimer || 0) > 0
      ? clamp((playerCar.launchFlashTimer || 0) / 0.8, 0, 1)
      : 0;
  const shiftFov =
    camRig.shiftKickTimer > 0 && camRig.shiftKickDir > 0 ? 1.1 * (camRig.shiftKickTimer / 0.14) : 0;
  const overtakeFov =
    camRig.overtakeKickTimer > 0 ? Math.sin((camRig.overtakeKickTimer / 0.34) * Math.PI) * 2.4 : 0;
  const nmFov = nmEnv * 2.0;
  const impactFov = hitIntensity > 0 ? -hitIntensity * 5.2 : 0;

  const targetFov =
    56 +
    portraitFovBoost +
    litZoom +
    speedRatio * 15.8 +
    (playerCar.isBoosting ? 7.6 : 0) +
    apexEnv * 5.6 +
    launchEnv * 6.2 +
    shiftFov +
    overtakeFov +
    nmFov +
    impactFov;
  camRig.currentFov += (targetFov - camRig.currentFov) * (1 - Math.exp(-8 * dt));
  if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
    camera.fov = camRig.currentFov;
    camera.updateProjectionMatrix();
  }
}
