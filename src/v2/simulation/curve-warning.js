import { wrapAngle } from "../../utils/math.js";
import { VEHICLE_SPEC } from "../config/rules.js";
import { sampleCurvatureAtS, sampleTrackAtS } from "../tracks/geometry.js";

const LOOKAHEAD_DISTANCES = [0, 8, 16, 26, 38, 52, 68, 86, 108, 134, 164, 198, 236];
const CHORD_HALF_SPAN = 18;
const ROLLING_DECEL = 0.35;
const ARCADE_BRAKE_DECEL = VEHICLE_SPEC.maxBrakeDecel * 0.72;
const GUIDED_BRAKE_DECEL = VEHICLE_SPEC.maxBrakeDecel * 0.84;
const ARCADE_GRIP = 1.16;
const ARCADE_MIN_BRAKE_EXCESS = 6.5;
const curvatureByTrack = new WeakMap();

/**
 * Geometric chord curvature over a racing-line arc (2 * CHORD_HALF_SPAN meters).
 * Immune to single-sample spline knot spikes and completely generic for any track.
 */
function sampleChordCurvature(track, s) {
  const a = sampleTrackAtS(track, s - CHORD_HALF_SPAN);
  const b = sampleTrackAtS(track, s + CHORD_HALF_SPAN);
  if (!a?.tangent || !b?.tangent) {
    return sampleCurvatureAtS(track, s);
  }
  const yawA = Math.atan2(a.tangent.x, -a.tangent.z);
  const yawB = Math.atan2(b.tangent.x, -b.tangent.z);
  return wrapAngle(yawB - yawA) / (CHORD_HALF_SPAN * 2);
}

export function getUpcomingCurveSamples(track, s) {
  let profile = curvatureByTrack.get(track);
  if (!profile) {
    // The track is immutable. Reuse these samples in the fixed step and the HUD.
    profile = Float32Array.from(track.samples, (point) => sampleChordCurvature(track, point.s));
    curvatureByTrack.set(track, profile);
  }
  return LOOKAHEAD_DISTANCES.map((distance) => {
    const wrapped = (((s + distance) % track.length) + track.length) % track.length;
    const index = wrapped / track.spacing;
    const base = Math.floor(index);
    const a = profile[base % profile.length];
    const b = profile[(base + 1) % profile.length];
    return { curvature: a + (b - a) * (index - base), distance };
  });
}

function getAeroDrag(aeroMode) {
  return aeroMode === "X" ? VEHICLE_SPEC.dragX : VEHICLE_SPEC.dragZ;
}

function getCornerSpeed(curvature, aeroMode, gripScale = 1.0) {
  const downforce = aeroMode === "X" ? VEHICLE_SPEC.downforceX : VEHICLE_SPEC.downforceZ;
  const absK = Math.abs(curvature);
  const demand = absK - downforce * gripScale;
  if (!(demand > 0.0001)) return Infinity;
  return Math.sqrt((VEHICLE_SPEC.baseMechanicalGrip * gripScale) / demand);
}

/**
 * Exact stopping distance under constant brake deceleration plus aerodynamic drag:
 * integral(v / (B + cd * v^2) dv) from targetSpeed to speed.
 */
function computeStoppingDistance(speed, targetSpeed, brakeDecel, aeroMode) {
  if (speed <= targetSpeed) return 0;
  const baseDecel = Math.max(1, brakeDecel + ROLLING_DECEL);
  const cd = getAeroDrag(aeroMode);
  if (!(cd > 0)) {
    return (speed * speed - targetSpeed * targetSpeed) / (2 * baseDecel);
  }
  return (
    Math.log((baseDecel + cd * speed * speed) / (baseDecel + cd * targetSpeed * targetSpeed)) /
    (2 * cd)
  );
}

function computeRequiredDecel(speed, targetSpeed, distance, aeroMode) {
  if (speed <= targetSpeed) return 0;
  const safeDist = Math.max(speed * 0.35, distance);
  const cd = getAeroDrag(aeroMode);
  const v2 = speed * speed;
  const vt2 = targetSpeed * targetSpeed;
  const dragAvg = cd * 0.5 * (v2 + vt2);
  const neededTotal = (v2 - vt2) / (2 * safeDist);
  return Math.max(0, neededTotal - dragAvg - ROLLING_DECEL);
}

export function getBrakeWarning(
  samples,
  speed,
  aeroMode,
  maxBrakingMargin = 8,
  brakeDecel = VEHICLE_SPEC.maxBrakeDecel,
  gripScale = 1.0,
) {
  if (!Number.isFinite(speed) || speed <= 0) return null;
  let plan = null;
  for (const point of samples) {
    if (!Number.isFinite(point.curvature) || !Number.isFinite(point.distance) || point.distance < 0)
      continue;
    const targetSpeed = getCornerSpeed(point.curvature, aeroMode, gripScale);
    if (!Number.isFinite(targetSpeed) || targetSpeed >= speed - 2.8) continue;
    const stoppingDistance = computeStoppingDistance(speed, targetSpeed, brakeDecel, aeroMode);
    const margin = point.distance - stoppingDistance;
    if (margin > maxBrakingMargin) continue;
    if (!plan || margin < plan.brakingMargin)
      plan = {
        curvature: point.curvature,
        speedExcess: speed - targetSpeed,
        targetSpeed,
        brakingMargin: margin,
        distance: point.distance,
      };
  }
  return plan;
}

