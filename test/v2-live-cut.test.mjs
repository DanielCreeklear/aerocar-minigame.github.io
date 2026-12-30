import test from "node:test";
import assert from "node:assert/strict";
import { LIVE_CUT_RULES } from "../src/v2/config/live-cut-rules.js";
import {
  createLiveCutState,
  getLiveCutHudModel,
  stepLiveCut,
} from "../src/v2/simulation/live-cut.js";
import { createRace, stepRace } from "../src/v2/simulation/race.js";
import { createTrack } from "../src/v2/tracks/index.js";

function makeCar(id, s, { lap = 0, isPlayer = false, name = id, eliminated = false } = {}) {
  return {
    id,
    name,
    isPlayer,
    lap,
    s,
    trackIndex: 0,
    isBraking: false,
    surfaceType: "asphalt",
    overdriveTimer: 0,
    driftCharge: 0,
    apexXFlashTimer: 0,
    nearMissIds: new Set(),
    eliminated,
    finished: false,
    finishOrder: 0,
  };
}

function makeRace({ cars, length = 1000, curvature = 0 }) {
  const player = cars.find((c) => c.isPlayer) ?? cars[0];
  return {
    track: {
      length,
      samples: [{ curvature }],
    },
    cars,
    player,
  };
}

function assertInBounds(state) {
  for (const key of ["audience", "playerSp", "rivalSp"]) {
    assert.ok(Number.isFinite(state[key]), `${key} must be finite, got ${state[key]}`);
    assert.ok(state[key] >= 0 && state[key] <= 100, `${key} out of [0,100]: ${state[key]}`);
  }
  for (const key of ["elapsedSec", "cutTimerSec", "koHitstopTimer", "eliminationFreezeTimer"]) {
    assert.ok(Number.isFinite(state[key]), `${key} must be finite, got ${state[key]}`);
  }
}

test("LIVE_CUT_RULES matches frozen contract values", () => {
  assert.deepEqual(LIVE_CUT_RULES, {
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
  });
});

test("warmup phase does not drain audience and transitions to cut at 12s", () => {
  const race = makeRace({
    cars: [makeCar("r1", 200), makeCar("r2", 150), makeCar("player", 100, { isPlayer: true })],
  });
  const state = createLiveCutState();
  assert.equal(state.phase, "warmup");
  assert.equal(state.cutTimerSec, 12.0);
  assert.equal(state.audience, 100);
  assert.equal(state.disableRubberBanding, false);

  for (let i = 0; i < 60 * 11; i++) {
    const ev = stepLiveCut({ state, race, dt: 1 / 60 });
    assert.equal(state.audience, 100);
    assert.equal(state.warningActive, false);
    assert.ok(!ev.some((e) => e.type === "live_cut_warning_tick"));
  }
  assert.equal(state.phase, "warmup");
  assert.equal(state.onTargetCarId, "player");

  const phaseEvents = [];
  for (let i = 0; i < 65; i++) {
    phaseEvents.push(...stepLiveCut({ state, race, dt: 1 / 60 }));
  }
  assert.equal(state.phase, "cut");
  assert.ok(phaseEvents.some((e) => e.type === "live_cut_phase" && e.phase === "cut"));
  assert.ok(state.cutTimerSec > 15 && state.cutTimerSec <= 16);
  assertInBounds(state);
});

