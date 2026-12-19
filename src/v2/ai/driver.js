import { clamp, wrapDelta } from "../../utils/math.js";
import { sampleTrackAtS, trackCoordsToWorld } from "../tracks/geometry.js";

function computeSafeCornerSpeed(curvature, brakingSkill, aeroMode = "Z") {
  const absCurv = Math.abs(curvature);
  if (absCurv < 0.0022) return 110;
  const downforceBonus = aeroMode === "Z" ? 1.0 : 0.88;
  // Blend mechanical grip + aero downforce closer to real VEHICLE_SPEC physics
  const cornerGrip = 26.2 * brakingSkill * downforceBonus;
  return Math.sqrt(cornerGrip / absCurv);
}

function findLookaheadTarget(car, track) {
  const scanDistances = [12, 24, 42, 66, 96, 130];
  let minTargetSpeed = 110;
  let maxAbsCurv = 0;
  let upcomingCurv = 0;
  let nearAbsCurv = 0;
  const currCurv = Math.abs(sampleTrackAtS(track, car.s).curvature);
  const paceFactor = car.aiPaceFactor ?? 1.0;

  for (const dist of scanDistances) {
    const sample = sampleTrackAtS(track, car.s + dist);
    const absC = Math.abs(sample.curvature);
    const estMode = absC < 0.007 ? "X" : "Z";
    const brakingSkill = (car.personality?.brakingSkill ?? 0.98) * clamp(paceFactor, 0.94, 1.15);
    const safeSpeed = computeSafeCornerSpeed(sample.curvature, brakingSkill, estMode);
    // Kinematic braking envelope: v_allowed = sqrt(v_safe^2 + 2 * a_eff * dist)
    // (real maxBrakeDecel is 33 m/s^2; using ~22.5 m/s^2 gives confident, late F1-style braking)
    const effectiveDecel = 22.5 * clamp(paceFactor, 0.94, 1.12);
    const adjustedForDist = Math.sqrt(safeSpeed * safeSpeed + 2 * effectiveDecel * dist);
    if (adjustedForDist < minTargetSpeed) minTargetSpeed = adjustedForDist;
    if (dist <= 42 && absC > nearAbsCurv) nearAbsCurv = absC;
    if (absC > maxAbsCurv) {
      maxAbsCurv = absC;
      upcomingCurv = sample.curvature;
    }
  }

  return { minTargetSpeed, maxAbsCurv, nearAbsCurv, currCurv, upcomingCurv };
}

function isLaneClear(car, targetD, allCars, trackLength, minLat = 2.85) {
  for (const other of allCars) {
    if (other.id === car.id) continue;
    const ds = wrapDelta(car.s, other.s, trackLength);
    if (ds > -7.5 && ds < 20 && Math.abs(other.d - targetD) < minLat) {
      return false;
    }
  }
  return true;
}

function laneClearance(car, targetD, allCars, trackLength) {
  let minDist = Infinity;
  for (const other of allCars) {
    if (other.id === car.id) continue;
    const ds = wrapDelta(car.s, other.s, trackLength);
    if (ds > -7.0 && ds < 18) {
      const lat = Math.abs(other.d - targetD);
      if (lat < minDist) minDist = lat;
    }
  }
  return minDist;
}

