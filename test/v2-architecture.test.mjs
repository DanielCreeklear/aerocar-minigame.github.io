import { createDriverTag } from "../src/v2/ui/driver-tag.js";
import { createRaceRadio } from "../src/v2/ui/race-radio.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createChaseCamera, updateChaseCamera } from "../src/v2/rendering/camera-3d.js";
import { createGameLoop } from "../src/v2/game/game-loop.js";
import { createRaceSession } from "../src/v2/game/session.js";
import { Group, Raycaster, Vector3, DoubleSide } from "three";
import { addTunnelOverbuildings } from "../src/v2/rendering/tunnel-structures.js";
import { sampleTrackAtS } from "../src/v2/tracks/geometry.js";
import { createTrack, listTrackDefinitions } from "../src/v2/tracks/index.js";
import {
  createAdaptivePaceRepository,
  createRecordsRepository,
  createSettingsRepository,
  sanitizeRecords,
  sanitizeSettings,
} from "../src/v2/storage/repositories.js";
import { LocalStorageRankingRepository } from "../src/ranking/LocalStorageRankingRepository.js";
import { HybridRankingRepository } from "../src/ranking/HybridRankingRepository.js";
import { RankingService } from "../src/ranking/RankingService.js";
import { V2_3D_RANKING_KEY, V2_MIN_LAP_TIME_MS } from "../src/ranking/validation.js";
import { createInputController } from "../src/v2/input/input.js";
import {
  createPsytranceMusic,
  getPsytranceSection,
  MUSIC_TRACKS,
} from "../src/v2/audio/psytrance-music.js";
import { createEngineAudio } from "../src/v2/audio/engine-audio.js";
import {
  DeviceSteering,
  TILT_PRESETS,
  motionGravityToTiltDeg,
  normalizeTilt,
  wrapDegrees,
} from "../src/systems/device-steering.js";

test("practice radio follows selected controls for each new race", () => {
  let mode = { touch: true, tilt: false };
  const card = {
    style: { setProperty() {} },
    classList: { remove() {} },
    animate() {},
  };
  const tag = {};
  const body = {};
  const radio = createRaceRadio(card, tag, body, null, () => mode);
  function reachErsLesson() {
    const race = { mode: "practice", elapsedTime: 2, player: { teamId: "apex" } };
    radio.update(race, null, null, 4);
    race.elapsedTime = 10;
    radio.update(race, null, null, 0.1);
    return body.textContent;
  }
  assert.match(reachErsLesson(), /Segure ERS/);
  mode = { touch: true, tilt: true };
  assert.match(reachErsLesson(), /à direita/);
  mode = { touch: false, tilt: false };
  assert.match(reachErsLesson(), /↑/);
});

test("tunnel façades leave the full lane open at both portals on every circuit", () => {
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const context = {
    fillRect() {},
    strokeRect() {},
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { createElement: () => ({ getContext: () => context }) },
  });

  try {
    for (const { id } of listTrackDefinitions()) {
      const track = createTrack(id);
      const tunnel = track.samples.filter((sample) => sample.surface === "tunnel");
      assert.ok(tunnel.length >= 2);
      const structures = new Group();
      addTunnelOverbuildings(structures, track);
      assert.ok(structures.children.length > 0);
      structures.updateMatrixWorld(true);
      structures.traverse((mesh) => {
        if (mesh.isMesh) mesh.material.side = DoubleSide;
      });

      function point(distance, lateral, height) {
        const frame = sampleTrackAtS(track, distance);
        return new Vector3()
          .copy(frame.position)
          .addScaledVector(frame.right, frame.width * lateral)
          .addScaledVector(frame.normal, height);
      }

      for (const edge of [tunnel[0], tunnel.at(-1)]) {
        for (const lateral of [-0.43, 0, 0.43]) {
          for (const height of [1, 2.5, 3.3]) {
            const start = point(edge.s - 3, lateral, height);
            const delta = point(edge.s + 3, lateral, height).sub(start);
            const ray = new Raycaster(start, delta.clone().normalize(), 0, delta.length());
            assert.equal(
              ray.intersectObject(structures, true).length,
              0,
              `${id}: blocked portal at ${edge.s.toFixed(1)} m, lateral ${lateral}, height ${height}`,
            );
          }
        }
      }
    }
  } finally {
    restoreGlobalProperty("document", previousDocument);
  }
});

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

