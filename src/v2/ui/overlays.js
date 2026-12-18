/**
 * Encapsulates prototype DOM modal overlays (pause/results) and action/touch buttons
 * so the main application composition root stays decoupled from raw element IDs.
 */
export function createRaceOverlays({
  initialMuted = false,
  onTogglePause,
  onToggleCamera,
  onRestartRace,
  onToggleMute,
  onReturnToMenu,
} = {}) {
  const pauseOverlay = document.getElementById("pause-overlay");
  const resultsOverlay = document.getElementById("results-overlay");
  const pauseBtn = document.getElementById("btn-pause");
  const resumeBtn = document.getElementById("btn-resume");
  const camBtn = document.getElementById("btn-cam");
  const resetBtn = document.getElementById("btn-reset");
  const muteBtn = document.getElementById("btn-mute");
  const backMenuBtn = document.getElementById("btn-back-menu");
  const resultsMenuBtn = document.getElementById("btn-results-menu");

  function setMuted(muted) {
    if (muteBtn) muteBtn.textContent = muted ? "SOM: OFF [M]" : "SOM: ON [M]";
  }

  function setPaused(paused) {
    pauseOverlay?.classList.toggle("hidden", !paused);
  }

  function hideRaceModals() {
    pauseOverlay?.classList.add("hidden");
    resultsOverlay?.classList.add("hidden");
  }

  function getTouchElements() {
    return {
      steerPad: document.getElementById("touch-steer-pad"),
      leftBtn: document.getElementById("btn-left"),
      rightBtn: document.getElementById("btn-right"),
      brakeBtn: document.getElementById("btn-brake"),
      boostBtn: document.getElementById("btn-boost"),
      aeroBtn: document.getElementById("btn-aero"),
    };
  }

  setMuted(initialMuted);

  const bindings = [
    [pauseBtn, onTogglePause],
    [resumeBtn, onTogglePause],
    [camBtn, onToggleCamera],
    [resetBtn, onRestartRace],
    [muteBtn, onToggleMute],
    [backMenuBtn, onReturnToMenu],
    [resultsMenuBtn, onReturnToMenu],
  ];

  for (const [el, handler] of bindings) {
    if (el && handler) el.addEventListener("click", handler);
  }

  return {
    setMuted,
    setPaused,
    hideRaceModals,
    getTouchElements,
    destroy() {
      for (const [el, handler] of bindings) {
        if (el && handler) el.removeEventListener("click", handler);
      }
    },
  };
}
