import test from "node:test";
import assert from "node:assert/strict";
import { createCalloutScheduler } from "../src/v2/ui/callout-scheduler.js";
import { createDrivingController } from "../src/v2/game/driving-controller.js";
import { createTrack } from "../src/v2/tracks/index.js";
import {
  applyCornerBrakeAssist,
  getArcadeAeroPlan,
  getAssistCornerWarning,
  getBrakeWarning,
  getUpcomingCurveSamples,
} from "../src/v2/simulation/curve-warning.js";

const DT = 1 / 60;

test("aero assist announces actual automatic changes, not manual braking or Time Trial", () => {
  const track = createTrack("aurora-prototype");
  const speed = 75;
  let corner = null;
  for (let s = 0; s < track.length; s += 4) {
    const warning = getAssistCornerWarning(getUpcomingCurveSamples(track, s), speed, "X", "easy");
    if (warning?.closeAero) {
      corner = s;
      break;
    }
  }
  assert.notEqual(corner, null, "the test needs a real corner that activates aero assistance");

  const player = { s: corner, speed, aeroMode: "X", surfaceType: "asphalt" };
  const race = { player, track };
  let mode = "race";
  let controls = { steering: 0, brake: 0, throttle: 1, boost: false, aeroMode: "X" };
  const notices = [];
  const input = {
    read: () => ({ ...controls }),
    setAeroMode: (aeroMode) => {
      controls.aeroMode = aeroMode;
    },
    resetAero() {},
  };
  const session = {
    getPhase: () => "racing",
    getMode: () => mode,
    getRace: () => race,
    stepFixed: (next) => {
      player.aeroMode = next.aeroMode;
    },
  };
  const controller = createDrivingController({
    input,
    session,
    settings: { difficulty: "easy" },
    replayRecorder: { record() {} },
    onAssistedAero: (aeroMode) => notices.push(aeroMode),
  });
  controller.step(DT);
  controller.step(DT);
  assert.deepEqual(notices, ["Z"], "automatic closure is announced only once");

  let straight = null;
  for (let s = 0; s < track.length; s += 4) {
    const samples = getUpcomingCurveSamples(track, s);
    if (
      !getAssistCornerWarning(samples, speed, "Z", "easy") &&
      !getArcadeAeroPlan(samples, speed, 0, true)
    ) {
      straight = s;
      break;
    }
  }
  assert.notEqual(straight, null, "the test needs a straight for automatic reopening");
  player.s = straight;
  controller.step(DT);
  assert.deepEqual(notices, ["Z"], "X must not reopen on a single safe frame");
  for (let i = 0; i < 13; i++) controller.step(DT);
  assert.deepEqual(notices, ["Z", "X"], "automatic reopening is announced");

  player.s = corner;
  controls = { ...controls, brake: 1, aeroMode: "Z" };
  player.aeroMode = "X";
  controller.step(DT);
  assert.deepEqual(notices, ["Z", "X"], "braking is not attributed to aero assistance");

  mode = "time_trial";
  controls = { ...controls, brake: 0, aeroMode: "X" };
  player.aeroMode = "X";
  controller.step(DT);
  assert.deepEqual(notices, ["Z", "X"], "Time Trial must not announce an assist");
});

function run(scheduler, seconds, perFrame = () => {}) {
  const frames = Math.round(seconds / DT);
  const timeline = [];
  for (let i = 0; i < frames; i++) {
    perFrame(i * DT);
    timeline.push(scheduler.step(DT));
  }
  return timeline;
}

function visibleSeconds(timeline, kind) {
  return timeline.filter((k) => k === kind).length * DT;
}

test("one-frame events still stay on screen for their full duration", () => {
  const s = createCalloutScheduler();
  s.trigger("apex");
  const timeline = run(s, 3);
  assert.ok(visibleSeconds(timeline, "apex") >= 1.9, "APEX X must be readable (~2s)");
});

test("flickering state does not blink: debounced, held, then cooled down", () => {
  const s = createCalloutScheduler();
  // Slipstream drops out briefly every 0.6s (drafting in and out behind a rival)
  const timeline = run(s, 6, (t) => s.setState("slipstream", t % 0.6 < 0.5));
  let transitions = 0;
  for (let i = 1; i < timeline.length; i++) {
    if (timeline[i] !== timeline[i - 1]) transitions += 1;
  }
  assert.ok(timeline.includes("slipstream"), "sustained slipstream should be announced");
  assert.ok(transitions <= 2, `expected at most 2 show/hide transitions, got ${transitions}`);
});