test("adaptive pace history stays local to the track and assistance preset", () => {
  const storage = createMemoryStorage();
  const repo = createAdaptivePaceRepository(storage);
  const samples = Array.from({ length: 9 }, (_, index) => ({ sector: 0, ratio: 1 + index / 100 }));
  samples.push({ sector: 1, ratio: NaN }, { sector: 2, ratio: 1.18 });
  assert.equal(repo.record("aurora-prototype", "easy", samples).persisted, true);
  assert.deepEqual(createAdaptivePaceRepository(storage).load("aurora-prototype", "easy"), [
    samples.slice(2, 9).map(({ ratio }) => ratio),
    [],
    [1.18],
  ]);
  assert.deepEqual(repo.load("port-meridian", "easy"), [[], [], []]);
  assert.deepEqual(repo.load("aurora-prototype", "pro"), [[], [], []]);
});

test("only starting a race with rivals loads an adaptive pace profile", () => {
  const track = createTrack();
  const loaded = [];
  const session = createRaceSession({
    track,
    initialDifficulty: "pro",
    adaptivePaceRepo: {
      load: (...args) => (loaded.push(args), [[0.9], [0.9], [0.9]]),
    },
  });
  assert.equal(loaded.length, 0);
  assert.ok(session.startCountdown().cars[0].aiAdaptivePace > 1);
  assert.deepEqual(loaded, [[track.id, "pro"]]);

  session.setMode("time_trial");
  assert.equal(session.startCountdown().adaptivePace, undefined);
  session.setMode("practice");
  assert.equal(session.startCountdown({ tutorial: true }).adaptivePace, undefined);
  assert.equal(loaded.length, 1);
});

function createSuspendedAudioContext() {
  let oscillatorStarts = 0;
  const param = {
    value: 0,
    setValueAtTime() {},
    setTargetAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    cancelScheduledValues() {},
  };
  const node = new Proxy(
    {
      connect() {},
      disconnect() {},
      start() {
        oscillatorStarts += 1;
      },
      stop() {},
    },
    {
      get(target, property) {
        return property in target ? target[property] : param;
      },
    },
  );
  const context = new Proxy(
    { currentTime: 0, destination: node, state: "suspended" },
    {
      get(target, property) {
        return property in target ? target[property] : () => node;
      },
    },
  );
  return { context, getOscillatorStarts: () => oscillatorStarts };
}

function createMockEngineAudioContext() {
  const param = {
    value: 0,
    setValueAtTime() {},
    setTargetAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    cancelScheduledValues() {},
  };
  const node = new Proxy(
    {
      connect() {},
      disconnect() {},
      start() {},
      stop() {},
      setPeriodicWave() {},
    },
    {
      get(target, property) {
        return property in target ? target[property] : param;
      },
    },
  );
  const context = {
    currentTime: 0,
    destination: node,
    sampleRate: 8000,
    state: "suspended",
    createBuffer(_channels, length) {
      return { getChannelData: () => new Float32Array(length) };
    },
    resume() {
      this.state = "running";
      return Promise.resolve();
    },
    suspend() {
      this.state = "suspended";
      return Promise.resolve();
    },
    close: () => Promise.resolve(),
  };
  return new Proxy(context, {
    get(target, property) {
      if (property in target) return target[property];
      return typeof property === "string" && property.startsWith("create") ? () => node : undefined;
    },
  });
}

