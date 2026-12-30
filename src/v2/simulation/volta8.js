import { VOLTA8_ANOMALIES, VOLTA8_CONFIG } from "../config/volta8-anomalies.js";

const runtime = new WeakMap();
const neutralDirectives = {
  rainTint: null,
  rainDirection: 1,
  rainForceActive: false,
  skyMode: null,
  checkerOverlay: false,
  speedoOverride: null,
  lapLabelOverride: null,
  muteEngineWithHeartbeat: false,
  carBehavior: null,
};
const anomalyDirectives = {
  wrong_way_rival: { carBehavior: "wrong_way" },
  frozen_grid: { carBehavior: "frozen_grid" },
  mirror_clone: { carBehavior: "mirror_clone" },
  red_rain: { rainTint: "#d91f2e", rainForceActive: true },
  blackout_night: { skyMode: "blackout" },
  eclipse_sky: { skyMode: "eclipse" },
  lying_speedo: { speedoOverride: 999 },
  loop_counter_8: { lapLabelOverride: "VOLTA 8/8" },
  silence_heartbeat: { muteEngineWithHeartbeat: true },
  upward_rain: { rainDirection: -1, rainForceActive: true },
  giant_rival: { carBehavior: "giant_rival" },
  checker_grid: { checkerOverlay: true },
};

export function createVolta8State(seed = 1337, config = VOLTA8_CONFIG) {
  const state = {
    lapIndex: 0,
    activeAnomalyId: null,
    seenAnomalyIds: [],
    status: "playing",
    resetTimerSec: 0,
    lastResult: null,
    streak: 0,
    bestStreak: 0,
    totalMistakes: 0,
    gateHighlight: null,
  };
  let cursor = seed >>> 0;
  runtime.set(state, {
    config: { ...VOLTA8_CONFIG, ...config },
    random() {
      cursor = (Math.imul(cursor, 1664525) + 1013904223) >>> 0;
      return cursor / 2 ** 32;
    },
  });
  return state;
}

function drawAnomaly(state, random, config) {
  if (random() >= config.anomalyChance) return null;
  if (state.seenAnomalyIds.length === VOLTA8_ANOMALIES.length) state.seenAnomalyIds.length = 0;
  const remaining = VOLTA8_ANOMALIES.filter(({ id }) => !state.seenAnomalyIds.includes(id));
  const { id } = remaining[Math.floor(random() * remaining.length)];
  state.seenAnomalyIds.push(id);
  return id;
}

export function evaluateVolta8Gate(state, playerLateralD, rng = null) {
  if (state.status !== "playing" || !Number.isFinite(playerLateralD)) return null;
  const { config, random } = runtime.get(state);
  const actualAnomalyId = state.activeAnomalyId;
  const choseAnomaly = playerLateralD >= 0;
  const correct = choseAnomaly === (actualAnomalyId !== null);
  state.gateHighlight = choseAnomaly ? "right" : "left";
  const explanation = VOLTA8_ANOMALIES.find(({ id }) => id === actualAnomalyId)?.labelPt;
  state.lastResult = {
    correct,
    choseAnomaly,
    actualAnomalyId,
    messagePt: correct ? "Decisão correta" : (explanation ?? "Era normal"),
  };

  if (correct) {
    state.lapIndex++;
    state.streak++;
    state.bestStreak = Math.max(state.streak, state.bestStreak);
    if (state.lapIndex === config.targetLap) {
      state.status = "won";
      state.activeAnomalyId = null;
    } else {
      state.activeAnomalyId = drawAnomaly(state, rng ?? random, config);
    }
  } else {
    state.lapIndex = 0;
    state.streak = 0;
    state.totalMistakes++;
    state.status = "resetting";
    state.resetTimerSec = config.resetFreezeSec;
    state.activeAnomalyId = null;
  }

  return state.lastResult;
}

export function stepVolta8(state, dt, playerLapCompleted, playerLateralD, rng = null) {
  if (state.status === "resetting") {
    if (!Number.isFinite(dt) || dt <= 0) return [];
    state.resetTimerSec = Math.max(0, state.resetTimerSec - dt);
    if (state.resetTimerSec > 1e-9) return [];
    state.resetTimerSec = 0;
    state.status = "playing";
    state.gateHighlight = null;
    return [{ type: "volta8_next_lap", lapIndex: state.lapIndex, anomalyId: null }];
  }
  if (!playerLapCompleted) return [];
  const result = evaluateVolta8Gate(state, playerLateralD, rng);
  if (!result) return [];
  if (!result.correct) {
    return [
      {
        type: "volta8_reset",
        messagePt: result.messagePt,
        actualAnomalyId: result.actualAnomalyId,
      },
    ];
  }

  const transition =
    state.status === "won"
      ? { type: "volta8_won", totalMistakes: state.totalMistakes }
      : { type: "volta8_next_lap", lapIndex: state.lapIndex, anomalyId: state.activeAnomalyId };
  return [{ type: "volta8_correct", lapIndex: state.lapIndex }, transition];
}

export function getVolta8VisualDirectives(state) {
  const anomalyId = state.activeAnomalyId;
  return { anomalyId, ...neutralDirectives, ...anomalyDirectives[anomalyId] };
}
