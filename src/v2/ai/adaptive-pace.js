import { clamp } from "../../utils/math.js";

// Median flying-sector times from the stock rival grid, over three seeds per circuit.
const referenceSectors = {
  "aurora-prototype": [9.88, 7, 16.15],
  "port-meridian": [9.42, 6.97, 11.82],
  "hyperion-flats": [11.9, 9.28, 14.03],
  "serra-apice": [9.13, 8.2, 14.43],
  "helios-arena": [8.73, 8.2, 16.97],
};

const FIRST_TWO_SECTORS = 2;
const HISTORY_PER_SECTOR = 7;
const MIN_BASE_PACE = 0.62;
const MAX_BASE_PACE = 1.24;

export function mergePaceHistory(saved, samples = []) {
  return [0, 1, 2].map((sector) => {
    const previous = Array.isArray(saved?.[sector]) ? saved[sector] : [];
    const recent = samples
      .filter((sample) => sample.sector === sector)
      .map((sample) => sample.ratio);
    return [...previous, ...recent]
      .filter((ratio) => Number.isFinite(ratio) && ratio >= 0.55 && ratio <= 2.2)
      .slice(-HISTORY_PER_SECTOR);
  });
}

function median(values) {
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return (ordered[middle] + ordered[Math.floor((ordered.length - 1) / 2)]) * 0.5;
}

function estimateBasePace(history) {
  // Weight sectors equally, even if a player has completed one more often.
  const medians = history.filter((samples) => samples.length).map(median);
  if (medians.length < FIRST_TWO_SECTORS) return null;
  const ratio = median(medians);
  // The rival's pace control is a speed target, not a direct lap-time multiplier.
  return clamp(Math.pow(1 / ratio, 0.96), MIN_BASE_PACE, MAX_BASE_PACE);
}

function progress(car, length) {
  return (car.lap - 1) * length + car.s;
}

export function enableAdaptivePace(race, history) {
  const reference = referenceSectors[race.track.id];
  const sectorTwo = race.track.samples.find((sample) => sample.sector === 2)?.s;
  const sectorThree = race.track.samples.find((sample) => sample.sector === 3)?.s;
  if (!reference || !sectorTwo || !sectorThree || race.cars.length < 2) return;

  const length = race.track.length;
  const gates = Array.from(
    { length: race.totalLaps * 3 + 1 },
    (_, index) => Math.floor(index / 3) * length + [0, sectorTwo, sectorThree][index % 3],
  );
  const initialPace = estimateBasePace(mergePaceHistory(history));
  const cars = race.cars.map((car) => ({
    car,
    previousProgress: progress(car, length),
    nextGate: 0,
    times: [],
    base: initialPace ?? 1,
    correction: 0,
  }));

  race.adaptivePace = {
    reference,
    gates,
    cars,
    player: cars.find(({ car }) => car.isPlayer),
    baseTarget: initialPace ?? 1,
    calibrated: initialPace !== null,
    samples: [],
    stalledTime: 0,
    lastComparison: null,
    lastComparableGate: -1,
    targetRival: null,
    correctionTarget: 0,
  };
  for (const { car, base } of cars) {
    if (!car.isPlayer) car.aiAdaptivePace = base;
  }
}

function recordCrossings(race, state, dt) {
  const length = race.track.length;
  for (const entry of state.cars) {
    const { car, previousProgress } = entry;
    const absolute = progress(car, length);
    const current = absolute - Math.round((absolute - previousProgress) / length) * length;
    const travel = current - previousProgress;
    const gate = state.gates[entry.nextGate];
    if (gate !== undefined && travel > 0 && previousProgress <= gate && current >= gate) {
      const index = entry.nextGate++;
      const time = race.elapsedTime - dt + dt * clamp((gate - previousProgress) / travel, 0, 1);
      entry.times[index] = time;
      if (car.isPlayer) {
        const start = entry.times[index - 1];
        const latestImpact = car.lastWallContactTime ?? -Infinity;
        if (index > 0 && state.stalledTime < 2 && latestImpact < start) {
          const sector = (index - 1) % 3;
          const ratio = (time - start) / state.reference[sector];
          if (ratio >= 0.55 && ratio <= 2.2) state.samples.push({ sector, ratio });
        }
        state.stalledTime = 0;
      }
    }
    entry.previousProgress = current;
  }
}

function updateGapTarget(state, player, nearest) {
  const gate = nearest ? Math.min(player.nextGate, nearest.nextGate) - 1 : -1;
  const gap = gate > 0 ? player.times[gate] - nearest.times[gate] : NaN;
  if (!Number.isFinite(gap)) return;
  if (state.lastComparison?.rival !== nearest.car.id) {
    state.lastComparison = null;
    state.lastComparableGate = -1;
    state.targetRival = null;
    state.correctionTarget = 0;
  }
  if (gate <= state.lastComparableGate) return;

  const previous = state.lastComparison?.gap ?? 0;
  const sameDirection = Math.sign(previous) === Math.sign(gap);
  const persistent =
    sameDirection &&
    Math.abs(previous) >= 1.4 &&
    Math.abs(gap) >= 2.2 &&
    Math.abs(gap) >= Math.abs(previous) - 0.25;
  state.lastComparableGate = gate;
  state.lastComparison = { rival: nearest.car.id, gap };
  state.targetRival = persistent ? nearest.car.id : null;
  state.correctionTarget = persistent ? clamp(-gap * 0.018, -0.12, 0.08) : 0;
}

export function stepAdaptivePace(race, playerInput, dt) {
  const state = race.adaptivePace;
  if (!state) return;
  const { player } = state;
  if (player.car.speed < 8) state.stalledTime += dt;
  recordCrossings(race, state, dt);

  if (!state.calibrated && state.samples.length >= FIRST_TWO_SECTORS) {
    const calibrated = estimateBasePace(mergePaceHistory(null, state.samples));
    if (calibrated !== null) {
      state.baseTarget = calibrated;
      state.calibrated = true;
    }
  }

  let nearest = null;
  let distance = Infinity;
  for (const entry of state.cars) {
    if (entry === player || entry.car.finished) continue;
    const gap = Math.abs(entry.previousProgress - player.previousProgress);
    if (gap < distance) {
      nearest = entry;
      distance = gap;
    }
  }
  updateGapTarget(state, player, nearest);

  const gapSeconds = distance / Math.max(25, (player.car.speed + (nearest?.car.speed ?? 0)) / 2);
  const metresLeft = race.track.length * race.totalLaps - player.previousProgress;
  const finishFade = clamp(metresLeft / 300, 0, 1);
  const driving =
    !player.car.finished && (playerInput?.throttle ?? 0) > 0.25 && player.car.speed > 8;
  const baseBlend = 1 - Math.exp(-dt / 3.4);
  const correctionBlend = 1 - Math.exp(-dt / 2.8);
  for (const entry of state.cars) {
    if (entry === player || entry.car.finished) continue;
    entry.base += (state.baseTarget - entry.base) * baseBlend;
    const target =
      driving && entry === nearest && entry.car.id === state.targetRival
        ? state.correctionTarget * clamp((gapSeconds - 1.2) / 1.3, 0, 1)
        : 0;
    entry.correction += (target - entry.correction) * correctionBlend;
    entry.car.aiAdaptivePace = clamp(entry.base + entry.correction * finishFade, 0.56, 1.29);
  }
}
