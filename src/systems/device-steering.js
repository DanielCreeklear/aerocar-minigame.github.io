import {
  STEER_DEADZONE_DEG,
  STEER_MAX_TILT_DEG,
  STEER_DEADZONE_MS2,
  STEER_MAX_TILT_MS2,
} from "../constants/index.js";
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

class DeviceSteering {
  constructor({ onChange, onUnavailable, onPermissionChange }) {
    this.onChange = onChange;
    this.onUnavailable = onUnavailable;
    this.onPermissionChange = onPermissionChange;
    this.lastValue = null;
    this.lastRaw = null;
    this.baselineRaw = null;
    this.smoothValue = 0;
    this.lastScreenAngle = getScreenAngle();
    this.permissionRequested = false;
    this.orientationBound = false;
    this.motionBound = false;
    this.active = false;
    this.permissionPromise = null;
    this.sensorCleanups = [];
  }

  bindAvailableSensor() {
    if (requiresMotionPermission || requiresOrientationPermission) return;
    if (isIOSWithoutPermission) {
      this.onUnavailable?.();
    } else if (isAndroid && browserSupportsDeviceOrientation) {
      this._bindOrientation();
    } else if (browserSupportsDeviceMotion) {
      this._bindMotion();
    } else if (browserSupportsDeviceOrientation) {
      this._bindOrientation();
    }
  }

  requestPermission() {
    if (this.permissionPromise) return this.permissionPromise;
    if (this.permissionRequested) return Promise.resolve();
    this.permissionRequested = true;

    if (requiresMotionPermission) {
      this.permissionPromise = this._requestPermission(DeviceMotionEvent, () => this._bindMotion());
    } else if (requiresOrientationPermission) {
      this.permissionPromise = this._requestPermission(DeviceOrientationEvent, () =>
        this._bindOrientation(),
      );
    }
    return this.permissionPromise || Promise.resolve();
  }

  reset() {
    this.lastValue = null;
    this.smoothValue = 0;
  }

  calibrate() {
    if (this.lastRaw === null) {
      this.baselineRaw = null;
      return false;
    }
    this.baselineRaw = this.lastRaw;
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
          bindSensor();
          this.onPermissionChange?.("granted");
        } else {
          this.onPermissionChange?.("denied");
        }
      })
      .catch(() => this.onPermissionChange?.("denied"));
  }

  _bindOrientation() {
    if (this.orientationBound) return;
    this.orientationBound = true;
    this._watchSensor("deviceorientation", (event) => {
      const tilt = getOrientationTilt(event);
      if (tilt == null || !Number.isFinite(tilt)) return null;
      this._syncOrientationBaseline(tilt);
      const relative = tilt - (this.baselineRaw ?? 0);
      return this._smooth(normalizeTilt(relative), 0.25);
    });
  }

  _bindMotion() {
    if (this.motionBound) return;
    this.motionBound = true;
    this._watchSensor("devicemotion", (event) => {
      const acceleration = event.accelerationIncludingGravity;
      if (!acceleration) return null;
      const raw = getMotionTilt(acceleration);
      if (!Number.isFinite(raw)) return null;
      this._syncOrientationBaseline(raw, true);
      const relative = raw - (this.baselineRaw ?? 0);
      return this._smooth(normalizeAcceleration(relative), 0.22);
    });
  }

  _syncOrientationBaseline(raw, isAccel = false) {
    const angle = getScreenAngle();
    this.lastRaw = raw;
    if (angle !== this.lastScreenAngle) {
      this.lastScreenAngle = angle;
      this.baselineRaw = raw;
      this.smoothValue = 0;
      return;
    }
    if (this.baselineRaw === null) {
      // Auto-capture a comfortable resting tilt within sensible limits on first reading.
      const limit = isAccel ? 4.5 : 32;
      this.baselineRaw = Math.max(-limit, Math.min(limit, raw));
    }
  }

  _smooth(target, alpha) {
    const next = this.smoothValue + (target - this.smoothValue) * alpha;
    this.smoothValue = Math.abs(next) < 0.008 && target === 0 ? 0 : next;
    return this.smoothValue;
  }

  _watchSensor(eventName, readSteering) {
    let probeTimer;
    const listener = (event) => {
      if (!this.active) {
        clearTimeout(probeTimer);
        this.active = true;
      }
      const value = readSteering(event);
      if (value === null || value === this.lastValue) return;
      this.lastValue = value;
      this.onChange(value);
    };
    const removeListener = () => {
      clearTimeout(probeTimer);
      window.removeEventListener(eventName, listener);
    };
    probeTimer = setTimeout(() => {
      if (!this.active) {
        removeListener();
        if (eventName === "deviceorientation") this.orientationBound = false;
        else this.motionBound = false;
        this.onUnavailable?.();
      }
    }, PROBE_TIMEOUT);

    window.addEventListener(eventName, listener);
    this.sensorCleanups.push(removeListener);
  }

  destroy() {
    for (const cleanup of this.sensorCleanups) cleanup();
    this.sensorCleanups.length = 0;
    this.active = false;
    this.lastValue = null;
  }
}

function getScreenAngle() {
  return globalThis.screen?.orientation?.angle ?? globalThis.window?.orientation ?? 0;
}

function getOrientationTilt(event) {
  const angle = getScreenAngle();
  if (angle === 90) return -event.beta;
  if (angle === -90 || angle === 270) return event.beta;
  if (angle === 180) return -event.gamma;
  return event.gamma;
}

function getMotionTilt(acceleration) {
  const angle = getScreenAngle();
  if (angle === 90) return -(acceleration.y ?? 0);
  if (angle === -90 || angle === 270) return acceleration.y ?? 0;
  if (angle === 180) return (isAndroid ? 1 : -1) * (acceleration.x ?? 0);
  return (isAndroid ? -1 : 1) * (acceleration.x ?? 0);
}

function applySteeringCurve(linear) {
  return Math.sign(linear) * Math.pow(Math.min(1, Math.abs(linear)), 1.45);
}

function normalizeTilt(raw) {
  const magnitude = Math.abs(raw);
  const maxTilt = Math.max(
    STEER_DEADZONE_DEG + 4,
    getPhysicsValue("STEER_MAX_TILT_DEG", STEER_MAX_TILT_DEG),
  );
  if (magnitude < STEER_DEADZONE_DEG) return 0;
  const linear = Math.min(1, (magnitude - STEER_DEADZONE_DEG) / (maxTilt - STEER_DEADZONE_DEG));
  return Math.sign(raw) * applySteeringCurve(linear);
}

function normalizeAcceleration(raw) {
  const magnitude = Math.abs(raw);
  if (magnitude < STEER_DEADZONE_MS2) return 0;
  const linear = Math.min(
    1,
    (magnitude - STEER_DEADZONE_MS2) / (STEER_MAX_TILT_MS2 - STEER_DEADZONE_MS2),
  );
  return Math.sign(raw) * applySteeringCurve(linear);
}

export { DeviceSteering };