test("16s cut emits 5..1 warning ticks once, eliminates last rival, and swaps hot potato", () => {
  const r1 = makeCar("r1", 300);
  const r2 = makeCar("r2", 250);
  const r3 = makeCar("r3", 200);
  const player = makeCar("player", 190, { isPlayer: true });
  const race = makeRace({ cars: [r1, r2, r3, player] });
  const state = createLiveCutState();

  // Finish warmup
  stepLiveCut({ state, race, dt: 12.0 });
  assert.equal(state.phase, "cut");
  assert.equal(state.onTargetCarId, "player");

  // Overtake r3 -> hot potato transfers from player to r3
  player.s = 210;
  const swapEvents = stepLiveCut({ state, race, dt: 0.1 });
  assert.equal(state.onTargetCarId, "r3");
  assert.equal(state.prevOnTargetCarId, "player");
  assert.deepEqual(
    swapEvents.filter((e) => e.type === "live_cut_target_swapped"),
    [{ type: "live_cut_target_swapped", fromId: "player", toId: "r3" }],
  );

  // Advance to the end of the cut, keeping audience topped up
  const ticks = [];
  let elimEvent = null;
  for (let i = 0; i < 160; i++) {
    const events = stepLiveCut({
      state,
      race,
      dt: 0.1,
      events: i % 20 === 0 ? [{ type: "near_miss" }] : [],
    });
    for (const ev of events) {
      if (ev.type === "live_cut_warning_tick") ticks.push(ev.secondsLeft);
      if (ev.type === "live_cut_eliminated") elimEvent = ev;
    }
    if (elimEvent) break;
  }

  assert.deepEqual(ticks, [5, 4, 3, 2, 1]);
  assert.ok(elimEvent);
  assert.equal(elimEvent.carId, "r3");
  assert.equal(elimEvent.isPlayer, false);
  assert.equal(elimEvent.remainingCount, 3);
  assert.equal(r3.eliminated, true);
  assert.deepEqual(state.eliminatedIds, ["r3"]);
  assert.equal(state.cutsCompleted, 1);
  assert.equal(state.eliminationFreezeTimer, LIVE_CUT_RULES.eliminationFreezeSec);

  const hud = getLiveCutHudModel(state, race);
  assert.equal(hud.activeCount, 3);
  assert.equal(hud.totalCount, 4);
  assert.equal(hud.countdownDigit, null);
  assert.equal(hud.outcomeReason, null);
  assertInBounds(state);
});

test("player in last place when cut hits zero triggers lost_cut", () => {
  const r1 = makeCar("r1", 300);
  const r2 = makeCar("r2", 250);
  const player = makeCar("player", 100, { isPlayer: true });
  const race = makeRace({ cars: [r1, r2, player] });
  const state = createLiveCutState();

  stepLiveCut({ state, race, dt: 12.0 });
  const events = stepLiveCut({ state, race, dt: 16.0 });

  assert.equal(state.phase, "lost_cut");
  assert.equal(player.eliminated, true);
  assert.ok(
    events.some(
      (e) => e.type === "live_cut_eliminated" && e.carId === "player" && e.isPlayer === true,
    ),
  );
  assert.ok(events.some((e) => e.type === "live_cut_end" && e.outcome === "lost_cut"));

  const hud = getLiveCutHudModel(state, race);
  assert.equal(hud.outcomeReason, "Eliminado no corte");
  assert.ok(hud.outcomeReason.split(/\s+/).length <= 4);
});

