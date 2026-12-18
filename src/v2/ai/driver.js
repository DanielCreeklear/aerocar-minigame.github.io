import { clamp, wrapDelta } from "../../utils/math.js";
import { sampleTrackAtS, trackCoordsToWorld } from "../tracks/geometry.js";

function computeSafeCornerSpeed(curvature, brakingSkill) {
  const absCurv = Math.abs(curvature);
  if (absCurv < 0.0022) return 110;
  const cornerGrip = 22.0 * brakingSkill;
  return Math.sqrt(cornerGrip / absCurv);
}

function findLookaheadTarget(car, track) {
  const scanDistances = [18, 36, 62, 95, 130];
  let minTargetSpeed = 110;
  let maxAbsCurv = 0;

  for (const dist of scanDistances) {
    const sample = sampleTrackAtS(track, car.s + dist);
    const brakingSkill = car.personality?.brakingSkill ?? 0.96;
    const safeSpeed = computeSafeCornerSpeed(sample.curvature, brakingSkill);
    const adjustedForDist = safeSpeed + dist * 0.28;
    if (adjustedForDist < minTargetSpeed) minTargetSpeed = adjustedForDist;
    maxAbsCurv = Math.max(maxAbsCurv, Math.abs(sample.curvature));
  }

  return { minTargetSpeed, maxAbsCurv };
}

function computeOvertakeOffset(car, allCars, track) {
  const aggression = car.personality?.aggression ?? 0.7;
  let desiredOffset = 0;
  let blockedAhead = false;

  for (const other of allCars) {
    if (other.id === car.id) continue;
    const ds = wrapDelta(car.s, other.s, track.length);
    const dd = other.d - car.d;

    if (ds > 1.5 && ds < 26 && Math.abs(dd) < 2.6) {
      blockedAhead = true;
      const avoidDir = other.d >= 0 ? -1 : 1;
      const passOffset = other.d + avoidDir * 3.1;
      desiredOffset = clamp(passOffset, -4.8, 4.8) * aggression + desiredOffset * (1 - aggression);
    } else if (Math.abs(ds) <= 4.5 && Math.abs(dd) < 2.8) {
      const pushAway = dd >= 0 ? -2.4 : 2.4;
      desiredOffset = clamp(car.d + pushAway * 0.5, -5.0, 5.0);
    }
  }

  return { desiredOffset, blockedAhead };
}

export function computeRivalInput(car, allCars, track, rng) {
  const { minTargetSpeed, maxAbsCurv } = findLookaheadTarget(car, track);
  const immediateSample = sampleTrackAtS(track, car.s + 24);
  const straightWeight = clamp(1 - Math.abs(immediateSample.curvature) / 0.0045, 0, 1);
  const preferredStraightD = (car.laneBias ?? 0) * straightWeight;
  const racingLineD =
    clamp(-immediateSample.curvature * 180, -4.2, 4.2) * (car.personality?.precision ?? 0.9) +
    preferredStraightD;

  const { desiredOffset, blockedAhead } = computeOvertakeOffset(car, allCars, track);
  const targetD = blockedAhead ? desiredOffset : racingLineD + desiredOffset * 0.3;

  const lookDist = clamp(16 + car.speed * 0.35, 16, 44);
  const targetWorld = trackCoordsToWorld(track, car.s + lookDist, clamp(targetD, -5.2, 5.2), 0);

  const toTargetYaw = Math.atan2(targetWorld.x - car.x, -(targetWorld.z - car.z));
  let yawError = toTargetYaw - car.yaw;
  while (yawError > Math.PI) yawError -= Math.PI * 2;
  while (yawError < -Math.PI) yawError += Math.PI * 2;

  const jitter = rng ? (rng() - 0.5) * 0.02 * (1 - (car.personality?.precision ?? 0.9)) : 0;
  const steering = clamp(yawError * 2.5 + jitter, -1, 1);

  const excessSpeed = car.speed - minTargetSpeed;
  const brake = excessSpeed > 2.2 ? clamp(excessSpeed / 12, 0.25, 1.0) : 0;
  const throttle = brake > 0 ? 0 : 1;

  const isStraight = maxAbsCurv < 0.0045;
  const aeroMode = isStraight ? "X" : "Z";
  const strategy = car.personality?.ersStrategy ?? "balanced";
  const boost =
    brake === 0 &&
    car.ersEnergy > 0.22 &&
    ((isStraight && (blockedAhead || strategy === "attack" || car.slipstreamActive)) ||
      (strategy === "exit_boost" && car.speed < 58 && Math.abs(yawError) < 0.2));

  return {
    steering,
    throttle,
    brake,
    boost,
    aeroMode,
  };
}
