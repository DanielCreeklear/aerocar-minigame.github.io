/**
 * Encapsulates prototype DOM modal overlays (pause/results) and action/touch buttons
 * so the main application composition root stays decoupled from raw element IDs.
 */
export function createRaceOverlays({
  initialMuted = false,
  initialDifficulty = "easy",
  onTogglePause,
  onToggleCamera,
  onToggleDifficulty,
  onCalibrateGyro,
  onRestartRace,
  onToggleMute,
  onReturnToMenu,
  onOpenTeamSelect,
} = {}) {
  const pauseOverlay = document.getElementById("pause-overlay");
  const resultsOverlay = document.getElementById("results-overlay");
  const pauseBtn = document.getElementById("btn-pause");
  const resumeBtn = document.getElementById("btn-resume");
  const camBtn = document.getElementById("btn-cam");
  const diffBtn = document.getElementById("btn-difficulty");
  const calibrateBtn = document.getElementById("btn-calibrate-gyro");
  const resetBtn = document.getElementById("btn-reset");
  const muteBtn = document.getElementById("btn-mute");
  const backMenuBtn = document.getElementById("btn-back-menu");
  const resultsTeamBtn = document.getElementById("btn-results-team");
  const resultsMenuBtn = document.getElementById("btn-results-menu");

  function setMuted(muted) {
    if (muteBtn) muteBtn.textContent = muted ? "SOM: OFF [M]" : "SOM: ON [M]";
  }

  function setDifficulty(mode) {
    if (!diffBtn) return;
    const label =
      mode === "pro"
        ? "AUTO-FREIO: OFF (PRO)"
        : mode === "guided"
          ? "AUTO-FREIO: GUIADO"
          : "AUTO-FREIO: ARCADE";
    diffBtn.textContent = label;
  }

  function setCalibrateFeedback(label) {
    if (!calibrateBtn) return;
    calibrateBtn.textContent = label;
    setTimeout(() => {
      calibrateBtn.textContent = "RECALIBRAR INCLINAÇÃO";
    }, 1000);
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
      aeroBtn: document.getElementById("btn-aero"),
      steerPad: document.getElementById("touch-steer-pad"),
      steerLeftBtn: document.getElementById("btn-steer-left"),
      steerRightBtn: document.getElementById("btn-steer-right"),
      pedalPad: document.getElementById("touch-pedal-pad"),
      brakeBtn: document.getElementById("btn-touch-brake"),
      boostBtn: document.getElementById("btn-touch-ers"),
    };
  }

  setMuted(initialMuted);
  setDifficulty(initialDifficulty);

  const bindings = [
    [pauseBtn, onTogglePause],
    [resumeBtn, onTogglePause],
    [camBtn, onToggleCamera],
    [diffBtn, onToggleDifficulty],
    [calibrateBtn, onCalibrateGyro],
    [resetBtn, onRestartRace],
    [muteBtn, onToggleMute],
    [backMenuBtn, onReturnToMenu],
    [resultsTeamBtn, onOpenTeamSelect],
    [resultsMenuBtn, onReturnToMenu],
  ];

  for (const [el, handler] of bindings) {
    if (el && handler) el.addEventListener("click", handler);
  }

  return {
    setMuted,
    setDifficulty,
    setCalibrateFeedback,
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
