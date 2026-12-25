import { clamp, wrapAngle } from "../../utils/math.js";

const SAMPLE_INTERVAL = 1 / 20; // 20 Hz pose snapshots -> ~300-450 KB for a full 3-lap race
const MAX_DURATION_SEC = 240; // 4 minutes cap

/**
 * Records lightweight interpolated pose snapshots of every car on track so
 * race replays work identically across arcade assists, time trials, and PRO mode
 * with instant playback scrubbing and zero simulation CPU during playback.
 */
export function createVisualReplayBuffer() {
  let frames = [];
  let duration = 0;
  let lastSampleTime = -1;
  let meta = null;

  function reset(trackId = "", mode = "race") {
    frames = [];
    duration = 0;
    lastSampleTime = -1;
    meta = { trackId, mode };
  }

  function snapshot(race) {
    if (!race?.cars?.length || race.tutorial) return;
    const t = race.elapsedTime || 0;
    if (t > MAX_DURATION_SEC) return;
    if (lastSampleTime >= 0 && t - lastSampleTime < SAMPLE_INTERVAL) return;
    lastSampleTime = t;
    duration = t;

    const cars = new Array(race.cars.length);
    for (let i = 0; i < race.cars.length; i++) {
      const c = race.cars[i];
      cars[i] = {
        x: c.x,
        y: c.y,
        z: c.z,
        yaw: c.yaw,
        pitch: c.pitch || 0,
        roll: c.roll || 0,
        s: c.s || 0,
        d: c.d || 0,
        vx: c.vx || 0,
        vz: c.vz || 0,
        speed: c.speed || 0,
        steerAngle: c.steerAngle || 0,
        slipAngle: c.slipAngle || 0,
        wheelSpin: c.wheelSpin || 0,
        brakeHeat: c.brakeHeat || 0,
        kerbIntensity: c.kerbIntensity || 0,
        gear: c.gear || 1,
        aeroMode: c.aeroMode || "Z",
        isBraking: Boolean(c.isBraking),
        isBoosting: Boolean(c.isBoosting),
        isHarvesting: Boolean(c.isHarvesting),
        trackSurface: c.trackSurface || "asphalt",
        surfaceType: c.surfaceType || "asphalt",
        positionRank: c.positionRank || i + 1,
        lap: c.lap || 1,
      };
    }
    frames.push({ t, cars });
  }

  /**
   * Samples interpolated car states at playback time `timeSec` directly into `targetRace.cars`
   * without allocating per-frame objects.
   */
  function applyAt(targetRace, timeSec) {
    if (!frames.length || !targetRace?.cars?.length) return false;
    const t = clamp(timeSec, 0, duration);

    let hi = 0;
    while (hi < frames.length - 1 && frames[hi].t < t) hi += 1;
    const lo = Math.max(0, hi - 1);
    const f0 = frames[lo];
    const f1 = frames[hi];
    const span = f1.t - f0.t;
    const a = span > 0.0001 ? clamp((t - f0.t) / span, 0, 1) : 0;

    targetRace.elapsedTime = t;
    const count = Math.min(targetRace.cars.length, f0.cars.length, f1.cars.length);
    for (let i = 0; i < count; i++) {
      const dst = targetRace.cars[i];
      const p0 = f0.cars[i];
      const p1 = f1.cars[i];

      dst.prevX = dst.x;
      dst.prevY = dst.y;
      dst.prevZ = dst.z;
      dst.prevYaw = dst.yaw;
      dst.prevPitch = dst.pitch;
      dst.prevRoll = dst.roll;
      dst.prevWheelSpin = dst.wheelSpin;

      dst.x = p0.x + (p1.x - p0.x) * a;
      dst.y = p0.y + (p1.y - p0.y) * a;
      dst.z = p0.z + (p1.z - p0.z) * a;
      dst.yaw = p0.yaw + wrapAngle(p1.yaw - p0.yaw) * a;
      dst.pitch = p0.pitch + (p1.pitch - p0.pitch) * a;
      dst.roll = p0.roll + (p1.roll - p0.roll) * a;
      dst.s = p0.s + (p1.s - p0.s) * a;
      dst.d = p0.d + (p1.d - p0.d) * a;
      dst.vx = p0.vx + (p1.vx - p0.vx) * a;
      dst.vz = p0.vz + (p1.vz - p0.vz) * a;
      dst.speed = p0.speed + (p1.speed - p0.speed) * a;
      dst.steerAngle = p0.steerAngle + (p1.steerAngle - p0.steerAngle) * a;
      dst.slipAngle = p0.slipAngle + (p1.slipAngle - p0.slipAngle) * a;
      dst.wheelSpin = p0.wheelSpin + wrapAngle(p1.wheelSpin - p0.wheelSpin) * a;
      dst.brakeHeat = p0.brakeHeat + (p1.brakeHeat - p0.brakeHeat) * a;
      dst.kerbIntensity = p0.kerbIntensity + (p1.kerbIntensity - p0.kerbIntensity) * a;

      const src = a < 0.5 ? p0 : p1;
      dst.gear = src.gear;
      dst.aeroMode = src.aeroMode;
      dst.isBraking = src.isBraking;
      dst.isBoosting = src.isBoosting;
      dst.isHarvesting = src.isHarvesting;
      dst.trackSurface = src.trackSurface;
      dst.surfaceType = src.surfaceType;
      dst.positionRank = src.positionRank;
      dst.lap = src.lap;
      dst.finished = false;
    }
    return true;
  }

  return {
    reset,
    snapshot,
    applyAt,
    hasData: () => frames.length >= 6 && duration > 0.5,
    getDuration: () => duration,
    getFrameCount: () => frames.length,
    getMeta: () => meta,
  };
}
