import { VEHICLE_SPEC } from "../config/rules.js";
import { sampleCurvatureAtS } from "../tracks/geometry.js";

const MIN_SPEED_EXCESS = 3.5;
const LOOKAHEAD_DISTANCES = [0, 7, 14, 22, 32, 46, 64, 86, 112, 140, 170, 205];
const EASY_BRAKE_MARGIN = 3;
const EASY_BRAKE_DECEL = VEHICLE_SPEC.maxBrakeDecel * 0.65;
/** Curves gentler than ~139m radius do not justify forcing high-downforce Mode Z in assists. */
export const MIN_ASSIST_Z_CURVATURE = 0.0072;

export function getUpcomingCurveSamples(track, s) {
  return LOOKAHEAD_DISTANCES.map((distance) => ({
    curvature: sampleCurvatureAtS(track, s + distance),
    distance,
  }));
}

export function getBrakeWarning(
  samples,
  speed,
  aeroMode,
  maxBrakingMargin = 8,
  brakeDecel = VEHICLE_SPEC.maxBrakeDecel,
) {
  if (!Number.isFinite(speed) || speed <= 0) return null;

  const downforce = aeroMode === "X" ? VEHICLE_SPEC.downforceX : VEHICLE_SPEC.downforceZ;
  const speedSquared = speed * speed;
  let warning = null;

  for (const sample of samples) {
    if (!Number.isFinite(sample.curvature) || !Number.isFinite(sample.distance)) continue;

    const curvatureDemand = Math.abs(sample.curvature) - downforce;
    if (curvatureDemand <= 0) continue;

    const targetSpeed = Math.sqrt(VEHICLE_SPEC.baseMechanicalGrip / curvatureDemand);
    const speedExcess = speed - targetSpeed;
    if (speedExcess < MIN_SPEED_EXCESS) continue;

    const brakingDistance = (speedSquared - targetSpeed * targetSpeed) / (2 * brakeDecel);
    const brakingMargin = sample.distance - brakingDistance;
    if (brakingMargin > maxBrakingMargin) continue;

    if (!warning || brakingMargin < warning.brakingMargin) {
      warning = {
        curvature: sample.curvature,
        speedExcess,
        targetSpeed,
        brakingMargin,
        distance: sample.distance,
      };
    }
  }

  return warning;
}

export function getAssistCornerWarning(samples, speed, aeroMode, difficulty = "easy") {
  if (!Number.isFinite(speed) || speed <= 0 || difficulty === "pro") return null;

  const easy = difficulty === "easy";
  const brakeWarning = getBrakeWarning(
    samples,
    speed,
    "Z",
    easy ? EASY_BRAKE_MARGIN : 9,
    easy ? EASY_BRAKE_DECEL : VEHICLE_SPEC.maxBrakeDecel,
  );
  if (brakeWarning) {
    const { targetSpeed, distance } = brakeWarning;
    // Account for the brake ramp and avoid a full pedal tap on small speed corrections.
    const brakingDistance = Math.max(distance, speed * 0.4);
    const requiredDecel =
      (speed ** 2 - (targetSpeed + MIN_SPEED_EXCESS) ** 2) / (2 * brakingDistance);
    const autoBrake = Math.min(0.85, Math.max(0.12, requiredDecel / VEHICLE_SPEC.maxBrakeDecel));
    return { ...brakeWarning, autoBrake: easy ? autoBrake : 0, closeAero: aeroMode === "X" };
  }

  // If Z can carry the current speed, deploy downforce on tight bends with no pedal input.
  if (aeroMode !== "X") return null;
  const nearCorners = samples.filter(
    ({ curvature, distance }) =>
      Math.abs(curvature) >= MIN_ASSIST_Z_CURVATURE && distance <= speed * 0.5,
  );
  const aeroWarning = getBrakeWarning(nearCorners, speed, "X", 0);
  return aeroWarning ? { ...aeroWarning, autoBrake: 0, closeAero: true } : null;
}

export function applyCornerBrakeAssist(controls, warning) {
  if (!warning) return controls;
  return {
    ...controls,
    brake: Math.max(controls.brake, warning.autoBrake),
    aeroMode: warning.closeAero ? "Z" : controls.aeroMode,
  };
}
