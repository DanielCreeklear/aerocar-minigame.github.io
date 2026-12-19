import { VEHICLE_SPEC } from "../config/rules.js";
import { sampleTrackAtS } from "../tracks/geometry.js";

const MIN_SPEED = 22;
const MIN_SPEED_EXCESS = 3.5;
const LOOKAHEAD_DISTANCES = [14, 22, 32, 46, 64, 86, 112, 140];
export const EASY_BRAKE_ASSIST_MARGIN = 11;
/** Curves gentler than ~139m radius do not justify forcing high-downforce Mode Z in assists. */
export const MIN_ASSIST_Z_CURVATURE = 0.0072;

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
        distance: sample.distance,
      };
    }
  }

  return warning;
}

/**
 * Evaluates whether a curve genuinely requires high-downforce Mode Z (and braking)
 * so fast sweeping bends that are flat-out in Mode Z never trigger needless wing flips.
 */
export function getAssistCornerWarning(
  samples,
  speed,
  maxBrakingMargin = EASY_BRAKE_ASSIST_MARGIN,
) {
  if (!Number.isFinite(speed) || speed < MIN_SPEED) return null;
  const zWarning = getBrakeWarning(samples, speed, "Z", maxBrakingMargin);
  if (zWarning) return zWarning;
  const sharpSamples = samples.filter((s) => Math.abs(s.curvature || 0) >= MIN_ASSIST_Z_CURVATURE);
  if (sharpSamples.length === 0) return null;
  return getBrakeWarning(sharpSamples, speed, "X", maxBrakingMargin);
}

export function shouldAssistCloseAero(warningOrFlag) {
  if (!warningOrFlag) return false;
  if (typeof warningOrFlag !== "object") return true;
  if (!Number.isFinite(warningOrFlag.curvature)) return true;
  return Math.abs(warningOrFlag.curvature) >= MIN_ASSIST_Z_CURVATURE;
}

export function applyCornerBrakeAssist(controls, warningOrFlag, mode = "easy") {
  if (!warningOrFlag || mode === "pro") return controls;
  const isObject = typeof warningOrFlag === "object";
  const closeAero = shouldAssistCloseAero(warningOrFlag);
  const nextAero = closeAero && controls.aeroMode === "X" ? "Z" : controls.aeroMode;
  if (mode === "guided") {
    if (nextAero === controls.aeroMode) return controls;
    return {
      ...controls,
      aeroMode: nextAero,
    };
  }
  const autoBrake = isObject
    ? Math.min(0.85, Math.max(0.12, ((warningOrFlag.speedExcess || 0) - 1.0) / 16.5))
    : 0.72;
  return {
    ...controls,
    brake: Math.max(controls.brake, autoBrake),
    aeroMode: nextAero,
  };
}
