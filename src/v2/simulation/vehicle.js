import { clamp, wrapAngle, wrapDelta } from "../../utils/math.js";
import { F1_2026_RULES, VEHICLE_SPEC } from "../config/rules.js";
import { projectOntoTrack, trackCoordsToWorld } from "../tracks/geometry.js";
import { stepPowertrain, updateGearAndRpm } from "./powertrain.js";
import { resolveChassisBarrier } from "./barrier-contact.js";
import { updateWheelSurface } from "../tracks/wheel-surface.js";

export function createVehicleState({
  id,
  name,
  number,
  teamId,
  isPlayer = false,
  track,
  startS = 0,
  startD = 0,
  personality = null,
  legacySurfacePhysics = false,
}) {
  const spawn = trackCoordsToWorld(track, startS, startD, 0);
  return {
    id,
    name,
    number,
    teamId,
    isPlayer,
    personality,
    legacySurfacePhysics,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    yaw: spawn.yaw,
    prevX: spawn.x,
    prevY: spawn.y,
    prevZ: spawn.z,
    prevYaw: spawn.yaw,
    vx: 0,
    vz: 0,
    speed: 0,
    throttleInput: 0,
    steerInput: 0,
    steerAngle: 0,
    slipAngle: 0,
    pitch: 0,
    roll: 0,
    wheelSpin: 0,
    prevPitch: 0,
    prevRoll: 0,
    prevWheelSpin: 0,
    gear: 1,
    rpmRatio: 0.2,
    downshiftPopTimer: 0,
    brakeHeat: 0,
    cornerMemoryTimer: 0,
    apexXFlashTimer: 0,
    launchFlashTimer: 0,
    clipZoneCooldown: 0,
    clipZoneFlashTimer: 0,
    flowCount: 0,
    flowTimer: 0,
    bestFlow: 0,
    s: spawn.sample.s,
    d: startD,
    trackIndex: spawn.sample.index,
    surfaceType: "asphalt",
    trackSurface: spawn.sample.surface,
    sector: spawn.sample.sector,
    kerbIntensity: 0,
    wheelRoadHeight: [0, 0, 0, 0],
    kerbLoad: 0,
    ersEnergy: 1.0,
    aeroMode: "Z",
    isBraking: false,
    isBoosting: false,
    isHarvesting: false,
    isDrifting: false,
    driftCharge: 0,
    overtakeReady: false,
    mgukLoad: 0,
    brakeRamp: 0,
    slipstreamActive: false,
    wallHitTimer: 0,
    wallScrapeTimer: 0,
    isWallScraping: false,
    wallScrapeIntensity: 0,
    carHitTimer: 0,
    hitSeverity: 0,
    hitKind: null,
    hitRollImpulse: 0,
    hitPitchImpulse: 0,
    hitYawVel: 0,
    hitSide: 0,
    hitCooldown: 0,
    hitContactX: 0,
    hitContactY: 0,
    hitContactZ: 0,
    hitBurstSeq: 0,
    hitBurstKind: null,
    hitBurstSeverity: 0,
    hitBurstX: 0,
    hitBurstY: 0,
    hitBurstZ: 0,
    hitBurstNx: 0,
    hitBurstNz: 0,
    aiPaceFactor: 1.0,
    aiBasePace: 1.0,
    lap: 0,
    checkpointMask: 0,
    lapStartTime: 0,
    lastLapTime: null,
    bestLapTime: null,
    totalTime: 0,
    finished: false,
    finishOrder: 0,
  };
}

/**
 * Extends the player's arcade FLOW combo chain (APEX X, near-miss, overtake, perfect launch).
 * Deterministic and capped cleanly via F1_2026_RULES.
 */
export function bumpFlow(car) {
  if (!car || !car.isPlayer || car.finished) return 0;
  car.flowCount = (car.flowTimer > 0 ? car.flowCount || 0 : 0) + 1;
  car.flowTimer = F1_2026_RULES.flowWindowSec;
  if (car.flowCount > (car.bestFlow || 0)) {
    car.bestFlow = car.flowCount;
  }
  if (car.flowCount >= 2) {
    car.ersEnergy = Math.min(1, car.ersEnergy + F1_2026_RULES.flowErsBonus);
  }
  return car.flowCount;
}

