import { VEHICLE_SPEC } from "../config/rules.js";
import { sampleTrackAtS } from "../tracks/geometry.js";

const MIN_SPEED = 22;
const MIN_SPEED_EXCESS = 3.5;
const LOOKAHEAD_DISTANCES = [14, 22, 32, 46, 64, 86, 112, 140];
export const EASY_BRAKE_ASSIST_MARGIN = 11;

export function getUpcomingCurveSamples(track, s) {
  return LOOKAHEAD_DISTANCES.map((distance) => ({
    ...sampleTrackAtS(track, s + distance),
    distance,
  }));
}

export function getBrakeWarning(samples, speed, aeroMode, maxBrakingMargin = 8) {
  if (!Number.isFinite(speed) || speed < MIN_SPEED) return null;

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

    const brakingDistance =
      (speedSquared - targetSpeed * targetSpeed) / (2 * VEHICLE_SPEC.maxBrakeDecel);
    const brakingMargin = sample.distance - brakingDistance;
    if (brakingMargin > maxBrakingMargin) continue;

    if (!warning || brakingMargin < warning.brakingMargin) {
      warning = {
        curvature: sample.curvature,
        speedExcess,
        targetSpeed,
        brakingMargin,
      };
    }
  }

  return warning;
}

export function applyCornerBrakeAssist(controls, warningOrFlag, mode = "easy") {
  if (!warningOrFlag || mode === "pro") return controls;
  const isObject = typeof warningOrFlag === "object";
  if (mode === "guided") {
    return {
      ...controls,
      aeroMode: controls.aeroMode === "X" ? "Z" : controls.aeroMode,
    };
  }
  const autoBrake = isObject
    ? Math.min(0.85, Math.max(0.14, (warningOrFlag.speedExcess || 0) / 16))
    : 0.72;
  return {
    ...controls,
    brake: Math.max(controls.brake, autoBrake),
    aeroMode: controls.aeroMode === "X" ? "Z" : controls.aeroMode,
  };
}
