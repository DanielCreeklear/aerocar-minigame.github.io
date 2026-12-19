/**
 * Central specification for SECTOR 26 vehicle dynamics and F1 2026 race rules.
 * Kept pure (no DOM/Three.js) so simulation and UI layers can share contracts safely.
 */

export const VEHICLE_SPEC = {
  wheelbase: 3.2,
  halfWidth: 0.98,
  wheelRadius: 0.33,
  maxSpeedX: 90.0,
  maxSpeedZ: 80.5,
  baseAccelX: 27.5,
  baseAccelZ: 25.0,
  dragX: 0.0033,
  dragZ: 0.0041,
  downforceX: 0.0021,
  downforceZ: 0.0048,
  maxBrakeDecel: 33.0,
  baseMechanicalGrip: 22.5,
  gearSpeedThresholdsKmh: [0, 72, 130, 185, 238, 285, 360],
};

export const F1_2026_RULES = {
  boostThrust: 13.5,
  boostDrainRate: 0.23,
  passiveRegenRate: 0.012,
  overtakeGapSeconds: 1.0,
  overtakeMinRaceTime: 2.5,
  overtakeBoostCeiling: 10.5,
  standardBoostCeiling: 7.4,
  overtakeThrustMultiplier: 1.12,
  taperStartSpeed: 76,
  taperSpeedSpan: 17,
  minElectricTaper: 0.28,
  apexXRegenBonus: 0.08,
  apexXSpeedImpulse: 3.5,
  launchPerfectWindow: 0.45,
  launchPerfectImpulse: 8.5,
  launchBogErsPenalty: 0.08,
  slipstreamGainFactor: 0.8,
};

export const RACE_DEFAULTS = {
  trackId: "aurora-prototype",
  teamId: "apex",
  rivalCount: 5,
  totalLaps: 3,
  seed: 42,
  countdownDuration: 1.65,
};
