import { VEHICLE_SPEC } from "../config/rules.js";

const MIN_SPEED = 22;
const MIN_SPEED_EXCESS = 3.5;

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
        brakingMargin,
      };
    }
  }

  return warning;
}
