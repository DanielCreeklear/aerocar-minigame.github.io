/**
 * Monte Carlo QA validator for CORTE AO VIVO (G1–G6) and Volta 8 (H1, H3, H4).
 * Pure Node.js, deterministic seeded RNG, uses the real simulation modules.
 */
import { computeRivalInput } from "../src/v2/ai/driver.js";
import { LIVE_CUT_RULES } from "../src/v2/config/live-cut-rules.js";
import { F1_2026_RULES, RACE_DEFAULTS } from "../src/v2/config/rules.js";
import { VOLTA8_ANOMALIES } from "../src/v2/config/volta8-anomalies.js";
import { createLiveCutState, stepLiveCut } from "../src/v2/simulation/live-cut.js";
import { createRace, createSeededRng, stepRace } from "../src/v2/simulation/race.js";
import {
  createVolta8State,
  evaluateVolta8Gate,
  getVolta8VisualDirectives,
  stepVolta8,
} from "../src/v2/simulation/volta8.js";
import { listTrackDefinitions, createTrack } from "../src/v2/tracks/index.js";
import { sampleCurvatureAtS } from "../src/v2/tracks/geometry.js";
import { clamp, wrapDelta } from "../src/utils/math.js";

const DT = 1 / 60;
const MAX_SIM_SEC = 240;
const OPP_WINDOW_SEC = 4.0;
const CLOSE_CALL_TIME_SEC = 1.2;
const CLOSE_CALL_DIST_M = 15.0;

const PERSONAS = {
  novato: {
    label: "Novato",
    aeroAccuracy: 0.45,
    aeroHoldMinSec: 0.55,
    aeroHoldMaxSec: 1.05,
    steerDelayFrames: 5,
    steerNoise: 0.035,
    throttleScale: 0.94,
    useSlipstream: false,
    useDrift: false,
    useErsStraight: false,
    useOverdrive: false,
    ersProbability: 0.06,
    personality: {
      tier: 6,
      style: "rookie",
      basePace: 1.0,
      dirtiness: 0.0,
      aggression: 0.35,
      precision: 0.78,
      brakingSkill: 0.9,
      topSpeedBias: 1.0,
      ersStrategy: "save_straights",
    },
  },
  medio: {
    label: "Médio",
    aeroAccuracy: 0.75,
    aeroHoldMinSec: 0.45,
    aeroHoldMaxSec: 0.9,
    steerDelayFrames: 2,
    steerNoise: 0.015,
    throttleScale: 0.99,
    useSlipstream: false,
    useDrift: false,
    useErsStraight: true,
    useOverdrive: false,
    ersProbability: 0.75,
    personality: {
      tier: 4,
      style: "balanced",
      basePace: 1.0,
      dirtiness: 0.0,
      aggression: 0.6,
      precision: 0.9,
      brakingSkill: 0.98,
      topSpeedBias: 1.0,
      ersStrategy: "balanced",
    },
  },
  bom: {
    label: "Bom",
    aeroAccuracy: 0.92,
    aeroHoldMinSec: 0.4,
    aeroHoldMaxSec: 0.85,
    steerDelayFrames: 0,
    steerNoise: 0.004,
    throttleScale: 1.0,
    useSlipstream: true,
    useDrift: true,
    useErsStraight: true,
    useOverdrive: true,
    ersProbability: 1.0,
    personality: {
      tier: 1,
      style: "ace",
      basePace: 1.0,
      dirtiness: 0.0,
      aggression: 0.85,
      precision: 0.99,
      brakingSkill: 1.07,
      topSpeedBias: 1.0,
      ersStrategy: "attack",
    },
  },
};

