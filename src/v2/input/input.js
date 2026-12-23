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
  initialSteeringMode = "touch",
  initialTiltSensitivity = "medium",
} = {}) {
  const keys = new Set();
  const touchState = {
    deviceSteer: 0,
  };
  const screenPointers = new Map();
  const cleanupFns = [];
  let aeroMode = "Z";
  let aeroActionCount = 0;
  let steeringMode = initialSteeringMode;
  let gyroPermissionGranted = false;
  let touchControlsEnabled = true;
  let screenBrake = false;
  let screenBoost = false;
  let screenSteer = null;
  let padSteer = null;
  let padBrake = false;
  let padBoost = false;
  const steerPadPointers = new Map();
  const analogPadPointers = new Map();
  const pedalPadPointers = new Map();
  const brakeBtnPointers = new Set();
  const boostBtnPointers = new Set();
  let analogKnobEl = null;
  let analogFullLock = false;

  function pulseHaptic(ms = 8) {
    try {
      globalThis.navigator?.vibrate?.(ms);
    } catch {
      // ignore unsupported vibration API
    }
  }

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
    aeroActionCount++;
    aeroMode = aeroMode === "X" ? "Z" : "X";
  }

  let clearControlStyles;
  function releaseAllInputs() {
    clearControlStyles?.();
    keys.clear();
    screenPointers.clear();
    steerPadPointers.clear();
    analogPadPointers.clear();
    pedalPadPointers.clear();
    brakeBtnPointers.clear();
    boostBtnPointers.clear();
    analogFullLock = false;
    if (analogKnobEl) {
      analogKnobEl.style.transform = "";
      analogKnobEl.classList.toggle("active", false);
      analogKnobEl.classList.toggle("full", false);
    }
    touchState.deviceSteer = 0;
    screenBrake = false;
    screenBoost = false;
    screenSteer = null;
    padSteer = null;
    padBrake = false;
    padBoost = false;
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
      if (!touchControlsEnabled || !isRaceActive() || steeringMode !== "tilt") return;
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
      let zone;
      if (steeringMode === "tilt" && deviceSteering.active) {
        // In tilt mode, give players foolproof 50/50 brake/ERS halves with zero steering-kill trap.
        zone = x < rect.width * 0.5 ? "brake" : "boost";
      } else {
        const leftRatio = rect.height > rect.width ? 0.35 : 0.25;
        const rightRatio = 1 - leftRatio;
        zone =
          x <= rect.width * leftRatio ? "brake" : x >= rect.width * rightRatio ? "boost" : "steer";
      }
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
      else if (code === "KeyX") {
        aeroMode = "X";
        aeroActionCount++;
      } else if (code === "KeyZ") {
        aeroMode = "Z";
        aeroActionCount++;
      } else if (code === "KeyE" || code === "ShiftLeft" || code === "ShiftRight") toggleAero();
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

  // Block iOS Safari pinch-zoom and double-tap-zoom without affecting multi-touch pointer controls.
  function preventZoomEvent(event) {
    if (event?.cancelable !== false) event?.preventDefault?.();
  }

  // Cancel Safari's long-press selection at touch start, before it can take
  // ownership of a held pointer. Never intercept menus or text fields.
  function protectControl(el) {
    if (!el?.addEventListener) return;
    let lastEnd = -Infinity;
    const onTouchEnd = (event) => {
      const now = Date.now();
      if (now - lastEnd <= 350) preventZoomEvent(event);
      lastEnd = now;
    };
    el.addEventListener("touchend", onTouchEnd, { passive: false });
    cleanupFns.push(() => el.removeEventListener("touchend", onTouchEnd));
    for (const type of ["touchstart", "contextmenu", "selectstart", "dragstart"]) {
      el.addEventListener(type, preventZoomEvent, { passive: false });
      cleanupFns.push(() => el.removeEventListener(type, preventZoomEvent));
    }
  }

  // A child button can lose implicit capture when its parent takes over.
  // That bubbling event is not a release of the parent's control.
  function bindHoldEnd(el, end) {
    const lost = (event) => {
      if (event.target === el) end(event);
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("lostpointercapture", lost);
    cleanupFns.push(() => {
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
      el.removeEventListener("lostpointercapture", lost);
    });
  }

  globalThis.window?.addEventListener("keydown", onKeyDown, { passive: false });
  globalThis.window?.addEventListener("keyup", onKeyUp);
  globalThis.window?.addEventListener("blur", releaseAllInputs);
  globalThis.document?.addEventListener("visibilitychange", onVisibilityChange);
  globalThis.document?.addEventListener?.("gesturestart", preventZoomEvent, { passive: false });
  globalThis.document?.addEventListener?.("gesturechange", preventZoomEvent, { passive: false });
  globalThis.document?.addEventListener?.("gestureend", preventZoomEvent, { passive: false });
  globalThis.document?.addEventListener?.("dblclick", preventZoomEvent, { passive: false });

  cleanupFns.push(() => {
    globalThis.window?.removeEventListener("keydown", onKeyDown);
    globalThis.window?.removeEventListener("keyup", onKeyUp);
    globalThis.window?.removeEventListener("blur", releaseAllInputs);
    globalThis.document?.removeEventListener("visibilitychange", onVisibilityChange);
    globalThis.document?.removeEventListener?.("gesturestart", preventZoomEvent);
    globalThis.document?.removeEventListener?.("gesturechange", preventZoomEvent);
    globalThis.document?.removeEventListener?.("gestureend", preventZoomEvent);
    globalThis.document?.removeEventListener?.("dblclick", preventZoomEvent);
  });

  function attachTouchControls({
    aeroBtn,
    analogPad,
    analogKnob,
    steerPad,
    steerLeftBtn,
    steerRightBtn,
    pedalPad,
    brakeBtn,
    boostBtn,
  } = {}) {
    analogKnobEl = analogKnob || null;
    const controls = [analogPad, steerLeftBtn, steerRightBtn, brakeBtn, boostBtn];
    clearControlStyles = () => {
      for (const control of controls) control?.classList.toggle("active", false);
    };
    bindScreenTouchControls();
    protectControl(canvas);
    protectControl(aeroBtn);
    protectControl(analogPad);
    protectControl(steerPad);
    protectControl(pedalPad);
    if (!pedalPad) {
      protectControl(brakeBtn);
      protectControl(boostBtn);
    }
    if (aeroBtn) {
      const onAero = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onUserGesture?.();
        pulseHaptic(10);
        toggleAero();
      };
      aeroBtn.addEventListener("pointerdown", onAero);
      cleanupFns.push(() => aeroBtn.removeEventListener("pointerdown", onAero));
    }

    if (analogPad) {
      const computeAnalogValue = (clientX, originX = null) => {
        const rect = analogPad.getBoundingClientRect();
        if (rect.width <= 0) return { steer: 0, ratio: 0 };
        const halfTravel = Math.max(24, rect.width * 0.38);
        const anchor = originX !== null ? originX : rect.left + rect.width * 0.5;
        const raw = Math.max(-1, Math.min(1, (clientX - anchor) / halfTravel));
        const abs = Math.abs(raw);
        // Small 6% center deadzone + progressive curve for silky high-speed precision
        const deadzone = 0.06;
        if (abs <= deadzone) return { steer: 0, ratio: raw };
        const normalized = (abs - deadzone) / (1 - deadzone);
        const curved = Math.sign(raw) * Math.pow(normalized, 1.18);
        return { steer: Math.max(-1, Math.min(1, curved)), ratio: raw };
      };
      const syncAnalogUi = (steer, ratio, active) => {
        padSteer = active ? steer : null;
        analogPad.classList.toggle("active", active);
        if (analogKnobEl) {
          const rect = analogPad.getBoundingClientRect();
          const maxShift = Math.max(18, rect.width * 0.34);
          analogKnobEl.style.transform = active
            ? `translateX(${(ratio * maxShift).toFixed(1)}px)`
            : "";
          analogKnobEl.classList.toggle("active", active);
          analogKnobEl.classList.toggle("full", active && Math.abs(steer) >= 0.96);
        }
        const nowFull = active && Math.abs(steer) >= 0.96;
        if (nowFull && !analogFullLock) pulseHaptic(6);
        analogFullLock = nowFull;
      };
      const onAnalogDown = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onUserGesture?.();
        const rect = analogPad.getBoundingClientRect();
        const centerX = rect.left + rect.width * 0.5;
        // Hybrid feel: touching inside the pad uses pad center for muscle memory;
        // dragging immediately updates smoothly without abrupt jumps.
        analogPadPointers.set(ev.pointerId, { originX: centerX });
        const { steer, ratio } = computeAnalogValue(ev.clientX, centerX);
        pulseHaptic(6);
        try {
          analogPad.setPointerCapture(ev.pointerId);
        } catch {
          // ignore
        }
        syncAnalogUi(steer, ratio, true);
      };
      const onAnalogMove = (ev) => {
        const entry = analogPadPointers.get(ev.pointerId);
        if (!entry) return;
        ev.preventDefault();
        const { steer, ratio } = computeAnalogValue(ev.clientX, entry.originX);
        syncAnalogUi(steer, ratio, true);
      };
      const onAnalogEnd = (ev) => {
        if (!analogPadPointers.delete(ev.pointerId)) return;
        ev.preventDefault?.();
        if (analogPadPointers.size === 0) {
          syncAnalogUi(0, 0, false);
        }
      };
      analogPad.addEventListener("pointerdown", onAnalogDown, { passive: false });
      analogPad.addEventListener("pointermove", onAnalogMove, { passive: false });
      bindHoldEnd(analogPad, onAnalogEnd);

      cleanupFns.push(
        () => analogPad.removeEventListener("pointerdown", onAnalogDown),
        () => analogPad.removeEventListener("pointermove", onAnalogMove),
      );
    }

    if (steerPad) {
      const syncPadUi = () => {
        let dir = 0;
        for (const val of steerPadPointers.values()) dir = val;
        padSteer = steerPadPointers.size > 0 ? dir : null;
        steerLeftBtn?.classList.toggle("active", dir < 0);
        steerRightBtn?.classList.toggle("active", dir > 0);
      };
      const resolveDir = (clientX, held) => {
        const rect = steerPad.getBoundingClientRect();
        if (rect.width <= 0) return 0;
        const rel = (clientX - rect.left) / rect.width;
        if (held && Math.abs(rel - 0.5) < 0.065) return held;
        return rel < 0.5 ? -1 : 1;
      };
      const onPadDown = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onUserGesture?.();
        const dir = resolveDir(ev.clientX);
        steerPadPointers.set(ev.pointerId, dir);
        pulseHaptic(6);
        try {
          steerPad.setPointerCapture(ev.pointerId);
        } catch {
          // ignore
        }
        syncPadUi();
      };
      const onPadMove = (ev) => {
        if (!steerPadPointers.has(ev.pointerId)) return;
        ev.preventDefault();
        const nextDir = resolveDir(ev.clientX, steerPadPointers.get(ev.pointerId));
        if (steerPadPointers.get(ev.pointerId) !== nextDir) {
          steerPadPointers.set(ev.pointerId, nextDir);
          pulseHaptic(5);
          syncPadUi();
        }
      };
      const onPadEnd = (ev) => {
        if (!steerPadPointers.delete(ev.pointerId)) return;
        ev.preventDefault?.();
        syncPadUi();
      };
      steerPad.addEventListener("pointerdown", onPadDown, { passive: false });
      steerPad.addEventListener("pointermove", onPadMove, { passive: false });
      bindHoldEnd(steerPad, onPadEnd);

      cleanupFns.push(
        () => steerPad.removeEventListener("pointerdown", onPadDown),
        () => steerPad.removeEventListener("pointermove", onPadMove),
      );
    }

    const bindHoldBtn = (btn, pointerSet, onUpdate) => {
      if (!btn) return;
      const sync = () => {
        const active = pointerSet.size > 0;
        btn.classList.toggle("active", active);
        onUpdate(active);
      };
      const onDown = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onUserGesture?.();
        pointerSet.add(ev.pointerId);
        pulseHaptic(8);
        try {
          btn.setPointerCapture(ev.pointerId);
        } catch {
          // ignore
        }
        sync();
      };
      const onEnd = (ev) => {
        if (!pointerSet.delete(ev.pointerId)) return;
        ev.preventDefault?.();
        sync();
      };
      btn.addEventListener("pointerdown", onDown, { passive: false });
      bindHoldEnd(btn, onEnd);

      cleanupFns.push(() => btn.removeEventListener("pointerdown", onDown));
    };

    if (pedalPad) {
      const syncPedalUi = () => {
        let mode = null;
        for (const val of pedalPadPointers.values()) mode = val;
        padBrake = mode === "brake";
        padBoost = mode === "boost";
        brakeBtn?.classList.toggle("active", padBrake);
        boostBtn?.classList.toggle("active", padBoost);
      };
      const resolvePedal = (clientX, held) => {
        const rect = pedalPad.getBoundingClientRect();
        if (rect.width <= 0) return "boost";
        const rel = (clientX - rect.left) / rect.width;
        // Slightly favor ERS on the right side (matches wider ERS button visual width).
        if (held && Math.abs(rel - 0.45) < 0.065) return held;
        return rel < 0.45 ? "brake" : "boost";
      };
      const onPedalDown = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onUserGesture?.();
        const mode = resolvePedal(ev.clientX);
        pedalPadPointers.set(ev.pointerId, mode);
        pulseHaptic(8);
        try {
          pedalPad.setPointerCapture(ev.pointerId);
        } catch {
          // ignore
        }
        syncPedalUi();
      };
      const onPedalMove = (ev) => {
        if (!pedalPadPointers.has(ev.pointerId)) return;
        ev.preventDefault();
        const nextMode = resolvePedal(ev.clientX, pedalPadPointers.get(ev.pointerId));
        if (pedalPadPointers.get(ev.pointerId) !== nextMode) {
          pedalPadPointers.set(ev.pointerId, nextMode);
          pulseHaptic(6);
          syncPedalUi();
        }
      };
      const onPedalEnd = (ev) => {
        if (!pedalPadPointers.delete(ev.pointerId)) return;
        ev.preventDefault?.();
        syncPedalUi();
      };
      pedalPad.addEventListener("pointerdown", onPedalDown, { passive: false });
      pedalPad.addEventListener("pointermove", onPedalMove, { passive: false });
      bindHoldEnd(pedalPad, onPedalEnd);

      cleanupFns.push(
        () => pedalPad.removeEventListener("pointerdown", onPedalDown),
        () => pedalPad.removeEventListener("pointermove", onPedalMove),
      );
    } else {
      bindHoldBtn(brakeBtn, brakeBtnPointers, (v) => {
        padBrake = v;
      });
      bindHoldBtn(boostBtn, boostBtnPointers, (v) => {
        padBoost = v;
      });
    }
    syncSteeringMode();
  }

  function setSteeringMode(mode) {
    if (mode !== "analog" && mode !== "tilt" && mode !== "touch") {
      throw new TypeError(`Unsupported steering mode: ${mode}`);
    }
    steeringMode = mode;
    if (steeringMode !== "tilt" && screenPointers.size > 0) {
      screenPointers.clear();
      updateScreenTouchState();
    }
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
    const useScreenZones = steeringMode === "tilt";
    const steering =
      digitalSteering !== 0
        ? digitalSteering
        : padSteer !== null
          ? padSteer
          : useScreenZones && screenSteer !== null
            ? screenSteer
            : useScreenZones && deviceSteering.active
              ? touchState.deviceSteer
              : 0;
    const brake =
      keys.has("ArrowDown") || keys.has("KeyS") || (useScreenZones && screenBrake) || padBrake
        ? 1
        : 0;
    // F1 2026 rule + mobile ergonomics: braking automatically closes active aero to Mode Z (High Downforce).
    if (brake > 0 && aeroMode === "X") {
      aeroMode = "Z";
    }
    // Preserve original 2D control binding: Space or ArrowUp/W triggers ERS Boost while keeping auto-throttle
    const boost =
      keys.has("Space") ||
      keys.has("ArrowUp") ||
      keys.has("KeyW") ||
      (useScreenZones && screenBoost) ||
      padBoost;

    return {
      steering,
      throttle: 1,
      brake,
      boost,
      aeroMode,
      aeroActionCount,
    };
  }

  function resetAero() {
    aeroMode = "Z";
  }

  function setAeroMode(mode) {
    if (mode === "X" || mode === "Z") aeroMode = mode;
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
    prepareGyroForRace: (opts) => deviceSteering.prepareRaceStart(opts),
    calibrateGyro: () => deviceSteering.calibrate(),
    getTiltStatus: () => ({
      active: deviceSteering.active,
      source: deviceSteering.activeSource,
      sensitivity: deviceSteering.sensitivity,
      value: touchState.deviceSteer,
    }),
    resetAero,
    setAeroMode,
    releaseAllInputs,
    destroy,
  };
}
