import * as THREE from "three";
import { clamp, wrapAngle, wrapDelta } from "../../utils/math.js";
import { sampleTrackAtS } from "../tracks/geometry.js";

// Real pre-race TV broadcast coverage: cameras are placed along the grid,
// grandstand/pit-wall, trackside straight, and horizon — NOT orbiting the player car.
const PRE_RACE_SHOTS = [
  {
    code: "CAM 01",
    label: "GRID",
    seconds: 6.5,
    fov: 52,
    // Low front-right broadcast sweep looking across all 6 cars toward start gantry, grandstand & landmark
    posStart: { fwd: 50, right: 11.5, up: 7.4 },
    posEnd: { fwd: 44, right: 8.5, up: 5.8 },
    lookStart: { fwd: 8, right: -1.8, up: 2.3 },
    lookEnd: { fwd: 10, right: -2.2, up: 2.0 },
  },
  {
    code: "CAM 02",
    label: "PISTA",
    seconds: 5.5,
    fov: 52,
    // Wide elevated crane / helicopter sweep clear of pit-wall lips and grandstands on all circuits
    posStart: { fwd: -18, right: -28, up: 29.0 },
    posEnd: { fwd: 24, right: -24, up: 23.0 },
    lookStart: { fwd: 18, right: 0.0, up: 1.4 },
    lookEnd: { fwd: 34, right: 0.0, up: 1.6 },
  },
  {
    code: "CAM 03",
    label: "RETA",
    seconds: 5.0,
    fov: 36,
    // Low telephoto trackside dolly behind the grid looking down the straight toward Turn 1
    posStart: { fwd: -11, right: 6.8, up: 2.1 },
    posEnd: { fwd: -5, right: 5.6, up: 1.85 },
    lookStart: { fwd: 28, right: -1.0, up: 1.1 },
    lookEnd: { fwd: 34, right: 0.0, up: 1.0 },
  },
  {
    code: "CAM 04",
    label: "DETALHE",
    seconds: 4.5,
    fov: 40,
    // Low track-level glide past the player car looking forward through the staggered grid
    posStart: { fwd: -3.2, right: -3.6, up: 1.55 },
    posEnd: { fwd: 2.8, right: -3.9, up: 1.35 },
    lookStart: { fwd: 12, right: 0.2, up: 0.9 },
    lookEnd: { fwd: 22, right: 0.0, up: 1.0 },
  },
];
const SHOWCASE_PERIOD_SECONDS = PRE_RACE_SHOTS.reduce((sum, shot) => sum + shot.seconds, 0);
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();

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
    smoothCornerLoad: 0,
    smoothAccelLag: 0,
    prevSpeed: 0,
    currentFov: 58,
    currentRoll: 0,
    currentPitchDip: 0,
    initialized: false,
    menuAngle: 0.55,
    showcaseTime: 0,
    showcaseShot: PRE_RACE_SHOTS[0],
    reducedMotion: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)"),
    lastPhase: "menu",
    launchKickTimer: 0,
    shiftKickTimer: 0,
    shiftKickDir: 0,
    lastGear: 1,
    nearMissKickTimer: 0,
    prevNearMissTimer: 0,
    overtakeKickTimer: 0,
    overtakeCooldown: 0,
    pendingRank: null,
    pendingRankTimer: 0,
    boostSurgeTimer: 0,
    prevBoosting: false,
    aeroKickTimer: 0,
    prevAeroMode: "Z",
    lastRank: null,
    lastCutBeat: -1,
    cutFlashTimer: 0,
    lastHitBurstSeq: 0,
    impactTimer: 0,
    impactMax: 0.28,
    impactSeverity: 0,
    impactDirX: 0,
    impactDirZ: 0,
    impactKind: "wall",
    swoopTimer: 0,
    swoopStartPos: new THREE.Vector3(),
    swoopStartLookAt: new THREE.Vector3(),
  };
}

export function toggleCameraMode(camRig) {
  camRig.mode = camRig.mode === "chase" ? "hood" : "chase";
  return camRig.mode;
}

function lerpBroadcastOffset(start, end, t) {
  return {
    fwd: THREE.MathUtils.lerp(start.fwd, end.fwd, t),
    right: THREE.MathUtils.lerp(start.right, end.right, t),
    up: THREE.MathUtils.lerp(start.up, end.up, t),
  };
}

