import { DeviceSteering } from "../../systems/device-steering.js";

export function createInputController({
  canvas,
  isRaceActive = () => false,
  onReset,
  onToggleCamera,
  onToggleMute,
  onTogglePause,
  onToggleDebug,
  onUserGesture,
  onStartMenuConfirm,
  initialSteeringMode = "tilt",
  initialTiltSensitivity = "medium",
} = {}) {
  const keys = new Set();
  const touchState = {
    deviceSteer: 0,
  };
  const screenPointers = new Map();
  const cleanupFns = [];
  let aeroMode = "Z";
  let steeringMode = initialSteeringMode;
  let gyroPermissionGranted = false;
  let touchControlsEnabled = true;
  let screenBrake = false;
  let screenBoost = false;
  let screenSteer = null;

  function syncSteeringMode() {
    const body = globalThis.document?.body;
    if (!body) return;
    body.dataset.steeringMode = steeringMode;
    body.dataset.gyroActive = String(deviceSteering.active || gyroPermissionGranted);
  }

  const deviceSteering = new DeviceSteering({
    sensitivity: initialTiltSensitivity,
    onChange: (value) => {
      touchState.deviceSteer = value;
      syncSteeringMode();
    },
    onUnavailable: () => {
      gyroPermissionGranted = false;
      syncSteeringMode();
    },
    onPermissionChange: (status) => {
      gyroPermissionGranted = status === "granted";
      syncSteeringMode();
    },
  });
  deviceSteering.bindAvailableSensor();
  syncSteeringMode();

  function toggleAero() {
    aeroMode = aeroMode === "X" ? "Z" : "X";
  }

  function releaseAllInputs() {
    keys.clear();
    screenPointers.clear();
    touchState.deviceSteer = 0;
    screenBrake = false;
    screenBoost = false;
    screenSteer = null;
    deviceSteering.reset();
  }

  function updateScreenTouchState() {
    let hasBrake = false;
    let hasBoost = false;
    let steerValue = null;
    const rect = canvas?.getBoundingClientRect();
    const width = rect?.width ?? 0;
    const dragThreshold = Math.max(4, width * 0.012);
    const fullSteerDrag = Math.max(dragThreshold + 1, Math.min(82, width * 0.13));

    for (const pointer of screenPointers.values()) {
      if (pointer.zone === "brake") {
        hasBrake = true;
      } else if (pointer.zone === "boost") {
        hasBoost = true;
      } else {
        const drag = pointer.x - pointer.startX;
        if (Math.abs(drag) > dragThreshold) {
          const dragStrength = Math.min(
            1,
            (Math.abs(drag) - dragThreshold) / (fullSteerDrag - dragThreshold),
          );
          const value = Math.sign(drag) * dragStrength;
          if (steerValue === null || Math.abs(value) > Math.abs(steerValue)) {
            steerValue = value;
          }
        } else if (steerValue === null) {
          steerValue = 0;
        }
      }
    }

    screenBrake = hasBrake;
    screenBoost = hasBoost;
    screenSteer = steerValue;
  }

  function bindScreenTouchControls() {
    if (!canvas) return;

    const getLocalX = (clientX) => clientX - canvas.getBoundingClientRect().left;

    const onPointerDown = (event) => {
      if (!touchControlsEnabled || !isRaceActive()) return;
      if (
        event.pointerType === "mouse" &&
        globalThis.document?.body?.dataset.touchControls !== "on"
      ) {
        return;
      }
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      event.preventDefault();
      onUserGesture?.();
      const x = getLocalX(event.clientX);
      const leftRatio = rect.height > rect.width ? 0.35 : 0.25;
      const rightRatio = 1 - leftRatio;
      const zone =
        x <= rect.width * leftRatio ? "brake" : x >= rect.width * rightRatio ? "boost" : "steer";
      screenPointers.set(event.pointerId, { zone, startX: x, x });
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture may be unavailable for synthetic or interrupted events.
      }
      updateScreenTouchState();
    };

    const onPointerMove = (event) => {
      const pointer = screenPointers.get(event.pointerId);
      if (!pointer) return;
      event.preventDefault();
      screenPointers.set(event.pointerId, { ...pointer, x: getLocalX(event.clientX) });
      updateScreenTouchState();
    };

    const onPointerEnd = (event) => {
      if (!screenPointers.delete(event.pointerId)) return;
      event.preventDefault?.();
      updateScreenTouchState();
    };

    canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
    canvas.addEventListener("pointermove", onPointerMove, { passive: false });
    canvas.addEventListener("pointerup", onPointerEnd, { passive: false });
    canvas.addEventListener("pointercancel", onPointerEnd);
    canvas.addEventListener("lostpointercapture", onPointerEnd);
    cleanupFns.push(
      () => canvas.removeEventListener("pointerdown", onPointerDown),
      () => canvas.removeEventListener("pointermove", onPointerMove),
      () => canvas.removeEventListener("pointerup", onPointerEnd),
      () => canvas.removeEventListener("pointercancel", onPointerEnd),
      () => canvas.removeEventListener("lostpointercapture", onPointerEnd),
    );
  }

  function onKeyDown(e) {
    onUserGesture?.();
    const code = e.code;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "F3"].includes(code)) {
      e.preventDefault();
    }
    if (!e.repeat) {
      if (code === "Enter" || code === "Space") onStartMenuConfirm?.(code);
      if (code === "Escape" || code === "KeyP") onTogglePause?.();
      else if (code === "F3") onToggleDebug?.();
      else if (code === "KeyX") aeroMode = "X";
      else if (code === "KeyZ") aeroMode = "Z";
      else if (code === "KeyE" || code === "ShiftLeft" || code === "ShiftRight") toggleAero();
      else if (code === "KeyR") onReset?.();
      else if (code === "KeyC") onToggleCamera?.();
      else if (code === "KeyM") onToggleMute?.();
    }
    keys.add(code);
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function onVisibilityChange() {
    if (globalThis.document?.hidden) releaseAllInputs();
  }

  globalThis.window?.addEventListener("keydown", onKeyDown, { passive: false });
  globalThis.window?.addEventListener("keyup", onKeyUp);
  globalThis.window?.addEventListener("blur", releaseAllInputs);
  globalThis.document?.addEventListener("visibilitychange", onVisibilityChange);

  cleanupFns.push(() => {
    globalThis.window?.removeEventListener("keydown", onKeyDown);
    globalThis.window?.removeEventListener("keyup", onKeyUp);
    globalThis.window?.removeEventListener("blur", releaseAllInputs);
    globalThis.document?.removeEventListener("visibilitychange", onVisibilityChange);
  });

  function attachTouchControls({ aeroBtn }) {
    bindScreenTouchControls();
    if (aeroBtn) {
      const onAero = (ev) => {
        ev.preventDefault();
        onUserGesture?.();
        toggleAero();
      };
      aeroBtn.addEventListener("pointerdown", onAero);
      cleanupFns.push(() => aeroBtn.removeEventListener("pointerdown", onAero));
    }
    syncSteeringMode();
  }

  function setSteeringMode(mode) {
    if (mode !== "tilt" && mode !== "touch") {
      throw new TypeError(`Unsupported steering mode: ${mode}`);
    }
    steeringMode = mode;
    syncSteeringMode();
  }

  function setTiltSensitivity(level) {
    return deviceSteering.setSensitivity(level);
  }

  function setTouchControlsEnabled(enabled) {
    touchControlsEnabled = Boolean(enabled);
    if (!touchControlsEnabled) {
      screenPointers.clear();
      updateScreenTouchState();
    }
  }

  function read() {
    const steerLeft = keys.has("ArrowLeft") || keys.has("KeyA");
    const steerRight = keys.has("ArrowRight") || keys.has("KeyD");
    const digitalSteering = (steerRight ? 1 : 0) - (steerLeft ? 1 : 0);
    const steering =
      digitalSteering !== 0
        ? digitalSteering
        : screenSteer !== null
          ? screenSteer
          : steeringMode === "tilt" && deviceSteering.active
            ? touchState.deviceSteer
            : 0;
    const brake = keys.has("ArrowDown") || keys.has("KeyS") || screenBrake ? 1 : 0;
    // F1 2026 rule + mobile ergonomics: braking automatically closes active aero to Mode Z (High Downforce).
    if (brake > 0 && aeroMode === "X") {
      aeroMode = "Z";
    }
    // Preserve original 2D control binding: Space or ArrowUp/W triggers ERS Boost while keeping auto-throttle
    const boost = keys.has("Space") || keys.has("ArrowUp") || keys.has("KeyW") || screenBoost;

    return {
      steering,
      throttle: 1,
      brake,
      boost,
      aeroMode,
    };
  }

  function resetAero() {
    aeroMode = "Z";
  }

  function destroy() {
    releaseAllInputs();
    for (const fn of cleanupFns) fn();
    cleanupFns.length = 0;
    deviceSteering.destroy();
  }

  return {
    read,
    attachTouchControls,
    setSteeringMode,
    setTiltSensitivity,
    setTouchControlsEnabled,
    requestGyroPermission: () => deviceSteering.requestPermission(),
    prepareGyroForRace: () => deviceSteering.prepareRaceStart(),
    calibrateGyro: () => deviceSteering.calibrate(),
    getTiltStatus: () => ({
      active: deviceSteering.active,
      source: deviceSteering.activeSource,
      sensitivity: deviceSteering.sensitivity,
      value: touchState.deviceSteer,
    }),
    resetAero,
    releaseAllInputs,
    destroy,
  };
}
