import { clamp, wrapDelta } from "../../utils/math.js";
import { projectOntoTrack, trackCoordsToWorld } from "../tracks/geometry.js";

const WHEELBASE = 3.2;
const CAR_HALF_WIDTH = 0.98;
const MAX_SPEED_X = 90.0;
const MAX_SPEED_Z = 80.5;
const BASE_ACCEL_X = 27.5;
const BASE_ACCEL_Z = 25.0;
const DRAG_X = 0.0033;
const DRAG_Z = 0.0041;
const DOWNFORCE_X = 0.0021;
const DOWNFORCE_Z = 0.0048;
const BOOST_THRUST = 13.5;
const BOOST_DRAIN_RATE = 0.23;
const MAX_BRAKE_DECEL = 33.0;
const BASE_MECHANICAL_GRIP = 22.5;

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
    overtakeReady: false,
    mgukLoad: 0,
    brakeRamp: 0,
    slipstreamActive: false,
    wallHitTimer: 0,
    carHitTimer: 0,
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

function updateGearAndRpm(car, speed) {
  const prevGear = car.gear;
  const kmh = speed * 3.6;
  const thresholds = [0, 72, 130, 185, 238, 285, 360];
  let gear = 1;
  for (let i = 1; i < thresholds.length - 1; i++) {
    if (kmh >= thresholds[i]) gear = i + 1;
  }
  const low = thresholds[gear - 1];
  const high = thresholds[gear];
  const span = Math.max(1, high - low);
  car.gear = gear;
  car.rpmRatio = clamp(0.28 + ((kmh - low) / span) * 0.72, 0.22, 1.0);
  if (gear < prevGear && car.isBraking && speed > 14) {
    car.downshiftPopTimer = 0.085;
  }
}

function updateSteeringAngle(car, rawSteer, speed, dt) {
  const target = clamp(rawSteer || 0, -1, 1);
  const reversing = car.steerInput * target < 0;
  const rate = target === 0 || reversing ? 8.5 : 4.4;
  const delta = clamp(target - car.steerInput, -rate * dt, rate * dt);
  car.steerInput += delta;

  const maxAngle = 0.56 / (1 + 0.00058 * speed * speed);
  car.steerAngle = car.steerInput * maxAngle;
}

