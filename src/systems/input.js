import {
  ACTION_KEYS,
  getInputRatios,
  MODE_BUTTON_X_MIN_RATIO,
  MODE_BUTTON_X_MAX_RATIO,
  MODE_BUTTON_Y_MIN_RATIO,
  PREVENT_DEFAULT_KEYS,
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
  isIOS,
} from "../utils/platform.js";
function normalizeTilt(raw) {
  const sign = Math.sign(raw);
  const abs = Math.abs(raw);
  const maxTilt = getPhysicsValue("STEER_MAX_TILT_DEG", STEER_MAX_TILT_DEG);
  if (abs < STEER_DEADZONE_DEG) return 0;
  return (
    sign *
    Math.min(
      1,
      (abs - STEER_DEADZONE_DEG) / (maxTilt - STEER_DEADZONE_DEG),
    )
  );
}
function normalizeTiltMs2(raw) {
  const sign = Math.sign(raw);
  const abs = Math.abs(raw);
  if (abs < STEER_DEADZONE_MS2) return 0;
  return (
    sign *
    Math.min(
      1,
      (abs - STEER_DEADZONE_MS2) / (STEER_MAX_TILT_MS2 - STEER_DEADZONE_MS2),
    )
  );
}
const ORIENTATION_PROBE_TIMEOUT = 2000;
const BOOST_KEYS = [ACTION_KEYS.SPACE, ACTION_KEYS.ENTER, ACTION_KEYS.ARROW_UP];
const BRAKE_KEYS = [ACTION_KEYS.ARROW_DOWN, ACTION_KEYS.KEY_S];
const LEFT_KEYS = [ACTION_KEYS.ARROW_LEFT, ACTION_KEYS.KEY_A];
const RIGHT_KEYS = [ACTION_KEYS.ARROW_RIGHT, ACTION_KEYS.KEY_D];
const CONTROL_KEYS = [...BOOST_KEYS, ...BRAKE_KEYS, ...LEFT_KEYS, ...RIGHT_KEYS];

function hasPressedKey(pressedCodes, keys) {
  return keys.some((code) => pressedCodes.has(code));
}

