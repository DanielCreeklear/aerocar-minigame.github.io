import test from "node:test";
import assert from "node:assert/strict";
import { createRaceSession } from "../src/v2/game/session.js";
import { createTrack, TRACK_CATALOG } from "../src/v2/tracks/index.js";
import {
  eventProgress,
  garageShareUrl,
  garageRaceUrl,
  garagePaint,
  garageSectorBounds,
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

test("custom paint, driver and circuit survive the garage-to-race handoff", () => {
  const setup = normalizeGarage({
    team: "vector",
    paint: "cream",
    bodyColor: "#A039A0",
    trimColor: "#fbac00",
    pattern: "split",
    track: "serra-apice",
    pilotSeat: 2,
  });
  const url = new URL(garageRaceUrl("https://example.com/sector26/garage/", setup));
  assert.equal(url.pathname, "/sector26/race/");
  assert.equal(url.searchParams.get("garage"), "1");
  assert.deepEqual(readSharedGarage(url.searchParams), setup);
  assert.deepEqual(garagePaint(setup), {
    teamId: "vector",
    primary: 0xa039a0,
    secondary: 0xfbac00,
    pattern: "split",
  });
  assert.equal(normalizeGarage({ bodyColor: "#f0f", track: "unknown" }).bodyColor, null);
  const session = createRaceSession({
    track: createTrack(setup.track),
    initialTeamId: setup.team,
    playerIdentity: { teamId: setup.team, name: "Rui Vilar" },
  });
  assert.equal(session.startCountdown().player.name, "Rui Vilar");
  session.selectTeam("apex");
  assert.equal(session.startCountdown().player.name, "Oficina Rubra");
});

test("garage pacing uses the selected circuit and valid sector boundaries", () => {
  const times = TRACK_CATALOG.map(({ id }) => {
    const track = createTrack(id);
    const [start, s2, s3, finish] = garageSectorBounds(track);
    assert.ok(start < s2 && s2 < s3 && s3 < finish);
    return simulateGarageEvent({ track: id }, track)[0].time;
  });
  assert.equal(new Set(times).size, TRACK_CATALOG.length);
});
