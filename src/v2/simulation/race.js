import { wrapDelta } from "../../utils/math.js";
import { TEAMS } from "../config/palette.js";
import { F1_2026_RULES } from "../config/rules.js";
import { computeRivalInput } from "../ai/driver.js";
import { resolveCarCollisions } from "./collisions.js";
import { createGhostTracker } from "./ghost.js";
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

function updateSlipstreamAndNearMiss(race, dt) {
  const trackLength = race.track.length;
  const p = race.player;
  p.nearMissTimer = Math.max(0, (p.nearMissTimer || 0) - dt);

  for (const car of race.cars) {
    car.slipstreamActive = false;
    for (const ahead of race.cars) {
      if (ahead.id === car.id) continue;
      const ds = wrapDelta(car.s, ahead.s, trackLength);
      if (ds > 3 && ds < 36 && Math.abs(ahead.d - car.d) < 2.2 && car.speed > 30) {
        car.slipstreamActive = true;
        break;
      }
    }
  }

  // Near-Miss check for player passing closely at high speed without contact
  if (p.speed > 55 && p.carHitTimer <= 0) {
    for (const rival of race.cars) {
      if (rival.isPlayer) continue;
      const ds = wrapDelta(p.s, rival.s, trackLength);
      const dd = Math.abs(p.d - rival.d);
      if (Math.abs(ds) < 3.6 && dd >= 1.9 && dd < 3.3 && p.speed > rival.speed + 4) {
        if (!p.nearMissIds) p.nearMissIds = new Set();
        if (!p.nearMissIds.has(rival.id)) {
          p.nearMissIds.add(rival.id);
          p.nearMissTimer = 1.1;
        }
      } else if (Math.abs(ds) > 10 && p.nearMissIds) {
        p.nearMissIds.delete(rival.id);
      }
    }
  }
}

function updateSectorSplits(race, prevSector, lapCompleted, dt) {
  const p = race.player;
  if (race.sectorBannerTimer > 0) {
    race.sectorBannerTimer = Math.max(0, race.sectorBannerTimer - dt);
  }

  if (p.lap < 1) return;
  const currSector = p.sector;
  if (currSector === prevSector && !lapCompleted) return;

  const finishedSector = lapCompleted ? 3 : prevSector;
  if (finishedSector < 1 || finishedSector > 3) return;
  if (!lapCompleted && currSector !== finishedSector + 1) return;

  const sectorTime = race.elapsedTime - race.sectorStartTime;
  race.sectorStartTime = race.elapsedTime;
  if (sectorTime < 3.0) return;

  const idx = finishedSector - 1;
  const prevPersonal = race.personalBestSectors[idx];
  const prevSession = race.sessionBestSectors[idx];

  let badge = "red";
  let delta = prevPersonal !== null ? sectorTime - prevPersonal : 0;

  if (prevSession === null || sectorTime < prevSession) {
    badge = "purple";
    delta = prevSession !== null ? sectorTime - prevSession : 0;
    race.sessionBestSectors[idx] = sectorTime;
    race.personalBestSectors[idx] = sectorTime;
  } else if (prevPersonal === null || sectorTime < prevPersonal) {
    badge = "gold";
    delta = prevPersonal !== null ? sectorTime - prevPersonal : 0;
    race.personalBestSectors[idx] = sectorTime;
  }

  race.lastSectorSplit = {
    sector: finishedSector,
    time: sectorTime,
    delta,
    badge,
  };
  race.sectorBannerTimer = 1.9;
  race.events.push({ type: "sector_split", ...race.lastSectorSplit });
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
      car.overtakeReady = false;
    } else {
      const carProg = car.lap * L + car.s;
      const refSpeed = Math.max(25, car.speed);
      car.gapToLeader = Math.max(0, (leaderProg - carProg) / refSpeed);
      const ahead = sorted[i - 1];
      const aheadProg = ahead.lap * L + ahead.s;
      car.gapAhead = Math.max(0, (aheadProg - carProg) / refSpeed);
      car.overtakeReady =
        race.elapsedTime > F1_2026_RULES.overtakeMinRaceTime &&
        car.gapAhead <= F1_2026_RULES.overtakeGapSeconds;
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
  // Sort rivals from hardest (tier 1 Boss on Pole) to easiest (tier 6 Rookie in front of the player)
  // so climbing through the pack feels like a true progressive showdown.
  const rivalTeams = TEAMS.filter((t) => t.id !== playerTeam.id)
    .sort((a, b) => (a.personality?.tier ?? 9) - (b.personality?.tier ?? 9))
    .slice(0, rivalCount);

  const cars = [];
  const totalCars = 1 + rivalTeams.length;
  const rng = createSeededRng(seed);

  // Place rivals ahead in staggered F1 grid order so the player launches looking down the full pack.
  for (let slot = 0; slot < rivalTeams.length; slot++) {
    const team = rivalTeams[slot];
    const startS = track.length - 16 - slot * 8.5;
    const startD = slot % 2 === 0 ? -2.4 : 2.4;
    const laneSign = slot % 2 === 0 ? -1 : 1;
    const car = createVehicleState({
      id: `rival-${team.id}`,
      name: team.name,
      number: team.number,
      teamId: team.id,
      isPlayer: false,
      track,
      startS,
      startD,
      personality: team.personality,
    });
    car.laneBias = laneSign * (2.2 + (slot % 3) * 0.55);
    car.aiBasePace = team.personality?.basePace ?? 1.0;
    const isTopTier = (team.personality?.tier ?? 3) <= 2;
    const isRookie = team.personality?.style === "rookie";
    car.launchReactionDelay = isTopTier
      ? 0.02 + rng() * 0.08
      : isRookie
        ? 0.24 + rng() * 0.22
        : 0.08 + rng() * 0.16;
    car.launchBurst = isTopTier ? 0.7 + rng() * 0.3 : isRookie ? rng() * 0.35 : rng();
    cars.push(car);
  }

  const playerStartS = track.length - 16 - rivalTeams.length * 8.5;
  const playerStartD = rivalTeams.length % 2 === 0 ? -2.4 : 2.4;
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
    rng,
    ghostTracker: createGhostTracker(),
    ghostSample: null,
    sectorStartTime: 0,
    personalBestSectors: [null, null, null],
    sessionBestSectors: [null, null, null],
    lastSectorSplit: null,
    sectorBannerTimer: 0,
    events: [],
  };

  updateStandings(race);
  return race;
}

