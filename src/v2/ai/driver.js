import { clamp, wrapAngle } from "../../utils/math.js";
import { sampleCurvatureAtS, sampleTrackAtS, trackCoordsToWorld } from "../tracks/geometry.js";

import { planRivalTraffic } from "./traffic.js";

function computeSafeCornerSpeed(curvature, brakingSkill, aeroMode = "Z") {
  const absCurv = Math.abs(curvature);
  if (absCurv < 0.0022) return 110;
  const downforceBonus = aeroMode === "Z" ? 1.0 : 0.88;
  // Blend mechanical grip + aero downforce closer to real VEHICLE_SPEC physics
  const cornerGrip = 26.2 * brakingSkill * downforceBonus;
  return Math.sqrt(cornerGrip / absCurv);
}

const scanDistances = [12, 24, 42, 66, 96, 130];

function findLookaheadTarget(car, track) {
  const adaptivePace = car.aiAdaptivePace ?? 1;
  const paceLimit = Math.min(1, adaptivePace);
  // Keep the slower profiles at their intended pace on long straights too.
  const touringLimit = 70 * paceLimit;
  const blendToStock = clamp((paceLimit - 0.96) / 0.04, 0, 1);
  let minTargetSpeed = touringLimit + (110 - touringLimit) * blendToStock;
  let maxAbsCurv = 0;
  let upcomingCurv = 0;
  let nearAbsCurv = 0;
  const currCurv = Math.abs(sampleCurvatureAtS(track, car.s));
  const pace = car.aiAdaptivePace ?? car.aiPaceFactor ?? 1.0;
  const paceFactor = pace * (car.aiBasePace ?? 1.0);

  const brakingSkill = (car.personality?.brakingSkill ?? 0.98) * clamp(paceFactor, 0.94, 1.15);
  const effectiveDecel = 22.5 * clamp(paceFactor, 0.94, 1.12);
  for (const dist of scanDistances) {
    const curvature = sampleCurvatureAtS(track, car.s + dist);
    const absC = Math.abs(curvature);
    const estMode = absC < 0.007 ? "X" : "Z";
    const safeSpeed = computeSafeCornerSpeed(curvature, brakingSkill, estMode) * paceLimit;
    // Kinematic braking envelope: v_allowed = sqrt(v_safe^2 + 2 * a_eff * dist)
    // (real maxBrakeDecel is 33 m/s^2; using ~22.5 m/s^2 gives confident, late F1-style braking)
    const adjustedForDist = Math.sqrt(safeSpeed * safeSpeed + 2 * effectiveDecel * dist);
    if (adjustedForDist < minTargetSpeed) minTargetSpeed = adjustedForDist;
    if (dist <= 42 && absC > nearAbsCurv) nearAbsCurv = absC;
    if (absC > maxAbsCurv) {
      maxAbsCurv = absC;
      upcomingCurv = curvature;
    }
  }

  return { minTargetSpeed, maxAbsCurv, nearAbsCurv, currCurv, upcomingCurv };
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
  const nearCurvature = sampleCurvatureAtS(track, car.s + 16);
  const farCurvature = sampleCurvatureAtS(track, car.s + 36);
  const blendedCurv = nearCurvature * 0.65 + farCurvature * 0.35;
  const straightWeight = clamp(1 - Math.abs(blendedCurv) / 0.0052, 0, 1);
  const preferredStraightD = (car.laneBias ?? 0) * straightWeight;
  const apexPrecision = 0.94 + (car.personality?.precision ?? 0.9) * 0.06;
  const racingLineD = clamp(blendedCurv * 170, -4.65, 4.65) * apexPrecision + preferredStraightD;

  const lookDist = clamp(14 + car.speed * 0.32, 14, 41);
  const lookFrame = sampleTrackAtS(track, car.s + lookDist);
  const halfLane = Math.max(0.5, Math.min(5.4, lookFrame.width * 0.5 - 1.3));
  const {
    lane,
    mode: battleMode,
    speedLimit,
  } = planRivalTraffic(car, allCars, track.length, halfLane, upcomingCurv, racingLineD);
  const targetWorld = trackCoordsToWorld(track, car.s + lookDist, lane, 0);
  const toTargetYaw = Math.atan2(targetWorld.x - car.x, -(targetWorld.z - car.z));
  const yawError = wrapAngle(toTargetYaw - car.yaw);

  const precision = car.personality?.precision ?? 0.9;
  const jitter = rng ? (rng() - 0.5) * 0.028 * (1 - precision) : 0;
  const steerGain = battleMode === "side_by_side" ? 2.85 : 2.55;
  const steering = clamp(yawError * steerGain + jitter, -1, 1);

  const brakeNoise = rng && maxAbsCurv > 0.008 ? (rng() - 0.5) * 2.8 * (1 - precision) : 0;
  const cornerTarget = minTargetSpeed + brakeNoise;
  const targetSpeed = Math.min(cornerTarget, speedLimit);
  const excessSpeed = car.speed - targetSpeed;
  const isBlockedAhead = speedLimit < cornerTarget && speedLimit < car.speed + 3;
  const brake =
    excessSpeed > (isBlockedAhead ? 0.65 : 1.5)
      ? clamp(excessSpeed / (isBlockedAhead ? 10 : 12), 0.12, 1)
      : 0;
  const throttle = brake > 0 ? 0 : clamp((targetSpeed - car.speed + 1.5) / 5, 0, 1);

  // Actively hit Mode X on straights, fast bends, and corner exits to trigger the APEX X speed burst!
  const apexExitWindow =
    car.cornerMemoryTimer > 0 && currCurv < 0.0045 && Math.abs(car.steerInput) < 0.28;
  const aeroMode = brake === 0 && (nearAbsCurv < 0.0072 || apexExitWindow) ? "X" : "Z";
  const isStraight = nearAbsCurv < 0.0066;
  const strategy = car.personality?.ersStrategy ?? "balanced";
  const isFinalLap = Boolean(raceContext && car.lap >= raceContext.totalLaps);
  const catchUpFactor = car.aiPaceFactor ?? 1.0;
  let ersThreshold =
    catchUpFactor > 1.03 ? 0.04 : catchUpFactor > 1.0 ? 0.1 : catchUpFactor < 0.96 ? 0.32 : 0.16;
  if (isFinalLap) ersThreshold = Math.min(ersThreshold, 0.04);
  const inDuel = battleMode === "attack" || battleMode === "draft" || car.overtakeReady;
  const chasingFar = catchUpFactor > 1.035 && nearAbsCurv < 0.008;
  const fastPaceAttack = (car.aiAdaptivePace ?? 1) > 1.035 && isStraight && car.speed < 76;
  const launchBoost = Boolean(
    raceContext &&
      raceContext.elapsedTime > 0.9 &&
      raceContext.elapsedTime < 3.2 &&
      (car.launchBurst ?? 0) > 0.45 &&
      car.positionRank > 2,
  );
  const exitBoost =
    car.cornerMemoryTimer > 0 &&
    currCurv < 0.0055 &&
    Math.abs(yawError) < 0.18 &&
    car.speed < 72 &&
    nearAbsCurv < 0.0082;
  const launchWindowOpen = !raceContext || raceContext.elapsedTime > 4.2;
  const boost =
    brake === 0 &&
    throttle > 0.5 &&
    !isBlockedAhead &&
    car.ersEnergy > ersThreshold &&
    (launchBoost ||
      chasingFar ||
      (launchWindowOpen && fastPaceAttack) ||
      exitBoost ||
      (isStraight &&
        launchWindowOpen &&
        (inDuel || strategy === "attack" || car.slipstreamActive || isFinalLap)) ||
      ((strategy === "exit_boost" || (inDuel && launchWindowOpen)) &&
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