test("audience hits 0 -> lost_audience and dry spell cuts drain to factor", () => {
  const drain = LIVE_CUT_RULES.audienceDrainPerSec;
  const dryFactor = LIVE_CUT_RULES.audienceDrySpellFactor;
  // Case 1: Normal drain (rival within drySpellRivalDistM on straight)
  const r1 = makeCar("r1", 150);
  const r2 = makeCar("r2", 200);
  const p1 = makeCar("player", 100, { isPlayer: true });
  const closeRace = makeRace({ cars: [r1, r2, p1], curvature: 0 });
  const s1 = createLiveCutState();
  stepLiveCut({ state: s1, race: closeRace, dt: 12.0 });
  stepLiveCut({ state: s1, race: closeRace, dt: 5.0 });
  assert.equal(s1.audienceDrySpell, false);
  assert.ok(Math.abs(s1.audience - (100 - drain * 5.0)) < 1e-6);

  // Case 2: Dry spell (>drySpellRivalDistM from nearest rival and |curvature| < 0.008)
  const farRace = makeRace({
    cars: [makeCar("r1", 300), makeCar("r2", 350), makeCar("player", 100, { isPlayer: true })],
    curvature: 0.002,
  });
  const s2 = createLiveCutState();
  stepLiveCut({ state: s2, race: farRace, dt: 12.0 });
  stepLiveCut({ state: s2, race: farRace, dt: 5.0 });
  assert.equal(s2.audienceDrySpell, true);
  assert.ok(Math.abs(s2.audience - (100 - drain * dryFactor * 5.0)) < 1e-6);

  // Case 3: Far from rival BUT inside a corner (|curvature| >= 0.008) -> NOT dry spell
  const cornerRace = makeRace({
    cars: [makeCar("r1", 300), makeCar("r2", 350), makeCar("player", 100, { isPlayer: true })],
    curvature: -0.012,
  });
  const s3 = createLiveCutState();
  stepLiveCut({ state: s3, race: cornerRace, dt: 12.0 });
  stepLiveCut({ state: s3, race: cornerRace, dt: 5.0 });
  assert.equal(s3.audienceDrySpell, false);
  assert.ok(Math.abs(s3.audience - (100 - drain * 5.0)) < 1e-6);

  // Case 4: Wraparound distance check (player at 990, rival at 20 on 1000m track -> 30m away)
  const wrapRace = makeRace({
    cars: [makeCar("r1", 20), makeCar("r2", 40), makeCar("player", 990, { isPlayer: true })],
    length: 1000,
    curvature: 0,
  });
  const s4 = createLiveCutState();
  stepLiveCut({ state: s4, race: wrapRace, dt: 12.0 });
  stepLiveCut({ state: s4, race: wrapRace, dt: 1.0 });
  assert.equal(s4.audienceDrySpell, false);

  // Case 5: Reaching 0% audience ends run with lost_audience
  const endEvents = stepLiveCut({ state: s1, race: closeRace, dt: 40.0 });
  assert.equal(s1.phase, "lost_audience");
  assert.equal(s1.audience, 0);
  assert.ok(endEvents.some((e) => e.type === "live_cut_end" && e.outcome === "lost_audience"));
  assert.equal(getLiveCutHudModel(s1, closeRace).outcomeReason, "Sinal caiu");

  // Terminal phase ignores further stepping
  const afterEvents = stepLiveCut({ state: s1, race: closeRace, dt: 5.0 });
  assert.equal(afterEvents.length, 0);
  assert.equal(s1.audience, 0);
});

test("Overdrive pauses drain and recharges +6%/s", () => {
  const player = makeCar("player", 100, { isPlayer: true });
  const race = makeRace({ cars: [makeCar("r1", 120), makeCar("r2", 140), player] });
  const state = createLiveCutState();

  stepLiveCut({ state, race, dt: 12.0 });
  state.audience = 50;
  player.overdriveTimer = 2.0;

  const events = stepLiveCut({ state, race, dt: 1.0 });
  assert.ok(Math.abs(state.audience - 56) < 1e-6);
  assert.equal(state.lastRechargeSource, "overdrive");
  assert.ok(events.some((e) => e.type === "live_cut_recharge" && e.source === "overdrive"));
  assertInBounds(state);
});

