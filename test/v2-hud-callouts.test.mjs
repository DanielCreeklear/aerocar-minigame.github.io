import test from "node:test";
import assert from "node:assert/strict";
import { createCalloutScheduler } from "../src/v2/ui/callout-scheduler.js";
import {
  applyCornerBrakeAssist,
  EASY_BRAKE_ASSIST_MARGIN,
  getBrakeWarning,
} from "../src/v2/simulation/curve-warning.js";

const DT = 1 / 60;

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

test("easy-mode brake warning appears when the automatic assist starts", () => {
  const sample = { curvature: 0.018, distance: 80 };
  const assistWarning = getBrakeWarning([sample], 70, "Z", EASY_BRAKE_ASSIST_MARGIN);
  assert.ok(assistWarning);
  assert.ok(assistWarning.brakingMargin > 8);
  assert.equal(getBrakeWarning([sample], 70, "Z", 8), null);
});

test("easy corner assist brakes only when needed and preserves manual braking", () => {
  const controls = { steering: 0.2, brake: 0, boost: true, aeroMode: "X" };
  assert.deepEqual(applyCornerBrakeAssist(controls, false), controls);
  assert.deepEqual(applyCornerBrakeAssist(controls, true), {
    ...controls,
    brake: 0.72,
    aeroMode: "Z",
  });
  assert.equal(applyCornerBrakeAssist({ ...controls, brake: 1 }, true).brake, 1);
});
