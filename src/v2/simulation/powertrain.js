import { clamp } from "../../utils/math.js";
import { F1_2026_RULES, VEHICLE_SPEC } from "../config/rules.js";

/**
 * Updates 6-speed gearbox selection, normalized RPM ratio, and downshift overrun flag.
 */
export function updateGearAndRpm(car, speed) {
  const prevGear = car.gear;
  const kmh = speed * 3.6;
  const thresholds = VEHICLE_SPEC.gearSpeedThresholdsKmh;
  let gear = 1;
  for (let i = 1; i < thresholds.length - 1; i++) {
    if (kmh >= thresholds[i]) gear = i + 1;
  }
  const low = thresholds[gear - 1];
  const high = thresholds[gear];
  const span = Math.max(1, high - low);
  car.gear = gear;
  car.rpmRatio = clamp(0.28 + ((kmh - low) / span) * 0.72, 0.22, 1.0);
  if (gear < prevGear && car.isBraking && speed > 14) {
    car.downshiftPopTimer = 0.085;
  }
}

/**
 * Steps the F1 2026 hybrid MGU-K powertrain: electric deploy taper above 273 km/h,
 * Overtake Mode unlock ceiling, braking regen harvesting, and net ERS energy balance.
 */
export function stepPowertrain(car, forwardSpeed, brakeInput, wantsBoost, dt) {
  const prevBoost = Boolean(car.wasBoosting);
  const canOverdrive = !car.legacySurfacePhysics && car.isPlayer;

  if (
    canOverdrive &&
    wantsBoost &&
    !prevBoost &&
    car.ersEnergy >= F1_2026_RULES.overdriveThreshold &&
    (car.overdriveTimer || 0) <= 0
  ) {
    car.overdriveTimer = F1_2026_RULES.overdriveDurationSec;
    car.overdrivesUsed = (car.overdrivesUsed || 0) + 1;
  }

  const overdriveActive =
    canOverdrive && !car.isBraking && (car.overdriveTimer || 0) > 0 && car.ersEnergy > 0.01;
  if (overdriveActive) {
    car.overdriveTimer = Math.max(0, car.overdriveTimer - dt);
  } else if ((car.overdriveTimer || 0) > 0) {
    car.overdriveTimer = 0;
  }

  car.isBoosting = (wantsBoost || overdriveActive) && car.ersEnergy > 0.02;
  car.wasBoosting = car.isBoosting;
  car.isHarvesting = car.isBraking && car.ersEnergy < 0.99;

  // Standard electric power tapers at high speed unless Overtake Mode (< 1.0s behind rival) or Overdrive is active
  const electricTaper =
    car.overtakeReady || overdriveActive
      ? 1.0
      : clamp(
          1.0 -
            Math.max(0, forwardSpeed - F1_2026_RULES.taperStartSpeed) /
              F1_2026_RULES.taperSpeedSpan,
          F1_2026_RULES.minElectricTaper,
          1.0,
        );

  if (car.isBoosting) {
    car.ersEnergy = Math.max(0, car.ersEnergy - F1_2026_RULES.boostDrainRate * dt);
  } else if (car.isBraking) {
    const baseRegen = car.legacySurfacePhysics ? 0.14 : 0.19;
    const speedScale = car.legacySurfacePhysics ? 0.002 : 0.0022;
    const regen = brakeInput * (baseRegen + speedScale * forwardSpeed) * dt;
    car.ersEnergy = Math.min(1, car.ersEnergy + regen);
  } else {
    car.ersEnergy = Math.min(1, car.ersEnergy + F1_2026_RULES.passiveRegenRate * dt);
  }

  car.mgukLoad = car.isBoosting ? electricTaper : car.isHarvesting ? -0.75 : 0;

  return {
    boostCeiling: car.isBoosting
      ? overdriveActive
        ? F1_2026_RULES.overdriveBoostCeiling
        : car.overtakeReady
          ? F1_2026_RULES.overtakeBoostCeiling
          : F1_2026_RULES.standardBoostCeiling * electricTaper
      : 0,
    ersThrust: car.isBoosting
      ? F1_2026_RULES.boostThrust *
        electricTaper *
        (overdriveActive
          ? F1_2026_RULES.overdriveThrustMultiplier
          : car.overtakeReady
            ? F1_2026_RULES.overtakeThrustMultiplier
            : 1.0)
      : 0,
  };
}