function snapshotPreviousPose(car) {
  car.prevX = car.x;
  car.prevY = car.y;
  car.prevZ = car.z;
  car.prevYaw = car.yaw;
  car.prevPitch = car.pitch;
  car.prevRoll = car.roll;
  car.prevWheelSpin = car.wheelSpin;
}

function decayTransientTimers(car, dt) {
  car.wallHitTimer = Math.max(0, car.wallHitTimer - dt);
  car.wallScrapeTimer = Math.max(0, (car.wallScrapeTimer || 0) - dt);
  car.carHitTimer = Math.max(0, car.carHitTimer - dt);
  car.hitCooldown = Math.max(0, (car.hitCooldown || 0) - dt);
  car.hitSeverity = Math.max(0, (car.hitSeverity || 0) - dt * 2.6);
  if (car.hitSeverity <= 0.01) car.hitKind = null;
  car.hitRollImpulse *= Math.exp(-9.5 * dt);
  car.hitPitchImpulse *= Math.exp(-10.5 * dt);
  // Allow player counter-steering to settle collision yaw kicks even more naturally.
  const counterSteer = car.hitYawVel * (car.steerInput || 0) < 0 ? 1.55 : 1.0;
  car.hitYawVel = (car.hitYawVel || 0) * Math.exp(-8.5 * counterSteer * dt);
  car.isWallScraping = false;
  car.wallScrapeIntensity = (car.wallScrapeIntensity || 0) * Math.exp(-12 * dt);
  car.downshiftPopTimer = Math.max(0, car.downshiftPopTimer - dt);
  car.apexXFlashTimer = Math.max(0, car.apexXFlashTimer - dt);
  car.launchFlashTimer = Math.max(0, (car.launchFlashTimer || 0) - dt);
  car.clipZoneCooldown = Math.max(0, (car.clipZoneCooldown || 0) - dt);
  car.clipZoneFlashTimer = Math.max(0, (car.clipZoneFlashTimer || 0) - dt);
  if ((car.flowTimer || 0) > 0) {
    car.flowTimer = Math.max(0, car.flowTimer - dt);
    if (car.flowTimer <= 0) car.flowCount = 0;
  }
}

function updateSteeringAngle(car, rawSteer, speed, dt) {
  const target = clamp(rawSteer || 0, -1, 1);
  const reversing = car.steerInput * target < 0;
  const legacy = Boolean(car.legacySurfacePhysics);
  const turnInRate = legacy ? (speed > 55 ? 3.8 : 4.8) : speed > 55 ? 5.4 : 6.6;
  const rate = target === 0 || reversing ? (legacy ? 9.0 : 11.2) : turnInRate;
  const delta = clamp(target - car.steerInput, -rate * dt, rate * dt);
  car.steerInput += delta;

  const maxAngle = 0.56 / (1 + 0.00072 * speed * speed);
  car.steerAngle = car.steerInput * maxAngle;
}

export function recordImpactBurst(car, kind, severity, x, y, z, nx, nz) {
  car.hitBurstSeq = (car.hitBurstSeq || 0) + 1;
  car.hitBurstKind = kind;
  car.hitBurstSeverity = clamp(severity, 0.12, 1.0);
  car.hitBurstX = x;
  car.hitBurstY = y;
  car.hitBurstZ = z;
  car.hitBurstNx = nx;
  car.hitBurstNz = nz;
  car.hitSeverity = Math.max(car.hitSeverity || 0, car.hitBurstSeverity);
  car.hitKind = kind;
}

export function resolveBarrierBoundary(car, proj, emitImpact = true) {
  if (!car.legacySurfacePhysics)
    return resolveChassisBarrier(car, proj, emitImpact, recordImpactBurst);
  return resolveLegacyBarrier(car, proj, emitImpact);
}

