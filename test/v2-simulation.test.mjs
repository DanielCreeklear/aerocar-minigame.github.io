import { enableAdaptivePace, stepAdaptivePace } from "../src/v2/ai/adaptive-pace.js";
import { planRivalTraffic } from "../src/v2/ai/traffic.js";
import { createRaceSession } from "../src/v2/game/session.js";
import { createTutorial } from "../src/v2/game/tutorial.js";
import { sampleCurvatureAtS } from "../src/v2/tracks/geometry.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createAuroraPrototypeTrack } from "../src/v2/tracks/aurora-prototype.js";
import { createPortMeridianTrack } from "../src/v2/tracks/port-meridian.js";
import { projectOntoTrack, sampleTrackAtS, trackCoordsToWorld } from "../src/v2/tracks/geometry.js";
import { createRace, stepRace, updateRubberBanding } from "../src/v2/simulation/race.js";
import {
  createVehicleState,
  resolveBarrierBoundary,
  stepVehicle,
} from "../src/v2/simulation/vehicle.js";
import { createTrack, listTrackDefinitions } from "../src/v2/tracks/index.js";
import { findLandmarkPlacement } from "../src/v2/rendering/track-landmark.js";
import { formatErsTag, speedCue } from "../src/v2/ui/hud.js";
import { resolveCarCollisions } from "../src/v2/simulation/collisions.js";
import { createGhostTracker } from "../src/v2/simulation/ghost.js";
import { applyDrivingAssist } from "../src/v2/simulation/driving-assist.js";
import { updateWheelSurface } from "../src/v2/tracks/wheel-surface.js";

const track = createAuroraPrototypeTrack();

test("track landmarks stay outside all road and runoff boundaries", () => {
  for (const { id } of listTrackDefinitions()) {
    const course = createTrack(id);
    const pos = findLandmarkPlacement(course);
    assert.ok(pos, `${id} should have a safe landmark position`);
    for (const sample of course.samples) {
      const distance = Math.hypot(pos.x - sample.position.x, pos.z - sample.position.z);
      assert.ok(distance > sample.width / 2 + Math.max(sample.runoffLeft, sample.runoffRight) + 9);
    }
  }
});

test("ERS keeps the charge visible and runoff is distinct from collision feedback", () => {
  assert.equal(formatErsTag({ ersEnergy: 0.53, isBoosting: true }), "ERS 53% · IMPULSO");
  assert.equal(formatErsTag({ ersEnergy: 0.53, isHarvesting: true }), "ERS 53% · RECARGA");
  assert.equal(speedCue({ surfaceType: "runoff" }), "offtrack");
  assert.equal(speedCue({ surfaceType: "runoff", wallHitTimer: 0.3 }), "impact");
});

test("wall collision feedback distinguishes light and hard impacts", () => {
  const sample = sampleTrackAtS(track, 20);
  function impact(outwardSpeed) {
    const car = createVehicleState({ id: "probe", teamId: "apex", track, startS: 20 });
    car.vx = sample.right.x * outwardSpeed + sample.tangent.x * 25;
    car.vz = sample.right.z * outwardSpeed + sample.tangent.z * 25;
    const projection = { sample, d: 20, wallHalfLeft: 15, wallHalfRight: 15 };
    resolveBarrierBoundary(car, projection);
    return car.hitBurstSeverity;
  }
  assert.ok(impact(4) < impact(16));
});

test("the front wing hits first and a head-on impact cannot create forward speed", () => {
  const sample = sampleTrackAtS(track, 95);
  const pos = trackCoordsToWorld(track, 95, 11);
  const car = createVehicleState({ id: "nose", teamId: "apex", track, startS: 95, startD: 11 });
  Object.assign(car, { yaw: pos.yaw + Math.PI / 2, vx: 38, vz: 0 });
  const projection = projectOntoTrack(track, car.x, car.z, car.trackIndex);
  assert.ok(projection.d + 0.98 < projection.wallHalfRight, "the centre-based test still clears");

  assert.equal(resolveBarrierBoundary(car, projection), "impact");
  const wallX = sample.position.x + sample.right.x * projection.wallHalfRight;
  assert.ok(Math.abs(car.hitContactX - wallX) < 0.06);
  assert.ok(Math.abs(car.vz) < 0.05, "no forward launch from the barrier");
  assert.ok(car.vx < 0 && Math.hypot(car.vx, car.vz) < 6);
});

test("an inside wheel climbs a kerb while the chassis centre is still on the asphalt", () => {
  const sample = track.samples.find((s) => s.kerbRight > 0.9);
  assert.ok(sample);
  const car = createVehicleState({
    id: "wheel",
    teamId: "apex",
    track,
    startS: sample.s + 3,
    startD: sample.width / 2 - 0.4,
  });
  car.speed = 25;
  const projection = projectOntoTrack(track, car.x, car.z, car.trackIndex);
  assert.equal(projection.surfaceType, "asphalt");
  assert.ok(updateWheelSurface(car, track, projection) > 0);
  assert.ok(car.wheelRoadHeight[1] > 0.05);
  assert.equal(car.wheelRoadHeight[0], 0);
});

function driverPolicy(car, mode) {
  const ahead = sampleTrackAtS(track, car.s + 22);
  const target = trackCoordsToWorld(track, car.s + 20, -ahead.curvature * 140, 0);
  const toYaw = Math.atan2(target.x - car.x, -(target.z - car.z));
  let yawErr = toYaw - car.yaw;
  while (yawErr > Math.PI) yawErr -= Math.PI * 2;
  while (yawErr < -Math.PI) yawErr += Math.PI * 2;

  const steering = Math.max(-1, Math.min(1, yawErr * 2.5));

  let minTargetSpeed = 110;
  let maxCurv = 0;
  for (const dist of [16, 32, 56, 86, 120]) {
    const s = sampleTrackAtS(track, car.s + dist);
    const absCurv = Math.abs(s.curvature);
    maxCurv = Math.max(maxCurv, absCurv);
    if (absCurv > 0.0022) {
      const cornerSpeed = Math.sqrt(21.0 / absCurv) + dist * 0.28;
      if (cornerSpeed < minTargetSpeed) minTargetSpeed = cornerSpeed;
    }
  }

  const shouldBrake = mode !== "steer" && car.speed > minTargetSpeed + 2;
  const isStraight = maxCurv < 0.0045;

  return {
    steering,
    throttle: shouldBrake ? 0 : 1,
    brake: shouldBrake ? 0.85 : 0,
    boost: mode === "attack" && isStraight && !shouldBrake,
    aeroMode: isStraight ? "X" : "Z",
  };
}

