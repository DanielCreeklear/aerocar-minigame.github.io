import { VEHICLE_SPEC } from "../config/rules.js";
import { sampleCurvatureAtS } from "../tracks/geometry.js";

const LOOKAHEAD_DISTANCES = [0, 6, 12, 20, 30, 44, 60, 80, 104, 132, 164, 200];
const EASY_BRAKE_DECEL = VEHICLE_SPEC.maxBrakeDecel * 0.58;

export function getUpcomingCurveSamples(track, s) {
  return LOOKAHEAD_DISTANCES.map((distance) => ({
    curvature: sampleCurvatureAtS(track, s + distance),
    distance,
  }));
}

function getCornerSpeed(curvature, aeroMode) {
  const demand =
    Math.abs(curvature) - (aeroMode === "X" ? VEHICLE_SPEC.downforceX : VEHICLE_SPEC.downforceZ);
  if (!(demand > 0.0001)) return Infinity;
  return Math.sqrt(VEHICLE_SPEC.baseMechanicalGrip / demand);
}

export function getBrakeWarning(
  samples,
  speed,
  aeroMode,
  maxBrakingMargin = 8,
  brakeDecel = VEHICLE_SPEC.maxBrakeDecel,
) {
  if (!Number.isFinite(speed) || speed <= 0) return null;
  let plan = null;
  for (const point of samples) {
    if (!Number.isFinite(point.curvature) || !Number.isFinite(point.distance) || point.distance < 0)
      continue;
    const targetSpeed = getCornerSpeed(point.curvature, aeroMode);
    if (!Number.isFinite(targetSpeed) || targetSpeed >= speed - 2.8) continue;
    const stoppingDistance = Math.max(
      0,
      (speed * speed - targetSpeed * targetSpeed) / (2 * brakeDecel),
    );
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

export function getAssistCornerWarning(samples, speed, aeroMode, difficulty = "easy") {
  if (!Number.isFinite(speed) || speed <= 0 || difficulty === "pro") return null;
  const decel = difficulty === "easy" ? EASY_BRAKE_DECEL : VEHICLE_SPEC.maxBrakeDecel * 0.78;
  // Evaluate what the car can do in Z before deciding to brake. Sweeping bends
  // whose target speed is already reachable never activate the brake.
  const plan = getBrakeWarning(samples, speed, "Z", difficulty === "easy" ? 0 : 2, decel);
  if (plan) {
    const availableDistance = Math.max(speed * 0.4, plan.distance);
    const requiredDeceleration = Math.max(
      0,
      (speed ** 2 - plan.targetSpeed ** 2) / (2 * availableDistance),
    );
    const autoBrake =
      difficulty === "easy"
        ? Math.min(0.9, requiredDeceleration / (VEHICLE_SPEC.maxBrakeDecel * 2.2))
        : 0;
    return { ...plan, autoBrake, closeAero: aeroMode === "X" };
  }
  if (aeroMode === "X") {
    const zPlan = getBrakeWarning(samples, speed, "X", 0, decel);
    if (zPlan && zPlan.speedExcess < 5) return null;
    const zSafe = zPlan && getCornerSpeed(zPlan.curvature, "Z") >= speed + 1.5;
    if (zPlan && zSafe) return { ...zPlan, autoBrake: 0, closeAero: true };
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
