const DEFAULT_FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.1;
const MAX_SUBSTEPS = 3;

export function createGameLoop({
  fixedDt = DEFAULT_FIXED_DT,
  onFixedUpdate,
  onRender,
  requestFrame = (cb) => globalThis.requestAnimationFrame(cb),
  cancelFrame = (id) => globalThis.cancelAnimationFrame(id),
  now = () => globalThis.performance.now(),
} = {}) {
  let running = false;
  let rafId = null;
  let lastTime = 0;
  let accumulator = 0;
  let fpsFrames = 0;
  let fpsClock = 0;
  let fps = 60;

  function resetClock() {
    lastTime = now();
    accumulator = 0;
  }

  function stepFrame(timestamp) {
    const rawDt = Math.min(Math.max(0, (timestamp - lastTime) / 1000), MAX_FRAME_DT);
    lastTime = timestamp;
    accumulator += rawDt;

    let substeps = 0;
    while (accumulator >= fixedDt && substeps < MAX_SUBSTEPS) {
      onFixedUpdate?.(fixedDt);
      accumulator -= fixedDt;
      substeps += 1;
    }
    if (substeps === MAX_SUBSTEPS && accumulator >= fixedDt) {
      accumulator = 0;
    }

    fpsFrames += 1;
    fpsClock += rawDt;
    if (fpsClock >= 0.5) {
      fps = Math.round(fpsFrames / fpsClock);
      fpsFrames = 0;
      fpsClock = 0;
    }

    const alpha = fixedDt > 0 ? Math.min(1, Math.max(0, accumulator / fixedDt)) : 1;
    onRender?.({ rawDt, fps, alpha });
  }

  function frameLoop(timestamp) {
    if (!running) return;
    stepFrame(timestamp);
    rafId = requestFrame(frameLoop);
  }

  function onVisibilityChange() {
    if (globalThis.document?.hidden) {
      accumulator = 0;
    } else {
      resetClock();
    }
  }

  function start() {
    if (running) return false;
    running = true;
    resetClock();
    globalThis.document?.addEventListener("visibilitychange", onVisibilityChange);
    rafId = requestFrame(frameLoop);
    return true;
  }

  function stop() {
    if (!running) return false;
    running = false;
    if (rafId !== null) {
      cancelFrame(rafId);
      rafId = null;
    }
    globalThis.document?.removeEventListener("visibilitychange", onVisibilityChange);
    return true;
  }

  return {
    start,
    stop,
    stepFrame,
    resetClock,
    isRunning: () => running,
    getFps: () => fps,
  };
}
