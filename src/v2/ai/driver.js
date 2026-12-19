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
  let upcomingCurv = 0;
  const paceFactor = car.aiPaceFactor ?? 1.0;

  for (const dist of scanDistances) {
    const sample = sampleTrackAtS(track, car.s + dist);
    const brakingSkill = (car.personality?.brakingSkill ?? 0.96) * clamp(paceFactor, 0.94, 1.05);
    const safeSpeed = computeSafeCornerSpeed(sample.curvature, brakingSkill);
    const adjustedForDist = safeSpeed + dist * 0.28;
    if (adjustedForDist < minTargetSpeed) minTargetSpeed = adjustedForDist;
    const absC = Math.abs(sample.curvature);
    if (absC > maxAbsCurv) {
      maxAbsCurv = absC;
      upcomingCurv = sample.curvature;
    }
  }

  return { minTargetSpeed, maxAbsCurv, upcomingCurv };
}

function isLaneClear(car, targetD, allCars, trackLength) {
  for (const other of allCars) {
    if (other.id === car.id) continue;
    const ds = wrapDelta(car.s, other.s, trackLength);
    if (ds > -6.5 && ds < 16 && Math.abs(other.d - targetD) < 2.55) {
      return false;
    }
  }
  return true;
}

function computeRacecraftOffset(car, allCars, track, upcomingCurv, racingLineD) {
  const aggression = car.personality?.aggression ?? 0.7;
  const L = track.length;
  let closestAhead = null;
  let closestAheadDist = Infinity;
  let closestBehind = null;
  let closestBehindDist = Infinity;
  let sideAvoid = 0;
  let hasSideThreat = false;

  for (const other of allCars) {
    if (other.id === car.id) continue;
    const ds = wrapDelta(car.s, other.s, L);
    const dd = other.d - car.d;

    if (Math.abs(ds) <= 4.4 && Math.abs(dd) < 2.75) {
      hasSideThreat = true;
      sideAvoid += dd >= 0 ? -2.3 : 2.3;
    } else if (ds > 2.5 && ds < 44 && ds < closestAheadDist) {
      closestAheadDist = ds;
      closestAhead = other;
    } else if (ds < -2.2 && ds > -18 && Math.abs(ds) < closestBehindDist) {
      closestBehindDist = Math.abs(ds);
      closestBehind = other;
    }
  }

  if (hasSideThreat) {
    return {
      desiredOffset: clamp(car.d + sideAvoid * 0.55, -5.0, 5.0),
      battleMode: "side_by_side",
    };
  }

  // Pull into slipstream wake when closing, then dive to an open attacking side (prefer corner inside)
  if (closestAhead) {
    const dd = closestAhead.d - car.d;
    const closingFast = car.speed > closestAhead.speed - 2.5;
    if (closestAheadDist > 16 && closestAheadDist < 42 && closingFast) {
      return {
        desiredOffset: clamp(closestAhead.d, -4.6, 4.6),
        battleMode: "draft",
      };
    }
    if (closestAheadDist <= 16 && Math.abs(dd) < 3.0) {
      const insideDir = upcomingCurv >= 0 ? -1 : 1;
      const optInside = clamp(closestAhead.d + insideDir * 3.1, -4.8, 4.8);
      const optOutside = clamp(closestAhead.d - insideDir * 3.1, -4.8, 4.8);
      const chosen = isLaneClear(car, optInside, allCars, L)
        ? optInside
        : isLaneClear(car, optOutside, allCars, L)
          ? optOutside
          : racingLineD;
      return { desiredOffset: chosen, battleMode: "attack" };
    }
  }

  // Active defense: cover inside line when a rival/player closes tightly behind
  if (closestBehind && aggression > 0.6 && closestBehind.speed >= car.speed - 1.5) {
    const insideDir = upcomingCurv >= 0 ? -1 : 1;
    const defendD = clamp(racingLineD + insideDir * 1.45 * aggression, -4.6, 4.6);
    if (isLaneClear(car, defendD, allCars, L)) {
      return { desiredOffset: defendD, battleMode: "defend" };
    }
  }

  return { desiredOffset: racingLineD, battleMode: "cruise" };
}

export function computeRivalInput(car, allCars, track, rng) {
  const { minTargetSpeed, maxAbsCurv, upcomingCurv } = findLookaheadTarget(car, track);
  const immediateSample = sampleTrackAtS(track, car.s + 24);
  const straightWeight = clamp(1 - Math.abs(immediateSample.curvature) / 0.0045, 0, 1);
  const preferredStraightD = (car.laneBias ?? 0) * straightWeight;
  const racingLineD =
    clamp(-immediateSample.curvature * 180, -4.2, 4.2) * (car.personality?.precision ?? 0.9) +
    preferredStraightD;

  const { desiredOffset, battleMode } = computeRacecraftOffset(
    car,
    allCars,
    track,
    upcomingCurv,
    racingLineD,
  );
  const targetD = battleMode === "cruise" ? racingLineD : desiredOffset;

  const lookDist = clamp(16 + car.speed * 0.35, 16, 44);
  const targetWorld = trackCoordsToWorld(track, car.s + lookDist, clamp(targetD, -5.2, 5.2), 0);

  const toTargetYaw = Math.atan2(targetWorld.x - car.x, -(targetWorld.z - car.z));
  let yawError = toTargetYaw - car.yaw;
  while (yawError > Math.PI) yawError -= Math.PI * 2;
  while (yawError < -Math.PI) yawError += Math.PI * 2;

  const precision = car.personality?.precision ?? 0.9;
  const jitter = rng ? (rng() - 0.5) * 0.03 * (1 - precision) : 0;
  const steering = clamp(yawError * 2.55 + jitter, -1, 1);

  // Subtle deterministic late-braking variance so rivals naturally trade positions
  const brakeNoise = rng && maxAbsCurv > 0.008 ? (rng() - 0.5) * 2.4 * (1 - precision) : 0;
  const excessSpeed = car.speed - (minTargetSpeed + brakeNoise);
  const brake = excessSpeed > 2.2 ? clamp(excessSpeed / 12, 0.25, 1.0) : 0;
  const throttle = brake > 0 ? 0 : 1;

  const isStraight = maxAbsCurv < 0.0045;
  const aeroMode = isStraight ? "X" : "Z";
  const strategy = car.personality?.ersStrategy ?? "balanced";
  const paceFactor = car.aiPaceFactor ?? 1.0;
  const ersThreshold = paceFactor > 1.015 ? 0.14 : paceFactor < 0.965 ? 0.42 : 0.22;
  const inDuel =
    battleMode === "attack" ||
    battleMode === "draft" ||
    battleMode === "defend" ||
    car.overtakeReady;
  const boost =
    brake === 0 &&
    car.ersEnergy > ersThreshold &&
    ((isStraight && (inDuel || strategy === "attack" || car.slipstreamActive)) ||
      (strategy === "exit_boost" && car.speed < 58 && Math.abs(yawError) < 0.2));

  return {
    steering,
    throttle,
    brake,
    boost,
    aeroMode,
  };
}
