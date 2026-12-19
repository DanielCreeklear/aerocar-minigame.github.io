import { STEER_DEADZONE_DEG, STEER_MAX_TILT_DEG } from "../constants/index.js";
import { getPhysicsValue } from "../constants/physics-overrides.js";
import {
  browserSupportsDeviceOrientation,
  browserSupportsDeviceMotion,
  requiresOrientationPermission,
  requiresMotionPermission,
  isIOSWithoutPermission,
  isAndroid,
} from "../utils/platform.js";

const PROBE_TIMEOUT = 2000;
const GRAVITY_MS2 = 9.81;
const CALIBRATION_SAMPLE_COUNT = 5;
const CALIBRATION_SETTLE_MS = 180;
const BASELINE_MAX_ABS_DEG = 48;

export const TILT_PRESETS = {
  low: { deadzoneDeg: 3.0, maxTiltDeg: 18.0, curveExp: 1.35 },
  medium: { deadzoneDeg: STEER_DEADZONE_DEG, maxTiltDeg: STEER_MAX_TILT_DEG, curveExp: 1.22 },
  high: { deadzoneDeg: 1.8, maxTiltDeg: 10.5, curveExp: 1.1 },
};

function wrapDegrees(deg) {
  let d = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (d === -180 && deg > 0) d = 180;
  return d;
}

function getScreenAngle() {
  return globalThis.screen?.orientation?.angle ?? globalThis.window?.orientation ?? 0;
}

function getOrientationTilt(event) {
  if (!event || event.beta == null || event.gamma == null) return null;
  if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return null;
  const angle = getScreenAngle();
  if (angle === 90) return -event.beta;
  if (angle === -90 || angle === 270) return event.beta;
  if (angle === 180) return -event.gamma;
  return event.gamma;
}

function getMotionComponents(acceleration) {
  const ax = acceleration.x ?? 0;
  const ay = acceleration.y ?? 0;
  const az = acceleration.z ?? 0;
  const angle = getScreenAngle();
  if (angle === 90) return { lateral: -ay, longitudinal: ax, z: az };
  if (angle === -90 || angle === 270) return { lateral: ay, longitudinal: ax, z: az };
  if (angle === 180) {
    return { lateral: (isAndroid ? 1 : -1) * ax, longitudinal: ay, z: az };
  }
  return { lateral: (isAndroid ? -1 : 1) * ax, longitudinal: ay, z: az };
}

/**
 * Converts a gravity vector into a pitch-invariant steering-wheel angle in degrees.
 * Whether the phone is held flat (0°), seated (45°), or upright (70°), tilting
 * the wrist by the same angle yields the same degree reading.
 */
function motionGravityToTiltDeg(gravity) {
  const { lateral, longitudinal, z } = getMotionComponents(gravity);
  const support = Math.max(2.0, Math.hypot(longitudinal, z));
  return Math.atan2(lateral, support) * (180 / Math.PI);
}

function applySteeringCurve(linear, exp = 1.08) {
  return Math.sign(linear) * Math.pow(Math.min(1, Math.abs(linear)), exp);
}

function normalizeTilt(rawDeg, preset = TILT_PRESETS.medium) {
  const deadzone = preset.deadzoneDeg ?? STEER_DEADZONE_DEG;
  const overrideMax = getPhysicsValue("STEER_MAX_TILT_DEG", null);
  const targetMax = overrideMax !== null ? overrideMax : (preset.maxTiltDeg ?? STEER_MAX_TILT_DEG);
  const maxTilt = Math.max(deadzone + 3, targetMax);
  const magnitude = Math.abs(rawDeg);
  if (magnitude < deadzone) return 0;
  const linear = Math.min(1, (magnitude - deadzone) / (maxTilt - deadzone));
  return Math.sign(rawDeg) * applySteeringCurve(linear, preset.curveExp ?? 1.08);
}

class DeviceSteering {
  constructor({ onChange, onUnavailable, onPermissionChange, sensitivity = "medium" } = {}) {
    this.onChange = onChange;
    this.onUnavailable = onUnavailable;
    this.onPermissionChange = onPermissionChange;
    this.sensitivity = TILT_PRESETS[sensitivity] ? sensitivity : "medium";
    this.lastValue = null;
    this.lastRaw = null;
    this.baselineRaw = null;
    this.pendingRecenter = false;
    this.recenterSettleUntil = 0;
    this.recenterSum = 0;
    this.recenterCount = 0;
    this.smoothValue = 0;
    this.lastTimestamp = null;
    this.gravity = null;
    this.lastScreenAngle = getScreenAngle();
    this.permissionRequested = false;
    this.orientationBound = false;
    this.motionBound = false;
    this.active = false;
    this.activeSource = null;
    this.permissionPromise = null;
    this.sensorCleanups = [];
  }