function resolveBarrierBoundary(car, proj) {
  const minD = -proj.wallHalfLeft + CAR_HALF_WIDTH;
  const maxD = proj.wallHalfRight - CAR_HALF_WIDTH;
  if (proj.d >= minD && proj.d <= maxD) return false;

  const clampedD = clamp(proj.d, minD, maxD);
  const push = clampedD - proj.d;
  const { sample } = proj;

  car.x += sample.right.x * push;
  car.z += sample.right.z * push;

  const outwardSign = proj.d > maxD ? 1 : -1;
  const vDotRight = car.vx * sample.right.x + car.vz * sample.right.z;
  const outwardSpeed = vDotRight * outwardSign;
  if (outwardSpeed > 0) {
    car.vx -= sample.right.x * outwardSign * outwardSpeed * 1.18;
    car.vz -= sample.right.z * outwardSign * outwardSpeed * 1.18;
    const impactSeverity = clamp(outwardSpeed / Math.max(12, car.speed), 0.1, 0.55);
    const retain = clamp(0.88 - impactSeverity * 0.72, 0.44, 0.86);
    car.vx *= retain;
    car.vz *= retain;
    if (outwardSpeed > 4.5) {
      car.wallHitTimer = 0.35;
    }
  } else {
    // Scraping parallel to the barrier still creates friction.
    car.vx *= 0.96;
    car.vz *= 0.96;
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

export function stepVehicle(car, input, track, dt, raceTime) {
  car.prevX = car.x;
  car.prevY = car.y;
  car.prevZ = car.z;
  car.prevYaw = car.yaw;
  car.prevPitch = car.pitch;
  car.prevRoll = car.roll;
  car.prevWheelSpin = car.wheelSpin;

  car.wallHitTimer = Math.max(0, car.wallHitTimer - dt);
  car.carHitTimer = Math.max(0, car.carHitTimer - dt);
  car.downshiftPopTimer = Math.max(0, car.downshiftPopTimer - dt);
  car.apexXFlashTimer = Math.max(0, car.apexXFlashTimer - dt);

  const prevAeroMode = car.aeroMode;
  if (input.aeroMode === "X" || input.aeroMode === "Z") {
    car.aeroMode = input.aeroMode;
  }

  const fwdX = Math.sin(car.yaw);
  const fwdZ = -Math.cos(car.yaw);
  const rightX = Math.cos(car.yaw);
  const rightZ = Math.sin(car.yaw);

  let forwardSpeed = car.vx * fwdX + car.vz * fwdZ;
  let lateralSpeed = car.vx * rightX + car.vz * rightZ;

  updateSteeringAngle(car, input.steering, Math.max(0, forwardSpeed), dt);

  const brakeInput = clamp(input.brake || 0, 0, 1);
  const throttleInput = brakeInput > 0.1 ? 0 : clamp(input.throttle ?? 1, 0, 1);
  car.isBraking = brakeInput > 0.05 && forwardSpeed > 1.5;

  if (car.isBraking) {
    car.brakeRamp = car.brakeRamp === 0 ? 0.45 : clamp(car.brakeRamp + dt * 6.5, 0.45, 1.0);
  } else {
    car.brakeRamp = 0;
  }

  const wantsBoost = Boolean(input.boost) && !car.isBraking && throttleInput > 0.3;
  car.isBoosting = wantsBoost && car.ersEnergy > 0.02;
  car.isHarvesting = car.isBraking && car.ersEnergy < 0.99;

  // F1 2026: Standard electric power tapers at high speed unless Overtake Mode (< 1.0s behind rival) is unlocked
  const electricTaper = car.overtakeReady
    ? 1.0
    : clamp(1.0 - Math.max(0, forwardSpeed - 76) / 17, 0.28, 1.0);

  if (car.isBoosting) {
    car.ersEnergy = Math.max(0, car.ersEnergy - BOOST_DRAIN_RATE * dt);
  } else if (car.isBraking) {
    const regen = brakeInput * (0.14 + 0.002 * forwardSpeed) * dt;
    car.ersEnergy = Math.min(1, car.ersEnergy + regen);
  } else {
    car.ersEnergy = Math.min(1, car.ersEnergy + 0.012 * dt);
  }
  car.mgukLoad = car.isBoosting ? electricTaper : car.isHarvesting ? -0.75 : 0;

  const isModeX = car.aeroMode === "X";
  const topSpeedBias = car.personality?.topSpeedBias ?? 1.0;
  const boostCeiling = car.isBoosting ? (car.overtakeReady ? 10.5 : 7.4 * electricTaper) : 0;
  const maxSpeed = (isModeX ? MAX_SPEED_X : MAX_SPEED_Z) * topSpeedBias + boostCeiling;
  const baseAccel = isModeX ? BASE_ACCEL_X : BASE_ACCEL_Z;
  const baseDrag = (isModeX ? DRAG_X : DRAG_Z) * (car.slipstreamActive ? 0.8 : 1.0);
  const downforceCoeff = isModeX ? DOWNFORCE_X : DOWNFORCE_Z;

  const surfaceGrip = car.surfaceType === "runoff" ? 0.52 : car.surfaceType === "kerb" ? 0.92 : 1.0;
  const surfaceDrag = car.surfaceType === "runoff" ? 1.15 : 0;

  let longAccel = 0;
  if (car.isBraking) {
    longAccel = -MAX_BRAKE_DECEL * brakeInput * car.brakeRamp * (0.7 + 0.3 * surfaceGrip);
  } else {
    const speedRatio = clamp(forwardSpeed / maxSpeed, 0, 1.15);
    const engineThrust = throttleInput * baseAccel * clamp(1.12 - speedRatio * 0.85, 0.08, 1.12);
    const ersThrust = car.isBoosting
      ? BOOST_THRUST * electricTaper * (car.overtakeReady ? 1.12 : 1.0)
      : 0;
    const runoffPenalty = car.surfaceType === "runoff" ? 0.38 : 1.0;
    longAccel = (engineThrust + ersThrust) * runoffPenalty;
  }

  const aeroDragDecel = baseDrag * forwardSpeed * Math.abs(forwardSpeed);
  const rollingDecel = (0.35 + surfaceDrag) * Math.sign(forwardSpeed);
  forwardSpeed = Math.max(0, forwardSpeed + (longAccel - aeroDragDecel - rollingDecel) * dt);

  if (car.surfaceType === "runoff" && forwardSpeed > 25) {
    forwardSpeed -= (forwardSpeed - 25) * Math.min(1, dt * 3.5);
  }

  const totalGrip =
    (BASE_MECHANICAL_GRIP + downforceCoeff * forwardSpeed * forwardSpeed) * surfaceGrip;
  const brakeDemandRatio = car.isBraking ? clamp(brakeInput * car.brakeRamp * 0.82, 0, 0.82) : 0;
  const availableLatGrip = totalGrip * Math.sqrt(1 - brakeDemandRatio * brakeDemandRatio * 0.72);

  const steerCurvature = Math.tan(car.steerAngle) / WHEELBASE;
  const requestedLatAccel = forwardSpeed * forwardSpeed * steerCurvature;
  const absReq = Math.abs(requestedLatAccel);

  let effectiveYawRate = forwardSpeed * steerCurvature;
  let targetSlipRatio = 0;
  if (absReq > availableLatGrip && forwardSpeed > 4) {
    const excess = absReq - availableLatGrip;
    const gripRatio = availableLatGrip / absReq;
    const knee = gripRatio + (1 - gripRatio) * 0.12 * Math.tanh(excess / availableLatGrip);
    effectiveYawRate *= knee;
    targetSlipRatio = clamp(excess / totalGrip, 0, 0.34) * Math.sign(car.steerAngle);
  }

  car.yaw += effectiveYawRate * dt;

  const targetLateralSpeed = -forwardSpeed * targetSlipRatio * 0.45;
  const latStiffness = car.surfaceType === "runoff" ? 4.5 : 10.5;
  lateralSpeed += (targetLateralSpeed - lateralSpeed) * Math.min(1, latStiffness * dt);

  const newFwdX = Math.sin(car.yaw);
  const newFwdZ = -Math.cos(car.yaw);
  const newRightX = Math.cos(car.yaw);
  const newRightZ = Math.sin(car.yaw);

  car.vx = newFwdX * forwardSpeed + newRightX * lateralSpeed;
  car.vz = newFwdZ * forwardSpeed + newRightZ * lateralSpeed;

  car.x += car.vx * dt;
  car.z += car.vz * dt;

  const proj = projectOntoTrack(track, car.x, car.z, car.trackIndex);
  const hitWall = resolveBarrierBoundary(car, proj);
  const finalProj = hitWall ? projectOntoTrack(track, car.x, car.z, proj.index) : proj;

  const lapCompleted = updateLapProgress(car, track, finalProj.s, raceTime);

  car.s = finalProj.s;
  car.d = finalProj.d;
  car.trackIndex = finalProj.index;
  car.surfaceType = finalProj.surfaceType;
  car.trackSurface = finalProj.sample.surface;
  car.sector = finalProj.sample.sector;
  car.y = finalProj.sample.position.y + finalProj.sample.right.y * finalProj.d;
  car.kerbIntensity = finalProj.surfaceType === "kerb" ? clamp(forwardSpeed / 60, 0.2, 1.0) : 0;

  car.speed = Math.hypot(car.vx, car.vz);
  car.wheelSpin = (car.wheelSpin + (car.speed / 0.33) * dt) % (Math.PI * 2);

  const moveYaw = car.speed > 2 ? Math.atan2(car.vx, -car.vz) : car.yaw;
  let slip = car.yaw - moveYaw;
  while (slip > Math.PI) slip -= Math.PI * 2;
  while (slip < -Math.PI) slip += Math.PI * 2;
  car.slipAngle = clamp(slip, -0.5, 0.5);

  const targetPitch = clamp(-longAccel / 45, -0.045, 0.045);
  const targetRoll = clamp(effectiveYawRate * (forwardSpeed / 85) * 0.045, -0.06, 0.06);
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
    car.apexXFlashTimer = 0.9;
    car.cornerMemoryTimer = 0;
    car.ersEnergy = Math.min(1, car.ersEnergy + 0.04);
  }

  updateGearAndRpm(car, car.speed);

  return { lapCompleted, hitWall };
}
