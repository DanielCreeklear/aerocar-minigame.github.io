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

    let dyaw = b.yaw - a.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;

    return {
      x: a.x + (b.x - a.x) * alpha,
      y: a.y + (b.y - a.y) * alpha,
      z: a.z + (b.z - a.z) * alpha,
      yaw: a.yaw + dyaw * alpha,
      s: a.s,
    };
  }

  return {
    record,
    onLapCompleted,
    resetCurrentLap,
    sampleAt,
    hasGhost: () => bestSamples.length > 1,
  };
}
