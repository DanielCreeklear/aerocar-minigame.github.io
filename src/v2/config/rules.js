/**
 * Central specification for SECTOR 26 vehicle dynamics and F1 2026 race rules.
 * Kept pure (no DOM/Three.js) so simulation and UI layers can share contracts safely.
 */

export const LEGACY_SURFACE_RULES = "2026.3";
export const CURRENT_RULES_VERSION = "2026.4";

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
  apexXRegenBonus: 0.12,
  apexXSpeedImpulse: 3.5,
  nearMissRegenBonus: 0.08,
  clipZoneErsBonus: 0.08,
  clipZoneCooldownSec: 2.6,
  overdriveThreshold: 0.8,
  overdriveDurationSec: 2.2,
  overdriveThrustMultiplier: 1.32,
  overdriveBoostCeiling: 12.2,
  duelLockRangeM: 125,
  duelWinErsBonus: 0.18,
  duelWinSpeedImpulse: 2.4,
  duelDraftBonusRate: 0.035,
  launchPerfectWindow: 0.48,
  launchPerfectImpulse: 9.0,
  launchBogErsPenalty: 0.08,
  slipstreamGainFactor: 0.8,
  slipstreamArcadeFactor: 0.72,
  driftMiniTurboMinSec: 0.45,
  driftMiniTurboDeepSec: 0.85,
  driftMiniTurboImpulse: 2.4,
  driftMiniTurboDeepImpulse: 3.4,
  driftMiniTurboErs: 0.06,
  driftMiniTurboDeepErs: 0.1,
};

export const COUNTDOWN_BPM = 152;
export const COUNTDOWN_BEAT_SEC = 60 / COUNTDOWN_BPM;

export const RACE_DEFAULTS = {
  trackId: "aurora-prototype",
  teamId: "apex",
  rivalCount: 5,
  totalLaps: 3,
  seed: 42,
  /** 5 lights (beats 0..4) + 1 tension hold beat (beat 5) -> lights out on beat 6 (bar drop). */
  countdownDuration: COUNTDOWN_BEAT_SEC * 6,
};