test("track geometry is closed, twist-free, and round-trips coordinates", () => {
  assert.ok(track.length > 1500 && track.length < 2500);
  const first = track.samples[0];
  const last = track.samples[track.samples.length - 1];
  const closureGap = Math.hypot(
    first.position.x - last.position.x,
    first.position.z - last.position.z,
  );
  assert.ok(closureGap < track.spacing * 1.5);

  for (const s of track.samples) {
    assert.ok(s.normal.y > 0.9, "track normal must stay upright without Frenet flips");
    assert.ok(Number.isFinite(s.curvature));
  }

  const probe = trackCoordsToWorld(track, 412.5, -3.2, 0);
  const proj = projectOntoTrack(track, probe.x, probe.z);
  assert.ok(Math.abs(proj.s - 412.5) < 0.5);
  assert.ok(Math.abs(proj.d - -3.2) < 0.25);
  assert.equal(proj.surfaceType, "asphalt");
});

test("idle player finishes behind active rivals without rubber-banding", () => {
  const race = createRace({ track, rivalCount: 3, totalLaps: 1, seed: 42 });
  const idleInput = { steering: 0, throttle: 0, brake: 0, boost: false, aeroMode: "Z" };

  for (let i = 0; i < 60 * 45; i++) {
    stepRace(race, idleInput, 1 / 60);
  }

  assert.equal(race.player.positionRank, 4);
  assert.ok(race.player.lap <= 1);
  assert.ok(race.standings[0].lap >= 1);
});

test("braking before corners beats steering-only and ERS attack beats braking-only", () => {
  function runSolo(style) {
    const car = createVehicleState({
      id: "solo",
      name: "Apex",
      number: "07",
      teamId: "apex",
      isPlayer: true,
      track,
      startS: track.length - 12,
    });
    for (let f = 0; f < 60 * 70 && car.lap < 2; f++) {
      const input = driverPolicy(car, style);
      stepVehicle(car, input, track, 1 / 60, f / 60);
    }
    return car;
  }

  const steerOnly = runSolo("steer");
  const brakeTurn = runSolo("brake");
  const attackErs = runSolo("attack");

  assert.equal(steerOnly.lap, 2);
  assert.equal(brakeTurn.lap, 2);
  assert.equal(attackErs.lap, 2);
  assert.ok(
    brakeTurn.lastLapTime < steerOnly.lastLapTime,
    "braking before corners should be faster",
  );
  assert.ok(
    attackErs.lastLapTime < brakeTurn.lastLapTime,
    "ERS on straights should improve lap time",
  );
});

test("Mode X achieves higher straight top speed while Mode Z offers stronger cornering grip", () => {
  function straightSpeed(aeroMode) {
    const car = createVehicleState({
      id: "test",
      name: "Test",
      number: "99",
      teamId: "apex",
      track,
      startS: 0,
    });
    for (let i = 0; i < 60 * 4.2; i++) {
      stepVehicle(
        car,
        { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode },
        track,
        1 / 60,
        i / 60,
      );
    }
    return car.speed;
  }

  const vX = straightSpeed("X");
  const vZ = straightSpeed("Z");
  assert.ok(vX > vZ + 5, `Mode X (${vX.toFixed(1)}) should exceed Mode Z (${vZ.toFixed(1)})`);
});

