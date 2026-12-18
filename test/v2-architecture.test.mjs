import test from "node:test";
import assert from "node:assert/strict";
import { createGameLoop } from "../src/v2/game/game-loop.js";
import { createRaceSession } from "../src/v2/game/session.js";
import { createTrack, listTrackDefinitions } from "../src/v2/tracks/index.js";
import {
  createRecordsRepository,
  createSettingsRepository,
  sanitizeRecords,
  sanitizeSettings,
} from "../src/v2/storage/repositories.js";
import { LocalStorageRankingRepository } from "../src/ranking/LocalStorageRankingRepository.js";
import { HybridRankingRepository } from "../src/ranking/HybridRankingRepository.js";
import { RankingService } from "../src/ranking/RankingService.js";
import { createInputController } from "../src/v2/input/input.js";

function createMemoryStorage(shouldThrowWrite = false) {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (shouldThrowWrite) throw new Error("QuotaExceededError");
      map.set(k, String(v));
    },
  };
}

function createPointerCanvas(width, height) {
  const listeners = new Map();
  return {
    addEventListener(type, listener) {
      const callbacks = listeners.get(type) ?? new Set();
      callbacks.add(listener);
      listeners.set(type, callbacks);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    setPointerCapture() {},
    dispatch(type, event) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
}

test("GameLoop prevents duplicate start and steps deterministically across frame rates", () => {
  let fixedSteps = 0;
  let clockMs = 1000;
  const loop = createGameLoop({
    onFixedUpdate: () => {
      fixedSteps += 1;
    },
    requestFrame: () => 1,
    cancelFrame: () => {},
    now: () => clockMs,
  });

  assert.equal(loop.start(), true);
  assert.equal(loop.start(), false);

  // 1 second of 30fps frames (30 * 33.33ms) -> 60 fixed steps
  for (let i = 1; i <= 30; i++) {
    loop.stepFrame(1000 + (i * 1000) / 30);
  }
  assert.ok(fixedSteps >= 59 && fixedSteps <= 60, `expected ~60 fixed steps, got ${fixedSteps}`);
  assert.equal(loop.stop(), true);
  assert.equal(loop.stop(), false);
});

test("RaceSession manages menu -> countdown -> racing -> rematch transitions cleanly", () => {
  const catalog = listTrackDefinitions();
  assert.ok(catalog.some((t) => t.id === "aurora-prototype"));
  const track = createTrack("aurora-prototype");
  const storage = createMemoryStorage();
  const recordsRepo = createRecordsRepository(storage);
  const session = createRaceSession({ track, rivalCount: 2, totalLaps: 1, recordsRepo });
  const observed = [];
  const unsubscribe = session.subscribe((ev) => observed.push(ev));

  assert.equal(session.getPhase(), "menu");
  session.selectTeam("vector");
  assert.equal(session.getRace().player.teamId, "vector");

  session.startCountdown();
  assert.equal(session.getPhase(), "countdown");

  // During countdown, cars must not move even with throttle input
  session.stepFixed({ steering: 0, throttle: 1, brake: 0, boost: true, aeroMode: "X" }, 1 / 60);
  assert.equal(session.getRace().elapsedTime, 0);

  // Step through 1.7s of countdown
  for (let i = 0; i < 105; i++) {
    session.stepFixed({ steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" }, 1 / 60);
  }
  assert.equal(session.getPhase(), "racing");
  assert.ok(session.getRace().elapsedTime > 0);

  assert.equal(session.togglePause(), true);
  assert.equal(session.getPhase(), "paused");
  const pausedTime = session.getRace().elapsedTime;
  session.stepFixed({ steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" }, 1 / 60);
  assert.equal(session.getRace().elapsedTime, pausedTime);
  assert.equal(session.togglePause(), false);
  assert.equal(session.getPhase(), "racing");

  session.returnToMenu();
  assert.equal(session.getPhase(), "menu");
  assert.equal(session.getRace().elapsedTime, 0);

  unsubscribe();
  assert.ok(observed.some((e) => e.type === "team_selected" && e.teamId === "vector"));
  assert.ok(observed.some((e) => e.type === "phase_changed" && e.phase === "racing"));
});

test("Settings and Records repositories validate corrupted/NaN inputs and expose write failures", () => {
  assert.deepEqual(
    sanitizeSettings({ teamId: "unknown", muted: "yes", cameraMode: 123, touchControls: "bad" }),
    {
      teamId: "apex",
      muted: false,
      cameraMode: "chase",
      touchControls: "auto",
      steeringMode: "tilt",
      difficulty: "easy",
    },
  );
  assert.equal(sanitizeSettings({ steeringMode: "touch" }).steeringMode, "touch");
  assert.equal(sanitizeSettings({ steeringMode: "unsupported" }).steeringMode, "tilt");

  assert.deepEqual(sanitizeRecords({ bestLapSeconds: NaN, racesCompleted: -4, wins: "bad" }), {
    bestLapSeconds: null,
    racesCompleted: 0,
    wins: 0,
  });

  assert.deepEqual(sanitizeRecords({ bestLapSeconds: 31.2, racesCompleted: 2, wins: 99 }), {
    bestLapSeconds: 31.2,
    racesCompleted: 2,
    wins: 2,
  });

  const corruptStorage = createMemoryStorage(false);
  corruptStorage.setItem("apex_v2_settings", "{invalid_json");
  const settingsRepo = createSettingsRepository(corruptStorage);
  const loaded = settingsRepo.load();
  assert.equal(loaded.ok, false);
  assert.equal(loaded.data.teamId, "apex");

  const failingStorage = createMemoryStorage(true);
  const failingRecords = createRecordsRepository(failingStorage);
  const saveRes = failingRecords.recordFinish({ bestLapSeconds: 28.4, won: true });
  assert.equal(saveRes.ok, false);
  assert.equal(saveRes.persisted, false);
  assert.equal(saveRes.error, "QuotaExceededError");
});

test("Ranking repositories reject invalid times and report local/remote persistence status", async () => {
  const prevStorage = globalThis.localStorage;
  const mem = createMemoryStorage(false);
  globalThis.localStorage = mem;
  try {
    mem.setItem(
      "apexz_rankings",
      JSON.stringify([
        { name: "OK", time: 18500, date: "2026-12-18" },
        { name: "BAD1", time: -10, date: "2026-12-18" },
        { name: "BAD2", time: null, date: "2026-12-18" },
      ]),
    );

    const localRepo = new LocalStorageRankingRepository();
    const fetched = await localRepo.fetchAll();
    assert.equal(fetched.length, 1);
    assert.equal(fetched[0].name, "OK");

    const service = new RankingService(
      new HybridRankingRepository(localRepo, { isConfigured: () => false }),
    );
    await assert.rejects(() => service.save("DAN", NaN));
    await assert.rejects(() => service.save("DAN", -5));

    const saved = await service.save("dan!", 17234.6);
    assert.equal(saved.rankings[0].name, "DAN");
    assert.equal(saved.rankings[0].time, 17235);
    assert.equal(saved.saveStatus.local.ok, true);
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test("InputController supports releaseAllInputs and clean destroy", () => {
  const input = createInputController();
  const initial = input.read();
  assert.equal(initial.steering, 0);
  assert.equal(initial.aeroMode, "Z");
  input.releaseAllInputs();
  input.destroy();
});

test("mobile touch zones use classic drag steering, left brake, and right ERS", () => {
  const canvas = createPointerCanvas(390, 844);
  const input = createInputController({ canvas, isRaceActive: () => true });
  input.attachTouchControls({});

  const pointer = (pointerId, clientX) => ({
    pointerId,
    clientX,
    clientY: 400,
    pointerType: "touch",
    preventDefault() {},
  });

  canvas.dispatch("pointerdown", pointer(1, 195));
  canvas.dispatch("pointermove", pointer(1, 140));
  assert.equal(input.read().steering, -1);

  canvas.dispatch("pointerdown", pointer(2, 80));
  assert.equal(input.read().brake, 1);
  canvas.dispatch("pointerup", pointer(1, 140));
  assert.equal(input.read().steering, 0);
  assert.equal(input.read().brake, 1);
  canvas.dispatch("pointerup", pointer(2, 80));
  assert.equal(input.read().brake, 0);

  canvas.dispatch("pointerdown", pointer(3, 320));
  assert.equal(input.read().boost, true);
  canvas.dispatch("pointerup", pointer(3, 320));

  input.setTouchControlsEnabled(false);
  canvas.dispatch("pointerdown", pointer(4, 320));
  assert.equal(input.read().boost, false);
  input.destroy();
});