function updateMenuShowcaseCamera(camRig, playerCar, dt, showcaseRect) {
  const { camera } = camRig;
  const reduce = camRig.reducedMotion?.matches;
  if (!reduce) {
    camRig.showcaseTime = (camRig.showcaseTime + clamp(dt, 0, 0.1)) % SHOWCASE_PERIOD_SECONDS;
  }
  let time = reduce ? 0 : camRig.showcaseTime;
  let shot = PRE_RACE_SHOTS[0];
  for (const candidate of PRE_RACE_SHOTS) {
    if (time < candidate.seconds) {
      shot = candidate;
      break;
    }
    time -= candidate.seconds;
  }
  camRig.showcaseShot = shot;

  const t = time / shot.seconds;
  // Linear/gentle broadcast dolly speed so shots feel live right from frame 0
  const ease = 0.25 * t + 0.75 * (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const posOff = lerpBroadcastOffset(shot.posStart, shot.posEnd, ease);
  const lookOff = lerpBroadcastOffset(shot.lookStart, shot.lookEnd, ease);

  const fwdX = Math.sin(playerCar.yaw);
  const fwdZ = -Math.cos(playerCar.yaw);
  const rightX = Math.cos(playerCar.yaw);
  const rightZ = Math.sin(playerCar.yaw);

  // Pull slightly wider only on very narrow viewports so the full grid stays framed
  const hasShowcase =
    showcaseRect?.width > 0 && showcaseRect.height > 0 && showcaseRect.vw > 0 && showcaseRect.vh > 0;
  const aspectScale = hasShowcase
    ? clamp(1.15 / Math.max(0.55, showcaseRect.width / showcaseRect.height), 0.95, 1.35)
    : 1;

  camera.position.set(
    playerCar.x + fwdX * (posOff.fwd * aspectScale) + rightX * (posOff.right * aspectScale),
    playerCar.y + posOff.up * aspectScale,
    playerCar.z + fwdZ * (posOff.fwd * aspectScale) + rightZ * (posOff.right * aspectScale),
  );
  camera.lookAt(
    playerCar.x + fwdX * lookOff.fwd + rightX * lookOff.right,
    playerCar.y + lookOff.up,
    playerCar.z + fwdZ * lookOff.fwd + rightZ * lookOff.right,
  );

  if (hasShowcase) {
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
  const fov = shot.fov;
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

export const REPLAY_CAMERAS = [
  { id: "director", label: "DIRETOR", code: "CAM 01" },
  { id: "tv", label: "TV", code: "CAM 02" },
  { id: "wheel", label: "RODA", code: "CAM 03" },
  { id: "heli", label: "HELI", code: "CAM 04" },
  { id: "chase", label: "CHASE", code: "CAM 05" },
  { id: "onboard", label: "T-CAM", code: "CAM 06" },
];

const DIRECTOR_ACTION_POOL = ["arm", "wheel", "chase", "tv"];
const DIRECTOR_BRAKE_POOL = ["tv", "wheel", "arm"];
const DIRECTOR_STRAIGHT_POOL = ["heli", "tv", "onboard", "arm"];

function resetReplayCameraState(camRig) {
  camRig.replayDirector = { active: "tv", age: 0, pickIndex: 0 };
  camRig.replayTv = {
    active: false,
    shotIndex: 0,
    shotAge: 0,
    anchorS: 0,
    pos: new THREE.Vector3(),
    lookPos: new THREE.Vector3(),
    roll: 0,
    preset: 0,
  };
  camRig.replayWheelSide = -1;
  camRig.lastReplayCam = null;
}

function pickNextDirectorCamera(dir, playerCar) {
  const isBrakingZone = Boolean(playerCar.isBraking) || (playerCar.brakeHeat || 0) > 0.55;
  const isActionSpike =
    Boolean(playerCar.isBoosting && playerCar.overtakeReady) ||
    Math.abs(playerCar.slipAngle || 0) > 0.16 ||
    (playerCar.apexXFlashTimer || 0) > 0.2 ||
    (playerCar.nearMissTimer || 0) > 0.2;
  const pool = isBrakingZone
    ? DIRECTOR_BRAKE_POOL
    : isActionSpike
      ? DIRECTOR_ACTION_POOL
      : DIRECTOR_STRAIGHT_POOL;

  for (let i = 0; i < pool.length; i++) {
    const candidate = pool[(dir.pickIndex + i) % pool.length];
    if (candidate !== dir.active) {
      dir.pickIndex = (dir.pickIndex + i + 1) % pool.length;
      return candidate;
    }
  }
  return pool[0];
}

function updateReplayCamera(camRig, playerCar, track, dt, elapsedTime, replayOptions = null) {
  const { camera } = camRig;
  camera.clearViewOffset();

  const replayCameraId = replayOptions?.replayCamera || "director";
  const isPaused = Boolean(replayOptions?.replayPaused);
  const shouldReset = Boolean(replayOptions?.replayReset) || camRig.lastReplayPhase !== "replay";
  if (shouldReset) {
    resetReplayCameraState(camRig);
  }
  camRig.lastReplayPhase = "replay";

  const speed = playerCar.speed || 0;
  const speedRatio = clamp(speed / 90, 0, 1.15);
  const inTunnel = playerCar.trackSurface === "tunnel";
  const safeDt = isPaused ? 0 : Math.min(0.05, Math.max(0, dt));
  const t = elapsedTime || 0;
  const kerbAmp = !isPaused && playerCar.kerbIntensity > 0 ? 0.024 * playerCar.kerbIntensity : 0;

  // Context-aware Auto-Director: freezes completely when paused, cuts sharply on real drama while playing
  let activeCam = replayCameraId;
  if (replayCameraId === "director") {
    const dir =
      camRig.replayDirector ?? (camRig.replayDirector = { active: "tv", age: 0, pickIndex: 0 });
    if (!isPaused && safeDt > 0) {
      dir.age += safeDt;
      const isActionSpike =
        Boolean(playerCar.isBoosting && playerCar.overtakeReady) ||
        Math.abs(playerCar.slipAngle || 0) > 0.22 ||
        (playerCar.apexXFlashTimer || 0) > 0.25 ||
        (playerCar.nearMissTimer || 0) > 0.25;
      const holdTime = isActionSpike ? 2.5 : dir.active === "heli" ? 4.4 : 3.8;
      if (dir.age >= holdTime) {
        dir.age = 0;
        dir.active = pickNextDirectorCamera(dir, playerCar);
      }
    }
    activeCam = dir.active || "tv";
  }

  const switchedCam = camRig.lastReplayCam !== activeCam;
  const snapNow = switchedCam || shouldReset || isPaused;

  // Freeze frame literally pixel-identical when paused without scrubbing or switching cameras
  if (isPaused && !switchedCam && !shouldReset) {
    return;
  }

  const fwdX = Math.sin(playerCar.yaw);
  const fwdZ = -Math.cos(playerCar.yaw);
  const rightX = Math.cos(playerCar.yaw);
  const rightZ = Math.sin(playerCar.yaw);

  // CAM 03 · RODA: F1 The Movie / GT7 low sidepod cam framing spinning front slick, glowing brake disc,
  // wishbone suspension, flexing front wing flap, and wet apex tarmac rushing past.
  if (activeCam === "wheel") {
    const steer = playerCar.steerAngle || 0;
    if (!isPaused && Math.abs(steer) > 0.075) {
      camRig.replayWheelSide = steer > 0 ? 1 : -1;
    }
    const side = camRig.replayWheelSide || -1;
    const vib = isPaused
      ? 0
      : 0.005 + speedRatio * 0.011 + kerbAmp * 0.85 + (playerCar.isBoosting ? 0.008 : 0);
    const vx = (Math.sin(t * 53) * 0.65 + Math.cos(t * 81) * 0.35) * vib;
    const vy = (Math.cos(t * 47) * 0.65 + Math.sin(t * 73) * 0.35) * vib;

    // Mounted just behind the front wheel looking slightly inward & ahead across the slick tire & wing
    const targetPos = _camTargetPos.set(
      playerCar.x - fwdX * 0.25 + rightX * (side * 1.32 + vx),
      playerCar.y + (inTunnel ? 0.64 : 0.60) + vy,
      playerCar.z - fwdZ * 0.25 + rightZ * (side * 1.32 + vx),
    );
    const targetLook = _camTargetLook.set(
      playerCar.x + fwdX * 7.8 + rightX * (side * 0.38),
      playerCar.y + 0.36,
      playerCar.z + fwdZ * 7.8 + rightZ * (side * 0.38),
    );
    const blend = snapNow ? 1 : 1 - Math.exp(-10.5 * safeDt);
    camRig.currentPos.lerp(targetPos, blend);
    camRig.currentLookAt.lerp(targetLook, blend);
    camera.position.copy(camRig.currentPos);
    camera.lookAt(camRig.currentLookAt);
    camera.rotateZ(-side * 0.036 + (playerCar.roll || 0) * 0.28);

    const targetFov = 60 + speedRatio * 12 + (playerCar.isBoosting ? 5.5 : 0);
    camRig.currentFov = snapNow
      ? targetFov
      : camRig.currentFov + (targetFov - camRig.currentFov) * (1 - Math.exp(-7.5 * safeDt));
    if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
      camera.fov = camRig.currentFov;
      camera.updateProjectionMatrix();
    }
    camRig.lastReplayCam = "wheel";
    return;
  }

  // Internal Russian Arm U-Crane (inside DIRETOR): sweeping low rear-3/4 & side-3/4 hero shot
  if (activeCam === "arm") {
    const sweep = Math.sin(t * 0.56);
    const lat = inTunnel ? sweep * 1.45 : sweep * 3.5;
    const back = inTunnel ? 5.0 : 5.4 + speedRatio * 0.85;
    const targetPos = _camTargetPos.set(
      playerCar.x - fwdX * back + rightX * lat,
      playerCar.y + (inTunnel ? 1.32 : 1.24 + (1 - Math.abs(sweep)) * 0.28),
      playerCar.z - fwdZ * back + rightZ * lat,
    );
    const targetLook = _camTargetLook.set(
      playerCar.x + fwdX * 6.5,
      playerCar.y + 0.60,
      playerCar.z + fwdZ * 6.5,
    );
    const blend = snapNow ? 1 : 1 - Math.exp(-6.5 * safeDt);
    camRig.currentPos.lerp(targetPos, blend);
    camRig.currentLookAt.lerp(targetLook, blend);
    camera.position.copy(camRig.currentPos);
    camera.lookAt(camRig.currentLookAt);
    camera.rotateZ(clamp(-sweep * 0.032 + (playerCar.slipAngle || 0) * -0.055, -0.075, 0.075));

    const targetFov = 50 + speedRatio * 14 + (playerCar.isBoosting ? 7.0 : 0);
    camRig.currentFov = snapNow
      ? targetFov
      : camRig.currentFov + (targetFov - camRig.currentFov) * (1 - Math.exp(-6.5 * safeDt));
    if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
      camera.fov = camRig.currentFov;
      camera.updateProjectionMatrix();
    }
    camRig.lastReplayCam = "arm";
    return;
  }

  // CAM 02 · TV: Occlusion-free trackside broadcast with 4 rotating vantage presets & telephoto zoom
  if (activeCam === "tv") {
    const state =
      camRig.replayTv ??
      (camRig.replayTv = {
        active: false,
        shotIndex: 0,
        shotAge: 0,
        anchorS: 0,
        pos: new THREE.Vector3(),
        lookPos: new THREE.Vector3(),
        roll: 0,
        preset: 0,
      });
    if (!isPaused && safeDt > 0) state.shotAge += safeDt;

    const trackLen = track.length || 1000;
    const dsFromAnchor = state.active ? wrapDelta(state.anchorS, playerCar.s, trackLen) : 999;
    const distToAnchor = state.active
      ? Math.hypot(playerCar.x - state.pos.x, playerCar.z - state.pos.z)
      : Infinity;

    const needsCut =
      !state.active ||
      switchedCam ||
      shouldReset ||
      distToAnchor > 155 ||
      (!isPaused && state.shotAge >= 2.2 && (dsFromAnchor > 26 || dsFromAnchor < -115));

    if (needsCut) {
      state.shotIndex += 1;
      state.shotAge = 0;
      state.preset = state.shotIndex % 4;

      // Place cleanly ahead on track, shortening if a tunnel portal is close
      let leadDist = inTunnel ? 32 : state.preset === 1 ? 46 : 56 + state.preset * 8;
      let anchor = sampleTrackAtS(track, playerCar.s + leadDist);
      if (!inTunnel && anchor.surface === "tunnel") {
        leadDist = 34;
        anchor = sampleTrackAtS(track, playerCar.s + leadDist);
      }

      const anchorInTunnel = anchor.surface === "tunnel";
      // Prefer outside of curves for clean unobstructed sightlines across the whole corner arc
      const side =
        Math.abs(anchor.curvature) > 0.0025
          ? anchor.curvature > 0
            ? -1
            : 1
          : state.shotIndex % 2 === 0
            ? 1
            : -1;

      // 4 cinema presets: 0 low curb whip-past, 1 frontal-3/4 braking zone, 2 mid apex, 3 high broadcast
      const latOffset = anchorInTunnel
        ? side * (anchor.width * 0.40)
        : side * (anchor.width * 0.5 + (state.preset === 0 ? 0.55 : state.preset === 1 ? 0.9 : 1.15));
      const baseH =
        state.preset === 0 ? 0.95 : state.preset === 1 ? 1.55 : state.preset === 2 ? 3.2 : 6.6;
      const curveLift = state.preset <= 1 ? 0.15 : Math.min(2.0, Math.abs(anchor.curvature) * 140);
      const camH = anchorInTunnel ? 2.25 : baseH + curveLift;

      state.anchorS = (playerCar.s + leadDist + trackLen) % trackLen;
      state.pos.set(
        anchor.position.x + anchor.right.x * latOffset,
        anchor.position.y + camH,
        anchor.position.z + anchor.right.z * latOffset,
      );
      state.lookPos.set(playerCar.x, playerCar.y + 0.62, playerCar.z);
      state.roll = side * (state.preset === 0 ? 0.032 : state.preset === 1 ? 0.018 : 0.012);
      state.active = true;
      camera.position.copy(state.pos);
    }

    _camTargetLook.set(playerCar.x, playerCar.y + 0.62, playerCar.z);
    if (snapNow || needsCut) {
      state.lookPos.copy(_camTargetLook);
    } else {
      state.lookPos.lerp(_camTargetLook, 1 - Math.exp(-10.5 * safeDt));
    }

    const d = Math.max(4.5, state.pos.distanceTo(state.lookPos));
    // Authentic air-blast tremor when the car rockets closely past the low curb tripod
    const passBurst = !isPaused && d < 14 ? ((14 - d) / 14) * 0.032 * speedRatio : 0;
    const microJitter = isPaused ? 0 : (0.004 + passBurst) * (playerCar.isBoosting ? 1.25 : 1);
    camera.position.set(
      state.pos.x + Math.sin(t * 21) * microJitter,
      state.pos.y + Math.cos(t * 17) * microJitter * 0.7,
      state.pos.z + Math.cos(t * 19) * microJitter,
    );
    camera.lookAt(state.lookPos);
    camera.rotateZ(state.roll);

    // Real telephoto compression: tight 24 deg far away, opening to 48 deg as car whips past
    const targetFov = clamp(50 - (d - 10) * 0.32, 24, 48);
    camRig.currentFov =
      snapNow || needsCut
        ? targetFov
        : camRig.currentFov + (targetFov - camRig.currentFov) * (1 - Math.exp(-8.0 * safeDt));
    if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
      camera.fov = camRig.currentFov;
      camera.updateProjectionMatrix();
    }
    camRig.lastReplayCam = "tv";
    return;
  }

  // CAM 04 · HELI: Wide sweeping Cineflex broadcast helicopter showing pack battles & circuit lines
  if (activeCam === "heli") {
    const sample = sampleTrackAtS(track, playerCar.s);
    const sweep = Math.sin(t * 0.28);
    const latDist = inTunnel ? sweep * 1.4 : sweep * 10.5;
    const backDist = inTunnel ? 6.8 : 16.5 + Math.cos(t * 0.22) * 3.2;
    const height = inTunnel ? 2.55 : 11.2 + Math.cos(t * 0.34) * 1.8;

    const targetPos = _camTargetPos.set(
      playerCar.x - sample.tangent.x * backDist + sample.right.x * latDist,
      playerCar.y + height,
      playerCar.z - sample.tangent.z * backDist + sample.right.z * latDist,
    );
    const targetLook = _camTargetLook.set(
      playerCar.x + sample.tangent.x * 7.5,
      playerCar.y + 0.65,
      playerCar.z + sample.tangent.z * 7.5,
    );

    const blend = snapNow ? 1 : 1 - Math.exp(-4.6 * safeDt);
    camRig.currentPos.lerp(targetPos, blend);
    camRig.currentLookAt.lerp(targetLook, blend);

    const heliVib = isPaused ? 0 : 0.022 + speedRatio * 0.026 + kerbAmp * 0.2;
    const shakeX = Math.sin(t * 5.7) * heliVib + Math.sin(t * 23) * (isPaused ? 0 : 0.008);
    const shakeY = Math.cos(t * 4.3) * heliVib * 0.7 + Math.cos(t * 29) * (isPaused ? 0 : 0.006);
    camera.position.set(
      camRig.currentPos.x + shakeX,
      camRig.currentPos.y + shakeY,
      camRig.currentPos.z + Math.cos(t * 4.9) * heliVib * 0.5,
    );
    camera.lookAt(camRig.currentLookAt);

    const targetRoll = clamp(sweep * 0.022 + (playerCar.roll || 0) * 0.14, -0.05, 0.05);
    camRig.currentRoll = snapNow
      ? targetRoll
      : camRig.currentRoll + (targetRoll - camRig.currentRoll) * (1 - Math.exp(-4.5 * safeDt));
    camera.rotateZ(camRig.currentRoll);

    const targetFov = (inTunnel ? 56 : 40) + speedRatio * 6 + (playerCar.isBoosting ? 2.5 : 0);
    camRig.currentFov = snapNow
      ? targetFov
      : camRig.currentFov + (targetFov - camRig.currentFov) * (1 - Math.exp(-5.0 * safeDt));
    if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
      camera.fov = camRig.currentFov;
      camera.updateProjectionMatrix();
    }
    camRig.lastReplayCam = "heli";
    return;
  }

  // CAM 06 · T-CAM: Authentic F1 roll-hoop onboard framing Halo, wheel & both spinning front tires
  if (activeCam === "onboard") {
    const vibAmp = isPaused
      ? 0
      : 0.004 + speedRatio * 0.009 + kerbAmp * 0.75 + (playerCar.isBoosting ? 0.007 : 0);
    const vx = (Math.sin(t * 48) * 0.6 + Math.cos(t * 77) * 0.4) * vibAmp;
    const vy = (Math.cos(t * 53) * 0.7 + Math.sin(t * 89) * 0.3) * vibAmp;

    camera.position.set(
      playerCar.x - fwdX * 0.18 + rightX * vx,
      playerCar.y + 1.15 + vy,
      playerCar.z - fwdZ * 0.18 + rightZ * vx,
    );
    camera.lookAt(playerCar.x + fwdX * 18, playerCar.y + 0.58, playerCar.z + fwdZ * 18);
    camera.rotateZ((playerCar.roll || 0) * 0.32 + (playerCar.steerAngle || 0) * -0.055);

    const targetFov = 64 + speedRatio * 10 + (playerCar.isBoosting ? 4.5 : 0);
    camRig.currentFov = snapNow
      ? targetFov
      : camRig.currentFov + (targetFov - camRig.currentFov) * (1 - Math.exp(-8 * safeDt));
    if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
      camera.fov = camRig.currentFov;
      camera.updateProjectionMatrix();
    }
    camRig.lastReplayCam = "onboard";
    return;
  }

  // CAM 05 · CHASE: Tight cinematic chase with accel lag, brake dive, drift lead & crisp pause freeze
  const followDist =
    5.0 + speedRatio * 0.85 + (playerCar.isBoosting ? 0.55 : 0) - (playerCar.isBraking ? 0.48 : 0);
  const latSway =
    (isPaused ? 0 : Math.sin(t * 1.55) * 0.10) -
    (playerCar.slipAngle || 0) * 0.62 -
    (playerCar.steerAngle || 0) * 0.36;
  const targetPos = _camTargetPos.set(
    playerCar.x - fwdX * followDist + rightX * latSway,
    playerCar.y +
      (inTunnel ? 1.74 : 2.12) +
      (isPaused ? 0 : Math.cos(t * 2.1) * 0.028) -
      (playerCar.isBoosting ? 0.12 : 0),
    playerCar.z - fwdZ * followDist + rightZ * latSway,
  );
  const targetLook = _camTargetLook.set(
    playerCar.x + fwdX * 12 + rightX * (playerCar.steerAngle || 0) * 1.3,
    playerCar.y + 0.68,
    playerCar.z + fwdZ * 12 + rightZ * (playerCar.steerAngle || 0) * 1.3,
  );
  const blend = snapNow ? 1 : 1 - Math.exp(-9.5 * safeDt);
  camRig.currentPos.lerp(targetPos, blend);
  camRig.currentLookAt.lerp(targetLook, blend);

  const speedVib = Math.pow(Math.max(0, speedRatio - 0.3), 1.3) * 0.036;
  const boostVib = playerCar.isBoosting ? 0.022 : 0;
  const totalVib = isPaused ? 0 : 0.008 + speedVib + boostVib + kerbAmp;
  const shakeX = (Math.sin(t * 43) * 0.65 + Math.cos(t * 71) * 0.35) * totalVib;
  const shakeY = (Math.cos(t * 37) * 0.65 + Math.sin(t * 63) * 0.35) * totalVib * 0.85;

  camera.position.set(
    camRig.currentPos.x + rightX * shakeX,
    camRig.currentPos.y + shakeY,
    camRig.currentPos.z + rightZ * shakeX,
  );
  camera.lookAt(camRig.currentLookAt);

  const targetRoll = clamp(
    (playerCar.roll || 0) * 0.3 +
      (playerCar.steerAngle || 0) * -0.055 +
      (playerCar.slipAngle || 0) * -0.045 +
      (isPaused ? 0 : Math.sin(t * 1.8) * 0.012),
    -0.088,
    0.088,
  );
  camRig.currentRoll = snapNow
    ? targetRoll
    : camRig.currentRoll + (targetRoll - camRig.currentRoll) * (1 - Math.exp(-7.0 * safeDt));
  camera.rotateZ(camRig.currentRoll);

  const targetFov =
    55 +
    speedRatio * 17 +
    (playerCar.isBoosting ? 7.5 : 0) -
    (playerCar.isBraking ? 3.5 : 0) +
    (inTunnel ? 4.0 : 0);
  camRig.currentFov = snapNow
    ? targetFov
    : camRig.currentFov + (targetFov - camRig.currentFov) * (1 - Math.exp(-6.5 * safeDt));
  if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
    camera.fov = camRig.currentFov;
    camera.updateProjectionMatrix();
  }
  camRig.lastReplayCam = "chase";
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
  if (phase === "replay") {
    camRig.lastPhase = "replay";
    updateReplayCamera(camRig, playerCar, track, dt, elapsedTime, countdownState);
    return;
  }
  camRig.lastReplayPhase = phase;
  if (phase === "menu") {
    camRig.lastPhase = "menu";
    updateMenuShowcaseCamera(camRig, playerCar, dt, showcaseRect);
    camRig.initialized = false;
    camRig.swoopTimer = 0;
    camRig.lastCutBeat = -1;
    camRig.cutFlashTimer = 0;
    camRig.smoothCornerLoad = 0;
    camRig.smoothAccelLag = 0;
    camRig.prevSpeed = playerCar.speed || 0;
    camRig.lastRank = null;
    camRig.pendingRank = null;
    camRig.pendingRankTimer = 0;
    camRig.overtakeCooldown = 0;
    camRig.lastGear = playerCar.gear || 1;
    camRig.prevNearMissTimer = 0;
    camRig.lastHitBurstSeq = playerCar.hitBurstSeq || 0;
    camRig.impactTimer = 0;
    camRig.impactSeverity = 0;
    return;
  }

  const { camera } = camRig;

  if (phase === "finished" || phase === "paused") {
    camRig.lastPhase = phase;
    camRig.launchKickTimer = 0;
    camRig.shiftKickTimer = 0;
    camRig.nearMissKickTimer = 0;
    camRig.overtakeKickTimer = 0;
    camRig.boostSurgeTimer = 0;
    camRig.aeroKickTimer = 0;
    camRig.impactTimer = 0;
    camRig.swoopTimer = 0;
    camera.clearViewOffset();

    if (phase === "finished") {
      // Calm, shake-free finish framing behind the car.
      camRig.menuAngle = (camRig.menuAngle + dt * 0.14) % (Math.PI * 2);
      const orbitYaw = playerCar.yaw + Math.PI * 0.78 + Math.sin(camRig.menuAngle) * 0.25;
      // Portrait has the results at the bottom, landscape has them on the left.
      const portrait = window.innerWidth <= 720 && window.innerHeight > window.innerWidth;
      const dist = portrait ? Math.max(7.4, 6.6 / camera.aspect) : 7.4;
      const targetPos = new THREE.Vector3(
        playerCar.x + Math.sin(orbitYaw) * dist,
        playerCar.y + 2.35,
        playerCar.z - Math.cos(orbitYaw) * dist,
      );
      const lateral = portrait ? 0 : 2.7;
      const targetLook = new THREE.Vector3(
        playerCar.x + Math.cos(orbitYaw) * lateral,
        playerCar.y + 0.6,
        playerCar.z + Math.sin(orbitYaw) * lateral,
      );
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
      if (portrait) camera.setViewOffset(camera.aspect, 1, 0, 0.2, camera.aspect, 1);
    }
    return;
  }

  // Smooth dolly coming out of the menu framing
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
  camRig.overtakeCooldown = Math.max(0, (camRig.overtakeCooldown || 0) - dt);
  camRig.boostSurgeTimer = Math.max(0, camRig.boostSurgeTimer - dt);
  camRig.aeroKickTimer = Math.max(0, camRig.aeroKickTimer - dt);
  camRig.swoopTimer = Math.max(0, camRig.swoopTimer - dt);
  camRig.cutFlashTimer = Math.max(0, (camRig.cutFlashTimer || 0) - dt);
  camRig.impactTimer = Math.max(0, (camRig.impactTimer || 0) - dt);

  // Trigger a crisp damped impact punch once per real collision burst
  const burstSeq = playerCar.hitBurstSeq || 0;
  if (phase === "racing" && burstSeq !== camRig.lastHitBurstSeq) {
    camRig.lastHitBurstSeq = burstSeq;
    const sev = clamp(playerCar.hitBurstSeverity || 0.35, 0.18, 1.0);
    camRig.impactSeverity = sev;
    camRig.impactKind = playerCar.hitBurstKind || "wall";
    camRig.impactMax = camRig.impactKind === "wall" ? 0.28 + sev * 0.1 : 0.22 + sev * 0.08;
    camRig.impactTimer = camRig.impactMax;
    camRig.impactDirX = playerCar.hitBurstNx || 0;
    camRig.impactDirZ = playerCar.hitBurstNz || 0;
  } else if (phase !== "racing") {
    camRig.lastHitBurstSeq = burstSeq;
  }

  camera.clearViewOffset();

  // Event-driven physical camera reactions (read-only from VehicleState)
  const currGear = playerCar.gear || 1;
  if (phase === "racing" && playerCar.speed > 10 && currGear !== camRig.lastGear) {
    camRig.shiftKickDir = currGear > camRig.lastGear ? 1 : -1;
    camRig.shiftKickTimer = currGear > camRig.lastGear ? 0.16 : 0.14;
  }
  camRig.lastGear = currGear;

  // Elastic surge kick when firing ERS or opening Aero X on a straight
  const isBoostingNow = Boolean(playerCar.isBoosting);
  if (phase === "racing" && isBoostingNow && !camRig.prevBoosting) {
    camRig.boostSurgeTimer = 0.42;
  }
  camRig.prevBoosting = isBoostingNow;

  const currAero = playerCar.aeroMode || "Z";
  if (
    phase === "racing" &&
    playerCar.speed > 28 &&
    camRig.prevAeroMode === "Z" &&
    currAero === "X"
  ) {
    camRig.aeroKickTimer = 0.32;
  }
  camRig.prevAeroMode = currAero;

  const nm = playerCar.nearMissTimer || 0;
  if (nm > camRig.prevNearMissTimer + 0.05) {
    camRig.nearMissKickTimer = 0.22;
  }
  camRig.prevNearMissTimer = nm;

  const rank = playerCar.positionRank || null;
  if (phase === "racing" && elapsedTime > 0.8 && rank !== null) {
    if (camRig.lastRank === null) {
      camRig.lastRank = rank;
    } else if (rank !== camRig.lastRank) {
      if (camRig.pendingRank !== rank) {
        camRig.pendingRank = rank;
        camRig.pendingRankTimer = 0;
      }
      camRig.pendingRankTimer = (camRig.pendingRankTimer || 0) + dt;
      if (camRig.pendingRankTimer >= 0.75) {
        if (rank < camRig.lastRank && (camRig.overtakeCooldown || 0) <= 0) {
          camRig.overtakeKickTimer = 0.34;
          camRig.overtakeCooldown = 3.5;
        }
        camRig.lastRank = rank;
        camRig.pendingRank = null;
        camRig.pendingRankTimer = 0;
      }
    } else {
      camRig.pendingRank = null;
      camRig.pendingRankTimer = 0;
    }
  }

  const speedRatio = clamp(playerCar.speed / 90, 0, 1.18);
  const speedRush = Math.pow(clamp(speedRatio, 0, 1.15), 1.38);
  const inTunnel = playerCar.trackSurface === "tunnel";
  const aspect = camera.aspect || 16 / 9;
  const portraitPullBack = aspect < 0.9 ? clamp((0.9 - aspect) * 5.2, 0, 2.25) : 0;
  const portraitHeightBoost = aspect < 0.9 ? clamp((0.9 - aspect) * 1.45, 0, 0.62) : 0;
  const portraitFovBoost = aspect < 0.9 ? clamp((0.9 - aspect) * 60, 0, 26) : 0;
  const fwdX = Math.sin(playerCar.yaw);
  const fwdZ = -Math.cos(playerCar.yaw);

  // Follow actual car velocity partially while smoothly anticipating corners
  const velYaw = playerCar.speed > 6 ? Math.atan2(playerCar.vx, -playerCar.vz) : playerCar.yaw;
  const slipDiff = wrapAngle(velYaw - playerCar.yaw);
  const inertiaYaw = playerCar.yaw + slipDiff * 0.42;

  // Initialize smoothed corner energy channel
  const currSample = sampleTrackAtS(track, playerCar.s);
  const aheadSample = sampleTrackAtS(track, playerCar.s + 18 + speedRatio * 14);
  const farAheadSample = sampleTrackAtS(track, playerCar.s + 38 + speedRatio * 16);
  const trackYaw = Math.atan2(aheadSample.tangent.x, -aheadSample.tangent.z);
  const farYaw = Math.atan2(farAheadSample.tangent.x, -farAheadSample.tangent.z);
  const yawDiff = wrapAngle(trackYaw - inertiaYaw);
  const farYawDiff = wrapAngle(farYaw - inertiaYaw);
  const cornerCurv =
    Math.abs(currSample.curvature || 0) * 0.55 + Math.abs(aheadSample.curvature || 0) * 0.45;
  const cornerLoad = clamp((cornerCurv - 0.0038) / 0.016, 0, 1) * clamp(speedRatio * 1.1, 0, 1);
  // Calm camera yaw & lateral drift at high speed so fast sweepers stay rock-steady and readable
  const highSpeedCalm = 1 - clamp((speedRatio - 0.55) / 0.55, 0, 0.52);
  const steerSigned = clamp(playerCar.steerAngle || playerCar.steerInput || 0, -1, 1);
  const slipSigned = clamp(playerCar.slipAngle || 0, -0.4, 0.4);
  const driftIntensity =
    clamp((Math.abs(slipSigned) - 0.07) / 0.24, 0, 1) * clamp(speedRatio * 1.15, 0, 1);
  const cornerSign =
    Math.abs(yawDiff) > 0.025
      ? Math.sign(yawDiff)
      : Math.abs(currSample.curvature || 0) > 0.0025
        ? Math.sign(currSample.curvature)
        : Math.sign(steerSigned);

  camRig.smoothCornerLoad =
    (camRig.smoothCornerLoad ?? 0) +
    (cornerLoad - (camRig.smoothCornerLoad ?? 0)) * (1 - Math.exp(-4.2 * dt));

  // Restrained apex anticipation — feels alive without pulling aim off the car in fast curves
  const apexLook = clamp(
    (yawDiff * 0.22 + farYawDiff * 0.08 + steerSigned * 0.045) * highSpeedCalm,
    -0.2,
    0.2,
  );
  const targetCamYaw =
    inertiaYaw + clamp((yawDiff * 0.14 + farYawDiff * 0.05) * highSpeedCalm, -0.14, 0.14);
  const targetLookYaw = playerCar.yaw + apexLook;

  const desiredDip = playerCar.isBraking ? -0.26 : playerCar.isBoosting ? 0.11 : 0;
  const shiftDip =
    camRig.shiftKickTimer > 0 && camRig.shiftKickDir < 0
      ? -0.09 * (camRig.shiftKickTimer / 0.14)
      : camRig.shiftKickTimer > 0 && camRig.shiftKickDir > 0
        ? 0.05 * (camRig.shiftKickTimer / 0.16)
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

  // Reset beat cut tracker once race starts so rematch replays the full 6-shot sequence
  if (phase === "racing") camRig.lastCutBeat = -1;

  // Subtle lateral slide keeps the car anchored in view while still hinting at tail slip
  const swingSpeedScale = clamp(speedRatio * 1.35, 0, 1) * highSpeedCalm;
  const outerSwing = -cornerSign * camRig.smoothCornerLoad * 0.26;
  const targetLatOffset =
    clamp(
      slipSigned * -0.9 + (playerCar.roll || 0) * 0.65 + outerSwing - steerSigned * 0.12,
      -0.46,
      0.46,
    ) * swingSpeedScale;
  camRig.smoothLatOffset += (targetLatOffset - camRig.smoothLatOffset) * (1 - Math.exp(-6.5 * dt));

  const shiftKickDist =
    camRig.shiftKickTimer > 0
      ? Math.sin((camRig.shiftKickTimer / (camRig.shiftKickDir > 0 ? 0.16 : 0.14)) * Math.PI) *
        (camRig.shiftKickDir > 0 ? 0.36 : -0.22)
      : 0;
  const boostSurgeEnv =
    camRig.boostSurgeTimer > 0 ? Math.sin((camRig.boostSurgeTimer / 0.42) * Math.PI) : 0;
  const aeroKickEnv =
    camRig.aeroKickTimer > 0 ? Math.sin((camRig.aeroKickTimer / 0.32) * Math.PI) : 0;

  if (phase === "countdown" && camRig.mode !== "hood") {
    const beatIndex = clamp(countdownState?.beatIndex ?? 0, 0, 5);
    const beatPhase = clamp(countdownState?.beatPhase ?? 0, 0, 1);
    const beatPulse = clamp(countdownState?.beatPulse ?? 0, 0, 1);
    const sy = Math.sin(playerCar.yaw);
    const cz = -Math.cos(playerCar.yaw);
    camRightX = Math.cos(playerCar.yaw);
    camRightZ = Math.sin(playerCar.yaw);

    // 6-shot Live TV / RRT4 rhythmic broadcast storyboard synced to every countdown beat.
    // Distinct lens focal lengths, crane arcs, subtle handheld float, and Beat 5 lock-on for GO!
    const SHOTS = [
      // 0: Heli/drone wide sweep arcing across the grid & sunset sky
      {
        fwd: -8.6,
        right: 4.8,
        y: 2.85,
        lookFwd: 20,
        lookRight: -0.9,
        lookY: 2.1,
        fov: 60,
        roll: 0.046,
        driftFwd: 1.5,
        driftRight: -1.45,
        driftY: -0.55,
        arcY: 0.32,
        handheld: 0.035,
      },
      // 1: Ultra-low trackside kerb telephoto framing rear diffuser & tire
      {
        fwd: -3.55,
        right: -1.65,
        y: 0.56,
        lookFwd: 4.2,
        lookRight: 0.12,
        lookY: 0.44,
        fov: 38,
        roll: -0.078,
        driftFwd: 0.45,
        driftRight: 0.35,
        driftY: 0.06,
        arcY: 0.04,
        handheld: 0.045,
      },
      // 2: Reverse nose-wing crane pulling laterally across front wing & rival grid
      {
        fwd: 6.4,
        right: 2.85,
        y: 1.05,
        lookFwd: -0.8,
        lookRight: 0.0,
        lookY: 0.56,
        fov: 52,
        roll: 0.052,
        driftFwd: -0.6,
        driftRight: -1.1,
        driftY: 0.32,
        arcY: 0.12,
        handheld: 0.03,
      },
      // 3: Long telephoto side cockpit / helmet dolly arc
      {
        fwd: 1.35,
        right: -3.75,
        y: 1.18,
        lookFwd: 0.25,
        lookRight: 0.0,
        lookY: 0.64,
        fov: 34,
        roll: -0.062,
        driftFwd: -0.95,
        driftRight: 0.32,
        driftY: 0.08,
        arcY: 0.08,
        handheld: 0.05,
      },
      // 4: Elevated gantry jib sweeping down to frame pack + 5 blazing red lights
      {
        fwd: -9.2,
        right: -2.9,
        y: 4.95,
        lookFwd: 21,
        lookRight: 0.55,
        lookY: 1.75,
        fov: 54,
        roll: 0.042,
        driftFwd: 1.45,
        driftRight: 1.1,
        driftY: -0.75,
        arcY: 0.22,
        handheld: 0.025,
      },
      // 5: HOLD — rock-solid chase lock-on pushing in behind rear wing before lights out!
      {
        fwd: -5.55,
        right: 0.0,
        y: 1.76,
        lookFwd: 22,
        lookRight: 0.0,
        lookY: 1.62,
        fov: 49,
        roll: 0.0,
        driftFwd: 0.58,
        driftRight: 0.0,
        driftY: -0.08,
        arcY: 0.0,
        handheld: 0.0,
      },
    ];
    const shot = SHOTS[beatIndex];
    // Fast entry whip settling smoothly into a controlled broadcast drift
    const easedPhase = 1 - Math.pow(1 - beatPhase, 2.4);
    const portraitShotScale = aspect < 0.9 ? clamp((0.9 - aspect) * 0.42, 0, 0.22) : 0;
    const portraitShotFov = aspect < 0.9 ? clamp((0.9 - aspect) * 32, 0, 18) : 0;
    const revBuzz = (beatIndex === 5 ? 0.019 : 0.008) + beatPulse * 0.016;
    const fwdOff = (shot.fwd + shot.driftFwd * easedPhase) * (1 + portraitShotScale);
    const rightOff = (shot.right + shot.driftRight * easedPhase) * (1 + portraitShotScale * 0.55);
    const heightOff =
      shot.y + shot.driftY * easedPhase + Math.sin(easedPhase * Math.PI) * shot.arcY;

    // Hard cut immediately when beat changes + brief optical switcher shutter flash
    if (camRig.lastCutBeat !== beatIndex) {
      camRig.lastCutBeat = beatIndex;
      camRig.swoopTimer = 0;
      camRig.cutFlashTimer = beatIndex === 5 ? 0.16 : 0.12;
      camRig.currentRoll = shot.roll;
      camRig.currentFov = shot.fov + portraitShotFov + 5.2;
    }

    // Subtle live telephoto operator breathing (zero float on Beat 5 launch lock)
    const opTime = elapsedTime || 0;
    const opFloatX = Math.sin(opTime * 2.1 + beatIndex) * shot.handheld;
    const opFloatY = Math.cos(opTime * 1.7 + beatIndex * 1.3) * shot.handheld * 0.65;

    camRig.smoothCamYaw = playerCar.yaw;
    camRig.smoothLookYaw = playerCar.yaw;
    targetPos.set(
      playerCar.x +
        sy * fwdOff +
        camRightX * (rightOff + opFloatX + Math.sin(opTime * 64) * revBuzz),
      playerCar.y + heightOff + opFloatY + Math.cos(opTime * 71) * revBuzz,
      playerCar.z +
        cz * fwdOff +
        camRightZ * (rightOff + opFloatX + Math.sin(opTime * 64) * revBuzz),
    );
    targetLookAt.set(
      playerCar.x + sy * shot.lookFwd + camRightX * (shot.lookRight + opFloatX * 0.45),
      playerCar.y + shot.lookY + opFloatY * 0.45,
      playerCar.z + cz * shot.lookFwd + camRightZ * (shot.lookRight + opFloatX * 0.45),
    );

    camRig.currentPos.copy(targetPos);
    camRig.currentLookAt.copy(targetLookAt);
    camera.position.copy(targetPos);
    camera.lookAt(targetLookAt);
    camRig.currentRoll += (shot.roll - camRig.currentRoll) * (1 - Math.exp(-10 * dt));
    camera.rotateZ(camRig.currentRoll);

    // Crisp optical snap-zoom on each beat impact + tight tension squeeze on HOLD
    const cutFov =
      shot.fov + portraitShotFov + beatPulse * 4.4 - (beatIndex === 5 ? easedPhase * 5.2 : 0);
    camRig.currentFov += (cutFov - camRig.currentFov) * (1 - Math.exp(-15 * dt));
    if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
      camera.fov = camRig.currentFov;
      camera.updateProjectionMatrix();
    }
    return;
  } else if (camRig.mode === "hood") {
    const hoodDip = camRig.currentPitchDip * 0.32;
    const hoodLookYaw =
      playerCar.yaw + clamp((yawDiff * 0.16 + steerSigned * 0.04) * highSpeedCalm, -0.15, 0.15);
    const hlx = Math.sin(hoodLookYaw);
    const hlz = -Math.cos(hoodLookYaw);
    targetPos.set(
      playerCar.x + fwdX * (0.42 - shiftKickDist * 0.25),
      playerCar.y + 1.0 + hoodDip,
      playerCar.z + fwdZ * (0.42 - shiftKickDist * 0.25),
    );
    targetLookAt.set(
      playerCar.x + hlx * 28,
      playerCar.y + 0.94 + hoodDip * 0.9,
      playerCar.z + hlz * 28,
    );
  } else {
    const kickOffset =
      camRig.launchKickTimer > 0 ? Math.sin((camRig.launchKickTimer / 0.52) * Math.PI) * 1.45 : 0;
    const apexPull =
      (playerCar.apexXFlashTimer || 0) > 0
        ? Math.sin(clamp((playerCar.apexXFlashTimer || 0) / 0.9, 0, 1) * Math.PI) * 0.55
        : 0;
    // NFS 2015 Action Camera: elastic longitudinal lag lets the car surge forward on ERS/shifts
    const safeDt = Math.max(1 / 240, Math.min(dt, 0.05));
    const longAccel = clamp(((playerCar.speed || 0) - (camRig.prevSpeed || 0)) / safeDt, -42, 32);
    camRig.prevSpeed = playerCar.speed || 0;
    const targetAccelLag = clamp(longAccel * 0.022, -0.78, 0.62);
    camRig.smoothAccelLag =
      (camRig.smoothAccelLag ?? 0) +
      (targetAccelLag - (camRig.smoothAccelLag ?? 0)) * (1 - Math.exp(-5.8 * dt));

    // Gentle corner focus squeeze (never crowds high-speed bends)
    const cornerDistDelta = -camRig.smoothCornerLoad * 0.14 + driftIntensity * 0.18;
    const goalDist =
      5.1 +
      portraitPullBack +
      kickOffset +
      apexPull +
      shiftKickDist +
      camRig.smoothAccelLag +
      boostSurgeEnv * 1.08 +
      aeroKickEnv * 0.48 +
      cornerDistDelta +
      speedRatio * 0.28 -
      (playerCar.isBraking ? 0.62 : 0) +
      (playerCar.isBoosting ? 0.52 : 0);
    // Low bumper-hugging Action Cam height brings asphalt racing straight under the lens
    const goalHeight =
      1.7 +
      portraitHeightBoost -
      speedRush * 0.44 -
      (playerCar.isBoosting ? 0.14 : 0) -
      camRig.smoothCornerLoad * 0.06 -
      (inTunnel ? 0.2 : 0) +
      camRig.currentPitchDip;

    // Slight elastic yaw lag lets drifts kick the tail out organically inside the frame
    camRig.smoothCamYaw +=
      wrapAngle(targetCamYaw - camRig.smoothCamYaw) * (1 - Math.exp(-7.6 * dt));
    camRig.smoothLookYaw +=
      wrapAngle(targetLookYaw - camRig.smoothLookYaw) * (1 - Math.exp(-10.8 * dt));
    camRig.smoothDist += (goalDist - camRig.smoothDist) * (1 - Math.exp(-7.8 * dt));
    camRig.smoothHeight += (goalHeight - camRig.smoothHeight) * (1 - Math.exp(-7.8 * dt));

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
    const lookDist = 16.5 + speedRush * 4.8 + camRig.smoothCornerLoad * 2.0;
    targetLookAt.set(
      playerCar.x + lx * lookDist,
      playerCar.y + 0.72 - speedRush * 0.12 - (playerCar.isBraking ? 0.1 : 0),
      playerCar.z + lz * lookDist,
    );
  }

  // Blend cleanly out of the menu framing
  if (camRig.swoopTimer > 0) {
    const raw = 1 - camRig.swoopTimer / 0.68;
    const ease = 1 - Math.pow(1 - raw, 3);
    camRig.currentPos.lerpVectors(camRig.swoopStartPos, targetPos, ease);
    camRig.currentLookAt.lerpVectors(camRig.swoopStartLookAt, targetLookAt, ease);
  } else {
    camRig.currentPos.copy(targetPos);
    camRig.currentLookAt.copy(targetLookAt);
  }

  // Layered physical vibrations (asphalt micro-texture, kerb rumble, boost shimmer, near-miss buffet)
  const kerbAmp = playerCar.kerbIntensity > 0 ? 0.02 * playerCar.kerbIntensity : 0;
  const roadAmp = phase === "racing" ? (playerCar.roadVibration || 0) * 0.0075 : 0;
  const kerbShakeY =
    kerbAmp > 0 || roadAmp > 0
      ? Math.sin(elapsedTime * 34) * kerbAmp + Math.sin(elapsedTime * 29) * roadAmp
      : 0;
  const kerbShakeX =
    kerbAmp > 0 || roadAmp > 0
      ? Math.cos(elapsedTime * 27) * kerbAmp * 0.6 + Math.cos(elapsedTime * 21) * roadAmp * 0.45
      : 0;
  const slipVib = playerCar.slipstreamActive && phase === "racing" ? 0.012 : 0;
  const highSpeedVib =
    phase === "racing" && speedRatio > 0.55 ? Math.pow(speedRatio - 0.55, 1.45) * 0.048 : 0;
  const boostVib =
    phase === "racing" ? (playerCar.isBoosting ? 0.022 : 0) + highSpeedVib + slipVib : 0;
  const boostShakeX =
    boostVib > 0
      ? (Math.sin(elapsedTime * 59) * 0.7 + Math.cos(elapsedTime * 97) * 0.3) * boostVib
      : 0;
  const boostShakeY =
    boostVib > 0
      ? (Math.cos(elapsedTime * 49) * 0.65 + Math.sin(elapsedTime * 83) * 0.35) * boostVib * 0.85
      : 0;

  const nmEnv = camRig.nearMissKickTimer > 0 ? camRig.nearMissKickTimer / 0.22 : 0;
  const nmShake = nmEnv * Math.sin(elapsedTime * 52) * 0.095;

  const impactNorm =
    camRig.impactTimer > 0 && camRig.impactMax > 0 ? camRig.impactTimer / camRig.impactMax : 0;
  const impactAge = 1 - impactNorm;
  // Sharp initial spring punch + rapid damped settle (feels weighty, never sluggish).
  const impactEnvelope =
    impactNorm > 0
      ? Math.exp(-6.2 * impactAge) *
        Math.sin(Math.min(1, impactAge * 6.5) * Math.PI * 0.5) *
        camRig.impactSeverity
      : 0;
  const impactWave = impactNorm > 0 ? Math.cos(impactAge * 38) * Math.exp(-7.5 * impactAge) : 0;
  const scrapeInt = playerCar.isWallScraping
    ? clamp(playerCar.wallScrapeIntensity || 0.4, 0.2, 1)
    : 0;
  const scrapeBuzzX = scrapeInt > 0 ? Math.sin(elapsedTime * 74) * 0.042 * scrapeInt : 0;
  const scrapeBuzzY = scrapeInt > 0 ? Math.cos(elapsedTime * 89) * 0.028 * scrapeInt : 0;

  const hitWorldPush = impactEnvelope * (camRig.impactKind === "wall" ? 0.36 : 0.26);
  const hitSideKick =
    (playerCar.hitRollImpulse || 0) * 5.2 + impactWave * camRig.impactSeverity * 0.14 + scrapeBuzzX;
  const hitBackKick = Math.abs(playerCar.hitPitchImpulse || 0) * 8.5 + impactEnvelope * 0.34;
  const hitBounceY = impactWave * camRig.impactSeverity * 0.1 + scrapeBuzzY;

  const totalSide = hitSideKick + kerbShakeX + boostShakeX + nmShake;
  camera.position.copy(camRig.currentPos);
  camera.position.x +=
    camRightX * totalSide -
    Math.sin(camRig.smoothCamYaw) * hitBackKick +
    camRig.impactDirX * hitWorldPush;
  camera.position.z +=
    camRightZ * totalSide +
    Math.cos(camRig.smoothCamYaw) * hitBackKick +
    camRig.impactDirZ * hitWorldPush;
  camera.position.y += kerbShakeY + boostShakeY + hitBounceY;
  camera.lookAt(camRig.currentLookAt);

  // Weighted gyro-arm Action Cam horizon roll (smooth, planted, never jerky)
  const maxRoll = camRig.mode === "hood" ? 0.056 : 0.078;
  const gForceRoll =
    cornerSign * camRig.smoothCornerLoad * 0.038 +
    steerSigned * 0.026 +
    playerCar.roll * 0.24 +
    slipSigned * -0.052 +
    (playerCar.hitRollImpulse || 0) * 0.85 +
    nmEnv * 0.014;
  const targetRoll = clamp(gForceRoll, -maxRoll, maxRoll);
  camRig.currentRoll += (targetRoll - camRig.currentRoll) * (1 - Math.exp(-6.0 * dt));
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
    camRig.shiftKickTimer > 0 && camRig.shiftKickDir > 0 ? 2.2 * (camRig.shiftKickTimer / 0.16) : 0;
  const overtakeFov =
    camRig.overtakeKickTimer > 0 ? Math.sin((camRig.overtakeKickTimer / 0.34) * Math.PI) * 3.2 : 0;
  const brakeFov = playerCar.isBraking ? -4.2 : 0;
  const cornerFov = -camRig.smoothCornerLoad * 1.5 + driftIntensity * 1.6;
  const tunnelFov = inTunnel ? 4.8 : 0;
  const nmFov = nmEnv * 2.6;
  const impactFov =
    impactEnvelope > 0 ? -impactEnvelope * (camRig.impactKind === "wall" ? 6.2 : 4.2) : 0;

  const targetFov =
    52 +
    portraitFovBoost +
    litZoom +
    Math.pow(clamp(speedRatio, 0, 1.15), 1.45) * 27.5 +
    (playerCar.isBoosting ? 12.0 : 0) +
    (playerCar.isBoosting && playerCar.overtakeReady ? 2.0 : 0) +
    boostSurgeEnv * 5.2 +
    aeroKickEnv * 3.8 +
    (playerCar.slipstreamActive ? 2.8 : 0) +
    apexEnv * 6.8 +
    launchEnv * 7.6 +
    shiftFov +
    overtakeFov +
    brakeFov +
    cornerFov +
    tunnelFov +
    nmFov +
    impactFov;
  camRig.currentFov += (targetFov - camRig.currentFov) * (1 - Math.exp(-8.5 * dt));
  if (Math.abs(camera.fov - camRig.currentFov) > 0.05) {
    camera.fov = camRig.currentFov;
    camera.updateProjectionMatrix();
  }
}
