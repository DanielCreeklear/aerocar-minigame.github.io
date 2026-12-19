import { clamp, wrapDelta } from "../../utils/math.js";
import { sampleTrackAtS, trackCoordsToWorld } from "../tracks/geometry.js";

function computeSafeCornerSpeed(curvature, brakingSkill, aeroMode = "Z") {
  const absCurv = Math.abs(curvature);
  if (absCurv < 0.0022) return 110;
  const downforceBonus = aeroMode === "Z" ? 1.0 : 0.86;
  const cornerGrip = 22.8 * brakingSkill * downforceBonus;
  return Math.sqrt(cornerGrip / absCurv);
}

function findLookaheadTarget(car, track) {
  const scanDistances = [16, 32, 54, 84, 122];
  let minTargetSpeed = 110;
  let maxAbsCurv = 0;
  let upcomingCurv = 0;
  let nearAbsCurv = 0;
  const paceFactor = car.aiPaceFactor ?? 1.0;

  for (const dist of scanDistances) {
    const sample = sampleTrackAtS(track, car.s + dist);
    const absC = Math.abs(sample.curvature);
    const estMode = absC < 0.0064 ? "X" : "Z";
    const brakingSkill = (car.personality?.brakingSkill ?? 0.96) * clamp(paceFactor, 0.93, 1.06);
    const safeSpeed = computeSafeCornerSpeed(sample.curvature, brakingSkill, estMode);
    const adjustedForDist = safeSpeed + dist * 0.27;
    if (adjustedForDist < minTargetSpeed) minTargetSpeed = adjustedForDist;
    if (dist <= 54 && absC > nearAbsCurv) nearAbsCurv = absC;
    if (absC > maxAbsCurv) {
      maxAbsCurv = absC;
      upcomingCurv = sample.curvature;
    }
  }

  return { minTargetSpeed, maxAbsCurv, nearAbsCurv, upcomingCurv };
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

    if (Math.abs(ds) <= 4.5 && Math.abs(dd) < 2.75) {
      hasSideThreat = true;
      sideAvoid += dd >= 0 ? -2.35 : 2.35;
    } else if (ds > 2.5 && ds < 46 && ds < closestAheadDist) {
      closestAheadDist = ds;
      closestAhead = other;
    } else if (ds < -2.2 && ds > -20 && Math.abs(ds) < closestBehindDist) {
      closestBehindDist = Math.abs(ds);
      closestBehind = other;
    }
  }

  if (hasSideThreat) {
    return {
      desiredOffset: clamp(car.d + sideAvoid * 0.58, -5.0, 5.0),
      battleMode: "side_by_side",
    };
  }

  // Pull into slipstream wake when closing, then commit to an open attacking side (inside or switchback)
  if (closestAhead) {
    const dd = closestAhead.d - car.d;
    const closingFast = car.speed > closestAhead.speed - 3.0;
    if (closestAheadDist > 15 && closestAheadDist < 44 && closingFast) {
      return {
        desiredOffset: clamp(closestAhead.d, -4.6, 4.6),
        battleMode: "draft",
      };
    }
    if (closestAheadDist <= 18 && Math.abs(dd) < 3.1) {
      const insideDir = upcomingCurv >= 0 ? -1 : 1;
      const optInside = clamp(closestAhead.d + insideDir * 3.15, -4.85, 4.85);
      const optOutside = clamp(closestAhead.d - insideDir * 3.15, -4.85, 4.85);
      const chosen = isLaneClear(car, optInside, allCars, L)
        ? optInside
        : isLaneClear(car, optOutside, allCars, L)
          ? optOutside
          : racingLineD;
      return { desiredOffset: chosen, battleMode: "attack" };
    }
  }

  // Active defense: cover inside line when a rival/player closes tightly behind
  if (closestBehind && aggression > 0.52 && closestBehind.speed >= car.speed - 2.2) {
    const insideDir = upcomingCurv >= 0 ? -1 : 1;
    const defendD = clamp(racingLineD + insideDir * 1.65 * aggression, -4.7, 4.7);
    if (isLaneClear(car, defendD, allCars, L)) {
      return { desiredOffset: defendD, battleMode: "defend" };
    }
  }

  return { desiredOffset: racingLineD, battleMode: "cruise" };
}