  setSensitivity(level) {
    if (!TILT_PRESETS[level]) return this.sensitivity;
    this.sensitivity = level;
    return this.sensitivity;
  }

  bindAvailableSensor() {
    if (requiresOrientationPermission || requiresMotionPermission) return;
    if (isIOSWithoutPermission) {
      this.onUnavailable?.();
    } else if (browserSupportsDeviceOrientation) {
      this._bindOrientation({ fallbackToMotion: browserSupportsDeviceMotion });
    } else if (browserSupportsDeviceMotion) {
      this._bindMotion();
    }
  }

  requestPermission() {
    if (this.permissionPromise) return this.permissionPromise;
    if (this.permissionRequested && this.active) return Promise.resolve();
    this.permissionRequested = true;

    // Prefer OS-fused gyroscope/orientation on iOS 13+ as well to avoid raw tap jitter.
    if (requiresOrientationPermission) {
      this.permissionPromise = this._requestPermission(DeviceOrientationEvent, () =>
        this._bindOrientation({ fallbackToMotion: browserSupportsDeviceMotion }),
      );
    } else if (requiresMotionPermission) {
      this.permissionPromise = this._requestPermission(DeviceMotionEvent, () => this._bindMotion());
    }
    return this.permissionPromise || Promise.resolve();
  }

  /**
   * Schedules a fresh neutral-angle capture averaged over the next few sensor frames.
   * Ideal right when starting a race or right after granting iOS sensor permission.
   */
  prepareRaceStart({ skipSettle = false } = {}) {
    this.pendingRecenter = true;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.recenterSettleUntil = skipSettle ? 0 : now + CALIBRATION_SETTLE_MS;
    this.recenterSum = 0;
    this.recenterCount = 0;
    this.smoothValue = 0;
    this.lastTimestamp = null;
  }

  reset() {
    this.lastValue = null;
    this.smoothValue = 0;
    this.lastTimestamp = null;
  }

  calibrate() {
    if (this.lastRaw === null) {
      this.baselineRaw = null;
      this.pendingRecenter = true;
      this.recenterSum = 0;
      this.recenterCount = 0;
      return false;
    }
    this.baselineRaw = this.lastRaw;
    this.pendingRecenter = false;
    this.recenterSettleUntil = 0;
    this.recenterSum = 0;
    this.recenterCount = 0;
    this.smoothValue = 0;
    this.lastValue = 0;
    this.onChange?.(0);
    return true;
  }

  _requestPermission(sensor, bindSensor) {
    return sensor
      .requestPermission()
      .then((state) => {
        if (state === "granted") {
          this.prepareRaceStart();
          bindSensor();
          this.onPermissionChange?.("granted");
        } else {
          this.permissionPromise = null;
          this.onPermissionChange?.("denied");
        }
      })
      .catch(() => {
        this.permissionPromise = null;
        this.onPermissionChange?.("denied");
      });
  }

  _bindOrientation({ fallbackToMotion = false } = {}) {
    if (this.orientationBound) return;
    this.orientationBound = true;
    this._watchSensor(
      "deviceorientation",
      (event) => {
        const tilt = getOrientationTilt(event);
        if (tilt === null) return null;

        // Guard against portrait vertical gimbal flip when beta crosses ±90°.
        const angle = getScreenAngle();
        if (
          (angle === 0 || angle === 180) &&
          Math.abs(event.beta) > 76 &&
          this.lastRaw !== null &&
          Math.abs(wrapDegrees(tilt - this.lastRaw)) > 45
        ) {
          return null;
        }

        this._syncBaseline(tilt);
        if (this.pendingRecenter || this.baselineRaw === null) return 0;
        const relative = wrapDegrees(tilt - this.baselineRaw);
        const preset = TILT_PRESETS[this.sensitivity] ?? TILT_PRESETS.medium;
        return this._smooth(normalizeTilt(relative, preset));
      },
      {
        onTimeout: fallbackToMotion
          ? () => {
              this._bindMotion();
            }
          : null,
      },
    );
  }

