import { formatTime } from "../utils/math.js";

export function beginRace(state) {
  const key = "aurora-v2-" + state.settingsDifficulty;
  let best = {};
  try {
    best = JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    /* Private browsing can disable storage. */
  }
  state.bestLapTime = best.time || Infinity;
  state.progress = {
    key,
    best,
    sectors: best.sectors || [],
    sector: 0,
    sectorStart: 0,
    lapStart: 0,
    samples: [],
    cursor: 0,
  };
}

function replayLap(progress, elapsed) {
  const lap = progress.best.samples;
  if (!lap || elapsed >= progress.best.time) return null;
  while (lap[progress.cursor + 1]?.[0] <= elapsed) progress.cursor++;
  const a = lap[progress.cursor];
  const b = lap[progress.cursor + 1];
  if (!a || !b) return null;
  const t = (elapsed - a[0]) / (b[0] - a[0]);
  return { z: a[1] + (b[1] - a[1]) * t, x: a[2] + (b[2] - a[2]) * t };
}

export function recordProgress(state, length, completed) {
  const p = state.progress;
  const elapsed = state.currentTime - p.lapStart;
  const z = state.currentZ - state.lapCount * length;
  state.ghost = replayLap(p, elapsed);
  if (completed || !p.samples.length || elapsed - p.samples.at(-1)[0] >= 65) {
    p.samples.push([elapsed, Math.round(z), Math.round(state.lateralOffset)]);
  }
  if (!completed && z < (length * (p.sector + 1)) / 3) return;

  const time = state.currentTime - p.sectorStart;
  const previous = p.sectors[p.sector];
  const delta = previous ? Math.round(time - previous) : null;
  const split =
    delta == null ? formatTime(time) : (delta > 0 ? "+" : "") + (delta / 1000).toFixed(3) + " s";
  state.splitLabel = "S" + (p.sector + 1) + "   " + split;
  state.lastLapFlashTimer = 97;
  p.sectors[p.sector++] = Math.min(time, previous ?? Infinity);
  p.sectorStart = state.currentTime;
  if (!completed) return;

  state.lastLapTime = elapsed;
  state.splitLabel += "   /   " + formatTime(elapsed);
  if (elapsed < state.bestLapTime) {
    state.bestLapTime = elapsed;
    p.best = { time: elapsed, samples: p.samples };
  }
  p.best.sectors = p.sectors;
  try {
    localStorage.setItem(p.key, JSON.stringify(p.best));
  } catch {
    /* Keep the session record even when the quota is full. */
  }
  p.samples = [[0, 0, state.lateralOffset]];
  p.lapStart = state.currentTime;
  p.sector = p.cursor = 0;
  state.ghost = null;
}

const points = [10, 7, 5, 3, 2, 1];

export function loadCup(level) {
  try {
    const saved = JSON.parse(localStorage.getItem("cup-" + level));
    if (saved?.round < 3 && saved.points?.length === points.length) return saved;
  } catch {
    /* Start a new cup when storage is unavailable. */
  }
  return { round: 0, points: points.map(() => 0) };
}

export function finishRound(state) {
  const rows = [
    ...state.rivals,
    { number: 0, raceDistance: state.currentZ, finishTime: state.finalTime },
  ];
  rows.sort(
    (a, b) =>
      (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity) || b.raceDistance - a.raceDistance,
  );
  const cup = state.cup;
  cup.round++;
  rows.forEach((car, i) => {
    cup.points[car.number] += points[i];
  });
  state.classification = rows;
  // The most recent finish breaks ties on points.
  const standings = [...rows].sort((a, b) => cup.points[b.number] - cup.points[a.number]);
  state.cupPlace = standings.findIndex((car) => car.number === 0) + 1;
  try {
    localStorage.setItem("cup-" + state.settingsDifficulty, JSON.stringify(cup));
  } catch {
    /* Results remain available on this screen. */
  }
}