function restoreGlobalProperty(name, descriptor) {
  if (descriptor) Object.defineProperty(globalThis, name, descriptor);
  else delete globalThis[name];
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

  // Step through 2.7s of 5-light countdown
  for (let i = 0; i < 162; i++) {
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

test("Practice mode runs one solo lap and does not record a race result", () => {
  const track = createTrack("aurora-prototype");
  let recordCalls = 0;
  const session = createRaceSession({
    track,
    initialMode: "practice",
    rivalCount: 3,
    totalLaps: 3,
    recordsRepo: { recordFinish: () => (recordCalls += 1) },
  });

  assert.equal(session.getMode(), "practice");
  assert.equal(session.getRace().totalLaps, 1);
  assert.equal(session.getRace().cars.length, 1);

  session.startCountdown();
  const controls = { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" };
  for (let i = 0; i < 220; i++) session.stepFixed(controls, 1 / 60);
  session.getRace().player.finished = true;
  session.stepFixed(controls, 1 / 60);

  assert.equal(session.getPhase(), "finished");
  assert.equal(recordCalls, 0);
});

test("settings and records start with defaults when browser storage access is blocked", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new DOMException("Storage is disabled", "SecurityError");
    },
  });
  try {
    assert.equal(createSettingsRepository().load().data.trackId, "aurora-prototype");
    assert.equal(createRecordsRepository().load().data.bestLapSeconds, null);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});

