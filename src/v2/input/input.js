import { DeviceSteering } from "../../systems/device-steering.js";

export function createInputController({
  onReset,
  onToggleCamera,
  onToggleMute,
  onTogglePause,
  onToggleDebug,
  onUserGesture,
  onStartMenuConfirm,
  initialSteeringMode = "tilt",
} = {}) {
  const keys = new Set();
  const touchState = {
    left: false,
    right: false,
    dragSteer: null,
    brake: false,
    boost: false,
    deviceSteer: 0,
  };
  const cleanupFns = [];
  let aeroMode = "Z";
  let steeringMode = initialSteeringMode;
  let gyroPermissionGranted = false;

  function syncSteeringMode() {
    const body = globalThis.document?.body;
    if (!body) return;
    body.dataset.steeringMode = steeringMode;
    body.dataset.gyroActive = String(deviceSteering.active || gyroPermissionGranted);
  }

  const deviceSteering = new DeviceSteering({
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
    touchState.left = false;
    touchState.right = false;
    touchState.dragSteer = null;
    touchState.brake = false;
    touchState.boost = false;
    touchState.deviceSteer = 0;
    deviceSteering.reset();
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

  function bindTouchButton(el, prop) {
    if (!el) return;
    let activePointerId = null;
    const onDown = (ev) => {
      ev.preventDefault();
      onUserGesture?.();
      activePointerId = ev.pointerId;
      try {
        el.setPointerCapture?.(ev.pointerId);
      } catch {
        // Ignore capture errors on synthetic events.
      }
      touchState[prop] = true;
      el.classList.add("active");
    };
    const onUp = (ev) => {
      if (
        activePointerId !== null &&
        ev.pointerId !== undefined &&
        ev.pointerId !== activePointerId
      ) {
        return;
      }
      ev.preventDefault?.();
      activePointerId = null;
      touchState[prop] = false;
      el.classList.remove("active");
    };
    for (const evt of ["pointerup", "pointercancel", "lostpointercapture"]) {
      el.addEventListener(evt, onUp);
      cleanupFns.push(() => el.removeEventListener(evt, onUp));
    }
    el.addEventListener("pointerdown", onDown);
    cleanupFns.push(() => el.removeEventListener("pointerdown", onDown));
  }

  function bindSteerPad(steerPad, leftBtn, rightBtn) {
    if (!steerPad) {
      bindTouchButton(leftBtn, "left");
      bindTouchButton(rightBtn, "right");
      return;
    }

    let steerPointerId = null;

    const applySteerFromClientX = (clientX) => {
      const rect = steerPad.getBoundingClientRect();
      if (rect.width <= 0) return;
      const norm = ((clientX - rect.left) / rect.width) * 2 - 1;
      const clamped = Math.max(-1, Math.min(1, norm * 1.15));
      const deadzone = 0.08;
      const steerVal =
        Math.abs(clamped) < deadzone
          ? 0
          : Math.sign(clamped) * ((Math.abs(clamped) - deadzone) / (1 - deadzone));
      touchState.dragSteer = steerVal;
      leftBtn?.classList.toggle("active", steerVal < -0.05);
      rightBtn?.classList.toggle("active", steerVal > 0.05);
    };

    const onDown = (ev) => {
      ev.preventDefault();
      onUserGesture?.();
      steerPointerId = ev.pointerId;
      try {
        steerPad.setPointerCapture?.(ev.pointerId);
      } catch {
        // Ignore capture errors on synthetic events.
      }
      applySteerFromClientX(ev.clientX);
    };

    const onMove = (ev) => {
      if (steerPointerId === null || ev.pointerId !== steerPointerId) return;
      ev.preventDefault();
      applySteerFromClientX(ev.clientX);
    };

    const onUp = (ev) => {
      if (
        steerPointerId === null ||
        (ev.pointerId !== undefined && ev.pointerId !== steerPointerId)
      ) {
        return;
      }
      steerPointerId = null;
      touchState.dragSteer = null;
      leftBtn?.classList.remove("active");
      rightBtn?.classList.remove("active");
    };

    steerPad.addEventListener("pointerdown", onDown);
    steerPad.addEventListener("pointermove", onMove);
    for (const evt of ["pointerup", "pointercancel", "lostpointercapture"]) {
      steerPad.addEventListener(evt, onUp);
      cleanupFns.push(() => steerPad.removeEventListener(evt, onUp));
    }
    cleanupFns.push(() => steerPad.removeEventListener("pointerdown", onDown));
    cleanupFns.push(() => steerPad.removeEventListener("pointermove", onMove));
  }

  function attachTouchControls({ steerPad, leftBtn, rightBtn, brakeBtn, boostBtn, aeroBtn }) {
    bindSteerPad(steerPad, leftBtn, rightBtn);
    bindTouchButton(brakeBtn, "brake");
    bindTouchButton(boostBtn, "boost");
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

  function read() {
    const steerLeft = keys.has("ArrowLeft") || keys.has("KeyA") || touchState.left;
    const steerRight = keys.has("ArrowRight") || keys.has("KeyD") || touchState.right;
    const digitalSteering = (steerRight ? 1 : 0) - (steerLeft ? 1 : 0);
    const steering =
      digitalSteering !== 0
        ? digitalSteering
        : steeringMode === "tilt" && deviceSteering.active
          ? touchState.deviceSteer
          : (touchState.dragSteer ?? 0);
    const brake = keys.has("ArrowDown") || keys.has("KeyS") || touchState.brake ? 1 : 0;
    // F1 2026 rule + mobile ergonomics: braking automatically closes active aero to Mode Z (High Downforce).
    if (brake > 0 && aeroMode === "X") {
      aeroMode = "Z";
    }
    // Preserve original 2D control binding: Space or ArrowUp/W triggers ERS Boost while keeping auto-throttle
    const boost = keys.has("Space") || keys.has("ArrowUp") || keys.has("KeyW") || touchState.boost;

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
    requestGyroPermission: () => deviceSteering.requestPermission(),
    resetAero,
    releaseAllInputs,
    destroy,
  };
}