function resolveLegacyBarrier(car, proj, emitImpact) {
  const minD = -proj.wallHalfLeft + VEHICLE_SPEC.halfWidth;
  const maxD = proj.wallHalfRight - VEHICLE_SPEC.halfWidth;
  if (proj.d >= minD && proj.d <= maxD) return false;

  const clampedD = clamp(proj.d, minD, maxD);
  const push = clampedD - proj.d;
  const { sample } = proj;

  car.x += sample.right.x * push;
  car.z += sample.right.z * push;

  const outwardSign = proj.d > maxD ? 1 : -1;
  const normalX = -sample.right.x * outwardSign;
  const normalZ = -sample.right.z * outwardSign;
  const contactX = car.x - normalX * VEHICLE_SPEC.halfWidth;
  const contactY = car.y + 0.42;
  const contactZ = car.z - normalZ * VEHICLE_SPEC.halfWidth;

  const vDotRight = car.vx * sample.right.x + car.vz * sample.right.z;
  const outwardSpeed = vDotRight * outwardSign;
  const trackYaw = Math.atan2(sample.tangent.x, -sample.tangent.z);
  const targetYaw = trackYaw - outwardSign * 0.055;
  const yawDiff = wrapAngle(targetYaw - car.yaw);

  // Progressive RRT4-style wall deflection: aligns nose smoothly along barrier without snap or soft-lock.
  car.yaw = wrapAngle(car.yaw + clamp(yawDiff, -0.16, 0.16));

  car.hitContactX = contactX;
  car.hitContactY = contactY;
  car.hitContactZ = contactZ;
  car.hitSide = outwardSign;

  const vDotForward = car.vx * sample.tangent.x + car.vz * sample.tangent.z;
  const preSpeed = Math.hypot(car.vx, car.vz);
  let impactTriggered = false;

  if (outwardSpeed > 0) {
    const impactSeverity = clamp(outwardSpeed / Math.max(12, preSpeed), 0.08, 0.58);
    const retain = clamp(0.8 - impactSeverity * 0.54, 0.4, 0.78);
    const slideForward = Math.max(Math.min(preSpeed * retain, 12), vDotForward * retain);
    const bounceInward = Math.min(outwardSpeed * 0.25, 4.8);
    car.vx = sample.tangent.x * slideForward + normalX * bounceInward;
    car.vz = sample.tangent.z * slideForward + normalZ * bounceInward;

    if (outwardSpeed > 2.2 && emitImpact) {
      const severity = clamp((outwardSpeed - 2.0) / 22, 0.18, 1.0);
      car.wallHitTimer = Math.max(car.wallHitTimer || 0, 0.16 + severity * 0.26);
      car.hitRollImpulse = outwardSign * severity * 0.058;
      car.hitPitchImpulse = -severity * 0.032;
      car.hitYawVel = clamp((car.hitYawVel || 0) - outwardSign * severity * 0.24, -1.6, 1.6);

      if ((car.hitCooldown || 0) <= 0) {
        recordImpactBurst(car, "wall", severity, contactX, contactY, contactZ, normalX, normalZ);
        car.hitCooldown = 0.11;
        impactTriggered = true;
      }
    }
  } else {
    // Scraping parallel to the barrier keeps forward slide with realistic friction.
    const slideForward = Math.max(0, vDotForward * 0.94);
    const inwardSpeed = Math.min(0, outwardSpeed) * 0.5;
    car.vx = sample.tangent.x * slideForward + sample.right.x * outwardSign * inwardSpeed;
    car.vz = sample.tangent.z * slideForward + sample.right.z * outwardSign * inwardSpeed;
  }

  const speedNow = Math.hypot(car.vx, car.vz);
  if (speedNow > 4.5 && emitImpact) {
    car.isWallScraping = true;
    car.wallScrapeTimer = 0.14;
    car.wallScrapeIntensity = clamp(speedNow / 55, 0.2, 1.0);
  }

  return impactTriggered ? "impact" : true;
}

