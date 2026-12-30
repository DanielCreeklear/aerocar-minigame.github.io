/**
 * Tunable rule parameters for the CORTE AO VIVO elimination mode.
 * Kept pure (zero DOM / zero Three.js) so simulation, HUD, and Monte Carlo tools share one contract.
 */
export const LIVE_CUT_RULES = {
  warmupSec: 12.0,
  cutIntervalSec: 16.0,
  warningWindowSec: 5.0,
  eliminationFreezeSec: 0.5,
  audienceStart: 100,
  audienceDrainPerSec: 2.6,
  audienceFinalDrainPerSec: 1.3,
  audienceDrySpellFactor: 0.18,
  drySpellRivalDistM: 75,
  drySpellCurvatureMax: 0.008,
  gainNearMiss: 22,
  gainDriftShort: 14,
  gainDriftDeep: 22,
  gainApexX: 12,
  gainOverdrivePerSec: 6,
  gainDuelWon: 30,
  spStart: 100,
  spGapThresholdM: 8,
  spDrainMaxPerSec: 18,
  spDrainPerMeter: 0.34,
  spWallHitPenalty: 10,
  spKoHitstopSec: 0.08,
  minActiveCarsForCut: 2,
};