function createPersonaController(persona, rng) {
  return {
    steerQueue: [],
    aeroMode: "Z",
    aeroDecisionTimer: 0,
    wasOptimalZone: null,
    ersDecisionTimer: 0,
    ersWanted: false,
    lastNearCorner: false,
    reset() {
      this.steerQueue.length = 0;
      this.aeroMode = "Z";
      this.aeroDecisionTimer = 0;
      this.wasOptimalZone = null;
      this.ersDecisionTimer = 0;
      this.ersWanted = false;
      this.lastNearCorner = false;
    },
    getInput(race, activeCars, dt) {
      const p = race.player;
      const track = race.track;
      const view = {
        ...p,
        personality: persona.personality,
        aiAdaptivePace: 1.0,
        aiPaceFactor: 1.0,
        aiBasePace: 1.0,
        laneBias: 0,
      };
      const base = computeRivalInput(view, activeCars, track, rng, race);
      const currCurv = Math.abs(sampleCurvatureAtS(track, p.s));
      const nearCurv = Math.abs(sampleCurvatureAtS(track, p.s + 24));
      const optimalAero = base.aeroMode;

      // Sticky human-cadence aero X/Z decisions so mistakes don't spam 60Hz transitions.
      this.aeroDecisionTimer -= dt;
      const zoneChanged = this.wasOptimalZone !== null && this.wasOptimalZone !== optimalAero;
      if (this.aeroDecisionTimer <= 0 || (persona.aeroAccuracy >= 0.9 && zoneChanged)) {
        const correct = rng() < persona.aeroAccuracy;
        this.aeroMode = correct ? optimalAero : optimalAero === "X" ? "Z" : "X";
        this.aeroDecisionTimer =
          persona.aeroHoldMinSec + rng() * (persona.aeroHoldMaxSec - persona.aeroHoldMinSec);
        this.wasOptimalZone = optimalAero;
      }

      // Delayed steering for less experienced personas + subtle human noise.
      const noisySteer = clamp(base.steering + (rng() - 0.5) * 2 * persona.steerNoise, -1, 1);
      this.steerQueue.push(noisySteer);
      let steering = noisySteer;
      if (persona.steerDelayFrames > 0) {
        if (this.steerQueue.length > persona.steerDelayFrames) {
          steering = this.steerQueue.shift();
        } else {
          steering = 0;
        }
      } else {
        this.steerQueue.length = 0;
      }

      const throttle = clamp(base.throttle * persona.throttleScale, 0, 1);
      const brake = base.brake;

      // Skilled persona gently tucks into slipstream behind nearby rivals on straights.
      if (persona.useSlipstream && nearCurv < 0.0045 && p.speed > 35 && Math.abs(steering) < 0.25) {
        let targetRival = null;
        let bestGap = 36;
        for (const car of activeCars) {
          if (car.isPlayer || car.eliminated) continue;
          const ds = wrapDelta(p.s, car.s, track.length);
          if (ds > 8 && ds < bestGap && Math.abs(car.d - p.d) < 3.5) {
            bestGap = ds;
            targetRival = car;
          }
        }
        if (targetRival) {
          const dErr = targetRival.d - p.d;
          steering = clamp(steering + clamp(dErr * 0.045, -0.09, 0.09), -1, 1);
        }
      }

      // Skilled persona uses Mode Z cleanly in corners and releases cleanly to X on exit for Apex X / drift mini-turbo.
      if (persona.useDrift && brake === 0 && nearCurv > 0.0072 && p.speed > 32) {
        this.aeroMode = "Z";
        this.lastNearCorner = true;
      } else if (persona.useDrift && this.lastNearCorner && currCurv < 0.0045) {
        this.aeroMode = "X";
        this.lastNearCorner = false;
      }

      // ERS & Overdrive management.
      this.ersDecisionTimer -= dt;
      let boost = false;
      if (persona.useOverdrive) {
        const isFastExitOrStraight =
          brake === 0 && throttle > 0.5 && (nearCurv < 0.0075 || p.cornerMemoryTimer > 0);
        if (p.overdriveTimer > 0) {
          boost = brake === 0 && throttle > 0.3;
        } else if (isFastExitOrStraight && p.ersEnergy >= F1_2026_RULES.overdriveThreshold) {
          // Ensure a clean rising edge so stepPowertrain activates Overdrive.
          boost = !p.wasBoosting;
        } else {
          boost = base.boost;
        }
      } else if (persona.useErsStraight) {
        if (this.ersDecisionTimer <= 0) {
          this.ersWanted = rng() < persona.ersProbability;
          this.ersDecisionTimer = 0.5 + rng() * 0.6;
        }
        boost =
          brake === 0 && throttle > 0.5 && nearCurv < 0.0066 && p.ersEnergy > 0.3 && this.ersWanted;
      } else {
        if (this.ersDecisionTimer <= 0) {
          this.ersWanted = rng() < persona.ersProbability;
          this.ersDecisionTimer = 0.9 + rng() * 1.1;
        }
        boost = brake === 0 && throttle > 0.5 && p.ersEnergy > 0.78 && this.ersWanted;
      }

      return {
        steering,
        throttle,
        brake,
        boost,
        aeroMode: this.aeroMode,
      };
    },
  };
}