// Full throttle converges toward the speed where engine and drag balance.
// Squared speed relaxes over distance, keeping the forecast bounded in either wing mode.
function createArcadeSpeedForecast(speed, aeroMode, boostThrust) {
  const isX = aeroMode === "X";
  const drag = getAeroDrag(aeroMode);
  const engine = isX ? VEHICLE_SPEC.baseAccelX : VEHICLE_SPEC.baseAccelZ;
  const maxSpeed = isX ? VEHICLE_SPEC.maxSpeedX : VEHICLE_SPEC.maxSpeedZ;
  const engineSlope = (0.8 * engine) / maxSpeed;
  const thrust = engine * 1.16 + boostThrust - ROLLING_DECEL;
  const equilibrium =
    (2 * thrust) / (Math.sqrt(engineSlope ** 2 + 4 * drag * thrust) + engineSlope);
  const equilibriumSquared = equilibrium ** 2;
  const initialDelta = speed ** 2 - equilibriumSquared;
  return (distance) =>
    Math.sqrt(equilibriumSquared + initialDelta * Math.exp(-2 * drag * distance));
}

export function getArcadeAeroPlan(samples, speed, boostThrust = 0, reopening = false) {
  const predictX = createArcadeSpeedForecast(speed, "X", boostThrust);
  const horizon = Math.max(14, speed * (reopening ? 0.68 : 0.38));
  const tolerance = reopening ? 2 : 4.5;
  let plan = null;
  for (const { curvature, distance } of samples) {
    if (!Number.isFinite(curvature) || !(distance >= 0 && distance <= horizon)) continue;
    const targetSpeed = getCornerSpeed(curvature, "X", 1.08);
    const speedExcess = predictX(distance) - targetSpeed;
    if (speedExcess > (plan?.speedExcess ?? tolerance)) {
      plan = { curvature, distance, targetSpeed, speedExcess, autoBrake: 0, closeAero: true };
    }
  }
  return plan;
}

function getArcadeBrakePlan(samples, speed, aeroMode, boostThrust) {
  const predictZ = createArcadeSpeedForecast(speed, "Z", boostThrust);
  let plan = null;
  for (const { curvature, distance } of samples) {
    if (!Number.isFinite(curvature) || !Number.isFinite(distance) || distance < 0) continue;
    const targetSpeed = getCornerSpeed(curvature, "Z", ARCADE_GRIP);
    const speedExcess = predictZ(distance) - targetSpeed;
    if (speedExcess < ARCADE_MIN_BRAKE_EXCESS) continue;
    const brakingMargin =
      distance - computeStoppingDistance(speed, targetSpeed, ARCADE_BRAKE_DECEL, "Z");
    if (brakingMargin > 0) continue;
    const decel = computeRequiredDecel(speed, targetSpeed, distance, "Z");
    const autoBrake = 0.94 * Math.tanh(decel / (VEHICLE_SPEC.maxBrakeDecel * 0.86));
    if (autoBrake > (plan?.autoBrake ?? 0)) {
      plan = {
        curvature,
        distance,
        targetSpeed,
        speedExcess,
        brakingMargin,
        autoBrake,
        closeAero: aeroMode === "X",
      };
    }
  }
  return plan;
}

export function getAssistCornerWarning(
  samples,
  speed,
  aeroMode,
  difficulty = "easy",
  boostThrust = 0,
) {
  if (!Number.isFinite(speed) || speed <= 0 || difficulty === "pro") return null;
  if (difficulty === "easy") {
    return (
      getArcadeBrakePlan(samples, speed, aeroMode, boostThrust) ??
      (aeroMode === "X" ? getArcadeAeroPlan(samples, speed, boostThrust) : null)
    );
  }

  const gripScale = 1.08;
  const plan = getBrakeWarning(samples, speed, "Z", 2, GUIDED_BRAKE_DECEL, gripScale);
  if (plan) return { ...plan, autoBrake: 0, closeAero: aeroMode === "X" };
  if (aeroMode !== "X") return null;

  const xPlan = getBrakeWarning(samples, speed, "X", 0, GUIDED_BRAKE_DECEL, 1.05);
  if (
    xPlan &&
    xPlan.speedExcess >= 5.5 &&
    getCornerSpeed(xPlan.curvature, "Z", gripScale) >= speed + 1
  ) {
    return { ...xPlan, autoBrake: 0, closeAero: true };
  }
  return null;
}

export function applyCornerBrakeAssist(controls, warning) {
  if (!warning) return controls;
  return {
    ...controls,
    brake: Math.max(controls.brake, warning.autoBrake),
    aeroMode: warning.closeAero ? "Z" : controls.aeroMode,
  };
}
