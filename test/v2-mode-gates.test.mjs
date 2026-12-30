import test from "node:test";
import assert from "node:assert/strict";
import { runMonteCarloSuite, runVolta8Checks } from "../scripts/validate-new-modes.mjs";

test("CORTE AO VIVO critical gates G1 and G3 hold on 30-run deterministic subset", () => {
  // 2 runs/track/persona * 5 tracks * 3 personas = 30 runs
  const report = runMonteCarloSuite({ runsPerTrackPerPersona: 2 });
  assert.equal(report.totalRuns, 30);

  // G1: Novato dies in < 15s in < 5% of runs
  assert.equal(report.gates.G1.pass, true, `G1 failed: ${report.gates.G1.value}`);

  // G3: 0% unfair audience deaths (no recharge opportunity in last 4s)
  assert.equal(report.gates.G3.pass, true, `G3 failed: ${report.gates.G3.value}`);
});

test("Volta 8 heuristic gates H1, H3, and H4 hold", () => {
  const volta8 = runVolta8Checks();

  // H1: 2 consecutive normal laps produce identical neutral directives
  assert.equal(volta8.H1.pass, true, `H1 failed: ${volta8.H1.detail}`);

  // H3: silence_heartbeat requires explicit visual cue and all 12 anomalies have hints >= 2.5s
  assert.equal(volta8.H3.pass, true, `H3 failed: ${volta8.H3.detail}`);

  // H4: 100% of mistake reset messages have <= 5 words
  assert.equal(volta8.H4.pass, true, `H4 failed: ${volta8.H4.detail}`);
});
