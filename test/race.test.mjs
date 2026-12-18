import test from "node:test";
import assert from "node:assert/strict";
import { Track } from "../src/entities/track.js";
import { createCarStateFields } from "../src/entities/car.js";
import { createRivals } from "../src/entities/rival-car.js";
import { RaceController } from "../src/core/race-controller.js";
import { EnergyManager } from "../src/systems/energy.js";
import { applyDifficulty } from "../src/systems/difficulty.js";
import { TRACK_SEED, TOTAL_SEGMENTS, TARGET_LAPS, RIVAL_COUNT } from "../src/constants/index.js";

const track = new Track();
track.init(TOTAL_SEGMENTS, TRACK_SEED);

function race(round, style) {
  const car = {
    ...createCarStateFields(),
    rivals: createRivals(RIVAL_COUNT, track, round),
    lapCount: 0,
    targetLaps: TARGET_LAPS,
  };
  const controller = new RaceController({
    track,
    energyManager: new EnergyManager(),
    telemetry: { log() {} },
  });
  for (let frame = 0; frame < 6000 && car.lapCount < TARGET_LAPS; frame++) {
    const turn = track.getTrackPoint(car.currentZ + car.speed * 13).rawCurve;
    const bend = Math.abs(turn);
    if (style !== "idle") {
      car.steerTarget = Math.max(-0.72, Math.min(0.72, turn * 0.044 - car.lateralOffset * 0.014));
      car.isBraking =
        style !== "steer" &&
        bend > 9 &&
        Math.abs(car.currentCurvature) < 8 &&
        car.speed > (bend > 11 ? 13.6 : 15.9);
      car.isBoosting = style === "attack" && bend < 4;
    }
    if (controller.update(car, 1)) car.lapCount++;
  }
  assert.equal(car.lapCount, TARGET_LAPS);
  return car;
}

for (const difficulty of [1, 2]) {
  for (let round = 0; round < 3; round++) {
    test("race balance, difficulty " + difficulty + ", round " + (round + 1), () => {
      applyDifficulty(difficulty);
      const idle = race(round, "idle");
      const steer = race(round, "steer");
      const brake = race(round, "brake");
      const attack = race(round, "attack");
      assert.equal(idle.racePosition, RIVAL_COUNT + 1);
      assert.ok(steer.currentTime < idle.currentTime);
      assert.ok(brake.currentTime < steer.currentTime);
      assert.equal(attack.racePosition, 1);
    });
  }
}