export function computeRivalInput(car, allCars, track, rng, raceContext = null) {
  // Subtle individual launch reaction delay (eliminates robotic synchronized starts)
  if (raceContext && raceContext.elapsedTime < (car.launchReactionDelay ?? 0) && car.speed < 8) {
    return { steering: 0, throttle: 0.42, brake: 0, boost: false, aeroMode: "X" };
  }

  const { minTargetSpeed, maxAbsCurv, nearAbsCurv, upcomingCurv } = findLookaheadTarget(car, track);
  const nearSample = sampleTrackAtS(track, car.s + 18);
  const farSample = sampleTrackAtS(track, car.s + 40);
  const blendedCurv = nearSample.curvature * 0.65 + farSample.curvature * 0.35;
  const straightWeight = clamp(1 - Math.abs(blendedCurv) / 0.0052, 0, 1);
  const preferredStraightD = (car.laneBias ?? 0) * straightWeight;
  const racingLineD =
    clamp(-blendedCurv * 185, -4.3, 4.3) * (car.personality?.precision ?? 0.9) + preferredStraightD;

  const { desiredOffset, battleMode } = computeRacecraftOffset(
    car,
    allCars,
    track,
    upcomingCurv,
    racingLineD,
  );
  const targetD = battleMode === "cruise" ? racingLineD : desiredOffset;

  const lookDist = clamp(16 + car.speed * 0.36, 16, 44);
  const targetWorld = trackCoordsToWorld(track, car.s + lookDist, clamp(targetD, -5.2, 5.2), 0);

  const toTargetYaw = Math.atan2(targetWorld.x - car.x, -(targetWorld.z - car.z));
  let yawError = toTargetYaw - car.yaw;
  while (yawError > Math.PI) yawError -= Math.PI * 2;
  while (yawError < -Math.PI) yawError += Math.PI * 2;

  const precision = car.personality?.precision ?? 0.9;
  const jitter = rng ? (rng() - 0.5) * 0.028 * (1 - precision) : 0;
  const steering = clamp(yawError * 2.55 + jitter, -1, 1);

  // Subtle deterministic late-braking variance so rivals naturally trade positions
  const brakeNoise = rng && maxAbsCurv > 0.008 ? (rng() - 0.5) * 2.8 * (1 - precision) : 0;
  const excessSpeed = car.speed - (minTargetSpeed + brakeNoise);
  const brake = excessSpeed > 2.4 ? clamp(excessSpeed / 11.5, 0.22, 1.0) : 0;
  const throttle = brake > 0 ? 0 : 1;

  // Use low-drag Mode X on straights and fast sweeping bends; only lock Mode Z for real braking/tight corners
  const aeroMode = nearAbsCurv < 0.0064 && brake === 0 ? "X" : "Z";
  const isStraight = maxAbsCurv < 0.0056;
  const strategy = car.personality?.ersStrategy ?? "balanced";
  const paceFactor = car.aiPaceFactor ?? 1.0;
  const isFinalLap = Boolean(raceContext && car.lap >= raceContext.totalLaps);
  let ersThreshold = paceFactor > 1.015 ? 0.12 : paceFactor < 0.965 ? 0.4 : 0.2;
  if (isFinalLap) ersThreshold = Math.min(ersThreshold, 0.08);
  const inDuel =
    battleMode === "attack" ||
    battleMode === "draft" ||
    battleMode === "defend" ||
    car.overtakeReady;
  const launchBoost = Boolean(
    raceContext &&
      raceContext.elapsedTime > 1.6 &&
      raceContext.elapsedTime < 3.2 &&
      (car.launchBurst ?? 0) > 0.65 &&
      car.positionRank > 1,
  );
  const boost =
    brake === 0 &&
    car.ersEnergy > ersThreshold &&
    (launchBoost ||
      (isStraight && (inDuel || strategy === "attack" || car.slipstreamActive || isFinalLap)) ||
      ((strategy === "exit_boost" || inDuel) &&
        car.speed < 60 &&
        Math.abs(yawError) < 0.2 &&
        nearAbsCurv < 0.008));

  return {
    steering,
    throttle,
    brake,
    boost,
    aeroMode,
  };
}