function updateLapProgress(car, track, newS, raceTime) {
  const quarter = track.length * 0.25;
  if (newS >= quarter && newS < quarter * 2) car.checkpointMask |= 1;
  if (newS >= quarter * 2 && newS < quarter * 3) car.checkpointMask |= 2;
  if (newS >= quarter * 3) car.checkpointMask |= 4;

  const sDelta = wrapDelta(car.s, newS, track.length);
  const crossedFinish = car.s > track.length * 0.85 && newS < track.length * 0.15 && sDelta > 0;
  if (!crossedFinish) return false;

  if (car.lap === 0) {
    car.lap = 1;
    car.lapStartTime = raceTime;
    car.checkpointMask = 0;
    return false;
  }

  if (car.checkpointMask === 7) {
    const lapTime = raceTime - car.lapStartTime;
    car.lastLapTime = lapTime;
    if (car.bestLapTime === null || lapTime < car.bestLapTime) {
      car.bestLapTime = lapTime;
    }
    car.lap += 1;
    car.lapStartTime = raceTime;
    car.checkpointMask = 0;
    return true;
  }
  return false;
}

function stepChassisDynamics(
  car,
  forwardSpeed,
  lateralSpeed,
  throttleInput,
  brakeInput,
  powertrain,
  dt,
) {
  const isModeX = car.aeroMode === "X";
  const paceScale = car.isPlayer ? 1.0 : (car.aiPaceFactor ?? 1.0) * (car.aiBasePace ?? 1.0);
  const topSpeedBias = (car.personality?.topSpeedBias ?? 1.0) * paceScale;
  const maxSpeed =
    (isModeX ? VEHICLE_SPEC.maxSpeedX : VEHICLE_SPEC.maxSpeedZ) * topSpeedBias +
    powertrain.boostCeiling;
  // Trailing AI gets a proportional corner-exit acceleration lift (never affects player or replays)
  const aiAccelScale = !car.isPlayer && paceScale > 1.0 ? 1 + (paceScale - 1) * 0.9 : 1.0;
  const baseAccel = (isModeX ? VEHICLE_SPEC.baseAccelX : VEHICLE_SPEC.baseAccelZ) * aiAccelScale;
  const legacy = Boolean(car.legacySurfacePhysics);
  const slipFactor = legacy
    ? F1_2026_RULES.slipstreamGainFactor
    : F1_2026_RULES.slipstreamArcadeFactor;
  const baseDrag = (isModeX ? VEHICLE_SPEC.dragX : VEHICLE_SPEC.dragZ) * (car.slipstreamActive ? slipFactor : 1.0);
  const downforceCoeff = isModeX ? VEHICLE_SPEC.downforceX : VEHICLE_SPEC.downforceZ;

  const baseGrip =
    car.surfaceType === "runoff" ? 0.54 : car.surfaceType === "kerb" ? (legacy ? 0.94 : 0.96) : 1.0;
  const kerbLoad = legacy ? 0 : car.kerbLoad;
  const surfaceGrip = baseGrip * (1 - kerbLoad * 0.12);
  const surfaceDrag = (car.surfaceType === "runoff" ? 1.1 : 0) + kerbLoad * 0.22;

  let longAccel = 0;
  if (car.isBraking) {
    longAccel =
      -VEHICLE_SPEC.maxBrakeDecel * brakeInput * car.brakeRamp * (0.7 + 0.3 * surfaceGrip);
  } else {
    const speedRatio = clamp(forwardSpeed / maxSpeed, 0, 1.15);
    const engineThrust = legacy
      ? throttleInput * baseAccel * clamp(1.12 - speedRatio * 0.85, 0.08, 1.12)
      : throttleInput * baseAccel * clamp(1.16 - speedRatio * 0.8, 0.14, 1.16);
    const runoffPenalty = car.surfaceType === "runoff" ? 0.4 : 1.0;
    longAccel = (engineThrust + powertrain.ersThrust) * runoffPenalty;
  }

  const aeroDragDecel = baseDrag * forwardSpeed * Math.abs(forwardSpeed);
  // Reward clean Mode Z / trail-brake slides with lower scrub; keep flat-out no-brake sliding scrubby
  const cleanSlide = !legacy && (!isModeX || car.brakeHeat > 0.06);
  const driftScrubFactor = cleanSlide ? 0.16 : 0.25;
  const driftScrubDecel =
    car.isDrifting && !car.isBraking ? Math.abs(car.slipAngle) * forwardSpeed * driftScrubFactor : 0;
  const rollingDecel = (0.35 + surfaceDrag) * Math.sign(forwardSpeed);
  let nextForward = Math.max(
    0,
    forwardSpeed + (longAccel - aeroDragDecel - driftScrubDecel - rollingDecel) * dt,
  );

  if (car.surfaceType === "runoff" && nextForward > 25) {
    nextForward -= (nextForward - 25) * Math.min(1, dt * 3.3);
  }

  const totalGrip =
    (VEHICLE_SPEC.baseMechanicalGrip + downforceCoeff * nextForward * nextForward) * surfaceGrip;
  const brakeDemandRatio = car.isBraking ? clamp(brakeInput * car.brakeRamp * 0.82, 0, 0.82) : 0;
  const availableLatGrip = totalGrip * Math.sqrt(1 - brakeDemandRatio * brakeDemandRatio * 0.72);

  const steerCurvature = Math.tan(car.steerAngle) / VEHICLE_SPEC.wheelbase;
  const requestedLatAccel = nextForward * nextForward * steerCurvature;
  const absReq = Math.abs(requestedLatAccel);

  let effectiveYawRate = nextForward * steerCurvature;
  let targetSlipRatio = 0;
  if (absReq > availableLatGrip && nextForward > 4) {
    const excess = absReq - availableLatGrip;
    const gripRatio = availableLatGrip / absReq;
    // RRT4 brake-initiated / kerb-loaded oversteer: expressive tail-out slide that remains cleanly catchable,
    // without making flat-out no-brake cornering faster than proper braking.
    const kerbUnsettle = !car.legacySurfacePhysics && car.kerbLoad > 0.35 && nextForward > 36;
    const trailDriftActive = (car.brakeHeat > 0.06 || kerbUnsettle) && car.surfaceType !== "runoff";
    const driftAssist = trailDriftActive ? (isModeX ? 0.24 : 0.34) : 0.12;
    const knee = gripRatio + (1 - gripRatio) * driftAssist * Math.tanh(excess / availableLatGrip);
    effectiveYawRate *= knee;
    targetSlipRatio =
      clamp(excess / totalGrip, 0, trailDriftActive ? 0.46 : 0.34) * Math.sign(car.steerAngle);
  }

  car.yaw = wrapAngle(car.yaw + (effectiveYawRate + (car.hitYawVel || 0)) * dt);

  const targetLateralSpeed = -nextForward * targetSlipRatio * 0.46;
  const latStiffness =
    car.surfaceType === "runoff"
      ? 5.2
      : !car.legacySurfacePhysics && car.brakeHeat > 0.06 && Math.abs(targetSlipRatio) > 0.18
        ? 8.8
        : 10.5;
  const nextLateral =
    lateralSpeed + (targetLateralSpeed - lateralSpeed) * Math.min(1, latStiffness * dt);

  const fwdX = Math.sin(car.yaw);
  const fwdZ = -Math.cos(car.yaw);
  const rightX = Math.cos(car.yaw);
  const rightZ = Math.sin(car.yaw);

  car.vx = fwdX * nextForward + rightX * nextLateral;
  car.vz = fwdZ * nextForward + rightZ * nextLateral;
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  return { longAccel, effectiveYawRate, forwardSpeed: nextForward, boostCeiling: powertrain.boostCeiling };
}

