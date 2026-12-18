import {
  ACTION_KEYS,
  getInputRatios,
  MODE_BUTTON_X_MIN_RATIO,
  MODE_BUTTON_X_MAX_RATIO,
  MODE_BUTTON_Y_MIN_RATIO,
  PREVENT_DEFAULT_KEYS,
} from "../constants/index.js";
import { DeviceSteering } from "./device-steering.js";
const BOOST_KEYS = [ACTION_KEYS.SPACE, ACTION_KEYS.ENTER, ACTION_KEYS.ARROW_UP];
const BRAKE_KEYS = [ACTION_KEYS.ARROW_DOWN, ACTION_KEYS.KEY_S];
const LEFT_KEYS = [ACTION_KEYS.ARROW_LEFT, ACTION_KEYS.KEY_A];
const RIGHT_KEYS = [ACTION_KEYS.ARROW_RIGHT, ACTION_KEYS.KEY_D];
const CONTROL_KEYS = [...BOOST_KEYS, ...BRAKE_KEYS, ...LEFT_KEYS, ...RIGHT_KEYS];
const KEY_STEER_STRENGTH = 0.72;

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
    this._activePointers = new Map();
    this.deviceSteering = new DeviceSteering({
      onChange: () => this._publishSteering(),
      onUnavailable: () => handlers.onGyroscopeUnavailable?.(),
      onPermissionChange: (state) => handlers.onGyroPermissionChange?.(state),
    });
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
  requestOrientationPermission() {
    return this.deviceSteering.requestPermission();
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
    this.deviceSteering.reset();
    this.handlers.onSteerChange(0);
  }
  bindEvents() {
    const activePointers = this._activePointers;
    const evaluatePointerStates = () => {
      let hasBrake = false;
      let hasBoost = false;
      let steerValue = 0;
      let steeringActive = false;
      const dragThreshold = Math.max(4, this.canvas.width * 0.012);
      const fullSteerDrag = Math.max(dragThreshold + 1, Math.min(82, this.canvas.width * 0.13));
      const raceActive = this.handlers.isRaceActive?.();
      for (const pointer of activePointers.values()) {
        const { x, startX, startY } = pointer;
        if (this.isInModeButton(startX, startY)) continue;
        if (!raceActive) continue;
        if (this.isInBoostZone(startX)) {
          hasBoost = true;
        } else if (this.isInBrakeZone(startX)) {
          hasBrake = true;
        } else {
          steeringActive = true;
          const drag = x - startX;
          if (Math.abs(drag) > dragThreshold) {
            const dragStrength = Math.min(
              1,
              (Math.abs(drag) - dragThreshold) /
                (fullSteerDrag - dragThreshold),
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
        const tutorialActive = this.handlers.isTutorialActive?.() === true;
        const racing = this.handlers.isRaceActive?.();
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
        const { x, y } = this.getCanvasCoords(e.clientX, e.clientY);
        activePointers.set(e.pointerId, { x, y, startX: x, startY: y });
        if (tutorialActive) {
          this.handlers.onPointerDown?.(x, y);
        } else if (this.isInModeButton(x, y)) {
          this.handlers.onModeToggle();
        } else if (
          !this.handlers.isRaceActive?.() ||
          (!this.isInBoostZone(x) && !this.isInBrakeZone(x))
        ) {
          this.handlers.onPointerDown?.(x, y);
        }
        if (!racing && this.handlers.isRaceActive?.()) activePointers.delete(e.pointerId);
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
    this.deviceSteering.bindAvailableSensor();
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
    const keySteer = (Number(rightPressed) - Number(leftPressed)) * KEY_STEER_STRENGTH;
    const steer = hasSteeringKey
      ? keySteer
      : this._pointerSteeringActive
        ? this._pointerSteer
        : this.deviceSteering.lastValue || 0;
    this.handlers.onSteerChange(steer);
  }
}
export { InputController };