test("spectacle recharges work via explicit events and defensive race.player flag deltas", () => {
  const player = makeCar("player", 100, { isPlayer: true });
  const race = makeRace({ cars: [makeCar("r1", 120), makeCar("r2", 140), player] });
  const state = createLiveCutState();
  stepLiveCut({ state, race, dt: 12.0 });

  // Explicit events
  state.audience = 20;
  let ev = stepLiveCut({ state, race, dt: 0, events: [{ type: "near_miss" }] });
  assert.equal(state.audience, 42);
  assert.equal(ev[0].source, "near_miss");

  ev = stepLiveCut({ state, race, dt: 0, events: [{ type: "drift_mini_turbo", deep: false }] });
  assert.equal(state.audience, 56);

  ev = stepLiveCut({ state, race, dt: 0, events: [{ type: "drift_mini_turbo", deep: true }] });
  assert.equal(state.audience, 78);

  ev = stepLiveCut({ state, race, dt: 0, events: [{ type: "apex_x" }] });
  assert.equal(state.audience, 90);

  ev = stepLiveCut({ state, race, dt: 0, events: [{ type: "duel_won" }] });
  assert.equal(state.audience, 100); // clamped

  // Defensive flag deltas: nearMissIds size increase
  state.audience = 30;
  player.nearMissIds.add("r1");
  ev = stepLiveCut({ state, race, dt: 0 });
  assert.equal(state.audience, 52);
  // Same set again -> no double award
  ev = stepLiveCut({ state, race, dt: 0 });
  assert.equal(state.audience, 52);
  // Delete and re-add -> detects fresh pass
  player.nearMissIds.delete("r1");
  stepLiveCut({ state, race, dt: 0 });
  player.nearMissIds.add("r1");
  stepLiveCut({ state, race, dt: 0 });
  assert.equal(state.audience, 74);

  // Explicit near_miss + Set growth on same tick -> no double award
  player.nearMissIds.add("r2");
  stepLiveCut({ state, race, dt: 0, events: [{ type: "near_miss" }] });
  assert.equal(state.audience, 96);

  // Defensive flag deltas: clean drift mini-turbo drop suppresses duplicate 0.55 apexX bump
  state.audience = 40;
  player.driftCharge = 0.6;
  stepLiveCut({ state, race, dt: 1 / 60 });
  player.driftCharge = 0;
  player.apexXFlashTimer = 0.55;
  ev = stepLiveCut({ state, race, dt: 1 / 60 });
  // 40 - 0.2 (two 1/60s frames of drain) + 14 (drift short) = 53.8 (NO extra +12 apex_x!)
  assert.ok(
    Math.abs(
      state.audience -
        (40 - (LIVE_CUT_RULES.audienceDrainPerSec * 2) / 60 + LIVE_CUT_RULES.gainDriftShort),
    ) < 1e-6,
  );

  // Deep drift mini-turbo drop (>= 0.85s) -> +22
  const tickDrain = (LIVE_CUT_RULES.audienceDrainPerSec * 2) / 60;
  state.audience = 40;
  player.driftCharge = 0.9;
  player.apexXFlashTimer = 0;
  stepLiveCut({ state, race, dt: 1 / 60 });
  player.driftCharge = 0;
  player.apexXFlashTimer = 0.85;
  stepLiveCut({ state, race, dt: 1 / 60 });
  assert.ok(Math.abs(state.audience - (40 - tickDrain + LIVE_CUT_RULES.gainDriftDeep)) < 1e-6);

  // Braking cancel drops driftCharge to 0 -> NO drift award
  state.audience = 40;
  player.driftCharge = 0.6;
  player.apexXFlashTimer = 0;
  stepLiveCut({ state, race, dt: 1 / 60 });
  player.isBraking = true;
  player.driftCharge = 0;
  stepLiveCut({ state, race, dt: 1 / 60 });
  assert.ok(Math.abs(state.audience - (40 - tickDrain)) < 1e-6);
  player.isBraking = false;

  // Standalone apexXFlashTimer jump -> +12
  state.audience = 40;
  player.apexXFlashTimer = 1.05;
  stepLiveCut({ state, race, dt: 1 / 60 });
  assert.ok(
    Math.abs(
      state.audience - (40 - LIVE_CUT_RULES.audienceDrainPerSec / 60 + LIVE_CUT_RULES.gainApexX),
    ) < 1e-6,
  );

  assertInBounds(state);
});