function getRaceProgressMeters(car, trackLength) {
  if (car.lap === 0 && car.s > trackLength * 0.85) {
    return car.s - trackLength;
  }
  return car.lap * trackLength + car.s;
}

export function updateRubberBanding(race, playerInput) {
  const p = race.player;
  const playerActive =
    (playerInput?.throttle ?? 0) > 0.25 && p.speed > 12 && race.elapsedTime > 4.0 && !p.finished;
  const L = race.track.length;
  const pProg = getRaceProgressMeters(p, L);

  // Track smoothed player performance ratio against real average circuit speed (~52 m/s = ~35.5s lap).
  // Slow EMA prevents braking for a single corner from making rivals think the player is struggling.
  if (playerActive) {
    const offTrackDip = p.surfaceType === "runoff" ? -0.14 : p.wallHitTimer > 0 ? -0.09 : 0;
    const rawPace = Math.min(1.12, Math.max(0.86, p.speed / 52 + offTrackDip));
    race.adaptivePlayerPace = (race.adaptivePlayerPace ?? 1.0) * 0.994 + rawPace * 0.006;
  }
  const skillBias = playerActive ? ((race.adaptivePlayerPace ?? 1.0) - 1.0) * 0.55 : 0;

  // Identify the closest rival trailing behind the player so one fierce hunter leads the chase
  let closestChaserId = null;
  let closestChaserGap = -Infinity;
  for (const car of race.cars) {
    if (car.isPlayer || car.finished) continue;
    const gap = getRaceProgressMeters(car, L) - pProg;
    if (gap < 0 && gap > closestChaserGap) {
      closestChaserGap = gap;
      closestChaserId = car.id;
    }
  }

  let slotIdx = 0;
  for (const car of race.cars) {
    if (car.isPlayer) continue;
    if (!playerActive || car.finished) {
      car.aiPaceFactor = 1.0;
      continue;
    }
    const gapMeters = getRaceProgressMeters(car, L) - pProg;
    // Smoothly blend any negative skillBias across [-25m, +35m] so rivals never hit a sudden speed cliff
    // right as they catch or pass the player.
    const negBlend = Math.min(1, Math.max(0, (gapMeters + 25) / 60));
    const effectiveSkillBias = skillBias < 0 ? skillBias * negBlend : skillBias;
    let targetFactor = 1.0 + effectiveSkillBias;
    // Slight per-rival spread keeps duels staggered instead of forming one single-file train
    const slotSpread = ((slotIdx % 3) - 1) * 0.015;
    slotIdx += 1;

    if (gapMeters > 32) {
      // Ease leaders proportionally so active players can recover from mistakes, while keeping
      // top-tier bosses tougher to reel in than the backmarkers.
      const t = Math.min(1, (gapMeters - 32) / 150);
      const tier = car.personality?.tier ?? 3;
      const easeScale = tier <= 1 ? 0.65 : tier === 2 ? 0.8 : 1.0;
      targetFactor -= t * 0.095 * easeScale;
    } else if (gapMeters < -24) {
      // Stronger progressive catch-up when the player pulls far ahead (keeps pressure real & fair)
      const distBehind = -gapMeters - 24;
      const t = Math.min(1, distBehind / 140);
      const hunterBonus = car.id === closestChaserId ? 0.03 : 0;
      const deepGapBonus = distBehind > 120 ? Math.min(0.04, ((distBehind - 120) / 120) * 0.04) : 0;
      targetFactor += t * 0.135 + hunterBonus + deepGapBonus;
    }
    targetFactor = Math.min(1.2, Math.max(0.895, targetFactor + slotSpread));
    const lerpRate = gapMeters < -50 ? 0.08 : 0.055;
    car.aiPaceFactor =
      (car.aiPaceFactor ?? 1.0) + (targetFactor - (car.aiPaceFactor ?? 1.0)) * lerpRate;
  }
}

