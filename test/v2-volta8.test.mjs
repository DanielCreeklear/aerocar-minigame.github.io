import test from "node:test";
import assert from "node:assert/strict";
import { VOLTA8_ANOMALIES } from "../src/v2/config/volta8-anomalies.js";
import {
  createVolta8State,
  evaluateVolta8Gate,
  getVolta8VisualDirectives,
  stepVolta8,
} from "../src/v2/simulation/volta8.js";

test("the frozen catalog has exactly twelve visible cues and short feedback", () => {
  const ids = [
    "wrong_way_rival",
    "frozen_grid",
    "mirror_clone",
    "red_rain",
    "blackout_night",
    "eclipse_sky",
    "lying_speedo",
    "loop_counter_8",
    "silence_heartbeat",
    "upward_rain",
    "giant_rival",
    "checker_grid",
  ];
  assert.deepEqual(
    VOLTA8_ANOMALIES.map(({ id }) => id),
    ids,
  );
  for (const anomaly of VOLTA8_ANOMALIES) {
    assert.ok(anomaly.labelPt.trim().split(/\s+/).length <= 5);
    assert.ok(anomaly.hint.trim());
    assert.ok(anomaly.minVisibleSec >= 2.5);
  }
  assert.equal(
    VOLTA8_ANOMALIES.find(({ id }) => id === "silence_heartbeat").requiresVisualCueForMute,
    true,
  );
});

test("gate uses the sign, including zero on the right, and freezes a wrong answer", () => {
  for (const [anomaly, lateral, correct] of [
    [null, -0.01, true],
    [null, 0, false],
    ["red_rain", -0.01, false],
    ["red_rain", 0, true],
  ]) {
    const state = createVolta8State();
    state.lapIndex = state.streak = state.bestStreak = 3;
    state.activeAnomalyId = anomaly;
    const events = stepVolta8(state, 1 / 60, true, lateral, () => 0.9);
    assert.equal(state.lastResult.correct, correct);
    assert.equal(state.gateHighlight, lateral < 0 ? "left" : "right");
    if (correct) {
      assert.equal(state.lapIndex, 4);
      assert.equal(state.bestStreak, 4);
      assert.deepEqual(events, [
        { type: "volta8_correct", lapIndex: 4 },
        { type: "volta8_next_lap", lapIndex: 4, anomalyId: null },
      ]);
    } else {
      const messagePt = anomaly ? "Chuva vermelha" : "Era normal";
      assert.deepEqual(events, [{ type: "volta8_reset", messagePt, actualAnomalyId: anomaly }]);
      assert.equal(state.status, "resetting");
      assert.equal(state.lapIndex, 0);
      assert.equal(state.streak, 0);
      assert.equal(state.bestStreak, 3);
      assert.equal(state.totalMistakes, 1);
      assert.equal(state.resetTimerSec, 0.45);
      assert.deepEqual(stepVolta8(state, 0.2, true, 0), []);
      assert.deepEqual(stepVolta8(state, 0.25, true, 0), [
        { type: "volta8_next_lap", lapIndex: 0, anomalyId: null },
      ]);
      assert.equal(state.status, "playing");
      assert.equal(state.gateHighlight, null);
    }
  }
});

test("normal laps fully clear every override and heartbeat retains its mute cue", () => {
  const state = createVolta8State();
  const normal = {
    anomalyId: null,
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
  assert.deepEqual(getVolta8VisualDirectives(state), normal);
  for (const { id } of VOLTA8_ANOMALIES) {
    state.activeAnomalyId = id;
    const { anomalyId, ...overrides } = getVolta8VisualDirectives(state);
    assert.equal(anomalyId, id);
    assert.notDeepEqual(overrides, Object.fromEntries(Object.entries(normal).slice(1)));
    if (id === "silence_heartbeat") assert.equal(overrides.muteEngineWithHeartbeat, true);
    evaluateVolta8Gate(state, 1, () => 0.9);
    assert.deepEqual(getVolta8VisualDirectives(state), normal);
    evaluateVolta8Gate(state, -1, () => 0.9);
    assert.deepEqual(getVolta8VisualDirectives(state), normal);
    state.lapIndex = 0;
  }
});

test("anomaly pool survives resets and renews only after all twelve draws", () => {
  const state = createVolta8State();
  const draws = [];
  for (let i = 0; i < 13; i++) {
    evaluateVolta8Gate(state, -1, () => 0);
    draws.push(state.activeAnomalyId);
    evaluateVolta8Gate(state, -1, () => 0);
    stepVolta8(state, 0.45, false, 0);
  }
  assert.equal(new Set(draws.slice(0, 12)).size, 12);
  assert.equal(draws[12], draws[0]);
  assert.deepEqual(state.seenAnomalyIds, [draws[0]]);
});

test("seeded decisions are repeatable and the default anomaly rate stays near 65%", () => {
  const first = createVolta8State(51);
  const second = createVolta8State(51);
  let anomalyCount = 0;
  for (let i = 0; i < 1200; i++) {
    for (const state of [first, second]) {
      state.lapIndex = 0;
      evaluateVolta8Gate(state, state.activeAnomalyId === null ? -1 : 1);
    }
    assert.equal(first.activeAnomalyId, second.activeAnomalyId);
    if (first.activeAnomalyId) anomalyCount++;
  }
  assert.ok(anomalyCount / 1200 >= 0.61 && anomalyCount / 1200 <= 0.69);
});

test("the eighth correct decision wins once", () => {
  const state = createVolta8State();
  for (let i = 0; i < 7; i++) stepVolta8(state, 1 / 60, true, -1, () => 0.9);
  assert.deepEqual(stepVolta8(state, 1 / 60, true, -1), [
    { type: "volta8_correct", lapIndex: 8 },
    { type: "volta8_won", totalMistakes: 0 },
  ]);
  assert.equal(state.status, "won");
  assert.equal(state.bestStreak, 8);
  assert.deepEqual(stepVolta8(state, 1 / 60, true, -1), []);
});