function updateVehicleTelemetry(car, finalProj, prevAeroMode, brakeInput, dynamics, dt) {
  car.s = finalProj.s;
  car.d = finalProj.d;
  car.trackIndex = finalProj.index;
  car.surfaceType = finalProj.surfaceType;
  car.trackSurface = finalProj.sample.surface;
  car.sector = finalProj.sample.sector;
  car.y = finalProj.sample.position.y + finalProj.sample.right.y * finalProj.d;
  car.kerbIntensity =
    finalProj.surfaceType === "kerb" ? clamp(dynamics.forwardSpeed / 60, 0.2, 1.0) : 0;

  car.speed = Math.hypot(car.vx, car.vz);
  car.wheelSpin = (car.wheelSpin + (car.speed / VEHICLE_SPEC.wheelRadius) * dt) % (Math.PI * 2);

  const moveYaw = car.speed > 2 ? Math.atan2(car.vx, -car.vz) : car.yaw;
  car.slipAngle = clamp(wrapAngle(car.yaw - moveYaw), -0.5, 0.5);
  car.isDrifting = Math.abs(car.slipAngle) > 0.13 && car.speed > 24 && car.surfaceType !== "runoff";
  if (car.isDrifting && !car.isBoosting && !car.isBraking) {
    car.ersEnergy = Math.min(1, car.ersEnergy + (car.legacySurfacePhysics ? 0.03 : 0.075) * dt);
  }
  if (!car.legacySurfacePhysics) {
    const cleanSlide = car.isDrifting && (car.aeroMode === "Z" || car.brakeHeat > 0.06);
    if (cleanSlide && !car.isBraking && car.throttleInput > 0.35 && car.surfaceType !== "runoff") {
      car.driftCharge = Math.min(1.2, (car.driftCharge || 0) + dt);
    } else if (car.surfaceType === "runoff" || car.isBraking) {
      car.driftCharge = 0;
    } else if ((car.driftCharge || 0) >= F1_2026_RULES.driftMiniTurboMinSec) {
      if (Math.abs(car.steerInput) < 0.25 && Math.abs(car.slipAngle) < 0.14 && car.throttleInput > 0.35) {
        const isDeep = car.driftCharge >= F1_2026_RULES.driftMiniTurboDeepSec;
        const impulse = isDeep
          ? F1_2026_RULES.driftMiniTurboDeepImpulse
          : F1_2026_RULES.driftMiniTurboImpulse;
        const ersBonus = isDeep
          ? F1_2026_RULES.driftMiniTurboDeepErs
          : F1_2026_RULES.driftMiniTurboErs;
        car.ersEnergy = Math.min(1, car.ersEnergy + ersBonus);
        car.apexXFlashTimer = Math.max(car.apexXFlashTimer || 0, isDeep ? 0.85 : 0.55);
        bumpFlow(car);
        const surgeCeiling = VEHICLE_SPEC.maxSpeedX + dynamics.boostCeiling;
        const nextSpeed = Math.min(surgeCeiling, car.speed + impulse);
        if (nextSpeed > car.speed) {
          const boostDelta = nextSpeed - car.speed;
          car.vx += Math.sin(car.yaw) * boostDelta;
          car.vz += -Math.cos(car.yaw) * boostDelta;
          car.speed = nextSpeed;
        }
        car.driftCharge = 0;
      } else {
        car.driftCharge = Math.max(0, car.driftCharge - dt * 0.45);
      }
    } else {
      car.driftCharge = Math.max(0, (car.driftCharge || 0) - dt * 0.6);
    }
  }

  const targetPitch = clamp(-dynamics.longAccel / 45, -0.045, 0.045);
  const targetRoll = clamp(
    dynamics.effectiveYawRate * (dynamics.forwardSpeed / 85) * 0.045,
    -0.06,
    0.06,
  );
  car.pitch += (targetPitch - car.pitch) * Math.min(1, 10 * dt);
  car.roll += (targetRoll - car.roll) * Math.min(1, 10 * dt);

  if (car.isBraking) {
    car.brakeHeat = clamp(car.brakeHeat + brakeInput * dt * 2.2, 0, 1);
  } else {
    car.brakeHeat = Math.max(0, car.brakeHeat - dt * 1.1);
  }

  if (Math.abs(finalProj.sample.curvature) > 0.0055 && car.speed > 28) {
    car.cornerMemoryTimer = 0.85;
  } else {
    car.cornerMemoryTimer = Math.max(0, car.cornerMemoryTimer - dt);
  }

  if (
    prevAeroMode === "Z" &&
    car.aeroMode === "X" &&
    car.cornerMemoryTimer > 0 &&
    Math.abs(finalProj.sample.curvature) < 0.0045 &&
    Math.abs(car.steerInput) < 0.3 &&
    car.surfaceType !== "runoff"
  ) {
    car.apexXFlashTimer = 1.05;
    car.cornerMemoryTimer = 0;
    car.ersEnergy = Math.min(1, car.ersEnergy + F1_2026_RULES.apexXRegenBonus);
    bumpFlow(car);
    const apexCeiling = VEHICLE_SPEC.maxSpeedX + dynamics.boostCeiling;
    const nextSpeed = Math.min(apexCeiling, car.speed + F1_2026_RULES.apexXSpeedImpulse);
    const fwdX = Math.sin(car.yaw);
    const fwdZ = -Math.cos(car.yaw);
    if (nextSpeed > car.speed) {
      const boostDelta = nextSpeed - car.speed;
      car.vx += fwdX * boostDelta;
      car.vz += fwdZ * boostDelta;
      car.speed = nextSpeed;
    }
  }

  updateGearAndRpm(car, car.speed);
}