function computeRacecraftOffset(car, allCars, track, upcomingCurv, racingLineD) {
  const aggression = car.personality?.aggression ?? 0.7;
  const L = track.length;
  let closestAhead = null;
  let closestAheadDist = Infinity;
  let closestBehind = null;
  let closestBehindDist = Infinity;
  let blockingCar = null;
  let blockingDist = Infinity;
  let sideAvoid = 0;
  let hasSideThreat = false;

  for (const other of allCars) {
    if (other.id === car.id) continue;
    const ds = wrapDelta(car.s, other.s, L);
    const dd = other.d - car.d;
    const absDd = Math.abs(dd);

    // Track direct nose-to-tail blocker so the AI lifts/checks up instead of ramming
    if (ds > 0.6 && ds < 13.5 && absDd < 2.35 && ds < blockingDist) {
      blockingDist = ds;
      blockingCar = other;
    }

    // Wider side-by-side safety bubble (car footprint is ~4.46m x 2.16m)
    if (Math.abs(ds) <= 6.2 && absDd < 3.05) {
      hasSideThreat = true;
      const urgency = absDd < 2.45 ? 1.55 : 1.0;
      const pushDir = absDd < 0.15 ? (car.id < other.id ? -1 : 1) : dd > 0 ? -1 : 1;
      sideAvoid += pushDir * (3.2 - Math.min(2.6, absDd)) * urgency;
    } else if (ds > 2.8 && ds < 48 && ds < closestAheadDist) {
      closestAheadDist = ds;
      closestAhead = other;
    } else if (ds < -2.6 && ds > -22 && Math.abs(ds) < closestBehindDist) {
      closestBehindDist = Math.abs(ds);
      closestBehind = other;
    }
  }

  if (hasSideThreat) {
    const avoidTarget = clamp(car.d + sideAvoid * 0.9, -5.2, 5.2);
    return {
      desiredOffset: avoidTarget,
      battleMode: "side_by_side",
      blockingCar,
      blockingDist,
    };
  }

  // Pull into slipstream wake when well clear behind, then decisively peel out to attack
  if (closestAhead) {
    const dd = closestAhead.d - car.d;
    const closingSpeed = car.speed - closestAhead.speed;
    const closingFast = closingSpeed > -2.5;
    if (closestAheadDist > 21 && closestAheadDist < 48 && closingFast && closingSpeed < 16) {
      return {
        desiredOffset: clamp(closestAhead.d, -4.6, 4.6),
        battleMode: "draft",
        blockingCar,
        blockingDist,
      };
    }
    if (closestAheadDist <= 23 && Math.abs(dd) < 3.3) {
      const insideDir = upcomingCurv >= 0 ? -1 : 1;
      // Avoid pinching against the outer track edge if the rival already occupies that side
      const optInside = clamp(closestAhead.d + insideDir * 3.45, -5.1, 5.1);
      const optOutside = clamp(closestAhead.d - insideDir * 3.45, -5.1, 5.1);
      const insideOk =
        Math.abs(optInside - closestAhead.d) >= 2.75 &&
        isLaneClear(car, optInside, allCars, L, 2.85);
      const outsideOk =
        Math.abs(optOutside - closestAhead.d) >= 2.75 &&
        isLaneClear(car, optOutside, allCars, L, 2.85);

      if (insideOk) {
        return { desiredOffset: optInside, battleMode: "attack", blockingCar, blockingDist };
      }
      if (outsideOk) {
        return { desiredOffset: optOutside, battleMode: "attack", blockingCar, blockingDist };
      }

      // Neither lane is fully clear — pick whichever clamped side has the most lateral clearance
      // instead of falling back to racingLineD straight into the rival's gearbox.
      const clearIn = laneClearance(car, optInside, allCars, L);
      const clearOut = laneClearance(car, optOutside, allCars, L);
      const bestSide = clearIn >= clearOut ? optInside : optOutside;
      return { desiredOffset: bestSide, battleMode: "blocked", blockingCar, blockingDist };
    }
  }

  // Active defense: cover inside line aggressively when a rival/player closes behind (never dive into a car)
  if (closestBehind && aggression > 0.5 && closestBehind.speed >= car.speed - 2.5) {
    const insideDir = upcomingCurv >= 0 ? -1 : 1;
    const defendD = clamp(racingLineD + insideDir * 1.75 * aggression, -4.8, 4.8);
    if (isLaneClear(car, defendD, allCars, L, 3.05)) {
      return { desiredOffset: defendD, battleMode: "defend", blockingCar, blockingDist };
    }
  }

  return { desiredOffset: racingLineD, battleMode: "cruise", blockingCar, blockingDist };
}

