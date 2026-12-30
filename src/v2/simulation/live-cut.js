/**
 * Pure simulation core for the CORTE AO VIVO elimination & 1v1 SP Battle mode.
 * Zero DOM / zero Three.js dependencies.
 */
import { clamp, wrapDelta } from "../../utils/math.js";
import { LIVE_CUT_RULES } from "../config/live-cut-rules.js";
import { F1_2026_RULES } from "../config/rules.js";

const TERMINAL_PHASES = new Set(["lost_audience", "lost_cut", "lost_sp", "won"]);

const OUTCOME_REASONS_PT = {
  lost_audience: "Sinal caiu",
  lost_cut: "Eliminado no corte",
  lost_sp: "Derrota no duelo",
  won: "Vitória ao vivo",
};

function finiteOr(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function getTrackLength(race) {
  const len = race?.track?.length;
  return Number.isFinite(len) && len > 0 ? len : 0;
}

function getCarProgress(car, trackLength) {
  return finiteOr(car?.lap, 0) * trackLength + finiteOr(car?.s, 0);
}

function getEliminatedSet(state) {
  return new Set(Array.isArray(state?.eliminatedIds) ? state.eliminatedIds : []);
}

function isCarEliminated(car, eliminatedSet) {
  return Boolean(car?.eliminated) || eliminatedSet.has(car?.id);
}

function getActiveCarsSorted(race, state) {
  const cars = Array.isArray(race?.cars) ? race.cars : [];
  const eliminatedSet = getEliminatedSet(state);
  const trackLength = getTrackLength(race);
  const active = cars.filter((car) => car && !isCarEliminated(car, eliminatedSet));
  active.sort((a, b) => {
    if (a.finished && b.finished) return finiteOr(a.finishOrder, 0) - finiteOr(b.finishOrder, 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    const progDiff = getCarProgress(b, trackLength) - getCarProgress(a, trackLength);
    if (Math.abs(progDiff) > 1e-6) return progDiff;
    return finiteOr(a.positionRank, 999) - finiteOr(b.positionRank, 999);
  });
  return active;
}

function readNearMissIds(player) {
  const raw = player?.nearMissIds;
  if (raw instanceof Set) return [...raw];
  if (Array.isArray(raw)) return [...new Set(raw)];
  return [];
}

function computeNearestRivalDistM(player, activeCars, trackLength) {
  if (!player) return Infinity;
  const playerS = finiteOr(player.s, 0);
  let nearest = Infinity;
  for (const car of activeCars) {
    if (car.isPlayer || car.id === player.id) continue;
    const carS = finiteOr(car.s, 0);
    const dist =
      trackLength > 0 ? Math.abs(wrapDelta(playerS, carS, trackLength)) : Math.abs(carS - playerS);
    if (dist < nearest) nearest = dist;
  }
  return nearest;
}

function readPlayerCurvature(race, player) {
  const idx = player?.trackIndex;
  const sampleCurvature =
    Number.isInteger(idx) && race?.track?.samples?.[idx]
      ? race.track.samples[idx].curvature
      : undefined;
  if (Number.isFinite(sampleCurvature)) return sampleCurvature;
  return finiteOr(player?.curvature, 0);
}

function updateTargetCar(state, sortedActive, outEvents) {
  if (sortedActive.length === 0) {
    state.prevOnTargetCarId = state.onTargetCarId;
    state.onTargetCarId = null;
    return;
  }
  const activeIds = new Set(sortedActive.map((c) => c.id));
  const nextTargetId = sortedActive[sortedActive.length - 1].id;
  if (state.onTargetCarId !== nextTargetId) {
    const prevId = state.onTargetCarId;
    state.prevOnTargetCarId = prevId;
    state.onTargetCarId = nextTargetId;
    if (prevId !== null && activeIds.has(prevId)) {
      outEvents.push({
        type: "live_cut_target_swapped",
        fromId: prevId,
        toId: nextTargetId,
      });
    }
  }
}

function applyRecharge(state, source, amount, outEvents) {
  const gain = finiteOr(amount, 0);
  if (gain <= 0) return;
  const prev = clamp(finiteOr(state.audience, 0), 0, 100);
  const next = clamp(prev + gain, 0, 100);
  state.audience = next;
  state.lastRechargeSource = source;
  outEvents.push({
    type: "live_cut_recharge",
    source,
    amount: gain,
    audience: next,
  });
}

function collectSpectacleRecharges(state, player, events, safeDt, rules) {
  const recharges = [];
  let sawExplicitNearMiss = false;
  let sawExplicitApexX = false;
  let sawExplicitDrift = false;

  for (const ev of events) {
    if (!ev || typeof ev !== "object") continue;
    if (ev.type === "duel_won") {
      recharges.push({ source: "duel_won", amount: finiteOr(rules.gainDuelWon, 0) });
    } else if (ev.type === "near_miss") {
      sawExplicitNearMiss = true;
      recharges.push({ source: "near_miss", amount: finiteOr(rules.gainNearMiss, 0) });
    } else if (ev.type === "apex_x") {
      sawExplicitApexX = true;
      recharges.push({ source: "apex_x", amount: finiteOr(rules.gainApexX, 0) });
    } else if (ev.type === "drift_mini_turbo") {
      sawExplicitDrift = true;
      const gain = ev.deep ? finiteOr(rules.gainDriftDeep, 0) : finiteOr(rules.gainDriftShort, 0);
      recharges.push({ source: "drift", amount: gain });
    }
  }

  if (player) {
    const currNearMissIds = readNearMissIds(player);
    const prevNearMissSet = new Set(
      Array.isArray(state._prevNearMissIds) ? state._prevNearMissIds : [],
    );
    let newNearMissCount = 0;
    for (const id of currNearMissIds) {
      if (!prevNearMissSet.has(id)) newNearMissCount += 1;
    }
    if (!sawExplicitNearMiss && newNearMissCount > 0) {
      for (let i = 0; i < newNearMissCount; i++) {
        recharges.push({ source: "near_miss", amount: finiteOr(rules.gainNearMiss, 0) });
      }
    }

    const currDriftCharge = finiteOr(player.driftCharge, 0);
    const prevDriftCharge = finiteOr(state._prevDriftCharge, 0);
    const isClean = !player.isBraking && player.surfaceType !== "runoff";
    const isNormalDecay = prevDriftCharge - safeDt * 0.65 <= 0.001;
    const driftFired =
      isClean &&
      prevDriftCharge >= F1_2026_RULES.driftMiniTurboMinSec &&
      currDriftCharge <= 0.001 &&
      !isNormalDecay;

    if (driftFired && !sawExplicitDrift) {
      const isDeep = prevDriftCharge >= F1_2026_RULES.driftMiniTurboDeepSec;
      recharges.push({
        source: "drift",
        amount: isDeep ? finiteOr(rules.gainDriftDeep, 0) : finiteOr(rules.gainDriftShort, 0),
      });
    }

    // vehicle.js also bumps apexXFlashTimer to 0.55 (short) / 0.85 (deep) on drift mini-turbo,
    // whereas a true Apex X snap sets it to 1.05. Suppress duplicate Apex X on drift-triggered bumps.
    const currApexX = finiteOr(player.apexXFlashTimer, 0);
    const prevApexX = finiteOr(state._prevApexXFlashTimer, 0);
    const apexJumped = currApexX > prevApexX + 0.05;
    if (apexJumped && !sawExplicitApexX && !(driftFired && currApexX <= 0.86)) {
      recharges.push({ source: "apex_x", amount: finiteOr(rules.gainApexX, 0) });
    }

    state._prevNearMissIds = currNearMissIds;
    state._prevApexXFlashTimer = currApexX;
    state._prevDriftCharge = currDriftCharge;
  }

  return recharges;
}

function transitionToFinal(state, remainingActive, rules, outEvents) {
  const rival = remainingActive.find((c) => !c.isPlayer) ?? null;
  state.phase = "final";
  state.finalRivalId = rival ? rival.id : null;
  state.disableRubberBanding = true;
  state.warningActive = false;
  state._lastWarningDigit = null;
  state.cutTimerSec = 0;
  state.playerSp = clamp(finiteOr(rules.spStart, 100), 0, 100);
  state.rivalSp = clamp(finiteOr(rules.spStart, 100), 0, 100);
  outEvents.push({ type: "live_cut_phase", phase: "final" });
}

function finalizeOutcome(state, outcome, reasonCode, outEvents) {
  state.phase = outcome;
  state.warningActive = false;
  state._lastWarningDigit = null;
  outEvents.push({ type: "live_cut_phase", phase: outcome });
  outEvents.push({ type: "live_cut_end", outcome, reasonCode });
}

export function createLiveCutState(rules = LIVE_CUT_RULES) {
  return {
    phase: "warmup",
    elapsedSec: 0,
    cutTimerSec: Math.max(0, finiteOr(rules.warmupSec, LIVE_CUT_RULES.warmupSec)),
    warningActive: false,
    cutsCompleted: 0,
    eliminatedIds: [],
    onTargetCarId: null,
    prevOnTargetCarId: null,
    audience: clamp(finiteOr(rules.audienceStart, 100), 0, 100),
    audienceDrySpell: false,
    lastRechargeSource: null,
    finalRivalId: null,
    playerSp: clamp(finiteOr(rules.spStart, 100), 0, 100),
    rivalSp: clamp(finiteOr(rules.spStart, 100), 0, 100),
    koHitstopTimer: 0,
    eliminationFreezeTimer: 0,
    disableRubberBanding: false,
    _lastWarningDigit: null,
    _prevNearMissIds: [],
    _prevApexXFlashTimer: 0,
    _prevDriftCharge: 0,
  };
}

export function stepLiveCut({ state, race, dt, events = [], rules = LIVE_CUT_RULES }) {
  const outEvents = [];
  if (!state || !race) return outEvents;

  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const safeEvents = Array.isArray(events) ? events : [];

  state.koHitstopTimer = Math.max(0, finiteOr(state.koHitstopTimer, 0) - safeDt);
  state.eliminationFreezeTimer = Math.max(0, finiteOr(state.eliminationFreezeTimer, 0) - safeDt);
  state.audience = clamp(finiteOr(state.audience, 0), 0, 100);
  state.playerSp = clamp(finiteOr(state.playerSp, 0), 0, 100);
  state.rivalSp = clamp(finiteOr(state.rivalSp, 0), 0, 100);

  if (TERMINAL_PHASES.has(state.phase)) {
    return outEvents;
  }

  state.elapsedSec = Math.max(0, finiteOr(state.elapsedSec, 0) + safeDt);

  const player = race.player ?? race.cars?.find((c) => c?.isPlayer) ?? null;
  const trackLength = getTrackLength(race);
  const sortedActive = getActiveCarsSorted(race, state);

  updateTargetCar(state, sortedActive, outEvents);

  const nearestDistM = computeNearestRivalDistM(player, sortedActive, trackLength);
  const absCurvature = Math.abs(readPlayerCurvature(race, player));
  state.audienceDrySpell =
    nearestDistM > finiteOr(rules.drySpellRivalDistM, LIVE_CUT_RULES.drySpellRivalDistM) &&
    absCurvature < finiteOr(rules.drySpellCurvatureMax, LIVE_CUT_RULES.drySpellCurvatureMax);

  const overdriveActive = finiteOr(player?.overdriveTimer, 0) > 0;
  const recharges = collectSpectacleRecharges(state, player, safeEvents, safeDt, rules);

  // Audience drain (warmup never drains; Overdrive pauses drain and recharges)
  let drain = 0;
  if (state.phase === "cut" || state.phase === "final") {
    if (!overdriveActive) {
      const baseDrain =
        state.phase === "final"
          ? finiteOr(rules.audienceFinalDrainPerSec, LIVE_CUT_RULES.audienceFinalDrainPerSec)
          : finiteOr(rules.audienceDrainPerSec, LIVE_CUT_RULES.audienceDrainPerSec);
      const dryFactor = state.audienceDrySpell
        ? finiteOr(rules.audienceDrySpellFactor, LIVE_CUT_RULES.audienceDrySpellFactor)
        : 1;
      drain = baseDrain * dryFactor * safeDt;
    }
  }

  const rawAudience = state.audience - drain;
  const totalRecharge =
    recharges.reduce((sum, r) => sum + Math.max(0, finiteOr(r.amount, 0)), 0) +
    (overdriveActive ? Math.max(0, finiteOr(rules.gainOverdrivePerSec, 0)) * safeDt : 0);

  // Check if audience would fall to 0 even with this step's recharges.
  // Apply drain first (keeping exact floor inside [0, 100]) then emit each recharge.
  state.audience = clamp(rawAudience, 0, 100);
  for (const r of recharges) {
    applyRecharge(state, r.source, r.amount, outEvents);
  }
  if (overdriveActive && safeDt > 0) {
    const overdriveGain = Math.max(0, finiteOr(rules.gainOverdrivePerSec, 0)) * safeDt;
    if (overdriveGain > 0) {
      applyRecharge(state, "overdrive", overdriveGain, outEvents);
    }
  }

  const audienceDepleted =
    (state.phase === "cut" || state.phase === "final") && rawAudience + totalRecharge <= 0;

  if (state.phase === "warmup") {
    state.warningActive = false;
    state._lastWarningDigit = null;
    state.disableRubberBanding = false;
    state.cutTimerSec = finiteOr(state.cutTimerSec, rules.warmupSec) - safeDt;
    if (state.cutTimerSec <= 0) {
      if (
        sortedActive.length === 2 &&
        player &&
        !isCarEliminated(player, getEliminatedSet(state))
      ) {
        transitionToFinal(state, sortedActive, rules, outEvents);
      } else {
        state.phase = "cut";
        state.cutTimerSec = Math.max(0, finiteOr(rules.cutIntervalSec, 16.0));
        outEvents.push({ type: "live_cut_phase", phase: "cut" });
      }
    }
    return outEvents;
  }

  if (state.phase === "cut") {
    state.disableRubberBanding = false;
    if (audienceDepleted) {
      state.audience = 0;
      finalizeOutcome(state, "lost_audience", "audience_zero", outEvents);
      return outEvents;
    }

    const eliminatedSet = getEliminatedSet(state);
    if (sortedActive.length === 2 && player && !isCarEliminated(player, eliminatedSet)) {
      transitionToFinal(state, sortedActive, rules, outEvents);
      return outEvents;
    }

    state.cutTimerSec = finiteOr(state.cutTimerSec, rules.cutIntervalSec) - safeDt;
    const warningWindow = Math.max(0, finiteOr(rules.warningWindowSec, 5.0));

    if (state.cutTimerSec > 0 && state.cutTimerSec <= warningWindow) {
      state.warningActive = true;
      const maxDigit = Math.max(1, Math.ceil(warningWindow));
      const digit = clamp(Math.ceil(state.cutTimerSec), 1, maxDigit);
      if (
        digit !== state._lastWarningDigit &&
        (state._lastWarningDigit === null || digit < state._lastWarningDigit)
      ) {
        state._lastWarningDigit = digit;
        outEvents.push({ type: "live_cut_warning_tick", secondsLeft: digit });
      }
    } else if (state.cutTimerSec > warningWindow) {
      state.warningActive = false;
      state._lastWarningDigit = null;
    }

    if (state.cutTimerSec <= 0) {
      state.warningActive = false;
      state._lastWarningDigit = null;
      const minActive = Math.max(2, finiteOr(rules.minActiveCarsForCut, 2));
      if (sortedActive.length >= minActive) {
        const victim = sortedActive[sortedActive.length - 1];
        victim.eliminated = true;
        if (!Array.isArray(state.eliminatedIds)) state.eliminatedIds = [];
        if (!state.eliminatedIds.includes(victim.id)) {
          state.eliminatedIds.push(victim.id);
        }
        state.cutsCompleted = finiteOr(state.cutsCompleted, 0) + 1;
        state.eliminationFreezeTimer = Math.max(0, finiteOr(rules.eliminationFreezeSec, 0.5));

        const remainingActive = getActiveCarsSorted(race, state);
        outEvents.push({
          type: "live_cut_eliminated",
          carId: victim.id,
          isPlayer: Boolean(victim.isPlayer),
          remainingCount: remainingActive.length,
        });

        if (victim.isPlayer) {
          finalizeOutcome(state, "lost_cut", "cut_last", outEvents);
          return outEvents;
        }

        updateTargetCar(state, remainingActive, outEvents);

        if (remainingActive.length === 2) {
          transitionToFinal(state, remainingActive, rules, outEvents);
        } else if (remainingActive.length <= 1) {
          finalizeOutcome(state, "won", "last_standing", outEvents);
        } else {
          state.cutTimerSec = Math.max(0, finiteOr(rules.cutIntervalSec, 16.0));
        }
      } else {
        finalizeOutcome(state, "won", "last_standing", outEvents);
      }
    }
    return outEvents;
  }

  if (state.phase === "final") {
    state.disableRubberBanding = true;
    state.warningActive = false;
    state._lastWarningDigit = null;

    const finalRival =
      sortedActive.find((c) => !c.isPlayer && c.id === state.finalRivalId) ??
      sortedActive.find((c) => !c.isPlayer) ??
      null;
    if (finalRival && !state.finalRivalId) {
      state.finalRivalId = finalRival.id;
    }

    if (!finalRival) {
      state.koHitstopTimer = Math.max(0, finiteOr(rules.spKoHitstopSec, 0.08));
      finalizeOutcome(state, "won", "rival_ko", outEvents);
      return outEvents;
    }

    // Distance-based SP Battle drain beyond spGapThresholdM
    if (player) {
      const gapM = getCarProgress(player, trackLength) - getCarProgress(finalRival, trackLength);
      const threshold = Math.max(0, finiteOr(rules.spGapThresholdM, 8));
      if (Math.abs(gapM) > threshold && safeDt > 0) {
        const excessM = Math.abs(gapM) - threshold;
        const rate = Math.min(
          Math.max(0, finiteOr(rules.spDrainMaxPerSec, 18)),
          excessM * Math.max(0, finiteOr(rules.spDrainPerMeter, 0.28)),
        );
        const spLoss = rate * safeDt;
        if (spLoss > 0) {
          if (gapM > 0) {
            state.rivalSp = clamp(state.rivalSp - spLoss, 0, 100);
            outEvents.push({
              type: "live_cut_sp_hit",
              isPlayer: false,
              amount: spLoss,
              playerSp: state.playerSp,
              rivalSp: state.rivalSp,
            });
          } else {
            state.playerSp = clamp(state.playerSp - spLoss, 0, 100);
            outEvents.push({
              type: "live_cut_sp_hit",
              isPlayer: true,
              amount: spLoss,
              playerSp: state.playerSp,
              rivalSp: state.rivalSp,
            });
          }
        }
      }
    }

    // Wall hit SP penalty
    const wallPenalty = Math.max(0, finiteOr(rules.spWallHitPenalty, 10));
    if (wallPenalty > 0) {
      for (const ev of safeEvents) {
        if (!ev || ev.type !== "wall_hit") continue;
        const isPlayerHit =
          ev.isPlayer === true || (ev.isPlayer === undefined && ev.carId === player?.id);
        const isRivalHit = ev.isPlayer === false && (!ev.carId || ev.carId === finalRival.id);
        if (isPlayerHit) {
          state.playerSp = clamp(state.playerSp - wallPenalty, 0, 100);
          outEvents.push({
            type: "live_cut_sp_hit",
            isPlayer: true,
            amount: wallPenalty,
            playerSp: state.playerSp,
            rivalSp: state.rivalSp,
          });
        } else if (isRivalHit) {
          state.rivalSp = clamp(state.rivalSp - wallPenalty, 0, 100);
          outEvents.push({
            type: "live_cut_sp_hit",
            isPlayer: false,
            amount: wallPenalty,
            playerSp: state.playerSp,
            rivalSp: state.rivalSp,
          });
        }
      }
    }

    if (state.rivalSp <= 0) {
      state.rivalSp = 0;
      finalRival.eliminated = true;
      if (!Array.isArray(state.eliminatedIds)) state.eliminatedIds = [];
      if (!state.eliminatedIds.includes(finalRival.id)) {
        state.eliminatedIds.push(finalRival.id);
      }
      state.koHitstopTimer = Math.max(0, finiteOr(rules.spKoHitstopSec, 0.08));
      finalizeOutcome(state, "won", "rival_ko", outEvents);
      return outEvents;
    }

    if (state.playerSp <= 0) {
      state.playerSp = 0;
      state.koHitstopTimer = Math.max(0, finiteOr(rules.spKoHitstopSec, 0.08));
      finalizeOutcome(state, "lost_sp", "sp_depleted", outEvents);
      return outEvents;
    }

    if (audienceDepleted) {
      state.audience = 0;
      finalizeOutcome(state, "lost_audience", "audience_zero", outEvents);
      return outEvents;
    }
  }

  return outEvents;
}

export function getLiveCutHudModel(state, race) {
  const cars = Array.isArray(race?.cars) ? race.cars : [];
  const eliminatedSet = getEliminatedSet(state);
  const activeCount = cars.filter((car) => car && !isCarEliminated(car, eliminatedSet)).length;
  const player = race?.player ?? cars.find((c) => c?.isPlayer) ?? null;
  const cutTimerSec = Math.max(0, finiteOr(state?.cutTimerSec, 0));
  const warningActive = Boolean(state?.warningActive);
  const countdownDigit =
    warningActive && cutTimerSec > 0 ? clamp(Math.ceil(cutTimerSec), 1, 5) : null;
  const finalRival = state?.finalRivalId
    ? (cars.find((c) => c?.id === state.finalRivalId) ?? null)
    : null;
  const phase = state?.phase ?? "warmup";

  return {
    phase,
    audience: clamp(finiteOr(state?.audience, 0), 0, 100),
    warningActive,
    cutTimerSec,
    countdownDigit,
    activeCount,
    totalCount: cars.length,
    isPlayerOnTarget: Boolean(player && state?.onTargetCarId === player.id),
    audienceDrySpell: Boolean(state?.audienceDrySpell),
    playerSp: clamp(finiteOr(state?.playerSp, 0), 0, 100),
    rivalSp: clamp(finiteOr(state?.rivalSp, 0), 0, 100),
    rivalName: finalRival?.name ?? null,
    outcomeReason: OUTCOME_REASONS_PT[phase] ?? null,
  };
}
