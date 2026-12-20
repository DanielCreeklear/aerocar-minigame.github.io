import { clamp, wrapAngle, wrapDelta } from "../../utils/math.js";
import { F1_2026_RULES, VEHICLE_SPEC } from "../config/rules.js";
import { projectOntoTrack, trackCoordsToWorld } from "../tracks/geometry.js";
import { stepPowertrain, updateGearAndRpm } from "./powertrain.js";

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
}) {
  const spawn = trackCoordsToWorld(track, startS, startD, 0);
  return {
    id,
    name,
    number,
    teamId,
    isPlayer,
    personality,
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
    s: spawn.sample.s,
    d: startD,
    trackIndex: spawn.sample.index,
    surfaceType: "asphalt",
    trackSurface: spawn.sample.surface,
    sector: spawn.sample.sector,
    kerbIntensity: 0,
    ersEnergy: 1.0,
    aeroMode: "Z",
    isBraking: false,
    isBoosting: false,
    isHarvesting: false,
    isDrifting: false,
    overtakeReady: false,
    mgukLoad: 0,
    brakeRamp: 0,
    slipstreamActive: false,
    wallHitTimer: 0,
    carHitTimer: 0,
    hitRollImpulse: 0,
    hitPitchImpulse: 0,
    hitSide: 0,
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
  car.carHitTimer = Math.max(0, car.carHitTimer - dt);
  car.hitRollImpulse *= Math.exp(-9.5 * dt);
  car.hitPitchImpulse *= Math.exp(-10.5 * dt);
  car.downshiftPopTimer = Math.max(0, car.downshiftPopTimer - dt);
  car.apexXFlashTimer = Math.max(0, car.apexXFlashTimer - dt);
  car.launchFlashTimer = Math.max(0, (car.launchFlashTimer || 0) - dt);
}

function updateSteeringAngle(car, rawSteer, speed, dt) {
  const target = clamp(rawSteer || 0, -1, 1);
  const reversing = car.steerInput * target < 0;
  const turnInRate = speed > 55 ? 3.8 : 4.8;
  const rate = target === 0 || reversing ? 9.0 : turnInRate;
  const delta = clamp(target - car.steerInput, -rate * dt, rate * dt);
  car.steerInput += delta;

  const maxAngle = 0.56 / (1 + 0.00058 * speed * speed);
  car.steerAngle = car.steerInput * maxAngle;
}

function resolveBarrierBoundary(car, proj) {
  const minD = -proj.wallHalfLeft + VEHICLE_SPEC.halfWidth;
  const maxD = proj.wallHalfRight - VEHICLE_SPEC.halfWidth;
  if (proj.d >= minD && proj.d <= maxD) return false;

  const clampedD = clamp(proj.d, minD, maxD);
  const push = clampedD - proj.d;
  const { sample } = proj;

  car.x += sample.right.x * push;
  car.z += sample.right.z * push;

  const outwardSign = proj.d > maxD ? 1 : -1;
  const vDotRight = car.vx * sample.right.x + car.vz * sample.right.z;
  const outwardSpeed = vDotRight * outwardSign;
  const trackYaw = Math.atan2(sample.tangent.x, -sample.tangent.z);
  const targetYaw = trackYaw - outwardSign * 0.06;
  const yawDiff = wrapAngle(targetYaw - car.yaw);

  // Progressive wall deflection: aligns nose smoothly along barrier without 1-frame snap or soft-lock.
  car.yaw = wrapAngle(car.yaw + clamp(yawDiff, -0.15, 0.15));

  const vDotForward = car.vx * sample.tangent.x + car.vz * sample.tangent.z;
  if (outwardSpeed > 0) {
    const impactSeverity = clamp(outwardSpeed / Math.max(12, car.speed), 0.1, 0.55);
    const retain = clamp(0.78 - impactSeverity * 0.58, 0.38, 0.76);
    const slideForward = Math.max(Math.min(car.speed * retain, 12), vDotForward * retain);
    const bounceInward = Math.min(outwardSpeed * 0.24, 4.5);
    car.vx = sample.tangent.x * slideForward - sample.right.x * outwardSign * bounceInward;
    car.vz = sample.tangent.z * slideForward - sample.right.z * outwardSign * bounceInward;
    if (outwardSpeed > 4.5) {
      car.wallHitTimer = 0.35;
      const severity = clamp(outwardSpeed / 22, 0.25, 1.0);
      car.hitRollImpulse = outwardSign * severity * 0.055;
      car.hitPitchImpulse = -severity * 0.028;
      car.hitSide = outwardSign;
    }
  } else {
    // Scraping parallel to the barrier keeps forward slide with noticeable friction.
    const slideForward = Math.max(0, vDotForward * 0.92);
    const inwardSpeed = Math.min(0, outwardSpeed) * 0.5;
    car.vx = sample.tangent.x * slideForward + sample.right.x * outwardSign * inwardSpeed;
    car.vz = sample.tangent.z * slideForward + sample.right.z * outwardSign * inwardSpeed;
  }
  return true;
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
  const baseDrag =
    (isModeX ? VEHICLE_SPEC.dragX : VEHICLE_SPEC.dragZ) *
    (car.slipstreamActive ? F1_2026_RULES.slipstreamGainFactor : 1.0);
  const downforceCoeff = isModeX ? VEHICLE_SPEC.downforceX : VEHICLE_SPEC.downforceZ;

  const surfaceGrip = car.surfaceType === "runoff" ? 0.54 : car.surfaceType === "kerb" ? 0.94 : 1.0;
  const surfaceDrag = car.surfaceType === "runoff" ? 1.1 : 0;

  let longAccel = 0;
  if (car.isBraking) {
    longAccel =
      -VEHICLE_SPEC.maxBrakeDecel * brakeInput * car.brakeRamp * (0.7 + 0.3 * surfaceGrip);
  } else {
    const speedRatio = clamp(forwardSpeed / maxSpeed, 0, 1.15);
    const engineThrust = throttleInput * baseAccel * clamp(1.12 - speedRatio * 0.85, 0.08, 1.12);
    const runoffPenalty = car.surfaceType === "runoff" ? 0.4 : 1.0;
    longAccel = (engineThrust + powertrain.ersThrust) * runoffPenalty;
  }

  const aeroDragDecel = baseDrag * forwardSpeed * Math.abs(forwardSpeed);
  const driftScrubDecel =
    car.isDrifting && !car.isBraking ? Math.abs(car.slipAngle) * forwardSpeed * 0.25 : 0;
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
    // RRT4 brake-initiated drift: crisp brake tap before/into a corner unlocks controllable tail-out rotation.
    const trailDriftActive = car.brakeHeat > 0.06 && car.surfaceType !== "runoff";
    const driftAssist = trailDriftActive ? (isModeX ? 0.24 : 0.34) : 0.12;
    const knee = gripRatio + (1 - gripRatio) * driftAssist * Math.tanh(excess / availableLatGrip);
    effectiveYawRate *= knee;
    targetSlipRatio =
      clamp(excess / totalGrip, 0, trailDriftActive ? 0.42 : 0.34) * Math.sign(car.steerAngle);
  }

  car.yaw += effectiveYawRate * dt;

  const targetLateralSpeed = -nextForward * targetSlipRatio * 0.46;
  const latStiffness = car.surfaceType === "runoff" ? 5.2 : 10.5;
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

  return { longAccel, effectiveYawRate, forwardSpeed: nextForward };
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
    car.ersEnergy = Math.min(1, car.ersEnergy + 0.03 * dt);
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
    const nextSpeed = Math.min(VEHICLE_SPEC.maxSpeedX, car.speed + F1_2026_RULES.apexXSpeedImpulse);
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
  car.brakeRamp = car.isBraking
    ? car.brakeRamp === 0
      ? 0.45
      : clamp(car.brakeRamp + dt * 6.5, 0.45, 1.0)
    : 0;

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
  const hitWall = resolveBarrierBoundary(car, proj);
  const finalProj = hitWall ? projectOntoTrack(track, car.x, car.z, proj.index) : proj;
  const lapCompleted = updateLapProgress(car, track, finalProj.s, raceTime);

  updateVehicleTelemetry(car, finalProj, prevAeroMode, brakeInput, dynamics, dt);

  return { lapCompleted, hitWall };
}