test("runoff slows vehicle and car-to-car collisions resolve overlap cleanly", () => {
  const carA = createVehicleState({
    id: "a",
    name: "A",
    number: "01",
    teamId: "apex",
    track,
    startS: 20,
    startD: 0,
  });
  const carB = createVehicleState({
    id: "b",
    name: "B",
    number: "02",
    teamId: "strada",
    track,
    startS: 20.5,
    startD: 0.4,
  });
  carA.vx = 10;
  carB.vx = -5;

  const contacts = resolveCarCollisions([carA, carB]);
  assert.equal(contacts, 1);
  const sep = Math.hypot(carA.x - carB.x, carA.z - carB.z);
  assert.ok(sep > 0.5);

  const offTrack = createVehicleState({
    id: "off",
    name: "Off",
    number: "03",
    teamId: "kairo",
    track,
    startS: 30,
    startD: 9.2,
  });
  for (let i = 0; i < 180; i++) {
    stepVehicle(
      offTrack,
      { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" },
      track,
      1 / 60,
      i / 60,
    );
  }
  assert.equal(offTrack.surfaceType, "runoff");
  assert.ok(offTrack.speed < 28, `runoff should cap speed, got ${offTrack.speed.toFixed(1)}`);
});

test("beginner driving assist guides runoff recovery and keeps PRO controls unchanged", () => {
  const car = createVehicleState({
    id: "player",
    name: "Player",
    number: "07",
    teamId: "apex",
    isPlayer: true,
    track,
    startS: 0,
    startD: 6,
  });
  car.surfaceType = "runoff";
  car.speed = 50;
  car.d = 6;

  const controls = { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" };
  const assisted = applyDrivingAssist(controls, car, track, "easy");
  assert.notEqual(assisted.steering, controls.steering);
  assert.equal(assisted.collisionAssist, 0.32);
  assert.equal(applyDrivingAssist(controls, car, track, "pro"), controls);
});

test("Arcade anticipates a lane departure and preserves an inward manual correction", () => {
  const sample = sampleTrackAtS(track, 0);
  const car = createVehicleState({
    id: "player",
    track,
    startS: 0,
    startD: sample.width * 0.5 - 0.4,
  });
  car.speed = 48;
  car.vx = sample.tangent.x * car.speed + sample.right.x * 5;
  car.vz = sample.tangent.z * car.speed + sample.right.z * 5;
  assert.equal(car.surfaceType, "asphalt");

  const controls = { steering: 0, brake: 0, throttle: 1, boost: false, aeroMode: "Z" };
  const arcade = applyDrivingAssist(controls, car, track, "easy");
  const guided = applyDrivingAssist(controls, car, track, "guided");
  assert.ok(arcade.steering < -0.08);
  assert.ok(guided.steering > arcade.steering);
  assert.equal(arcade.throttle, 1);
  const manual = { ...controls, steering: -0.9 };
  assert.equal(applyDrivingAssist(manual, car, track, "easy").steering, manual.steering);
});

test("rival follows a blocker when both lanes are occupied and commits to a clear pass", () => {
  // Put the blocker ahead across the start line, and a faster car approaching from behind.
  const rival = { id: "rival", s: 990, d: 0, speed: 50 };
  const front = { id: "front", s: 7, d: 0, speed: 36 };
  const left = { id: "left", s: 976, d: -3.2, speed: 68 };
  const right = { id: "right", s: 4, d: 3.2, speed: 40 };
  const cars = [rival, front, left, right];
  const blocked = planRivalTraffic(rival, cars, 1000, 5, 0, 0);
  assert.equal(blocked.mode, "follow");
  assert.equal(blocked.lane, 0);
  assert.ok(blocked.speedLimit < rival.speed);

  left.s = 930;
  const pass = planRivalTraffic(rival, cars, 1000, 5, 0.004, 0);
  assert.equal(pass.mode, "attack");
  assert.ok(pass.lane < -2.65);
  assert.equal(rival.aiPass.targetId, front.id);

  rival.s = 9;
  rival.d = pass.lane;
  assert.equal(planRivalTraffic(rival, cars, 1000, 5, 0.004, 1).lane, pass.lane);
  rival.s = 18;
  planRivalTraffic(rival, cars, 1000, 5, 0, 0);
  assert.equal(rival.aiPass, null);
});

test("beginner collision protection softens player impacts without changing rival collisions", () => {
  function playerImpactDelta(assist) {
    const player = createVehicleState({
      id: "player",
      name: "Player",
      number: "07",
      teamId: "apex",
      isPlayer: true,
      track,
      startS: 20,
    });
    const rival = createVehicleState({
      id: "rival",
      name: "Rival",
      number: "02",
      teamId: "strada",
      track,
      startS: 20.5,
      startD: 0.4,
    });
    player.vx = 10;
    rival.vx = -5;
    const before = { vx: player.vx, vz: player.vz };
    resolveCarCollisions([player, rival], { playerImpactAssist: assist });
    return Math.hypot(player.vx - before.vx, player.vz - before.vz);
  }

  assert.ok(playerImpactDelta(0.32) < playerImpactDelta(0));
});

test("seeded races are 100% deterministic for rematch verification", () => {
  const race1 = createRace({ track, rivalCount: 5, totalLaps: 1, seed: 777 });
  const race2 = createRace({ track, rivalCount: 5, totalLaps: 1, seed: 777 });
  const input = { steering: 0.1, throttle: 1, brake: 0, boost: true, aeroMode: "X" };

  for (let i = 0; i < 300; i++) {
    stepRace(race1, input, 1 / 60);
    stepRace(race2, input, 1 / 60);
  }

  assert.equal(race1.player.x, race2.player.x);
  assert.equal(race1.player.z, race2.player.z);
  assert.equal(race1.standings[0].id, race2.standings[0].id);
});

test("F1 2026 Overtake Mode unlocks within 1s behind rival and harvesting flags braking regen", () => {
  const race = createRace({ track, rivalCount: 1, totalLaps: 1, seed: 10 });
  for (let i = 0; i < 60 * 4; i++) {
    stepRace(race, { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "X" }, 1 / 60);
  }
  assert.equal(race.player.overtakeReady || race.standings[1].overtakeReady, true);

  const brakingCar = createVehicleState({
    id: "b",
    name: "B",
    number: "07",
    teamId: "apex",
    track,
    startS: 0,
  });
  brakingCar.vx = 0;
  brakingCar.vz = -60;
  brakingCar.ersEnergy = 0.5;
  stepVehicle(
    brakingCar,
    { steering: 0, throttle: 0, brake: 0.9, boost: false, aeroMode: "Z" },
    track,
    1 / 60,
    1.0,
  );
  assert.equal(brakingCar.isHarvesting, true);
  assert.ok(brakingCar.ersEnergy > 0.5);
  assert.ok(brakingCar.brakeHeat > 0);
});

test("GhostTracker records best lap and APEX X triggers on corner-exit Z->X switch", () => {
  const ghost = createGhostTracker();
  const c = createVehicleState({
    id: "g",
    name: "G",
    number: "07",
    teamId: "apex",
    track,
    startS: 10,
  });
  for (let i = 0; i < 15; i++) {
    c.x += 1;
    ghost.record(c, i * 0.1, 0.1);
  }
  ghost.onLapCompleted(25.0);
  assert.equal(ghost.hasGhost(), true);
  const sample = ghost.sampleAt(0.25);
  assert.ok(sample && Math.abs(sample.x - (c.x - 11.5)) < 1.5);

  const car = createVehicleState({
    id: "x",
    name: "X",
    number: "07",
    teamId: "apex",
    track,
    startS: 0,
  });
  car.aeroMode = "Z";
  car.cornerMemoryTimer = 0.6;
  car.steerInput = 0.05;
  car.ersEnergy = 0.5;
  stepVehicle(
    car,
    { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "X" },
    track,
    1 / 60,
    2.0,
  );
  assert.ok(car.apexXFlashTimer > 0.5);
  assert.ok(car.ersEnergy > 0.52);
});

test("stepRace emits per-tick events including lap completion and sector splits", () => {
  const race = createRace({ track, rivalCount: 1, totalLaps: 1, seed: 42 });
  const collected = [];
  for (let f = 0; f < 60 * 45 && !race.player.finished; f++) {
    const input = driverPolicy(race.player, "attack");
    stepRace(race, input, 1 / 60);
    if (race.events.length > 0) {
      collected.push(...race.events.map((e) => ({ ...e })));
    }
  }
  assert.ok(collected.some((e) => e.type === "sector_split"));
  assert.ok(collected.some((e) => e.type === "lap_completed" && e.isPlayer));
  assert.ok(collected.some((e) => e.type === "car_finished" && e.isPlayer));
});

test("nose-first barrier impacts deflect along track tangent without soft-locking", () => {
  const car = createVehicleState({
    id: "wall-test",
    name: "Apex",
    number: "07",
    teamId: "apex",
    isPlayer: true,
    track,
    startS: 40,
    startD: 9.5,
  });
  // Point nose almost perpendicular into the right barrier at speed
  car.yaw = Math.PI * 0.45;
  car.vx = Math.sin(car.yaw) * 45;
  car.vz = -Math.cos(car.yaw) * 45;

  const startS = car.s;
  for (let i = 0; i < 120; i++) {
    stepVehicle(
      car,
      { steering: -0.5, throttle: 1, brake: 0, boost: false, aeroMode: "Z" },
      track,
      1 / 60,
      i / 60,
    );
  }

  assert.ok(car.speed > 10, `car should deflect and keep moving, got ${car.speed.toFixed(1)} m/s`);
  assert.ok(car.s > startS + 10, `car should progress forward along track, s=${car.s.toFixed(1)}`);
});

test("tunnel walls enforce solid collision matching the 3D tunnel width", () => {
  const tunnelSample = track.samples.find((s) => s.surface === "tunnel");
  assert.ok(tunnelSample, "Aurora track must include a tunnel section");

  const car = createVehicleState({
    id: "tunnel-test",
    name: "Apex",
    number: "07",
    teamId: "apex",
    isPlayer: true,
    track,
    startS: tunnelSample.s + 12,
    startD: 7.5,
  });
  // Push hard into the right tunnel wall
  car.yaw += 0.35;
  car.vx = Math.sin(car.yaw) * 45;
  car.vz = -Math.cos(car.yaw) * 45;

  let hitWallCount = 0;
  for (let i = 0; i < 30; i++) {
    const res = stepVehicle(
      car,
      { steering: 1, throttle: 1, brake: 0, boost: false, aeroMode: "Z" },
      track,
      1 / 60,
      i / 60,
    );
    if (res.hitWall) hitWallCount += 1;
    assert.ok(
      Math.abs(car.d) <= 9.2,
      `car must not clip through tunnel wall (|d| <= 9.2), got d=${car.d.toFixed(2)}`,
    );
  }
  assert.ok(hitWallCount > 0, "car driving into tunnel wall must trigger barrier collision");
});

test("fair rubber-banding only engages for an active player and keeps pack competitive", () => {
  const race = createRace({ track, rivalCount: 3, totalLaps: 2, seed: 99 });
  race.elapsedTime = 12;
  race.player.speed = 65;
  race.player.lap = 0;
  race.player.s = 200;
  race.cars[0].lap = 0;
  race.cars[0].s = 360; // far ahead
  race.cars[1].lap = 0;
  race.cars[1].s = 40; // far behind

  // Idle input keeps every rival strictly neutral (1.0)
  for (let i = 0; i < 40; i++) {
    updateRubberBanding(race, { throttle: 0, brake: 0, steering: 0 });
  }
  assert.equal(race.cars[0].aiPaceFactor, 1.0);
  assert.equal(race.cars[1].aiPaceFactor, 1.0);

  // Active racing gently eases car far ahead and lifts car far behind
  for (let i = 0; i < 80; i++) {
    updateRubberBanding(race, { throttle: 1, brake: 0, steering: 0 });
  }
  assert.ok(
    race.cars[0].aiPaceFactor < 0.99,
    `expected lead ease, got ${race.cars[0].aiPaceFactor}`,
  );
  assert.ok(
    race.cars[1].aiPaceFactor > 1.01,
    `expected chase boost, got ${race.cars[1].aiPaceFactor}`,
  );
});

test("adaptive pace uses a saved profile while keeping a stock grid without evidence", () => {
  const grid = (history) => {
    const race = createRace({ track, rivalCount: 2 });
    enableAdaptivePace(race, history);
    return race;
  };
  assert.equal(grid().cars[0].aiAdaptivePace, 1);
  assert.equal(grid([[0.86]]).cars[0].aiAdaptivePace, 1);
  assert.ok(grid([[0.86], [0.91], [0.89]]).cars[0].aiAdaptivePace > 1.08);
  assert.ok(grid([[1.22], [1.27], [1.25]]).cars[0].aiAdaptivePace < 0.86);
  assert.equal(grid([[1], [1], [1, 1, 2]]).cars[0].aiAdaptivePace, 1);
});

test("a blocked sector does not train the grid and a persistent gap moves one rival", () => {
  const race = createRace({ track, rivalCount: 2 });
  enableAdaptivePace(race, [[1], [1], [1]]);
  const [rival, other, player] = race.cars;
  const { gates, samples } = race.adaptivePace;
  const active = { throttle: 1 };
  function place(time, distances) {
    race.elapsedTime = time;
    race.cars.forEach((car, index) => {
      const distance = distances[index];
      car.lap = distance < 0 ? 0 : 1;
      car.s = distance < 0 ? track.length + distance : distance;
      car.speed = 45;
    });
    stepAdaptivePace(race, active, 1 / 60);
  }

  place(2, [0.2, 0.2, 0.2]);
  place(11, [gates[1] + 1, gates[1] + 60, gates[1] - 120]);
  player.lastWallContactTime = 12;
  place(14, [gates[1] + 130, gates[1] + 170, gates[1] + 1]);
  assert.equal(samples.length, 0);
  assert.equal(rival.aiAdaptivePace, 1, "a single lost sector should not change the rival");
  place(20, [gates[2] + 1, gates[2] + 80, gates[2] - 150]);
  place(24, [gates[2] + 130, gates[2] + 200, gates[2] + 1]);
  assert.deepEqual(samples.map(({ sector }) => sector), [1]);
  assert.ok(rival.aiAdaptivePace < 1);
  assert.equal(other.aiAdaptivePace, 1);
  assert.equal(race.adaptivePace.baseTarget, 1);
});

test("car-to-car rear-quarter contact applies angular yaw kick and scraping friction", () => {
  const a = createVehicleState({
    id: "a",
    name: "A",
    number: "01",
    teamId: "apex",
    track,
    startS: 100,
    startD: -0.9,
  });
  const b = createVehicleState({
    id: "b",
    name: "B",
    number: "02",
    teamId: "vector",
    track,
    startS: 101.6,
    startD: 0.7,
  });
  a.vx = 6;
  a.vz = -55;
  b.vx = -6;
  b.vz = -42;
  const prevYawA = a.yaw;
  const contacts = resolveCarCollisions([a, b]);
  assert.equal(contacts, 1);
  assert.notEqual(a.yaw, prevYawA, "off-center contact must induce slight physical yaw kick");
  assert.ok(a.carHitTimer > 0 && b.carHitTimer > 0);
});

test("Port Meridian circuit closes cleanly with upright normals and valid projection", () => {
  const pm = createPortMeridianTrack();
  assert.equal(pm.id, "port-meridian");
  assert.ok(pm.length > 1400 && pm.length < 2400, `expected length in range, got ${pm.length}`);
  const first = pm.samples[0];
  const last = pm.samples[pm.samples.length - 1];
  const gap = Math.hypot(
    first.position.x - last.position.x,
    first.position.y - last.position.y,
    first.position.z - last.position.z,
  );
  assert.ok(gap < pm.spacing * 1.5, `expected closed loop seam < ${pm.spacing * 1.5}m, got ${gap}`);

  for (const s of pm.samples) {
    assert.ok(s.normal.y > 0.9, `expected upright normal, got ${s.normal.y}`);
    assert.ok(Number.isFinite(s.curvature));
  }
  const world = trackCoordsToWorld(pm, pm.length * 0.42, 2.5, 0);
  const proj = projectOntoTrack(pm, world.x, world.z, world.sample.index);
  assert.ok(Math.abs(proj.d - 2.5) < 0.25);
});

test("APEX X exit grants upgraded ERS bonus and instant forward thrust impulse", () => {
  const car = createVehicleState({
    id: "apex-x",
    name: "Apex",
    number: "07",
    teamId: "apex",
    isPlayer: true,
    track,
    startS: 0,
  });
  car.aeroMode = "Z";
  car.cornerMemoryTimer = 0.7;
  car.steerInput = 0.04;
  car.ersEnergy = 0.5;
  car.vx = 0;
  car.vz = -50;
  car.speed = 50;

  stepVehicle(
    car,
    { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "X" },
    track,
    1 / 60,
    1.0,
  );
  assert.ok(car.apexXFlashTimer > 0.9, `expected extended flash timer, got ${car.apexXFlashTimer}`);
  assert.ok(car.ersEnergy >= 0.57, `expected +0.08 ERS bonus, got ${car.ersEnergy}`);
  assert.ok(car.speed > 53.0, `expected instant forward thrust impulse, got ${car.speed}`);
});

test("car-to-car collision records contact point, emits car_hit event, applies hitYawVel, and resolves 3-car pileup", () => {
  const c1 = createVehicleState({
    id: "c1",
    name: "A",
    number: "01",
    teamId: "apex",
    isPlayer: true,
    track,
    startS: 50,
    startD: -1.1,
  });
  const c2 = createVehicleState({
    id: "c2",
    name: "B",
    number: "02",
    teamId: "strada",
    track,
    startS: 50,
    startD: 0.0,
  });
  const c3 = createVehicleState({
    id: "c3",
    name: "C",
    number: "03",
    teamId: "kairo",
    track,
    startS: 50,
    startD: 1.1,
  });
  c1.vx = 9;
  c1.vz = -40;
  c2.vx = 0;
  c2.vz = -40;
  c3.vx = -9;
  c3.vz = -40;

  const events = [];
  const touched = new Set();
  const contacts = resolveCarCollisions([c1, c2, c3], { outEvents: events, touchedCars: touched });
  assert.ok(contacts >= 2, `expected multi-car contacts, got ${contacts}`);
  assert.ok(touched.size === 3, "all three cars should be marked touched");
  assert.ok(
    events.some((e) => e.type === "car_hit" && e.isPlayer),
    "should emit car_hit event",
  );
  assert.ok(c1.hitBurstSeq >= 1 && Number.isFinite(c1.hitBurstX), "should record impact burst pos");
  assert.ok(Number.isFinite(c1.hitYawVel), "hitYawVel must be finite");
  assert.ok(
    Math.hypot(c1.x - c3.x, c1.z - c3.z) > 2.2,
    "outer cars must separate cleanly in 3-car pack",
  );
});

test("parallel barrier scrape sets isWallScraping with exact contact point without spamming hit bursts", () => {
  const car = createVehicleState({
    id: "scrape",
    name: "Apex",
    number: "07",
    teamId: "apex",
    isPlayer: true,
    track,
    startS: 60,
    startD: 12.6,
  });
  car.vx = 0;
  car.vz = -45;
  car.speed = 45;

  let scrapedFrames = 0;
  let maxScrapeInt = 0;
  for (let i = 0; i < 20; i++) {
    stepVehicle(
      car,
      { steering: 1.0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" },
      track,
      1 / 60,
      i / 60,
    );
    if (car.isWallScraping) {
      scrapedFrames += 1;
      maxScrapeInt = Math.max(maxScrapeInt, car.wallScrapeIntensity);
    }
  }

  assert.ok(
    scrapedFrames >= 8,
    `barrier rub should trigger continuous isWallScraping, got ${scrapedFrames}`,
  );
  assert.ok(maxScrapeInt > 0.2, "scrape intensity should scale with speed");
  assert.ok(Number.isFinite(car.hitContactX) && Number.isFinite(car.hitContactZ));
  assert.ok(
    car.hitBurstSeq <= 4,
    `hitBurstSeq should be cooldown-gated rather than spamming every tick, got ${car.hitBurstSeq}`,
  );
});

test("stepRace re-clamps cars shoved sideways near tunnel walls so nobody clips through", () => {
  const tunnelSample = track.samples.find((s) => s.surface === "tunnel");
  assert.ok(tunnelSample, "Aurora track must include a tunnel section");
  const race = createRace({ track, rivalCount: 1, totalLaps: 1, seed: 42 });
  const [rival, player] = race.cars;

  const pPos = trackCoordsToWorld(track, tunnelSample.s + 16, 6.2, 0);
  const rPos = trackCoordsToWorld(track, tunnelSample.s + 16, 8.2, 0);
  Object.assign(player, {
    x: pPos.x,
    y: pPos.y,
    z: pPos.z,
    yaw: pPos.yaw,
    s: pPos.sample.s,
    d: 6.2,
    trackIndex: pPos.sample.index,
    vx: Math.sin(pPos.yaw) * 45 + Math.cos(pPos.yaw) * 14,
    vz: -Math.cos(pPos.yaw) * 45 + Math.sin(pPos.yaw) * 14,
    speed: 47,
  });
  Object.assign(rival, {
    x: rPos.x,
    y: rPos.y,
    z: rPos.z,
    yaw: rPos.yaw,
    s: rPos.sample.s,
    d: 8.2,
    trackIndex: rPos.sample.index,
    vx: Math.sin(rPos.yaw) * 40,
    vz: -Math.cos(rPos.yaw) * 40,
    speed: 40,
  });

  stepRace(race, { steering: 0.8, throttle: 1, brake: 0, boost: false, aeroMode: "Z" }, 1 / 60);
  assert.ok(
    Math.abs(rival.d) <= 9.25,
    `rival shoved into tunnel wall must stay clamped inside, got d=${rival.d.toFixed(2)}`,
  );
  assert.ok(
    race.events.some((e) => e.type === "car_hit"),
    "stepRace must emit car_hit event on contact",
  );
});

test("driving school waits on both tracks without finishing, hitting walls or writing records", () => {
  for (const circuit of [track, createPortMeridianTrack()]) {
    const session = createRaceSession({
      track: circuit,
      initialMode: "practice",
      recordsRepo: { recordFinish: () => assert.fail("tutorial wrote a record") },
    });
    const race = session.startCountdown({ tutorial: true });
    const steps = [];
    let done = false;
    const advance = createTutorial(
      (index, success) => {
        if (success) steps.push(index);
      },
      () => {
        done = true;
      },
    );
    const idle = { steering: 0, brake: 0, boost: false, aeroMode: "Z" };
    function drive(input, frames) {
      for (let i = 0; i < frames && !done; i++) {
        const controls = advance({ ...idle, ...input }, race, 1 / 60);
        if (controls) session.stepFixed(controls, 1 / 60);
        assert.equal(race.player.wallHitTimer, 0);
        assert.ok(race.player.speed < 72);
      }
    }
    drive({}, 60 * 220);
    assert.equal(session.getPhase(), "racing");
    assert.equal(race.cars.length, 1);
    assert.deepEqual(steps, []);
    for (const input of [
      { steering: 1, aeroActionCount: 0 },
      { aeroMode: "X", aeroActionCount: 1 },
      { boost: true, aeroActionCount: 1 },
      { brake: 1, aeroActionCount: 1 },
    ]) {
      drive(input, 110);
    }
    drive({ aeroActionCount: 1 }, 200);
    assert.deepEqual(steps, [0, 1, 2, 3], "automatic Z must not complete the lesson");
    drive({ aeroMode: "X", aeroActionCount: 2 }, 5);
    drive({ aeroMode: "Z", aeroActionCount: 3 }, 110);
    assert.deepEqual(steps, [0, 1, 2, 3, 4]);
    assert.equal(done, true);
  }
});

test("lightweight curvature matches 3D sampling across the lap seam", () => {
  for (const distance of [-13, 0, 38.4, track.length, track.length + 5]) {
    assert.equal(sampleCurvatureAtS(track, distance), sampleTrackAtS(track, distance).curvature);
  }
});

test("tutorial rolls forward and pauses contextually until player triggers the action", () => {
  const session = createRaceSession({ track, initialMode: "practice" });
  const race = session.startCountdown({ tutorial: true });
  const waitingSteps = [];
  const advance = createTutorial(
    (step, success, waiting) => {
      if (waiting && !success) waitingSteps.push(step);
    },
    () => {},
  );
  const idle = { steering: 0, brake: 0, boost: false, aeroMode: "Z" };
  let paused = false;
  for (let i = 0; i < 60 * 3; i++) {
    const out = advance(idle, race, 1 / 60);
    if (out === null && race.lessonWaiting) {
      paused = true;
      break;
    }
    session.stepFixed(out, 1 / 60);
  }
  assert.ok(paused, "tutorial must pause on the contextual cue");
  assert.deepEqual(waitingSteps, [0]);
  const resumed = advance({ ...idle, steering: 1 }, race, 1 / 60);
  assert.ok(resumed !== null, "tutorial must resume immediately on the right control");
  assert.equal(race.lessonWaiting, false);
});

test("tutorial preserves steering and a neutral line away from the track center", () => {
  const session = createRaceSession({ track, initialMode: "practice" });
  const race = session.startCountdown({ tutorial: true });
  const advance = createTutorial(
    () => {},
    () => {},
  );
  const pos = trackCoordsToWorld(track, 110, 5);
  const speed = 16;
  Object.assign(race.player, {
    ...pos,
    s: 110,
    d: 5,
    speed,
    vx: Math.sin(pos.yaw) * speed,
    vz: -Math.cos(pos.yaw) * speed,
  });
  const idle = { steering: 0, brake: 0, boost: false, aeroMode: "Z" };

  assert.equal(advance(idle, race, 1 / 60).steering, 0);
  assert.equal(advance({ ...idle, steering: -0.5 }, race, 1 / 60).steering, -0.5);
});

test("tutorial accepts reaching the target lane after releasing the steering button", () => {
  const session = createRaceSession({ track, initialMode: "practice" });
  const race = session.startCountdown({ tutorial: true });
  const passed = [];
  const advance = createTutorial(
    (step, success) => {
      if (success) passed.push(step);
    },
    () => {},
  );
  const idle = { steering: 0, brake: 0, boost: false, aeroMode: "Z" };
  for (let i = 0; i < 50; i++) advance(idle, race, 1 / 60);
  advance({ ...idle, steering: 1 }, race, 1 / 60);
  race.player.d = 2;
  advance(idle, race, 1 / 60);
  assert.deepEqual(passed, [0]);
});

test("new mechanic-focused tracks close cleanly with upright normals and distinct profiles", async () => {
  const { createTrack, listTrackDefinitions } = await import("../src/v2/tracks/index.js");
  const defs = listTrackDefinitions();
  const ids = ["hyperion-flats", "serra-apice", "helios-arena"];
  for (const id of ids) {
    assert.ok(
      defs.some((d) => d.id === id),
      `catalog must expose ${id}`,
    );
    const circuit = createTrack(id);
    assert.equal(circuit.id, id);
    assert.ok(circuit.length > 1400, `${id} should be a full racing circuit`);
    let maxErr = 0;
    for (let i = 0; i < circuit.samples.length; i += 8) {
      const sp = circuit.samples[i];
      assert.ok(sp.normal.y > 0.99, `${id} normal must stay upright`);
      const world = trackCoordsToWorld(circuit, sp.s, 1.5, 0);
      const proj = projectOntoTrack(circuit, world.x, world.z, sp.index);
      maxErr = Math.max(maxErr, Math.abs(proj.d - 1.5));
    }
    assert.ok(maxErr < 0.05, `${id} projection error too large: ${maxErr}`);
  }
  const hyperion = createTrack("hyperion-flats");
  const serra = createTrack("serra-apice");
  assert.ok(hyperion.length > serra.length, "Hyperion Flats should be longer than Serra do Ápice");
});

test("APEX X preserves speed burst above maxSpeedX when actively boosting", () => {
  const car = createVehicleState({
    id: "apex-boost",
    name: "Apex",
    number: "07",
    teamId: "apex",
    isPlayer: true,
    track,
    startS: 0,
  });
  car.aeroMode = "Z";
  car.cornerMemoryTimer = 0.7;
  car.steerInput = 0;
  car.ersEnergy = 0.8;
  car.vx = 0;
  car.vz = -89.5;
  car.speed = 89.5;

  stepVehicle(
    car,
    { steering: 0, throttle: 1, brake: 0, boost: true, aeroMode: "X" },
    track,
    1 / 60,
    1.0,
  );
  assert.ok(car.apexXFlashTimer > 0.9, "APEX X should trigger while boosting");
  assert.ok(
    car.speed > 91.5,
    `expected APEX X impulse above 90 m/s maxSpeedX while boosting, got ${car.speed}`,
  );
});

test("rear-end bump-draft impulse favors the car ahead regardless of array ordering", () => {
  function runOrder(aheadFirst) {
    const ahead = createVehicleState({
      id: "ahead",
      name: "Ahead",
      number: "01",
      teamId: "apex",
      isPlayer: false,
      track,
      startS: 103.6,
      startD: 0,
    });
    const behind = createVehicleState({
      id: "behind",
      name: "Behind",
      number: "02",
      teamId: "solare",
      isPlayer: false,
      track,
      startS: 100.0,
      startD: 0,
    });
    ahead.vx = Math.sin(ahead.yaw) * 50;
    ahead.vz = -Math.cos(ahead.yaw) * 50;
    behind.vx = Math.sin(behind.yaw) * 56;
    behind.vz = -Math.cos(behind.yaw) * 56;
    resolveCarCollisions(aheadFirst ? [ahead, behind] : [behind, ahead]);
    return {
      aheadSpeed: Math.hypot(ahead.vx, ahead.vz),
      behindSpeed: Math.hypot(behind.vx, behind.vz),
    };
  }
  const orderAB = runOrder(true);
  const orderBA = runOrder(false);
  assert.ok(
    Math.abs(orderAB.aheadSpeed - orderBA.aheadSpeed) < 1e-6,
    `expected symmetric ahead speed: ${orderAB.aheadSpeed} vs ${orderBA.aheadSpeed}`,
  );
  assert.ok(
    Math.abs(orderAB.behindSpeed - orderBA.behindSpeed) < 1e-6,
    `expected symmetric behind speed: ${orderAB.behindSpeed} vs ${orderBA.behindSpeed}`,
  );
  assert.ok(orderAB.aheadSpeed > 52, `expected forward bump-draft push on car ahead, got ${orderAB.aheadSpeed}`);
});

test("OVERDRIVE ignites when pressing ERS at >=80% charge and stays disabled in legacySurfacePhysics", async () => {
  const { stepPowertrain } = await import("../src/v2/simulation/powertrain.js");
  const car = createVehicleState({
    id: "od-test",
    name: "OD",
    number: "07",
    teamId: "apex",
    isPlayer: true,
    track,
    startS: 0,
  });
  car.ersEnergy = 0.72;
  const normal = stepPowertrain(car, 55, 0, true, 1 / 60);
  assert.equal(car.overdriveTimer, 0, "below 80% ERS should not trigger Overdrive");
  assert.equal(car.overdrivesUsed, 0);

  // Release boost, top up above 80%, then engage Overdrive
  stepPowertrain(car, 55, 0, false, 1 / 60);
  car.ersEnergy = 0.88;
  const od = stepPowertrain(car, 55, 0, true, 1 / 60);
  assert.ok(car.overdriveTimer > 2.0, "expected Overdrive timer to ignite at >=80% ERS");
  assert.equal(car.overdrivesUsed, 1);
  assert.ok(od.ersThrust > normal.ersThrust * 1.25, "Overdrive should deliver stronger thrust");
  assert.ok(od.boostCeiling > normal.boostCeiling + 3.0, "Overdrive should raise speed ceiling");

  // Legacy physics stays bit-exact without Overdrive
  const legacyCar = createVehicleState({
    id: "od-legacy",
    name: "Legacy",
    number: "07",
    teamId: "apex",
    isPlayer: true,
    track,
    startS: 0,
    legacySurfacePhysics: true,
  });
  legacyCar.ersEnergy = 1.0;
  stepPowertrain(legacyCar, 55, 0, true, 1 / 60);
  assert.equal(legacyCar.overdriveTimer, 0);
  assert.equal(legacyCar.overdrivesUsed, 0);
});

test("DUEL locks nearest rival ahead, harvests draft ERS, and rewards a clean overtake", () => {
  const race = createRace({ track, rivalCount: 1, totalLaps: 2, seed: 7 });
  const p = race.player;
  const rival = race.cars.find((c) => !c.isPlayer);
  const place = (car, idx, d, speed) => {
    const sm = track.samples[idx];
    car.lap = 1;
    car.s = sm.s;
    car.d = d;
    car.trackIndex = sm.index;
    car.x = sm.position.x + sm.right.x * d;
    car.y = sm.position.y + sm.right.y * d;
    car.z = sm.position.z + sm.right.z * d;
    car.yaw = Math.atan2(sm.tangent.x, -sm.tangent.z);
    car.vx = sm.tangent.x * speed;
    car.vz = sm.tangent.z * speed;
    car.speed = speed;
  };
  race.elapsedTime = 4.0;
  place(p, 20, 0, 62);
  place(rival, 28, 0.1, 45);
  p.ersEnergy = 0.4;
  p.lastWallContactTime = -10;

  // Step once to lock onto rival & draft
  stepRace(race, { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "X" }, 1 / 60);
  assert.equal(p.duelTargetId, rival.id);
  assert.ok(p.duelDraftCharge > 0, "expected slipstream draft charge behind locked rival");

  // Move player cleanly ahead of rival (within 38m pass window)
  place(p, 30, 0, 62);
  const ersBeforePass = p.ersEnergy;
  stepRace(race, { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "X" }, 1 / 60);
  assert.equal(p.duelsWon, 1, "cleanly passing locked rival should record a Duel Win");
  assert.ok(p.duelWinTimer > 1.0);
  assert.ok(p.ersEnergy > ersBeforePass + 0.15, "Duel Win should grant noticeable ERS surge");
  assert.ok(race.events.some((e) => e.type === "duel_won"));
});

test("daily UTC challenge rotates deterministic weather modifiers across consecutive days", async () => {
  const { getDailyChallenge } = await import("../src/v2/config/daily.js");
  const base = Date.parse("2026-12-28T12:00:00Z");
  const dayMs = 86_400_000;
  const d0 = getDailyChallenge(base);
  const d1 = getDailyChallenge(base + dayMs);
  const d2 = getDailyChallenge(base + dayMs * 2);
  const d3 = getDailyChallenge(base + dayMs * 3);
  const seen = new Set([d0.modifier, d1.modifier, d2.modifier]);
  assert.equal(seen.size, 3, "three consecutive UTC days should cycle all 3 modifiers");
  assert.equal(d0.modifier, d3.modifier, "modifier rotation should wrap deterministically");
  assert.ok(d0.modifierLabel && ["storm", "clear", null].includes(d0.weather));
});

test("CLIP ZONE awards ERS and flow only when allowClipZone is true (disabled in time_trial)", async () => {
  const { getClipZoneSide } = await import("../src/v2/tracks/geometry.js");
  const apexSample = track.samples.find((s) => getClipZoneSide(s.curvature) !== 0);
  assert.ok(apexSample, "expected at least one sharp apex sample on aurora-prototype");
  const side = getClipZoneSide(apexSample.curvature);
  const insideD = side * (apexSample.width * 0.5 - 1.0);

  function runClip(allowClipZone) {
    const race = createRace({ track, rivalCount: 0, totalLaps: 1, seed: 7 });
    race.allowClipZone = allowClipZone;
    const p = race.player;
    p.s = apexSample.s;
    p.d = insideD;
    p.trackIndex = apexSample.index;
    p.x = apexSample.position.x + apexSample.right.x * insideD;
    p.y = apexSample.position.y + apexSample.right.y * insideD;
    p.z = apexSample.position.z + apexSample.right.z * insideD;
    p.yaw = Math.atan2(apexSample.tangent.x, -apexSample.tangent.z);
    p.vx = apexSample.tangent.x * 50;
    p.vz = apexSample.tangent.z * 50;
    p.speed = 50;
    p.ersEnergy = 0.4;
    stepRace(race, { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" }, 1 / 60);
    return { ers: p.ersEnergy, flash: p.clipZoneFlashTimer };
  }

  const off = runClip(false);
  const on = runClip(true);
  assert.equal(off.flash, 0, "time_trial / disabled clip zone must not trigger flash");
  assert.ok(on.flash > 0.5, "race clip zone should trigger flash timer");
  assert.ok(on.ers > off.ers + 0.06, `expected strong ERS gain from clip zone (${on.ers} vs ${off.ers})`);
});

test("approaching a tunnel portal from runoff blocks hull corners from clipping the tunnel wall", () => {
  const firstTunnelIdx = track.samples.findIndex((s) => s.surface === "tunnel");
  assert.ok(firstTunnelIdx > 2, "expected a tunnel section on aurora-prototype");
  const entry = track.samples[firstTunnelIdx];
  const justBefore = track.samples[firstTunnelIdx - 1];
  const car = createVehicleState({
    id: "portal-test",
    name: "Portal",
    number: "07",
    teamId: "apex",
    isPlayer: true,
    track,
    startS: justBefore.s,
    startD: 10.6,
  });
  car.yaw = Math.atan2(justBefore.tangent.x, -justBefore.tangent.z);
  car.vx = justBefore.tangent.x * 55;
  car.vz = justBefore.tangent.z * 55;
  car.speed = 55;
  stepVehicle(car, { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" }, track, 1 / 60, 1);
  // Car's front corners entering the tunnel should be clamped inside the 10.1m tunnel inner wall
  const rx = car.x - entry.position.x;
  const rz = car.z - entry.position.z;
  const dAfter = rx * entry.right.x + rz * entry.right.z;
  assert.ok(
    Math.abs(dAfter) < 9.9,
    `expected car clamped inside tunnel inner wall (|d| < 9.9m), got ${dAfter.toFixed(2)}m`,
  );
});

test("physical asphalt surface generates subtle deterministic micro-undulations and roadVibration", () => {
  const straight = track.samples[10];
  const car = createVehicleState({
    id: "bump-test",
    name: "Bump",
    number: "07",
    teamId: "apex",
    isPlayer: true,
    track,
    startS: straight.s,
    startD: 0,
  });
  car.vx = straight.tangent.x * 55;
  car.vz = straight.tangent.z * 55;
  car.speed = 55;
  stepVehicle(car, { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" }, track, 1 / 60, 1);
  assert.ok(
    car.wheelVisualBump.some((h) => Math.abs(h) > 0.001),
    `expected non-flat asphalt wheel visual bumps, got ${JSON.stringify(car.wheelVisualBump)}`,
  );
  assert.ok(car.roadVibration > 0, `expected positive roadVibration on asphalt, got ${car.roadVibration}`);
});

test("visualReplay highlight tracker jumps just before peak wheel-to-wheel boost/overtake moment", async () => {
  const { createVisualReplayBuffer } = await import("../src/v2/simulation/visual-replay.js");
  const buf = createVisualReplayBuffer();
  buf.reset("aurora-prototype", "race");
  const mkRace = (t, boost, ovt, nearRival, rank) => ({
    elapsedTime: t,
    cars: [
      { x: 0, y: 0, z: 0, yaw: 0, speed: 70, isPlayer: true, isBoosting: boost, overtakeReady: ovt, positionRank: rank },
      { x: nearRival ? 3 : 80, y: 0, z: 0, yaw: 0, speed: 68, isPlayer: false, positionRank: 2 },
    ],
  });
  for (let i = 0; i < 40; i++) {
    const t = i * 0.5;
    const isPeak = t === 12.0;
    buf.snapshot(mkRace(t, isPeak, isPeak, isPeak, isPeak ? 1 : 2));
  }
  const hl = buf.getHighlightTime();
  assert.ok(hl >= 9.0 && hl <= 10.0, `expected highlight lead-in near 9.4s (before 12s peak), got ${hl}`);
});

test("replay DIRECTOR freezes shot timer and camera cuts while paused, then resumes cutting on play", async () => {
  const { createChaseCamera, updateChaseCamera } = await import("../src/v2/rendering/camera-3d.js");
  const { createPortMeridianTrack } = await import("../src/v2/tracks/port-meridian.js");
  const track = createPortMeridianTrack();
  const rig = createChaseCamera(16 / 9);
  const car = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    roll: 0,
    s: 120,
    speed: 68,
    steerAngle: 0,
    slipAngle: 0,
    kerbIntensity: 0,
    isBoosting: false,
    isBraking: false,
    trackSurface: "asphalt",
  };
  updateChaseCamera(rig, car, track, 0.016, 10, "replay", null, {
    replayCamera: "director",
    replayPaused: false,
    replayReset: true,
  });
  const initialCam = rig.lastReplayCam;
  const initialAge = rig.replayDirector.age;
  const frozenX = rig.camera.position.x;
  const frozenZ = rig.camera.position.z;

  // Simulate 400 paused frames with non-zero dt passed defensively: camera and director timer MUST NOT advance
  for (let i = 0; i < 400; i++) {
    updateChaseCamera(rig, car, track, 0.033, 10, "replay", null, {
      replayCamera: "director",
      replayPaused: true,
      replayReset: false,
    });
  }
  assert.equal(rig.lastReplayCam, initialCam);
  assert.equal(rig.replayDirector.age, initialAge);
  assert.equal(rig.camera.position.x, frozenX);
  assert.equal(rig.camera.position.z, frozenZ);

  // Resume playback long enough for a cut to fire
  for (let i = 0; i < 160; i++) {
    updateChaseCamera(rig, car, track, 0.033, 10 + i * 0.033, "replay", null, {
      replayCamera: "director",
      replayPaused: false,
      replayReset: false,
    });
  }
  assert.notEqual(rig.lastReplayCam, initialCam);
});

test("arcade drift-charge fires exit mini-turbo surge + ERS + flow on straighten and stays disabled in legacySurfacePhysics", async () => {
  const { createPortMeridianTrack } = await import("../src/v2/tracks/port-meridian.js");
  const track = createPortMeridianTrack();

  const car = createVehicleState({
    id: "p",
    name: "Player",
    number: 7,
    teamId: "apex",
    isPlayer: true,
    track,
    startS: 100,
    startD: 0,
  });
  car.speed = 60;
  car.vx = Math.sin(car.yaw) * 60;
  car.vz = -Math.cos(car.yaw) * 60;
  car.ersEnergy = 0.5;
  car.driftCharge = 0.9; // deep charged slide
  car.steerInput = 0.1;
  const preSpeed = car.speed;
  const preErs = car.ersEnergy;
  stepVehicle(car, { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" }, track, 1 / 60, 5);
  assert.ok(car.speed > preSpeed + 2.0, `expected mini-turbo speed surge, got ${preSpeed} -> ${car.speed}`);
  assert.ok(car.ersEnergy > preErs + 0.08, `expected strong mini-turbo ERS bonus, got ${preErs} -> ${car.ersEnergy}`);
  assert.equal(car.driftCharge, 0);
  assert.ok(car.apexXFlashTimer > 0.5, "deep mini-turbo exit should trigger visual burst flash");

  const legacyCar = createVehicleState({
    id: "l",
    name: "Legacy",
    number: 7,
    teamId: "apex",
    isPlayer: true,
    track,
    startS: 100,
    startD: 0,
    legacySurfacePhysics: true,
  });
  legacyCar.speed = 60;
  legacyCar.vx = Math.sin(legacyCar.yaw) * 60;
  legacyCar.vz = -Math.cos(legacyCar.yaw) * 60;
  legacyCar.driftCharge = 0.9;
  stepVehicle(legacyCar, { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" }, track, 1 / 60, 5);
  assert.equal(legacyCar.driftCharge, 0.9);
  assert.equal(legacyCar.apexXFlashTimer, 0);
});