export function stepVehicle(car, input, track, dt, raceTime) {
  snapshotPreviousPose(car);
  decayTransientTimers(car, dt);

  const prevAeroMode = car.aeroMode;
  if (input.aeroMode === "X" || input.aeroMode === "Z") {
    car.aeroMode = input.aeroMode;
  }

  const fwdX = Math.sin(car.yaw);
  const fwdZ = -Math.cos(car.yaw);
  const rightX = Math.cos(car.yaw);
  const rightZ = Math.sin(car.yaw);
  const forwardSpeed = car.vx * fwdX + car.vz * fwdZ;
  const lateralSpeed = car.vx * rightX + car.vz * rightZ;

  updateSteeringAngle(car, input.steering, Math.max(0, forwardSpeed), dt);

  const brakeInput = clamp(input.brake || 0, 0, 1);
  const throttleInput = brakeInput > 0.1 ? 0 : clamp(input.throttle ?? 1, 0, 1);
  car.isBraking = brakeInput > 0.05 && forwardSpeed > 1.5;
  const brakeStart = car.legacySurfacePhysics ? 0.45 : 0.60;
  const brakeRate = car.legacySurfacePhysics ? 6.5 : 8.0;
  car.brakeRamp = car.isBraking
    ? car.brakeRamp === 0
      ? brakeStart
      : clamp(car.brakeRamp + dt * brakeRate, brakeStart, 1.0)
    : 0;

  car.throttleInput = throttleInput;
  const wantsBoost = Boolean(input.boost) && !car.isBraking && throttleInput > 0.3;
  const powertrain = stepPowertrain(car, forwardSpeed, brakeInput, wantsBoost, dt);
  const dynamics = stepChassisDynamics(
    car,
    forwardSpeed,
    lateralSpeed,
    throttleInput,
    brakeInput,
    powertrain,
    dt,
  );

  const proj = projectOntoTrack(track, car.x, car.z, car.trackIndex);
  const wallResult = resolveBarrierBoundary(car, proj);
  const hitWall = Boolean(wallResult);
  const wallImpact = wallResult === "impact";
  if (car.wallScrapeTimer > 0 && car.speed > 4.5) {
    car.isWallScraping = true;
  }
  const finalProj = hitWall ? projectOntoTrack(track, car.x, car.z, proj.index) : proj;
  const lapCompleted = updateLapProgress(car, track, finalProj.s, raceTime);

  updateVehicleTelemetry(car, finalProj, prevAeroMode, brakeInput, dynamics, dt);
  car.kerbLoad = updateWheelSurface(car, track, finalProj);
  if (!car.legacySurfacePhysics) {
    car.kerbIntensity = Math.max(car.kerbIntensity, car.kerbLoad * Math.min(car.speed / 24, 1));
  }

  return { lapCompleted, hitWall, wallImpact };
}