  _bindMotion() {
    if (this.motionBound) return;
    this.motionBound = true;
    this._watchSensor("devicemotion", (event) => {
      const acc = event?.accelerationIncludingGravity;
      if (!acc || acc.x == null || acc.y == null) return null;
      const ax = Number(acc.x);
      const ay = Number(acc.y);
      const az = Number(acc.z ?? 0);
      if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az)) return null;

      // Low-pass filter gravity vector and damp sharp linear shock spikes (taps/bumps).
      if (!this.gravity) {
        this.gravity = { x: ax, y: ay, z: az };
      } else {
        const mag = Math.hypot(ax, ay, az);
        const isShock = Math.abs(mag - GRAVITY_MS2) > 3.5;
        const gAlpha = isShock ? 0.05 : 0.28;
        this.gravity.x += (ax - this.gravity.x) * gAlpha;
        this.gravity.y += (ay - this.gravity.y) * gAlpha;
        this.gravity.z += (az - this.gravity.z) * gAlpha;
      }

      const deg = motionGravityToTiltDeg(this.gravity);
      if (!Number.isFinite(deg)) return null;
      this._syncBaseline(deg);
      if (this.pendingRecenter || this.baselineRaw === null) return 0;
      const relative = wrapDegrees(deg - this.baselineRaw);
      const preset = TILT_PRESETS[this.sensitivity] ?? TILT_PRESETS.medium;
      return this._smooth(normalizeTilt(relative, preset));
    });
  }

  _syncBaseline(rawDeg) {
    const angle = getScreenAngle();
    this.lastRaw = rawDeg;
    if (angle !== this.lastScreenAngle) {
      this.lastScreenAngle = angle;
      this.gravity = null;
      this.baselineRaw = null;
      this.pendingRecenter = true;
      this.recenterSum = 0;
      this.recenterCount = 0;
      this.smoothValue = 0;
      return;
    }

    if (this.pendingRecenter || this.baselineRaw === null) {
      if (this.recenterSettleUntil > 0) {
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        if (now < this.recenterSettleUntil) return;
        this.recenterSettleUntil = 0;
      }
      const clamped = Math.max(-BASELINE_MAX_ABS_DEG, Math.min(BASELINE_MAX_ABS_DEG, rawDeg));
      this.recenterSum += clamped;
      this.recenterCount += 1;
      this.baselineRaw = this.recenterSum / this.recenterCount;
      if (this.recenterCount >= CALIBRATION_SAMPLE_COUNT) {
        this.pendingRecenter = false;
        this.recenterSum = 0;
        this.recenterCount = 0;
      }
    }
  }

  _smooth(target) {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const dt =
      this.lastTimestamp === null
        ? 1 / 60
        : Math.min(0.05, Math.max(0.004, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    // Frame-rate independent EMA: snappy turn-in, even faster recenter / counter-steer.
    const returningOrReversing =
      target === 0 ||
      Math.abs(target) < Math.abs(this.smoothValue) ||
      target * this.smoothValue < 0;
    const tau = returningOrReversing ? 0.02 : 0.032;
    const alpha = 1 - Math.exp(-dt / tau);
    const next = this.smoothValue + (target - this.smoothValue) * alpha;
    this.smoothValue = Math.abs(next) < 0.008 && target === 0 ? 0 : next;
    return this.smoothValue;
  }

  _watchSensor(eventName, readSteering, { onTimeout = null } = {}) {
    let probeTimer;
    const listener = (event) => {
      const value = readSteering(event);
      if (value === null) return;
      if (!this.active) {
        clearTimeout(probeTimer);
        this.active = true;
        this.activeSource = eventName;
      }
      if (value === this.lastValue) return;
      this.lastValue = value;
      this.onChange?.(value);
    };
    const removeListener = () => {
      clearTimeout(probeTimer);
      globalThis.window?.removeEventListener(eventName, listener);
    };
    probeTimer = setTimeout(() => {
      if (!this.active) {
        removeListener();
        if (eventName === "deviceorientation") this.orientationBound = false;
        else this.motionBound = false;
        if (onTimeout) onTimeout();
        else this.onUnavailable?.();
      }
    }, PROBE_TIMEOUT);

    globalThis.window?.addEventListener(eventName, listener);
    this.sensorCleanups.push(removeListener);
  }

  destroy() {
    for (const cleanup of this.sensorCleanups) cleanup();
    this.sensorCleanups.length = 0;
    this.active = false;
    this.activeSource = null;
    this.lastValue = null;
    this.lastTimestamp = null;
  }
}

export { DeviceSteering, normalizeTilt, motionGravityToTiltDeg, wrapDegrees };