function getCarProgress(car, trackLength) {
  return car.lap * trackLength + car.s;
}

function getNearestRivalDist(player, activeCars, trackLength) {
  let nearest = Infinity;
  for (const car of activeCars) {
    if (car.isPlayer || car.eliminated) continue;
    const dist = Math.abs(wrapDelta(player.s, car.s, trackLength));
    if (dist < nearest) nearest = dist;
  }
  return nearest;
}

export function simulateLiveCutRun({ trackId, personaKey, seed, rules = LIVE_CUT_RULES }) {
  const persona = PERSONAS[personaKey];
  const rng = createSeededRng(seed);
  const track = createTrack(trackId);
  const race = createRace({
    track,
    playerTeamId: RACE_DEFAULTS.teamId,
    rivalCount: RACE_DEFAULTS.rivalCount,
    totalLaps: 12,
    seed,
    liveCut: true,
  });
  const allCars = [...race.cars];
  const lc = createLiveCutState(rules);
  const controller = createPersonaController(persona, rng);

  let reachedFinal = false;
  let finalWon = false;
  let lastOpportunityTime = 0; // any realistic recharge opportunity (not dry spell, or corner, or overdrive ready/active, or actual recharge)
  let lastNotDrySpellTime = 0;
  let lastActualRechargeTime = -Infinity;
  let audienceDeathUnfair = false;
  let audienceDeathNoActualRecharge4s = false;
  let audienceDeathWasDrySpell4s = false;
  let cutDecisions = 0;
  let closeCutDecisions = 0;
  let timeToLastPlaceMargin = Infinity;
  let distToLastPlaceMargin = Infinity;
  let prevCutCount = 0;
  let maxCutTime = 0;
  let nearDeathBefore15 = false;
  let elapsed = 0;

  // Track snapshots from the last warning window for close-call measurement (G4).
  const maxSteps = Math.ceil(MAX_SIM_SEC / DT);
  const terminalPhases = new Set(["lost_audience", "lost_cut", "lost_sp", "won"]);

  for (let step = 0; step < maxSteps; step++) {
    if (terminalPhases.has(lc.phase)) break;

    const eliminatedSet = new Set(lc.eliminatedIds);
    const activeCars = allCars.filter((c) => !c.eliminated && !eliminatedSet.has(c.id));

    // Suppress rubber-banding when live-cut asks for it (Final 1v1 SP Battle).
    race.difficulty = lc.disableRubberBanding ? "pro" : "normal";

    // Filter race.cars to active cars during stepRace so eliminated cars stay frozen and never collide/draft.
    race.cars = activeCars;
    const playerInput = controller.getInput(race, activeCars, DT);
    stepRace(race, playerInput, DT);
    race.cars = allCars;

    const lcEvents = stepLiveCut({ state: lc, race, dt: DT, events: race.events, rules });
    elapsed = lc.elapsedSec;

    // Freeze any newly eliminated cars cleanly.
    for (const ev of lcEvents) {
      if (ev.type === "live_cut_eliminated") {
        const victim = allCars.find((c) => c.id === ev.carId);
        if (victim) {
          victim.eliminated = true;
          victim.speed = 0;
          victim.vx = 0;
          victim.vz = 0;
        }
      }
      if (ev.type === "live_cut_recharge") {
        lastActualRechargeTime = elapsed;
        lastOpportunityTime = elapsed;
      }
      if (ev.type === "live_cut_phase" && ev.phase === "final") {
        reachedFinal = true;
      }
    }

    // Track recharge opportunity metrics for G3.
    const activeAfter = allCars.filter((c) => !c.eliminated);
    const nearestDist = getNearestRivalDist(race.player, activeAfter, track.length);
    const currCurv = Math.abs(sampleCurvatureAtS(track, race.player.s));
    const nearCorner = currCurv >= 0.0055 || (race.player.cornerMemoryTimer ?? 0) > 0;
    const rivalNear = nearestDist <= rules.drySpellRivalDistM;
    const overdriveAvail =
      race.player.overdriveTimer > 0 || race.player.ersEnergy >= F1_2026_RULES.overdriveThreshold;
    if (!lc.audienceDrySpell) {
      lastNotDrySpellTime = elapsed;
    }
    if (rivalNear || nearCorner || overdriveAvail) {
      lastOpportunityTime = elapsed;
    }

    // Track close calls during the warning window before each cut completes (G4).
    if (lc.phase === "cut" && lc.cutsCompleted >= prevCutCount) {
      const sorted = [...activeAfter].sort(
        (a, b) => getCarProgress(b, track.length) - getCarProgress(a, track.length),
      );
      if (sorted.length >= 2) {
        const last = sorted[sorted.length - 1];
        const secondLast = sorted[sorted.length - 2];
        const pProg = getCarProgress(race.player, track.length);
        let distMarginM = Infinity;
        if (race.player.id === last.id) {
          distMarginM = getCarProgress(secondLast, track.length) - pProg;
        } else {
          distMarginM = pProg - getCarProgress(last, track.length);
        }
        const refSpeed = Math.max(25, (last.speed + secondLast.speed) * 0.5);
        const timeMarginSec = distMarginM / refSpeed;

        if (lc.cutTimerSec <= rules.warningWindowSec) {
          if (distMarginM < distToLastPlaceMargin) distToLastPlaceMargin = distMarginM;
          if (timeMarginSec < timeToLastPlaceMargin) timeToLastPlaceMargin = timeMarginSec;
        }
      }
      if (lc.cutsCompleted > prevCutCount) {
        cutDecisions += 1;
        if (
          timeToLastPlaceMargin < CLOSE_CALL_TIME_SEC ||
          distToLastPlaceMargin < CLOSE_CALL_DIST_M
        ) {
          closeCutDecisions += 1;
        }
        prevCutCount = lc.cutsCompleted;
        timeToLastPlaceMargin = Infinity;
        distToLastPlaceMargin = Infinity;
      }
    }

    // Also count the cut where the player was eliminated.
    if (lc.phase === "lost_cut") {
      cutDecisions += 1;
      if (
        timeToLastPlaceMargin < CLOSE_CALL_TIME_SEC ||
        distToLastPlaceMargin < CLOSE_CALL_DIST_M
      ) {
        closeCutDecisions += 1;
      }
    }

    maxCutTime = elapsed;
    if (lc.phase === "won" && reachedFinal) finalWon = true;
    if (lc.phase === "lost_audience") {
      audienceDeathUnfair = elapsed - lastOpportunityTime > OPP_WINDOW_SEC;
      audienceDeathNoActualRecharge4s = elapsed - lastActualRechargeTime > OPP_WINDOW_SEC;
      audienceDeathWasDrySpell4s = elapsed - lastNotDrySpellTime > OPP_WINDOW_SEC;
    }
  }

  const diedBefore15s = terminalPhases.has(lc.phase) && lc.phase !== "won" && maxCutTime < 15.0;
  if (diedBefore15s) nearDeathBefore15 = true;

  return {
    trackId,
    personaKey,
    seed,
    phase: lc.phase,
    elapsedSec: maxCutTime,
    cutsCompleted: lc.cutsCompleted,
    reachedFinal,
    won: lc.phase === "won",
    finalWon,
    diedBefore15s: nearDeathBefore15,
    diedByAudience: lc.phase === "lost_audience",
    audienceDeathUnfair,
    audienceDeathNoActualRecharge4s,
    audienceDeathWasDrySpell4s,
    cutDecisions,
    closeCutDecisions,
    endAudience: lc.audience,
  };
}