test("final 1v1 disables rubber banding, halves audience drain, applies SP gap & wall hits, KO hitstop", () => {
  const boss = makeCar("boss", 200, { name: "Vortex Boss" });
  const rookie = makeCar("rookie", 50, { name: "Rookie" });
  const player = makeCar("player", 180, { isPlayer: true });
  const race = makeRace({ cars: [boss, rookie, player] });
  const state = createLiveCutState();

  stepLiveCut({ state, race, dt: 12.0 });
  const cutEvents = stepLiveCut({ state, race, dt: 16.0 });

  assert.equal(rookie.eliminated, true);
  assert.equal(state.phase, "final");
  assert.equal(state.disableRubberBanding, true);
  assert.equal(state.finalRivalId, "boss");
  assert.equal(state.playerSp, 100);
  assert.equal(state.rivalSp, 100);
  assert.ok(cutEvents.some((e) => e.type === "live_cut_phase" && e.phase === "final"));

  // Inside final: audience drains at audienceFinalDrainPerSec; gap = 20m -> excess 12m * spDrainPerMeter
  state.audience = 80;
  const spEvents = stepLiveCut({ state, race, dt: 1.0 });
  assert.ok(Math.abs(state.audience - (80 - LIVE_CUT_RULES.audienceFinalDrainPerSec)) < 1e-6);
  const expectedSpDrain = (20 - LIVE_CUT_RULES.spGapThresholdM) * LIVE_CUT_RULES.spDrainPerMeter;
  assert.ok(Math.abs(state.playerSp - (100 - expectedSpDrain)) < 1e-6);
  assert.equal(state.rivalSp, 100);
  assert.ok(spEvents.some((e) => e.type === "live_cut_sp_hit" && e.isPlayer === true));

  // Wall hit penalty (-10 SP) for player and rival; eliminated rookie ignored
  const playerBefore = state.playerSp;
  const rivalBefore = state.rivalSp;
  player.s = boss.s; // gap = 0 (within threshold)
  stepLiveCut({
    state,
    race,
    dt: 0,
    events: [
      { type: "wall_hit", carId: "player", isPlayer: true },
      { type: "wall_hit", carId: "boss", isPlayer: false },
      { type: "wall_hit", carId: "rookie", isPlayer: false },
    ],
  });
  assert.ok(Math.abs(state.playerSp - (playerBefore - 10)) < 1e-6);
  assert.ok(Math.abs(state.rivalSp - (rivalBefore - 10)) < 1e-6);

  // Huge player lead hits drain cap (18 SP/s) and KOs boss -> won + koHitstopTimer
  player.s = boss.s + 200;
  const winEvents = stepLiveCut({ state, race, dt: 1.0 });
  assert.equal(state.rivalSp, rivalBefore - 10 - 18);

  const koEvents = stepLiveCut({ state, race, dt: 5.0 });
  assert.equal(state.phase, "won");
  assert.equal(state.rivalSp, 0);
  assert.equal(boss.eliminated, true);
  assert.equal(state.koHitstopTimer, LIVE_CUT_RULES.spKoHitstopSec);
  assert.ok(koEvents.some((e) => e.type === "live_cut_end" && e.outcome === "won"));
  assert.ok(!winEvents.some((e) => e.type === "live_cut_end"));

  const hud = getLiveCutHudModel(state, race);
  assert.equal(hud.rivalName, "Vortex Boss");
  assert.equal(hud.outcomeReason, "Vitória ao vivo");
  assert.ok(hud.outcomeReason.split(/\s+/).length <= 4);

  // Verify lost_sp branch independently
  const b2 = makeCar("b2", 300);
  const p2 = makeCar("p2", 100, { isPlayer: true });
  const r2 = makeRace({ cars: [b2, p2] });
  const s2 = createLiveCutState();
  stepLiveCut({ state: s2, race: r2, dt: 12.0 });
  assert.equal(s2.phase, "final");
  stepLiveCut({ state: s2, race: r2, dt: 6.0 });
  assert.equal(s2.phase, "lost_sp");
  assert.equal(s2.playerSp, 0);
  assert.equal(s2.koHitstopTimer, LIVE_CUT_RULES.spKoHitstopSec);
  assert.equal(getLiveCutHudModel(s2, r2).outcomeReason, "Derrota no duelo");
  assertInBounds(s2);
});

test("defensive handling prevents NaN or out-of-range values with bad inputs and real race state", () => {
  const track = createTrack("aurora-prototype");
  const race = createRace({ track, rivalCount: 5, totalLaps: 5, seed: 7 });
  const state = createLiveCutState();

  state.audience = NaN;
  state.playerSp = 999;
  state.rivalSp = -50;
  stepLiveCut({ state, race, dt: NaN, events: [null, undefined, { type: "unknown" }] });
  assertInBounds(state);

  // Reset and run real physics ticks
  const liveState = createLiveCutState();
  const input = { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" };
  for (let i = 0; i < 60 * 3; i++) {
    stepRace(race, input, 1 / 60);
    stepLiveCut({ state: liveState, race, dt: 1 / 60, events: race.events });
    assertInBounds(liveState);
  }
  const hud = getLiveCutHudModel(liveState, race);
  assert.equal(hud.totalCount, 6);
  assert.equal(hud.activeCount, 6);
  assert.equal(typeof hud.isPlayerOnTarget, "boolean");
});
