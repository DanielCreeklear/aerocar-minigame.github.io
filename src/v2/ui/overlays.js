/**
 * Encapsulates prototype DOM modal overlays (pause/results) and action/touch buttons
 * so the main application composition root stays decoupled from raw element IDs.
 */
export function createRaceOverlays({
  initialMuted = false,
  initialMusicEnabled = true,
  initialDifficulty = "easy",
  onTogglePause,
  onToggleCamera,
  onToggleDifficulty,
  onCalibrateGyro,
  onRestartRace,
  onToggleMute,
  onToggleMusic,
  onReturnToMenu,
  onOpenTeamSelect,
} = {}) {
  const pauseOverlay = document.getElementById("pause-overlay");
  const resultsOverlay = document.getElementById("results-overlay");
  const pauseBtn = document.getElementById("btn-pause");
  const resumeBtn = document.getElementById("btn-resume");
  const camBtn = document.getElementById("btn-cam");
  const diffBtn = document.getElementById("btn-difficulty");
  const assistDetail = document.getElementById("pause-assist-detail");
  const calibrateBtn = document.getElementById("btn-calibrate-gyro");
  const resetBtn = document.getElementById("btn-reset");
  const muteBtn = document.getElementById("btn-mute");
  const musicBtn = document.getElementById("btn-music");
  const backMenuBtn = document.getElementById("btn-back-menu");
  const resultsTeamBtn = document.getElementById("btn-results-team");
  const resultsMenuBtn = document.getElementById("btn-results-menu");

  function setMuted(muted) {
    if (muteBtn) muteBtn.textContent = muted ? "SOM: OFF [M]" : "SOM: ON [M]";
  }

  function setMusicEnabled(enabled) {
    if (musicBtn) musicBtn.textContent = enabled ? "MÚSICA: ON" : "MÚSICA: OFF";
  }

  function setDifficulty(mode) {
    if (!diffBtn) return;
    const label =
      mode === "pro"
        ? "ASSIST.: OFF (PRO)"
        : mode === "guided"
          ? "ASSIST.: GUIADO"
          : "ASSIST.: ARCADE";
    diffBtn.textContent = label;
    if (assistDetail) {
      assistDetail.textContent =
        mode === "pro"
          ? "PRO: sem recuperação de pista ou assistência de frenagem."
          : mode === "guided"
            ? "GUIADO: recuperação de pista e impactos suavizados; Aero pode mudar em curvas."
            : "ARCADE: recuperação de pista, impactos suaves e auxílio de freio e Aero em curvas.";
      assistDetail.textContent +=
        " No Time Trial, essas assistências de pilotagem ficam desligadas.";
    }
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
      analogPad: document.getElementById("touch-analog-pad"),
      analogKnob: document.getElementById("touch-analog-knob"),
      steerPad: document.getElementById("touch-steer-pad"),
      steerLeftBtn: document.getElementById("btn-steer-left"),
      steerRightBtn: document.getElementById("btn-steer-right"),
      pedalPad: document.getElementById("touch-pedal-pad"),
      brakeBtn: document.getElementById("btn-touch-brake"),
      boostBtn: document.getElementById("btn-touch-ers"),
    };
  }

  setMuted(initialMuted);
  setMusicEnabled(initialMusicEnabled);
  setDifficulty(initialDifficulty);

  const bindings = [
    [pauseBtn, onTogglePause],
    [resumeBtn, onTogglePause],
    [camBtn, onToggleCamera],
    [diffBtn, onToggleDifficulty],
    [calibrateBtn, onCalibrateGyro],
    [resetBtn, onRestartRace],
    [muteBtn, onToggleMute],
    [musicBtn, onToggleMusic],
    [backMenuBtn, onReturnToMenu],
    [resultsTeamBtn, onOpenTeamSelect],
    [resultsMenuBtn, onReturnToMenu],
  ];

  for (const [el, handler] of bindings) {
    if (el && handler) el.addEventListener("click", handler);
  }

  return {
    setMuted,
    setMusicEnabled,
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