export function runVolta8Checks() {
  // H1: 2 consecutive normal laps have identical directives (anomalyId === null, all defaults).
  const state = createVolta8State(2026);
  const normalDirectives1 = getVolta8VisualDirectives(state);
  evaluateVolta8Gate(state, -1, () => 0.99);
  const normalDirectives2 = getVolta8VisualDirectives(state);
  const allOverridesDefault =
    normalDirectives1.anomalyId === null &&
    normalDirectives2.anomalyId === null &&
    Object.entries(normalDirectives1).every(([k, v]) => normalDirectives2[k] === v) &&
    normalDirectives1.rainTint === null &&
    normalDirectives1.rainDirection === 1 &&
    normalDirectives1.rainForceActive === false &&
    normalDirectives1.skyMode === null &&
    normalDirectives1.checkerOverlay === false &&
    normalDirectives1.speedoOverride === null &&
    normalDirectives1.lapLabelOverride === null &&
    normalDirectives1.muteEngineWithHeartbeat === false &&
    normalDirectives1.carBehavior === null;
  const h1Pass =
    allOverridesDefault && JSON.stringify(normalDirectives1) === JSON.stringify(normalDirectives2);

  // H3: silence_heartbeat requires an explicit visual cue.
  const silenceEntry = VOLTA8_ANOMALIES.find((a) => a.id === "silence_heartbeat");
  const allHaveHints = VOLTA8_ANOMALIES.every(
    (a) => typeof a.hint === "string" && a.hint.trim().length > 0 && a.minVisibleSec >= 2.5,
  );
  const h3Pass =
    Boolean(silenceEntry) &&
    silenceEntry.requiresVisualCueForMute === true &&
    allHaveHints &&
    VOLTA8_ANOMALIES.length === 12;

  // H4: 100% of mistakes produce messagePt with <= 5 words.
  const wrongMessages = [];
  // Wrong on normal lap
  {
    const s = createVolta8State(42);
    s.activeAnomalyId = null;
    const evs = stepVolta8(s, DT, true, 1, () => 0.99);
    const resetEv = evs.find((e) => e.type === "volta8_reset");
    wrongMessages.push({ id: "normal", messagePt: resetEv?.messagePt ?? "" });
  }
  // Wrong on each of the 12 anomalies
  for (const a of VOLTA8_ANOMALIES) {
    const s = createVolta8State(42);
    s.activeAnomalyId = a.id;
    const evs = stepVolta8(s, DT, true, -1, () => 0.99);
    const resetEv = evs.find((e) => e.type === "volta8_reset");
    wrongMessages.push({ id: a.id, messagePt: resetEv?.messagePt ?? "" });
  }
  const h4Violations = wrongMessages.filter((m) => {
    const words = m.messagePt.trim().split(/\s+/).filter(Boolean);
    return words.length === 0 || words.length > 5;
  });
  const h4Pass = h4Violations.length === 0;

  return {
    H1: { pass: h1Pass, detail: h1Pass ? "Identical neutral directives" : "Mismatch detected" },
    H3: {
      pass: h3Pass,
      detail: h3Pass
        ? "silence_heartbeat.requiresVisualCueForMute=true; 12/12 hints"
        : "Missing visual cue metadata",
    },
    H4: {
      pass: h4Pass,
      maxWords: Math.max(...wrongMessages.map((m) => m.messagePt.trim().split(/\s+/).length)),
      violations: h4Violations,
      detail: h4Pass
        ? `13/13 errors <= 5 words (max ${Math.max(...wrongMessages.map((m) => m.messagePt.trim().split(/\s+/).length))})`
        : `${h4Violations.length} violations`,
    },
  };
}

