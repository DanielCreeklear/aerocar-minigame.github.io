import test from "node:test";
import assert from "node:assert/strict";
import {
  eventProgress,
  garageShareUrl,
  normalizeGarage,
  readSharedGarage,
  simulateGarageEvent,
} from "../src/v2/garage/event.js";

test("shared garage restores both strategies and prevents duplicate pilots", () => {
  const lineup = normalizeGarage({
    team: "vector",
    paint: "copper",
    drivers: [
      { pilot: "reis", strategy: "attack" },
      { pilot: "reis", strategy: "save" },
    ],
  });
  const url = new URL(garageShareUrl("https://example.com/garage/", lineup));
  assert.notEqual(lineup.drivers[0].pilot, lineup.drivers[1].pilot);
  assert.deepEqual(readSharedGarage(url.searchParams), lineup);
  assert.equal(readSharedGarage(new URLSearchParams("other=1")), null);
});

test("race simulation is repeatable and strategy changes when the driver gains time", () => {
  const attacked = normalizeGarage({
    drivers: [
      { pilot: "maia", strategy: "attack" },
      { pilot: "reis", strategy: "balanced" },
    ],
  });
  const conserved = normalizeGarage({
    drivers: [
      { pilot: "maia", strategy: "save" },
      { pilot: "reis", strategy: "balanced" },
    ],
  });
  const results = simulateGarageEvent(attacked);
  assert.equal(results.length, 6);
  assert.deepEqual(results, simulateGarageEvent(attacked));
  for (const [index, entrant] of results.entries()) {
    assert.ok(entrant.time >= (results[index - 1]?.time ?? 0));
    assert.equal(eventProgress(entrant, 0), 0);
    assert.equal(eventProgress(entrant, entrant.splits[3]), 3);
    assert.equal(eventProgress(entrant, entrant.time), 6);
  }
  const attack = results.find(({ id }) => id === "maia");
  const save = simulateGarageEvent(conserved).find(({ id }) => id === "maia");
  assert.ok(attack.splits[3] < save.splits[3]);
  assert.ok(attack.time - attack.splits[3] > save.time - save.splits[3]);
});