test("a non-critical callout is not replaced before the minimum swap time", () => {
  const s = createCalloutScheduler();
  s.trigger("split");
  run(s, 0.3);
  s.trigger("apex");
  const t1 = run(s, 0.5);
  assert.ok(
    t1.every((k) => k === "split"),
    "split must not be cut off after only 0.3s",
  );
  const t2 = run(s, 2.5);
  assert.ok(t2.includes("apex"), "queued apex shows once split has been readable");
});

test("critical off-track warning preempts lower-priority callouts", () => {
  const s = createCalloutScheduler();
  s.trigger("nearMiss");
  run(s, 0.2);
  const timeline = run(s, 1, () => s.setState("offTrack", true));
  assert.equal(timeline[timeline.length - 1], "offTrack");
});

test("fast sweep does not raise a brake warning when downforce can carry the speed", () => {
  const warning = getBrakeWarning([{ curvature: 0.006, distance: 18 }], 70, "Z");
  assert.equal(warning, null);
});

test("brake warning appears only inside the stopping-distance window", () => {
  const sample = { curvature: 0.018, distance: 32 };
  const warning = getBrakeWarning([sample], 70, "Z");
  assert.ok(warning);
  assert.ok(warning.brakingMargin < 0);

  const distantCurve = getBrakeWarning([{ ...sample, distance: 120 }], 70, "Z");
  assert.equal(distantCurve, null);
});

test("the same corner only auto-brakes for excess speed inside the braking window", () => {
  const sample = { curvature: 0.018, distance: 25 };
  const controls = { steering: 0.2, brake: 0, boost: true, aeroMode: "Z" };

  const approach = (speed, distance = sample.distance) =>
    applyCornerBrakeAssist(
      controls,
      getAssistCornerWarning([{ ...sample, distance }], speed, controls.aeroMode),
    );
  assert.equal(approach(41).brake, 0);
  assert.equal(approach(71, 160).brake, 0);
  assert.ok(approach(64).brake > 0);
  assert.ok(approach(71).brake > approach(64).brake);
  assert.equal(approach(41, 0).brake, 0, "release the pedal as soon as the speed is safe");
});

test("a corner that needs Z at this speed can close the aero without touching the brake", () => {
  const sample = [{ curvature: 0.01, distance: 8 }];
  const controls = { steering: 0.1, brake: 0, boost: true, aeroMode: "X" };
  const warning = getAssistCornerWarning(sample, 63, "X");
  assert.deepEqual(applyCornerBrakeAssist(controls, warning), { ...controls, aeroMode: "Z" });
  assert.equal(getAssistCornerWarning(sample, 63, "Z"), null);
});

test("proportional braking preserves the manual pedal and respects guided and pro modes", () => {
  const sample = [{ curvature: 0.02, distance: 26 }];
  const controls = { steering: 0.1, brake: 0, boost: false, aeroMode: "X" };
  const warning = getAssistCornerWarning(sample, 71, "X");
  assert.equal(applyCornerBrakeAssist({ ...controls, brake: 1 }, warning).brake, 1);

  const guided = applyCornerBrakeAssist(
    controls,
    getAssistCornerWarning(sample, 71, "X", "guided"),
  );
  assert.deepEqual(guided, { ...controls, aeroMode: "Z" });
  assert.equal(getAssistCornerWarning(sample, 71, "X", "pro"), null);
});

test("fast sweepers can stay flat out at speeds supported by available grip", () => {
  const fastSweep = [{ curvature: 0.0055, distance: 12 }];
  assert.equal(getAssistCornerWarning(fastSweep, 86, "X"), null);
  assert.equal(getAssistCornerWarning(fastSweep, 86, "Z"), null);
});

test("Arcade leaves fast mode alone when the same bend is entered slower", () => {
  const bend = [{ curvature: 0.01, distance: 8 }];
  assert.equal(getAssistCornerWarning(bend, 52, "X"), null);
  assert.equal(getAssistCornerWarning(bend, 63, "X")?.closeAero, true);
  assert.equal(getAssistCornerWarning(bend, 63, "X")?.autoBrake, 0);
});

test("Arcade spends Z-mode drag before applying the pedal in a medium bend", () => {
  const bend = [{ curvature: 0.013, distance: 22 }];
  const passive = getAssistCornerWarning(bend, 68, "X");
  assert.equal(passive?.closeAero, true);
  assert.equal(passive?.autoBrake, 0);
  assert.equal(getAssistCornerWarning(bend, 68, "Z"), null);

  const atEntry = [{ ...bend[0], distance: 3 }];
  assert.ok(getAssistCornerWarning(atEntry, 68, "Z")?.autoBrake > 0);
});