export function runMonteCarloSuite({ runsPerTrackPerPersona = 20, rules = LIVE_CUT_RULES } = {}) {
  const tracks = listTrackDefinitions();
  const personaKeys = ["novato", "medio", "bom"];
  const results = { novato: [], medio: [], bom: [] };

  let seedCounter = 10001;
  for (const personaKey of personaKeys) {
    for (const track of tracks) {
      for (let i = 0; i < runsPerTrackPerPersona; i++) {
        const res = simulateLiveCutRun({
          trackId: track.id,
          personaKey,
          seed: seedCounter++,
          rules,
        });
        results[personaKey].push(res);
      }
    }
  }

  const stats = {};
  for (const k of personaKeys) {
    const arr = results[k];
    const n = arr.length;
    const finals = arr.filter((r) => r.reachedFinal);
    const wins = arr.filter((r) => r.won);
    const audienceDeaths = arr.filter((r) => r.diedByAudience);
    const cutDeaths = arr.filter((r) => r.phase === "lost_cut");
    const spDeaths = arr.filter((r) => r.phase === "lost_sp");
    const diedBefore15 = arr.filter((r) => r.diedBefore15s);
    const unfairAudience = arr.filter((r) => r.audienceDeathUnfair);
    const noActualRecharge4s = arr.filter((r) => r.audienceDeathNoActualRecharge4s);
    const drySpellDeaths4s = arr.filter((r) => r.audienceDeathWasDrySpell4s);
    const totalCutDecisions = arr.reduce((s, r) => s + r.cutDecisions, 0);
    const totalCloseCutDecisions = arr.reduce((s, r) => s + r.closeCutDecisions, 0);
    stats[k] = {
      runs: n,
      diedBefore15Pct: (diedBefore15.length / n) * 100,
      finalRatePct: (finals.length / n) * 100,
      winRatePct: (wins.length / n) * 100,
      finalWinRatePct: finals.length > 0 ? (wins.length / finals.length) * 100 : 0,
      audienceDeathCount: audienceDeaths.length,
      cutDeathCount: cutDeaths.length,
      spDeathCount: spDeaths.length,
      unfairAudienceCount: unfairAudience.length,
      unfairAudiencePct:
        audienceDeaths.length > 0 ? (unfairAudience.length / audienceDeaths.length) * 100 : 0,
      noActualRecharge4sCount: noActualRecharge4s.length,
      drySpellDeaths4sCount: drySpellDeaths4s.length,
      closeCallRatePct:
        totalCutDecisions > 0 ? (totalCloseCutDecisions / totalCutDecisions) * 100 : 0,
      totalCutDecisions,
      totalCloseCutDecisions,
      avgWinDurationSec:
        wins.length > 0 ? wins.reduce((s, r) => s + r.elapsedSec, 0) / wins.length : null,
      avgElapsedSec: arr.reduce((s, r) => s + r.elapsedSec, 0) / n,
    };
  }

  const allRuns = [...results.novato, ...results.medio, ...results.bom];
  const allAudienceDeaths = allRuns.filter((r) => r.diedByAudience);
  const allUnfairAudience = allRuns.filter((r) => r.audienceDeathUnfair);
  const allDrySpellDeaths4s = allRuns.filter((r) => r.audienceDeathWasDrySpell4s);
  const allWins = allRuns.filter((r) => r.won);
  const avgWinDurationSec =
    allWins.length > 0 ? allWins.reduce((s, r) => s + r.elapsedSec, 0) / allWins.length : null;

  const deltaNovToMed = stats.medio.finalRatePct - stats.novato.finalRatePct;
  const deltaMedToBom = stats.bom.finalRatePct - stats.medio.finalRatePct;

  const gates = {
    G1: {
      pass: stats.novato.diedBefore15Pct < 5,
      value: `${stats.novato.diedBefore15Pct.toFixed(1)}% (${Math.round((stats.novato.diedBefore15Pct * stats.novato.runs) / 100)}/${stats.novato.runs})`,
      target: "< 5%",
    },
    G2: {
      pass:
        stats.novato.finalRatePct < stats.medio.finalRatePct &&
        stats.medio.finalRatePct < stats.bom.finalRatePct &&
        deltaNovToMed >= 20 &&
        deltaMedToBom >= 20,
      value: `Nov ${stats.novato.finalRatePct.toFixed(1)}% -> Med ${stats.medio.finalRatePct.toFixed(1)}% (+${deltaNovToMed.toFixed(1)}pp) -> Bom ${stats.bom.finalRatePct.toFixed(1)}% (+${deltaMedToBom.toFixed(1)}pp)`,
      target: "Nov < Med < Bom, Δ ≥ 20pp",
    },
    G3: {
      pass: allUnfairAudience.length === 0,
      value: `${allUnfairAudience.length}/${allAudienceDeaths.length} unfair (${allDrySpellDeaths4s.length} dry-spell-4s)`,
      target: "0% unfair audience deaths",
    },
    G4: {
      pass: stats.medio.closeCallRatePct >= 30 && stats.medio.closeCallRatePct <= 65,
      value: `${stats.medio.closeCallRatePct.toFixed(1)}% (${stats.medio.totalCloseCutDecisions}/${stats.medio.totalCutDecisions})`,
      target: "30%–65%",
    },
    G5: {
      pass: avgWinDurationSec !== null && avgWinDurationSec >= 75 && avgWinDurationSec <= 115,
      value:
        avgWinDurationSec !== null
          ? `${avgWinDurationSec.toFixed(1)}s (n=${allWins.length})`
          : "N/A (0 wins)",
      target: "75s–115s",
    },
    G6: {
      pass:
        stats.bom.runs > 0 && stats.bom.finalWinRatePct >= 45 && stats.bom.finalWinRatePct <= 75,
      value: `${stats.bom.finalWinRatePct.toFixed(1)}% (${Math.round((stats.bom.finalWinRatePct * results.bom.filter((r) => r.reachedFinal).length) / 100)}/${results.bom.filter((r) => r.reachedFinal).length} finals)`,
      target: "45%–75% (RB OFF)",
    },
  };

  const volta8 = runVolta8Checks();

  return { stats, gates, volta8, results, totalRuns: allRuns.length };
}