class InputController {
  constructor(canvas, handlers) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.isKeyBraking = false;
    this.isKeyBoosting = false;
    this._pointerBraking = false;
    this._pointerBoosting = false;
    this._pointerSteeringActive = false;
    this._pointerSteer = 0;
    this._pressedCodes = new Set();
    this._lastGyroSteer = null; 
    this._activePointers = new Map();
    this._iosPermissionRequested = false;
    this._orientationBound = false;
    this._motionBound = false;
    this._gyroscopeActive = false;
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this.bindEvents();
  }
  getCanvasCoords(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = rect.width ? this.canvas.width / rect.width : 1;
    const scaleY = rect.height ? this.canvas.height / rect.height : 1;
    return {
      x: Math.max(
        0,
        Math.min(this.canvas.width, (clientX - rect.left) * scaleX),
      ),
      y: Math.max(
        0,
        Math.min(this.canvas.height, (clientY - rect.top) * scaleY),
      ),
    };
  }
  isInModeButton(x, y) {
    
    
    if (!this.handlers.isRaceActive?.()) return false;
    return (
      x >= this.canvas.width * MODE_BUTTON_X_MIN_RATIO &&
      x <= this.canvas.width * MODE_BUTTON_X_MAX_RATIO &&
      y >= this.canvas.height * MODE_BUTTON_Y_MIN_RATIO
    );
  }
  isInBoostZone(x) {
    const ratios = getInputRatios(this.canvas.width, this.canvas.height);
    return x >= this.canvas.width * ratios.right;
  }
  isInBrakeZone(x) {
    const ratios = getInputRatios(this.canvas.width, this.canvas.height);
    return x <= this.canvas.width * ratios.left;
  }
  _bindDeviceOrientationEvent() {
    if (this._orientationBound) return;
    this._orientationBound = true;
    const probeTimer = setTimeout(() => {
      if (!this._gyroscopeActive) {
        this._orientationBound = false;
      }
    }, ORIENTATION_PROBE_TIMEOUT);
    window.addEventListener("deviceorientation", (e) => {
      if (!this._gyroscopeActive) {
        clearTimeout(probeTimer);
        this._gyroscopeActive = true;
      }
      const screenAngle =
        (screen.orientation && screen.orientation.angle) ||
        window.orientation ||
        0;
      let raw;
      if (screenAngle === 90) {
        
        raw = -e.beta;
      } else if (screenAngle === -90 || screenAngle === 270) {
        
        raw = e.beta;
      } else {
        
        
        raw = e.gamma;
      }
      if (raw === null || raw === undefined) return;
      const steerValue = normalizeTilt(raw);
      
      
      if (steerValue !== this._lastGyroSteer) {
        this._lastGyroSteer = steerValue;
        this._publishSteering();
      }
    });
  }
  _bindDeviceMotionEvent() {
    if (this._motionBound) return;
    this._motionBound = true;
    const probeTimer = setTimeout(() => {
      if (!this._gyroscopeActive) {
        this._motionBound = false;
      }
    }, ORIENTATION_PROBE_TIMEOUT);
    window.addEventListener("devicemotion", (e) => {
      if (!this._gyroscopeActive) {
        clearTimeout(probeTimer);
        this._gyroscopeActive = true;
      }
      const ag = e.accelerationIncludingGravity;
      if (!ag) return;
      const screenAngle =
        (screen.orientation && screen.orientation.angle) ||
        window.orientation ||
        0;
      let raw;
      if (screenAngle === 90) {
        
        raw = ag.y != null ? -ag.y : 0;
      } else if (screenAngle === -90 || screenAngle === 270) {
        
        raw = ag.y != null ? ag.y : 0;
      } else {
        
        
        
        raw = ag.x != null ? (isAndroid ? -ag.x : ag.x) : 0;
      }
      const steerValue = normalizeTiltMs2(raw);
      
      
      if (steerValue !== this._lastGyroSteer) {
        this._lastGyroSteer = steerValue;
        this._publishSteering();
      }
    });
  }
  _requestIOSOrientationPermission() {
    if (this._iosPermissionRequested) return;
    this._iosPermissionRequested = true;
    if (requiresMotionPermission) {
      DeviceMotionEvent.requestPermission()
        .then((state) => {
          if (state === "granted") {
            this._bindDeviceMotionEvent();
            this.handlers.onGyroPermissionChange?.("granted");
          } else {
            this.handlers.onGyroPermissionChange?.("denied");
          }
        })
        .catch(() => {
          this.handlers.onGyroPermissionChange?.("denied");
        });
    } else if (requiresOrientationPermission) {
      DeviceOrientationEvent.requestPermission()
        .then((state) => {
          if (state === "granted") {
            this._bindDeviceOrientationEvent();
            this.handlers.onGyroPermissionChange?.("granted");
          } else {
            this.handlers.onGyroPermissionChange?.("denied");
          }
        })
        .catch(() => {
          this.handlers.onGyroPermissionChange?.("denied");
        });
    }
  }
  requestOrientationPermission() {
    this._requestIOSOrientationPermission();
  }
  resetInputState() {
    this._activePointers.clear();
    this.isKeyBraking = false;
    this.isKeyBoosting = false;
    this._pointerBraking = false;
    this._pointerBoosting = false;
    this._pointerSteeringActive = false;
    this._pointerSteer = 0;
    this._pressedCodes.clear();
    this._publishHeldActions();
    this._lastGyroSteer = null;
    this.handlers.onSteerChange(0);
  }
  bindEvents() {
    const activePointers = this._activePointers;
    const evaluatePointerStates = () => {
      let hasBrake = false;
      let hasBoost = false;
      let steerValue = 0;
      let steeringActive = false;
      const dragThreshold = Math.max(12, this.canvas.width * 0.025);
      const fullSteerDrag = Math.max(dragThreshold + 1, this.canvas.width * 0.14);
      for (const pointer of activePointers.values()) {
        const { x, startX, startY } = pointer;
        if (this.isInModeButton(startX, startY)) continue;
        if (this.isInBoostZone(startX)) {
          hasBoost = true;
        } else if (this.isInBrakeZone(startX)) {
          hasBrake = true;
        } else if (this.handlers.isRaceActive?.()) {
          steeringActive = true;
          const drag = x - startX;
          if (Math.abs(drag) > dragThreshold) {
          const dragStrength = Math.min(
            1,
            (Math.abs(drag) - dragThreshold) / (fullSteerDrag - dragThreshold),
          );
          const value = Math.sign(drag) * dragStrength;
            if (Math.abs(value) > Math.abs(steerValue)) steerValue = value;
          }
        }
      }
      this._pointerBraking = hasBrake;
      this._pointerBoosting = hasBoost;
      this._pointerSteeringActive = steeringActive;
      this._pointerSteer = steerValue;
      this._publishHeldActions();
      this._publishSteering();
    };
    this.canvas.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        this._requestIOSOrientationPermission();
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
        const { x, y } = this.getCanvasCoords(e.clientX, e.clientY);
        activePointers.set(e.pointerId, { x, y, startX: x, startY: y });
        if (this.isInModeButton(x, y)) {
          this.handlers.onModeToggle();
        } else if (
          !this.handlers.isRaceActive?.() ||
          (!this.isInBoostZone(x) && !this.isInBrakeZone(x))
        ) {
          this.handlers.onPointerDown?.(x, y);
        }
        evaluatePointerStates();
      },
      { passive: false },
    );
    this.canvas.addEventListener(
      "pointermove",
      (e) => {
        if (!activePointers.has(e.pointerId)) return;
        e.preventDefault();
        const { x, y } = this.getCanvasCoords(e.clientX, e.clientY);
        const pointer = activePointers.get(e.pointerId);
        activePointers.set(e.pointerId, {
          ...pointer,
          x,
          y,
        });
        this.handlers.onPointerMove?.(x, y);
        evaluatePointerStates();
      },
      { passive: false },
    );
    this.canvas.addEventListener(
      "pointerup",
      (e) => {
        e.preventDefault();
        const prev = activePointers.get(e.pointerId);
        activePointers.delete(e.pointerId);
        if (prev) this.handlers.onPointerUp?.(prev.x, prev.y);
        evaluatePointerStates();
      },
      { passive: false },
    );
    this.canvas.addEventListener("pointercancel", (e) => {
      const prev = activePointers.get(e.pointerId);
      activePointers.delete(e.pointerId);
      if (prev) this.handlers.onPointerUp?.(prev.x, prev.y);
      evaluatePointerStates();
    });
    this.canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
    });
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);
    window.addEventListener("blur", this.resetInputState.bind(this));
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) this.resetInputState();
      });
    }
    if (!requiresMotionPermission && !requiresOrientationPermission) {
      if (isIOSWithoutPermission) {
        this.handlers.onGyroscopeUnavailable?.();
      } else if (isAndroid && browserSupportsDeviceOrientation) {
        this._bindDeviceOrientationEvent();
      } else if (browserSupportsDeviceMotion) {
        this._bindDeviceMotionEvent();
      } else if (browserSupportsDeviceOrientation) {
        this._bindDeviceOrientationEvent();
      }
    }
    if (typeof history !== "undefined" && history.pushState) {
      history.pushState({ gameActive: true }, "");
      window.addEventListener("popstate", () => {
        history.pushState({ gameActive: true }, "");
      });
    }
  }
  _onKeyDown(e) {
    if (PREVENT_DEFAULT_KEYS.includes(e.code)) e.preventDefault();
    if (CONTROL_KEYS.includes(e.code)) {
      const wasBoosting = this.isKeyBoosting;
      this._pressedCodes.add(e.code);
      this.isKeyBoosting = hasPressedKey(this._pressedCodes, BOOST_KEYS);
      this.isKeyBraking = hasPressedKey(this._pressedCodes, BRAKE_KEYS);
      this._publishHeldActions();
      this._publishSteering();
      if (this.isKeyBoosting && !wasBoosting) {
        this.handlers.onScreenTap(
          this.canvas.width * 0.5,
          this.canvas.height * 0.5,
        );
      }
    }
    if (
      (e.code === ACTION_KEYS.KEY_Z || e.code === ACTION_KEYS.KEY_X) &&
      !e.repeat
    ) {
      this.handlers.onModeToggle();
      return;
    }
    if (e.code === ACTION_KEYS.KEY_T && !e.repeat) {
      this.handlers.onTelemetryExport?.();
    }
    if (e.code === ACTION_KEYS.KEY_C && !e.repeat) {
      this.handlers.onTelemetryExportCSV?.();
    }
    if (e.code === ACTION_KEYS.KEY_H && !e.repeat) {
      this.handlers.onTelemetryHudToggle?.();
    }
    if ((e.key === "Escape" || e.key === "Esc") && !e.repeat) {
      if (this.handlers.isRaceActive?.()) {
        this.handlers.onBackToMenu?.();
      }
    }
  }
  _onKeyUp(e) {
    if (!CONTROL_KEYS.includes(e.code)) return;
    this._pressedCodes.delete(e.code);
    this.isKeyBoosting = hasPressedKey(this._pressedCodes, BOOST_KEYS);
    this.isKeyBraking = hasPressedKey(this._pressedCodes, BRAKE_KEYS);
    this._publishHeldActions();
    this._publishSteering();
  }
  _publishHeldActions() {
    this.handlers.onBoostChange(this.isKeyBoosting || this._pointerBoosting);
    this.handlers.onBrakeChange(this.isKeyBraking || this._pointerBraking);
  }
  _publishSteering() {
    const leftPressed = hasPressedKey(this._pressedCodes, LEFT_KEYS);
    const rightPressed = hasPressedKey(this._pressedCodes, RIGHT_KEYS);
    const hasSteeringKey = leftPressed || rightPressed;
    const keySteer = Number(rightPressed) - Number(leftPressed);
    const steer = hasSteeringKey
      ? keySteer
      : this._pointerSteeringActive
        ? this._pointerSteer
        : this._lastGyroSteer || 0;
    this.handlers.onSteerChange(steer);
  }
}
export { InputController };