export function computeRivalInput(car, allCars, track, rng, raceContext = null) {
  // Subtle individual launch reaction delay (eliminates robotic synchronized starts)
  if (raceContext && raceContext.elapsedTime < (car.launchReactionDelay ?? 0) && car.speed < 8) {
    return { steering: 0, throttle: 0.42, brake: 0, boost: false, aeroMode: "X" };
  }

  const { minTargetSpeed, maxAbsCurv, nearAbsCurv, currCurv, upcomingCurv } = findLookaheadTarget(
    car,
    track,
  );
  const nearSample = sampleTrackAtS(track, car.s + 16);
  const farSample = sampleTrackAtS(track, car.s + 36);
  const blendedCurv = nearSample.curvature * 0.65 + farSample.curvature * 0.35;
  const straightWeight = clamp(1 - Math.abs(blendedCurv) / 0.0052, 0, 1);
  const preferredStraightD = (car.laneBias ?? 0) * straightWeight;
  const apexPrecision = 0.94 + (car.personality?.precision ?? 0.9) * 0.06;
  const racingLineD = clamp(-blendedCurv * 215, -4.65, 4.65) * apexPrecision + preferredStraightD;

  const { desiredOffset, battleMode, blockingCar, blockingDist } = computeRacecraftOffset(
    car,
    allCars,
    track,
    upcomingCurv,
    racingLineD,
  );
  const targetD = battleMode === "cruise" ? racingLineD : desiredOffset;

  const lookDist =
    battleMode === "side_by_side" || battleMode === "attack"
      ? clamp(13 + car.speed * 0.25, 13, 30)
      : clamp(16 + car.speed * 0.36, 16, 44);
  const targetWorld = trackCoordsToWorld(track, car.s + lookDist, clamp(targetD, -5.2, 5.2), 0);

  const toTargetYaw = Math.atan2(targetWorld.x - car.x, -(targetWorld.z - car.z));
  let yawError = toTargetYaw - car.yaw;
  while (yawError > Math.PI) yawError -= Math.PI * 2;
  while (yawError < -Math.PI) yawError += Math.PI * 2;

  const precision = car.personality?.precision ?? 0.9;
  const jitter = rng ? (rng() - 0.5) * 0.028 * (1 - precision) : 0;
  const steerGain = battleMode === "side_by_side" ? 2.85 : 2.55;
  const steering = clamp(yawError * steerGain + jitter, -1, 1);

  // Subtle deterministic late-braking variance so rivals naturally trade positions
  const brakeNoise = rng && maxAbsCurv > 0.008 ? (rng() - 0.5) * 2.8 * (1 - precision) : 0;
  const excessSpeed = car.speed - (minTargetSpeed + brakeNoise);
  let brake = excessSpeed > 2.4 ? clamp(excessSpeed / 11.5, 0.22, 1.0) : 0;
  let throttle = brake > 0 ? 0 : 1;

  // Longitudinal spacing guard: lift/check up when directly behind a blocker instead of rear-ending them
  const isBlockedAhead = Boolean(blockingCar && blockingDist < 12.5);
  if (isBlockedAhead) {
    const closingSpeed = car.speed - blockingCar.speed;
    if (closingSpeed > 1.5 && blockingDist < 9.5) {
      brake = Math.max(
        brake,
        clamp((closingSpeed - 1.0) / 14 + (9.5 - blockingDist) * 0.04, 0.14, 0.65),
      );
      throttle = 0;
    } else if (blockingDist < 7.2 && closingSpeed > -0.5) {
      throttle = 0.55;
    }
  }

  // Actively hit Mode X on straights, fast bends, and corner exits to trigger the APEX X speed burst!
  const apexExitWindow =
    car.cornerMemoryTimer > 0 && currCurv < 0.0045 && Math.abs(car.steerInput) < 0.28;
  const aeroMode = brake === 0 && (nearAbsCurv < 0.0072 || apexExitWindow) ? "X" : "Z";
  const isStraight = nearAbsCurv < 0.0066;
  const strategy = car.personality?.ersStrategy ?? "balanced";
  const paceFactor = car.aiPaceFactor ?? 1.0;
  const isFinalLap = Boolean(raceContext && car.lap >= raceContext.totalLaps);
  let ersThreshold =
    paceFactor > 1.03 ? 0.04 : paceFactor > 1.0 ? 0.1 : paceFactor < 0.96 ? 0.32 : 0.16;
  if (isFinalLap) ersThreshold = Math.min(ersThreshold, 0.04);
  const inDuel =
    battleMode === "attack" ||
    battleMode === "draft" ||
    battleMode === "defend" ||
    car.overtakeReady;
  const chasingFar = paceFactor > 1.035 && nearAbsCurv < 0.008;
  const launchBoost = Boolean(
    raceContext &&
      raceContext.elapsedTime > 0.7 &&
      raceContext.elapsedTime < 3.4 &&
      (car.launchBurst ?? 0) > 0.35 &&
      car.positionRank > 1,
  );
  const exitBoost =
    car.cornerMemoryTimer > 0 &&
    currCurv < 0.0055 &&
    Math.abs(yawError) < 0.18 &&
    car.speed < 72 &&
    nearAbsCurv < 0.0082;
  const boost =
    brake === 0 &&
    !isBlockedAhead &&
    car.ersEnergy > ersThreshold &&
    (launchBoost ||
      chasingFar ||
      exitBoost ||
      (isStraight && (inDuel || strategy === "attack" || car.slipstreamActive || isFinalLap)) ||
      ((strategy === "exit_boost" || inDuel) &&
        car.speed < 66 &&
        Math.abs(yawError) < 0.2 &&
        nearAbsCurv < 0.0085));

  return {
    steering,
    throttle,
    brake,
    boost,
    aeroMode,
  };
}