function formatReport(report) {
  const { stats, gates, volta8, totalRuns, results } = report;
  const lines = [];
  lines.push(`# Monte Carlo QA Report — ${totalRuns} CORTE AO VIVO Runs + Volta 8`);
  lines.push("");
  lines.push("## Gates Summary");
  lines.push("");
  lines.push("| Gate | Measured | Target | Status |");
  lines.push("| --- | --- | --- | --- |");
  for (const [id, g] of Object.entries(gates)) {
    lines.push(`| ${id} | ${g.value} | ${g.target} | ${g.pass ? "PASS" : "FAIL"} |`);
  }
  lines.push(
    `| H1 | ${volta8.H1.detail} | Normal identical | ${volta8.H1.pass ? "PASS" : "FAIL"} |`,
  );
  lines.push(
    `| H3 | ${volta8.H3.detail} | Visual cue for mute | ${volta8.H3.pass ? "PASS" : "FAIL"} |`,
  );
  lines.push(
    `| H4 | ${volta8.H4.detail} | messagePt ≤ 5 words | ${volta8.H4.pass ? "PASS" : "FAIL"} |`,
  );
  lines.push("");
  lines.push("## Persona Breakdown");
  lines.push("");
  lines.push(
    "| Persona | Runs | Die<15s | Final% | Win% | SP Win% | LostAud | LostCut | LostSP | UnfairAud | NoRech4s | CloseCut% | AvgTime | AvgWinTime |",
  );
  lines.push(
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  );
  for (const [k, s] of Object.entries(stats)) {
    lines.push(
      `| ${PERSONAS[k].label} | ${s.runs} | ${s.diedBefore15Pct.toFixed(1)}% | ${s.finalRatePct.toFixed(1)}% | ${s.winRatePct.toFixed(1)}% | ${s.finalWinRatePct.toFixed(1)}% | ${s.audienceDeathCount} | ${s.cutDeathCount} | ${s.spDeathCount} | ${s.unfairAudienceCount} | ${s.noActualRecharge4sCount} | ${s.closeCallRatePct.toFixed(1)}% | ${s.avgElapsedSec.toFixed(1)}s | ${s.avgWinDurationSec !== null ? s.avgWinDurationSec.toFixed(1) + "s" : "—"} |`,
    );
  }
  lines.push("");
  lines.push("## Per-Track Final% / Win%");
  lines.push("");
  lines.push("| Track | Novato Final% | Médio Final% | Bom Final% | Bom Win% | Bom SP Win% |");
  lines.push("| --- | ---: | ---: | ---: | ---: | ---: |");
  for (const t of listTrackDefinitions()) {
    const nov = results.novato.filter((r) => r.trackId === t.id);
    const med = results.medio.filter((r) => r.trackId === t.id);
    const bom = results.bom.filter((r) => r.trackId === t.id);
    const bomFinals = bom.filter((r) => r.reachedFinal);
    const pct = (arr, fn) =>
      arr.length ? ((arr.filter(fn).length / arr.length) * 100).toFixed(0) + "%" : "—";
    lines.push(
      `| ${t.id} | ${pct(nov, (r) => r.reachedFinal)} | ${pct(med, (r) => r.reachedFinal)} | ${pct(bom, (r) => r.reachedFinal)} | ${pct(bom, (r) => r.won)} | ${pct(bomFinals, (r) => r.won)} |`,
    );
  }
  return lines.join("\n");
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const start = Date.now();
  const report = runMonteCarloSuite({ runsPerTrackPerPersona: 20 });
  const elapsed = ((Date.now() - start) / 1000).toFixed(2);
  console.log(formatReport(report));
  console.log(`\nCompleted in ${elapsed}s.`);
  const allPass =
    Object.values(report.gates).every((g) => g.pass) &&
    Object.values(report.volta8).every((h) => h.pass);
  process.exit(allPass ? 0 : 1);
}
