export function createInputController({
  onReset,
  onToggleCamera,
  onToggleMute,
  onTogglePause,
  onToggleDebug,
  onUserGesture,
  onStartMenuConfirm,
} = {}) {
  const keys = new Set();
  const touchState = {
    left: false,
    right: false,
    brake: false,
    boost: false,
  };
  const cleanupFns = [];
  let aeroMode = "Z";

  function toggleAero() {
    aeroMode = aeroMode === "X" ? "Z" : "X";
  }

  function releaseAllInputs() {
    keys.clear();
    touchState.left = false;
    touchState.right = false;
    touchState.brake = false;
    touchState.boost = false;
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
    const onDown = (ev) => {
      ev.preventDefault();
      onUserGesture?.();
      touchState[prop] = true;
      el.classList.add("active");
    };
    const onUp = (ev) => {
      ev.preventDefault();
      touchState[prop] = false;
      el.classList.remove("active");
    };
    for (const evt of ["pointerup", "pointercancel", "pointerleave"]) {
      el.addEventListener(evt, onUp);
      cleanupFns.push(() => el.removeEventListener(evt, onUp));
    }
    el.addEventListener("pointerdown", onDown);
    cleanupFns.push(() => el.removeEventListener("pointerdown", onDown));
  }

  function attachTouchControls({ leftBtn, rightBtn, brakeBtn, boostBtn, aeroBtn }) {
    bindTouchButton(leftBtn, "left");
    bindTouchButton(rightBtn, "right");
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
  }

  function read() {
    const steerLeft = keys.has("ArrowLeft") || keys.has("KeyA") || touchState.left;
    const steerRight = keys.has("ArrowRight") || keys.has("KeyD") || touchState.right;
    const steering = (steerRight ? 1 : 0) - (steerLeft ? 1 : 0);
    const brake = keys.has("ArrowDown") || keys.has("KeyS") || touchState.brake ? 1 : 0;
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
  }

  return {
    read,
    attachTouchControls,
    resetAero,
    releaseAllInputs,
    destroy,
  };
}