export function stepRace(race, playerInput, dt = 1 / 60) {
  race.elapsedTime += dt;
  race.events.length = 0;
  updateSlipstreamAndNearMiss(race, dt);
  updateRubberBanding(race, playerInput);

  const prevSector = race.player.sector;
  const prevPlayerLap = race.player.lap;
  let playerLapCompleted = false;

  for (const car of race.cars) {
    const input = car.isPlayer
      ? playerInput
      : computeRivalInput(car, race.cars, race.track, race.rng, race);

    const { lapCompleted, hitWall } = stepVehicle(car, input, race.track, dt, race.elapsedTime);
    if (hitWall && car.wallHitTimer > 0.34) {
      race.events.push({ type: "wall_hit", carId: car.id, isPlayer: car.isPlayer });
    }
    if (lapCompleted) {
      race.events.push({
        type: "lap_completed",
        carId: car.id,
        isPlayer: car.isPlayer,
        lap: car.lap - 1,
        lapTime: car.lastLapTime,
      });
    }
    if (car.isPlayer) playerLapCompleted = lapCompleted;

    if (lapCompleted && !car.finished && car.lap > race.totalLaps) {
      car.finished = true;
      race.finishedCount += 1;
      car.finishOrder = race.finishedCount;
      car.totalTime = race.elapsedTime;
      race.events.push({
        type: "car_finished",
        carId: car.id,
        isPlayer: car.isPlayer,
        finishOrder: car.finishOrder,
        totalTime: car.totalTime,
      });
    }
  }

  resolveCarCollisions(race.cars);
  updateStandings(race);
  updateSectorSplits(race, prevSector, playerLapCompleted, dt);

  const p = race.player;
  if (prevPlayerLap === 0 && p.lap === 1) {
    race.sectorStartTime = race.elapsedTime;
    race.ghostTracker.resetCurrentLap();
  } else if (playerLapCompleted) {
    race.ghostTracker.onLapCompleted(p.lastLapTime);
  }

  if (p.lap >= 1 && !p.finished) {
    const currLapTime = race.elapsedTime - p.lapStartTime;
    race.ghostTracker.record(p, currLapTime, dt);
    race.ghostSample = race.ghostTracker.sampleAt(currLapTime);
  } else {
    race.ghostSample = null;
  }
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
