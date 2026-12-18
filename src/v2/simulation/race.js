import { wrapDelta } from "../../utils/math.js";
import { TEAMS } from "../config/palette.js";
import { computeRivalInput } from "../ai/driver.js";
import { resolveCarCollisions } from "./collisions.js";
import { createVehicleState, stepVehicle } from "./vehicle.js";

export function createSeededRng(seed = 1337) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function updateSlipstream(cars, trackLength) {
  for (const car of cars) {
    car.slipstreamActive = false;
    for (const ahead of cars) {
      if (ahead.id === car.id) continue;
      const ds = wrapDelta(car.s, ahead.s, trackLength);
      if (ds > 3 && ds < 36 && Math.abs(ahead.d - car.d) < 2.2 && car.speed > 30) {
        car.slipstreamActive = true;
        break;
      }
    }
  }
}

function updateStandings(race) {
  const L = race.track.length;
  const sorted = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishOrder - b.finishOrder;
    if (a.finished) return -1;
    if (b.finished) return 1;
    const progA = a.lap * L + a.s;
    const progB = b.lap * L + b.s;
    return progB - progA;
  });

  race.standings = sorted;
  const leader = sorted[0];
  const leaderProg = leader.lap * L + leader.s;

  for (let i = 0; i < sorted.length; i++) {
    const car = sorted[i];
    car.positionRank = i + 1;
    if (i === 0) {
      car.gapToLeader = 0;
      car.gapAhead = 0;
    } else {
      const carProg = car.lap * L + car.s;
      const refSpeed = Math.max(25, car.speed);
      car.gapToLeader = Math.max(0, (leaderProg - carProg) / refSpeed);
      const ahead = sorted[i - 1];
      const aheadProg = ahead.lap * L + ahead.s;
      car.gapAhead = Math.max(0, (aheadProg - carProg) / refSpeed);
    }
  }
}

export function createRace({
  track,
  playerTeamId = "apex",
  rivalCount = 3,
  totalLaps = 3,
  seed = 42,
} = {}) {
  const playerTeam = TEAMS.find((t) => t.id === playerTeamId) ?? TEAMS[0];
  const rivalTeams = TEAMS.filter((t) => t.id !== playerTeam.id).slice(0, rivalCount);

  const cars = [];
  const totalCars = 1 + rivalTeams.length;

  for (let slot = 0; slot < rivalTeams.length; slot++) {
    const team = rivalTeams[slot];
    const startS = track.length - 18 - (totalCars - 1 - slot) * 9;
    const startD = slot % 2 === 0 ? -2.4 : 2.4;
    cars.push(
      createVehicleState({
        id: `rival-${team.id}`,
        name: team.name,
        number: team.number,
        teamId: team.id,
        isPlayer: false,
        track,
        startS,
        startD,
        personality: team.personality,
      }),
    );
  }

  const playerStartS = track.length - 18;
  const playerStartD = (totalCars - 1) % 2 === 0 ? -2.4 : 2.4;
  const player = createVehicleState({
    id: "player",
    name: playerTeam.name,
    number: playerTeam.number,
    teamId: playerTeam.id,
    isPlayer: true,
    track,
    startS: playerStartS,
    startD: playerStartD,
  });
  cars.push(player);

  const race = {
    track,
    cars,
    player,
    standings: [...cars],
    totalLaps,
    elapsedTime: 0,
    finishedCount: 0,
    rng: createSeededRng(seed),
  };

  updateStandings(race);
  return race;
}

export function stepRace(race, playerInput, dt = 1 / 60) {
  race.elapsedTime += dt;
  updateSlipstream(race.cars, race.track.length);

  for (const car of race.cars) {
    const input = car.isPlayer
      ? playerInput
      : computeRivalInput(car, race.cars, race.track, race.rng);

    const { lapCompleted } = stepVehicle(car, input, race.track, dt, race.elapsedTime);
    if (lapCompleted && !car.finished && car.lap > race.totalLaps) {
      car.finished = true;
      race.finishedCount += 1;
      car.finishOrder = race.finishedCount;
      car.totalTime = race.elapsedTime;
    }
  }

  resolveCarCollisions(race.cars);
  updateStandings(race);
}

export function createRaceSnapshot(race) {
  return {
    elapsedTime: race.elapsedTime,
    totalLaps: race.totalLaps,
    player: { ...race.player },
    cars: race.cars.map((car) => ({ ...car })),
    standings: race.standings.map((car) => ({
      id: car.id,
      name: car.name,
      number: car.number,
      teamId: car.teamId,
      isPlayer: car.isPlayer,
      positionRank: car.positionRank,
      gapToLeader: car.gapToLeader,
      gapAhead: car.gapAhead,
      finished: car.finished,
      totalTime: car.totalTime,
      bestLapTime: car.bestLapTime,
    })),
  };
}
