import { wrapAngle } from "../../utils/math.js";

export function createGhostTracker() {
  let currentSamples = [];
  let bestSamples = [];
  let bestLapTime = null;
  let sampleCooldown = 0;

  function record(car, lapTime, dt) {
    sampleCooldown -= dt;
    if (sampleCooldown > 0 && currentSamples.length > 0) return;
    sampleCooldown = 1 / 15;
    currentSamples.push({
      t: lapTime,
      x: car.x,
      y: car.y,
      z: car.z,
      yaw: car.yaw,
      s: car.s,
    });
  }

  function onLapCompleted(lapTime) {
    if (
      currentSamples.length > 10 &&
      lapTime !== null &&
      (bestLapTime === null || lapTime <= bestLapTime)
    ) {
      bestLapTime = lapTime;
      bestSamples = currentSamples;
    }
    currentSamples = [];
    sampleCooldown = 0;
  }

  function resetCurrentLap() {
    currentSamples = [];
    sampleCooldown = 0;
  }

  function sampleAt(lapTime) {
    if (bestSamples.length < 2 || lapTime < 0) return null;
    let lo = 0;
    let hi = bestSamples.length - 1;
    if (lapTime >= bestSamples[hi].t) return bestSamples[hi];

    while (lo < hi - 1) {
      const mid = (lo + hi) >>> 1;
      if (bestSamples[mid].t <= lapTime) lo = mid;
      else hi = mid;
    }
    const a = bestSamples[lo];
    const b = bestSamples[hi];
    const span = Math.max(1e-4, b.t - a.t);
    const alpha = Math.max(0, Math.min(1, (lapTime - a.t) / span));

    const dyaw = wrapAngle(b.yaw - a.yaw);

    return {
      x: a.x + (b.x - a.x) * alpha,
      y: a.y + (b.y - a.y) * alpha,
      z: a.z + (b.z - a.z) * alpha,
      yaw: a.yaw + dyaw * alpha,
      s: a.s,
    };
  }

  function loadExternalSamples(samples, lapTime = null) {
    if (!Array.isArray(samples) || samples.length < 2) return false;
    bestSamples = samples
      .filter(
        (s) =>
          s &&
          Number.isFinite(s.t) &&
          Number.isFinite(s.x) &&
          Number.isFinite(s.y) &&
          Number.isFinite(s.z) &&
          Number.isFinite(s.yaw),
      )
      .sort((a, b) => a.t - b.t);
    if (bestSamples.length < 2) {
      bestSamples = [];
      return false;
    }
    bestLapTime = Number.isFinite(lapTime) && lapTime > 0 ? lapTime : bestSamples.at(-1).t;
    return true;
  }

  function clear() {
    currentSamples = [];
    bestSamples = [];
    bestLapTime = null;
    sampleCooldown = 0;
  }

  return {
    record,
    onLapCompleted,
    resetCurrentLap,
    sampleAt,
    loadExternalSamples,
    clear,
    hasGhost: () => bestSamples.length > 1,
    getBestLapTime: () => bestLapTime,
  };
}