test("Settings and Records repositories validate corrupted/NaN inputs and expose write failures", () => {
  assert.deepEqual(
    sanitizeSettings({ teamId: "unknown", muted: "yes", cameraMode: 123, touchControls: "bad" }),
    {
      teamId: "apex",
      trackId: "aurora-prototype",
      showFps: false,
      muted: false,
      musicEnabled: true,
      cameraMode: "chase",
      touchControls: "auto",
      steeringMode: "touch",
      tiltSensitivity: "medium",
      difficulty: "easy",
    },
  );
  assert.equal(sanitizeSettings({ trackId: "port-meridian" }).trackId, "port-meridian");
  assert.equal(sanitizeSettings({ trackId: "missing-track" }).trackId, "aurora-prototype");
  assert.equal(sanitizeSettings({ steeringMode: "analog" }).steeringMode, "analog");
  assert.equal(sanitizeSettings({ steeringMode: "touch" }).steeringMode, "touch");
  assert.equal(sanitizeSettings({ steeringMode: "unsupported" }).steeringMode, "touch");
  assert.equal(sanitizeSettings({ tiltSensitivity: "high" }).tiltSensitivity, "high");
  assert.equal(sanitizeSettings({ tiltSensitivity: "invalid" }).tiltSensitivity, "medium");
  assert.equal(sanitizeSettings({ musicEnabled: false }).musicEnabled, false);
  assert.equal(sanitizeSettings({ musicEnabled: "bad" }).musicEnabled, true);
  assert.equal(sanitizeSettings({ showFps: true }).showFps, true);
  assert.equal(sanitizeSettings({ showFps: "yes" }).showFps, false);

  assert.deepEqual(sanitizeRecords({ bestLapSeconds: NaN, racesCompleted: -4, wins: "bad" }), {
    bestLapSeconds: null,
    racesCompleted: 0,
    wins: 0,
  });

  test("New settings choose touch controls on coarse-pointer devices but retain explicit preferences", () => {
    const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const previousMatchMedia = Object.getOwnPropertyDescriptor(globalThis, "matchMedia");
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { maxTouchPoints: 0 },
    });
    Object.defineProperty(globalThis, "matchMedia", {
      configurable: true,
      value: (query) => ({ matches: query === "(pointer: coarse)" }),
    });

    try {
      assert.equal(sanitizeSettings({}).steeringMode, "touch");
      assert.equal(sanitizeSettings({ steeringMode: "tilt" }).steeringMode, "tilt");
    } finally {
      restoreGlobalProperty("navigator", previousNavigator);
      restoreGlobalProperty("matchMedia", previousMatchMedia);
    }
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

test("Ranking repositories reject invalid times, sanitize names, and isolate 2D/3D storage", async () => {
  const prevStorage = globalThis.localStorage;
  const mem = createMemoryStorage(false);
  globalThis.localStorage = mem;
  try {
    mem.setItem(
      "apexz_rankings",
      JSON.stringify([
        { name: "OK", time: 58500, date: "2026-12-18" },
        { name: "<img/x>", time: 59000, date: "bad-date" },
        { name: "TOOFAST", time: 1200, date: "2026-12-18" },
        { name: "BAD1", time: -10, date: "2026-12-18" },
        { name: "BAD2", time: null, date: "2026-12-18" },
      ]),
    );

    const localRepo2D = new LocalStorageRankingRepository();
    const fetched2D = await localRepo2D.fetchAll();
    assert.equal(fetched2D.length, 2);
    assert.equal(fetched2D[0].name, "OK");
    assert.equal(fetched2D[1].name, "IMGX");
    assert.equal(fetched2D[1].date, "");

    const localRepo3D = new LocalStorageRankingRepository({
      storageKey: V2_3D_RANKING_KEY,
      minTimeMs: V2_MIN_LAP_TIME_MS,
    });
    assert.deepEqual(await localRepo3D.fetchAll(), []);
    await localRepo3D.saveAll([{ name: "AURORA", time: 28400, date: "2026-12-18" }]);
    assert.equal((await localRepo3D.fetchAll()).length, 1);
    assert.equal((await localRepo2D.fetchAll()).length, 2);

    const service = new RankingService(
      new HybridRankingRepository(localRepo2D, { isConfigured: () => false }),
    );
    await assert.rejects(() => service.save("DAN", NaN));
    await assert.rejects(() => service.save("DAN", -5));
    await assert.rejects(() => service.save("DAN", 500));

    const saved = await service.save("dan!", 57234.6);
    assert.equal(saved.rankings[0].name, "DAN");
    assert.equal(saved.rankings[0].time, 57235);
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
  const input = createInputController({
    canvas,
    isRaceActive: () => true,
    initialSteeringMode: "tilt",
  });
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

test("RaceSession launch timing rewards timely ERS on GO and penalizes holding early", () => {
  const catalog = listTrackDefinitions();
  assert.ok(catalog.some((t) => t.id === "port-meridian"));
  const track = createTrack("aurora-prototype");
  const session = createRaceSession({ track, rivalCount: 1, totalLaps: 1 });
  const events = [];
  session.subscribe((ev) => events.push(ev));

  // Case 1: Clean press right after lights out -> perfect launch burst
  session.startCountdown();
  for (let i = 0; i < 160; i++) {
    session.stepFixed({ steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" }, 1 / 60);
  }
  assert.equal(session.getPhase(), "racing");
  session.stepFixed({ steering: 0, throttle: 1, brake: 0, boost: true, aeroMode: "Z" }, 1 / 60);
  assert.equal(session.getCountdownView().launchResult, "perfect");
  assert.ok(session.getRace().player.speed > 7.5, "perfect launch must give instant forward burst");

  // Case 2: Holding ERS continuously before lights out -> bogged launch (-ERS)
  session.startCountdown();
  for (let i = 0; i < 165; i++) {
    session.stepFixed({ steering: 0, throttle: 1, brake: 0, boost: true, aeroMode: "Z" }, 1 / 60);
  }
  assert.equal(session.getCountdownView().launchResult, "bogged");
  assert.ok(session.getRace().player.ersEnergy < 0.94, "early launch must cost ERS energy");

  // Case 3: Switching track rebuilds race state onto Port Meridian
  const pmTrack = createTrack("port-meridian");
  session.returnToMenu();
  session.setTrack(pmTrack);
  assert.equal(session.getTrack().id, "port-meridian");
  assert.ok(events.some((e) => e.type === "track_selected" && e.trackId === "port-meridian"));
});

test("DeviceSteering curve, wraparound, gravity pitch-invariance and auto-recenter", () => {
  assert.equal(normalizeTilt(0, TILT_PRESETS.medium), 0);
  assert.equal(normalizeTilt(1.2, TILT_PRESETS.medium), 0);
  assert.ok(
    normalizeTilt(8, TILT_PRESETS.medium) > 0.35,
    "medium curve must stay responsive mid-turn while damping thumb tremor",
  );
  assert.equal(normalizeTilt(14, TILT_PRESETS.medium), 1);
  assert.ok(
    normalizeTilt(9, TILT_PRESETS.high) > normalizeTilt(9, TILT_PRESETS.low),
    "high sensitivity must exceed low sensitivity for the same tilt",
  );

  // Angle wrap prevents ±180° jumps
  assert.equal(wrapDegrees(179 - -179), -2);
  assert.equal(wrapDegrees(-179 - 179), 2);

  // Gravity angle stays pitch-invariant whether phone is held flat or tilted 60° toward face
  const flatDeg = motionGravityToTiltDeg({ x: 2.5, y: 0, z: 9.48 });
  const seatedDeg = motionGravityToTiltDeg({ x: 2.5, y: 8.21, z: 4.74 });
  assert.ok(
    Math.abs(flatDeg - seatedDeg) < 0.5,
    `expected ~equal angles, got ${flatDeg} vs ${seatedDeg}`,
  );

  // Null orientation events must be ignored; prepareRaceStart averages neutral frames cleanly
  const prevWin = globalThis.window;
  const listeners = new Map();
  globalThis.window = {
    addEventListener: (ev, fn) => listeners.set(ev, fn),
    removeEventListener: (ev) => listeners.delete(ev),
  };
  try {
    let last = null;
    const ds = new DeviceSteering({
      sensitivity: "medium",
      onChange: (v) => {
        last = v;
      },
    });
    ds._bindOrientation();
    const fire = listeners.get("deviceorientation");
    fire({ alpha: null, beta: null, gamma: null });
    assert.equal(ds.active, false);

    ds.prepareRaceStart({ skipSettle: true });
    for (let i = 0; i < 5; i++) {
      fire({ beta: 10, gamma: 12 });
    }
    assert.equal(ds.active, true);
    assert.equal(ds.baselineRaw, 12);
    assert.equal(last, 0);

    fire({ beta: 10, gamma: 25.5 });
    assert.ok(
      last > 0.1 && last < 0.5,
      `expected smooth positive initial response after tilting +13.5°, got ${last}`,
    );
    const firstStep = last;
    for (let i = 0; i < 6; i++) {
      fire({ beta: 10, gamma: 25.5 });
    }
    assert.ok(last > firstStep, `expected progressive rise toward full lock, got ${last}`);
    ds.destroy();
  } finally {
    globalThis.window = prevWin;
  }
});

test("arcade touch pad supports slide-thumb steering and independent brake/ERS buttons", () => {
  const makeBtn = (width = 160, height = 70) => {
    const listeners = new Map();
    const classes = new Set();
    return {
      classList: {
        toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
        has: (name) => classes.has(name),
      },
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type) => listeners.delete(type),
      getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
      setPointerCapture: () => {},
      dispatch: (type, ev) => listeners.get(type)?.(ev),
    };
  };
  const canvas = createPointerCanvas(400, 800);
  const steerPad = makeBtn(160, 70);
  const steerLeftBtn = makeBtn(76, 70);
  const steerRightBtn = makeBtn(76, 70);
  const pedalPad = makeBtn(164, 72);
  const brakeBtn = makeBtn(72, 64);
  const boostBtn = makeBtn(84, 72);
  const input = createInputController({
    canvas,
    isRaceActive: () => true,
    initialSteeringMode: "touch",
  });
  input.attachTouchControls({
    steerPad,
    steerLeftBtn,
    steerRightBtn,
    pedalPad,
    brakeBtn,
    boostBtn,
  });

  const mkEv = (pointerId, clientX) => ({
    pointerId,
    clientX,
    clientY: 40,
    pointerType: "touch",
    preventDefault() {},
    stopPropagation() {},
  });

  // Press left half of steer pad -> -1, slide thumb to right half -> +1 seamlessly
  steerPad.dispatch("pointerdown", mkEv(1, 30));
  assert.equal(input.read().steering, -1);
  assert.equal(steerLeftBtn.classList.has("active"), true);
  assert.equal(steerRightBtn.classList.has("active"), false);

  let prevented = false;
  steerPad.dispatch("touchstart", {
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  steerPad.dispatch("lostpointercapture", { ...mkEv(1, 30), target: steerLeftBtn });
  steerPad.dispatch("pointermove", mkEv(1, 82));
  assert.equal(input.read().steering, -1);

  steerPad.dispatch("pointermove", mkEv(1, 130));
  assert.equal(input.read().steering, 1);
  assert.equal(steerLeftBtn.classList.has("active"), false);
  assert.equal(steerRightBtn.classList.has("active"), true);

  // Trail-brake while steering right, then slide right thumb straight into ERS on corner exit!
  pedalPad.dispatch("pointerdown", mkEv(2, 30));
  assert.equal(input.read().steering, 1);
  assert.equal(input.read().brake, 1);
  assert.equal(input.read().boost, false);
  assert.equal(brakeBtn.classList.has("active"), true);

  pedalPad.dispatch("pointermove", mkEv(2, 130));
  assert.equal(input.read().steering, 1);
  assert.equal(input.read().brake, 0);
  assert.equal(input.read().boost, true);
  assert.equal(brakeBtn.classList.has("active"), false);
  assert.equal(boostBtn.classList.has("active"), true);

  // Release both rockers
  steerPad.dispatch("pointerup", mkEv(1, 130));
  pedalPad.dispatch("pointerup", mkEv(2, 130));
  assert.equal(input.read().steering, 0);
  assert.equal(input.read().brake, 0);
  assert.equal(input.read().boost, false);

  input.destroy();
});

test("horizontal analog stick provides proportional steering with deadzone and simultaneous pedals", () => {
  const makeEl = (width = 180, height = 70) => {
    const listeners = new Map();
    const classes = new Set();
    return {
      style: { transform: "" },
      classList: {
        toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
        has: (name) => classes.has(name),
      },
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type) => listeners.delete(type),
      getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
      setPointerCapture: () => {},
      dispatch: (type, ev) => listeners.get(type)?.(ev),
    };
  };
  const canvas = createPointerCanvas(390, 844);
  const analogPad = makeEl(200, 70);
  const analogKnob = makeEl(52, 52);
  const pedalPad = makeEl(164, 72);
  const brakeBtn = makeEl(72, 64);
  const boostBtn = makeEl(84, 72);

  const input = createInputController({
    canvas,
    isRaceActive: () => true,
    initialSteeringMode: "analog",
  });
  input.attachTouchControls({ analogPad, analogKnob, pedalPad, brakeBtn, boostBtn });

  const mk = (pointerId, clientX) => ({
    pointerId,
    clientX,
    clientY: 35,
    pointerType: "touch",
    preventDefault() {},
    stopPropagation() {},
  });

  // Inside 6% center deadzone -> 0 steering
  analogPad.dispatch("pointerdown", mk(1, 102));
  assert.equal(input.read().steering, 0);
  assert.equal(analogPad.classList.has("active"), true);

  // Mid-right pull -> smooth proportional steering (between 0.25 and 0.65)
  analogPad.dispatch("pointermove", mk(1, 138));
  const mid = input.read().steering;
  assert.ok(mid > 0.25 && mid < 0.65, `expected proportional mid steer, got ${mid}`);
  assert.ok(analogKnob.style.transform.includes("translateX("));

  // Full-left lock while holding ERS with right thumb
  analogPad.dispatch("pointermove", mk(1, 10));
  pedalPad.dispatch("pointerdown", mk(2, 130));
  assert.equal(input.read().steering, -1);
  assert.equal(input.read().boost, true);
  assert.equal(analogKnob.classList.has("full"), true);

  // Releasing analog snaps steering back to neutral without dropping ERS
  analogPad.dispatch("pointerup", mk(1, 10));
  assert.equal(input.read().steering, 0);
  assert.equal(input.read().boost, true);
  assert.equal(analogKnob.style.transform, "");

  pedalPad.dispatch("pointerup", mk(2, 130));
  input.destroy();
});

test("button and analog modes ignore full-screen canvas brake/steer/ERS zones and clear on mode switch", () => {
  const canvas = createPointerCanvas(390, 844);
  const input = createInputController({
    canvas,
    isRaceActive: () => true,
    initialSteeringMode: "touch",
  });
  input.attachTouchControls({});

  const touchEv = (pointerId, clientX) => ({
    pointerId,
    clientX,
    clientY: 700,
    pointerType: "touch",
    preventDefault() {},
  });

  // In button mode, missing the steer button on left/center/right canvas must NOT brake, steer, or boost
  canvas.dispatch("pointerdown", touchEv(1, 50));
  assert.equal(input.read().brake, 0);
  canvas.dispatch("pointerdown", touchEv(2, 195));
  canvas.dispatch("pointermove", touchEv(2, 120));
  assert.equal(input.read().steering, 0);
  canvas.dispatch("pointerdown", touchEv(3, 340));
  assert.equal(input.read().boost, false);

  // Same in analog mode
  input.setSteeringMode("analog");
  canvas.dispatch("pointerdown", touchEv(4, 40));
  canvas.dispatch("pointerdown", touchEv(5, 340));
  assert.equal(input.read().brake, 0);
  assert.equal(input.read().boost, false);

  // Switching to tilt enables screen zones; switching back to touch clears held brake immediately
  input.setSteeringMode("tilt");
  canvas.dispatch("pointerdown", touchEv(6, 40));
  assert.equal(input.read().brake, 1);
  input.setSteeringMode("touch");
  assert.equal(input.read().brake, 0);

  // Rapid double-tap touchend on canvas is prevented on iOS Safari
  let prevented = 0;
  const tapEnd = () => ({
    cancelable: true,
    preventDefault() {
      prevented += 1;
    },
  });
  canvas.dispatch("touchend", tapEnd());
  canvas.dispatch("touchend", tapEnd());
  assert.equal(prevented, 1);

  input.destroy();
});

test("psytrance section map covers intro, groove, breakdown, build and peak cleanly", () => {
  const intro = getPsytranceSection(0);
  assert.equal(intro.name, "intro");
  assert.equal(intro.kick, true);
  assert.equal(intro.acid, false);

  const groove = getPsytranceSection(16);
  assert.equal(groove.name, "groove");
  assert.equal(groove.acid, true);
  assert.equal(groove.dropCrash, true);

  const breakdown = getPsytranceSection(32);
  assert.equal(breakdown.name, "breakdown");
  assert.equal(breakdown.kick, false);
  assert.equal(breakdown.arp, true);

  const build = getPsytranceSection(44);
  assert.equal(build.name, "build");
  assert.equal(build.riser, true);

  const breath = getPsytranceSection(47);
  assert.equal(breath.kick, false);
  assert.equal(breath.bass, false);

  const peak = getPsytranceSection(48);
  assert.equal(peak.name, "peak");
  assert.equal(peak.intensity, 1.0);
  assert.equal(peak.arp, true);
  assert.equal(peak.acid, true);
  assert.equal(peak.dropCrash, true);

  const wrapped = getPsytranceSection(64);
  assert.equal(wrapped.bar, 0);
  assert.equal(wrapped.name, "intro");

  const music = createPsytranceMusic({
    getContext: () => null,
    getNoiseBuffer: () => null,
    initialEnabled: true,
    initialMuted: false,
  });
  assert.equal(music.isEnabled(), true);
  assert.equal(music.setEnabled(false), false);
  assert.equal(music.isEnabled(), false);
  music.destroy();
});

test("music playlist includes four distinct complete tracks with independent BPM and keys", () => {
  assert.equal(MUSIC_TRACKS.length, 4);
  const bpms = new Set(MUSIC_TRACKS.map((t) => t.bpm));
  const keys = new Set(MUSIC_TRACKS.map((t) => t.key));
  const names = new Set(MUSIC_TRACKS.map((t) => t.name));
  assert.equal(bpms.size, 4);
  assert.equal(keys.size, 4);
  assert.equal(names.size, 4);
  const music = createPsytranceMusic({
    getContext: () => null,
    getNoiseBuffer: () => null,
  });
  const first = music.getTrackInfo();
  const second = music.nextTrack();
  assert.notEqual(first.id, second.id);
  assert.notEqual(first.bpm, second.bpm);
  music.destroy();
});

test("psytrance starts an audible welcome cue while unlocking a suspended context", () => {
  const audio = createSuspendedAudioContext();
  const music = createPsytranceMusic({
    getContext: () => audio.context,
    getNoiseBuffer: () => ({}),
    initialEnabled: true,
    initialMuted: false,
  });

  music.unlock();

  assert.ok(audio.getOscillatorStarts() > 0);
  music.destroy();
});

test("engine audio unlock returns running state, uses iOS playback mode, and resumes after visibility", async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const audioSession = { type: "auto" };
  let audioSessionTypeAtContextCreation = null;
  const context = createMockEngineAudioContext();
  const documentListeners = new Map();
  const document = {
    hidden: false,
    addEventListener(type, listener) {
      documentListeners.set(type, listener);
    },
    removeEventListener(type) {
      documentListeners.delete(type);
    },
  };
  class MockAudioContext {
    constructor() {
      audioSessionTypeAtContextCreation = audioSession.type;
      return context;
    }
  }

  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { audioSession },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: document,
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      AudioContext: MockAudioContext,
      addEventListener() {},
      removeEventListener() {},
    },
  });

  const audio = createEngineAudio();
  try {
    assert.equal(await audio.unlock(), true);
    assert.equal(audioSessionTypeAtContextCreation, "playback");
    assert.equal(context.state, "running");

    document.hidden = true;
    documentListeners.get("visibilitychange")();
    assert.equal(context.state, "suspended");

    document.hidden = false;
    documentListeners.get("visibilitychange")();
    assert.equal(context.state, "running");
  } finally {
    audio.destroy();
    restoreGlobalProperty("navigator", previousNavigator);
    restoreGlobalProperty("document", previousDocument);
    restoreGlobalProperty("window", previousWindow);
  }
});

test("driver tag prioritizes a visible ghost, expires and resets for a new race", () => {
  const label = {
    ownerDocument: { defaultView: { innerWidth: 844, innerHeight: 390 } },
    style: {},
    classList: { toggle() {} },
  };
  const tag = createDriverTag(
    label,
    (car) => car.point,
    () => "Dani",
  );
  const point = { x: 0, y: 0 };
  const race = {
    elapsedTime: 4,
    track: { length: 1000 },
    player: { s: 990 },
    cars: [{ id: "rival", name: "Kairo", number: 12, s: 5, point }],
  };
  tag.update(race, "racing");
  assert.equal(label.textContent, "#12  Kairo");
  race.ghostSample = { point };
  tag.update(race, "racing");
  assert.equal(label.textContent, "Dani · MELHOR VOLTA");
  race.elapsedTime += 3.1;
  tag.update(race, "racing");
  assert.equal(label.hidden, true);
  const challenge = { ...race, challenge: { name: "Ana" } };
  tag.update(challenge, "racing");
  assert.equal(label.textContent, "VS  Ana");
  tag.update(challenge, "paused");
  assert.equal(label.hidden, true);
});

test("menu camera runs pre-race broadcast shots (GRID, PISTA, RETA, DETALHE) and respects reducedMotion", () => {
  const rig = createChaseCamera();
  const car = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
  const frame = (dt) => {
    updateChaseCamera(rig, car, null, dt, 0, "menu");
    return rig.camera.position.clone();
  };
  const initial = frame(0);
  assert.equal(rig.showcaseShot.code, "CAM 01");
  assert.equal(rig.showcaseShot.label, "GRID");
  let afterMove = initial;
  for (let i = 0; i < 5; i++) afterMove = frame(0.1);
  assert.ok(afterMove.distanceTo(initial) > 0.1);

  // Advance into CAM 02 · PISTA (~6.5s)
  for (let i = 0; i < 62; i++) frame(0.1);
  assert.equal(rig.showcaseShot.code, "CAM 02");
  assert.equal(rig.showcaseShot.label, "PISTA");

  // Advance into CAM 03 · RETA (~12s)
  for (let i = 0; i < 56; i++) frame(0.1);
  assert.equal(rig.showcaseShot.code, "CAM 03");
  assert.equal(rig.showcaseShot.label, "RETA");

  // Advance into CAM 04 · DETALHE (~17s)
  for (let i = 0; i < 50; i++) frame(0.1);
  assert.equal(rig.showcaseShot.code, "CAM 04");
  assert.equal(rig.showcaseShot.label, "DETALHE");

  // Wrap cleanly back to CAM 01 · GRID after 21.5s cycle
  for (let i = 0; i < 46; i++) frame(0.1);
  assert.equal(rig.showcaseShot.code, "CAM 01");
  assert.equal(rig.showcaseShot.label, "GRID");

  rig.reducedMotion = { matches: true };
  const still = frame(0);
  assert.deepEqual(frame(0.1), still);
  assert.deepEqual(frame(0.1), still);
});
