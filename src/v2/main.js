import { LocalStorageRankingRepository } from "../ranking/LocalStorageRankingRepository.js";
import { createEngineAudio } from "./audio/engine-audio.js";
import { createGameLoop } from "./game/game-loop.js";
import { createRaceSession } from "./game/session.js";
import { createInputController } from "./input/input.js";
import { createRenderer3D } from "./rendering/renderer-3d.js";
import { createRecordsRepository, createSettingsRepository } from "./storage/repositories.js";
import { createAuroraPrototypeTrack } from "./tracks/aurora-prototype.js";
import { createHud } from "./ui/hud.js";
import { createStartMenu } from "./ui/start-menu.js";

export function mountPrototypeApp(canvas) {
  const settingsRepo = createSettingsRepository();
  const recordsRepo = createRecordsRepository();
  const rankingRepo = new LocalStorageRankingRepository();
  const settings = settingsRepo.load().data;

  const track = createAuroraPrototypeTrack();
  const session = createRaceSession({
    track,
    initialTeamId: settings.teamId,
    rivalCount: 5,
    totalLaps: 3,
    seed: 42,
    recordsRepo,
  });

  const renderer = createRenderer3D(canvas, track, session.getRace().cars, {
    cameraMode: settings.cameraMode,
  });
  const audio = createEngineAudio({ initialMuted: settings.muted });
  const hud = createHud({
    track,
    onRematch: () => startRace(),
    onEventSound: (kind) => audio.playChime(kind),
  });

  const pauseOverlay = document.getElementById("pause-overlay");
  const resultsOverlay = document.getElementById("results-overlay");
  const pauseBtn = document.getElementById("btn-pause");
  const resumeBtn = document.getElementById("btn-resume");
  const camBtn = document.getElementById("btn-cam");
  const resetBtn = document.getElementById("btn-reset");
  const muteBtn = document.getElementById("btn-mute");
  const backMenuBtn = document.getElementById("btn-back-menu");
  const resultsMenuBtn = document.getElementById("btn-results-menu");

  if (muteBtn) muteBtn.textContent = settings.muted ? "SOM: OFF [M]" : "SOM: ON [M]";

  function startRace() {
    audio.unlock();
    startMenu.hide();
    pauseOverlay?.classList.add("hidden");
    resultsOverlay?.classList.add("hidden");
    const nextRace = session.startCountdown();
    renderer.syncCars(nextRace.cars);
    input.resetAero();
    hud.resetTrackers();
  }

  function returnToMenu() {
    pauseOverlay?.classList.add("hidden");
    resultsOverlay?.classList.add("hidden");
    input.releaseAllInputs();
    session.returnToMenu();
    renderer.syncCars(session.getRace().cars);
    hud.resetTrackers();
    startMenu.show();
  }

  function handlePauseToggle() {
    if (session.getPhase() === "menu") {
      if (startMenu.isSubpanelOpen()) startMenu.closeSubpanel();
      return;
    }
    const paused = session.togglePause();
    pauseOverlay?.classList.toggle("hidden", !paused);
    if (paused) input.releaseAllInputs();
  }

  function handleMuteToggle() {
    audio.unlock();
    const muted = audio.toggleMute();
    settingsRepo.save({ muted });
    if (muteBtn) muteBtn.textContent = muted ? "SOM: OFF [M]" : "SOM: ON [M]";
    return muted;
  }

  function handleCameraToggle() {
    const cameraMode = renderer.toggleCamera();
    settingsRepo.save({ cameraMode });
    return cameraMode;
  }

  const startMenu = createStartMenu({
    track,
    initialTeamId: session.getTeamId(),
    initialSettings: settings,
    recordsRepo,
    rankingRepo,
    onStartRace: startRace,
    onSelectTeam: (teamId) => {
      const nextRace = session.selectTeam(teamId);
      settingsRepo.save({ teamId });
      renderer.syncCars(nextRace.cars);
    },
    onToggleMute: handleMuteToggle,
    onToggleCamera: handleCameraToggle,
  });

  const input = createInputController({
    onReset: () => {
      if (session.getPhase() !== "menu") startRace();
    },
    onToggleCamera: handleCameraToggle,
    onToggleMute: handleMuteToggle,
    onTogglePause: handlePauseToggle,
    onToggleDebug: () => hud.toggleDebug(),
    onUserGesture: () => audio.unlock(),
    onStartMenuConfirm: () => {
      if (session.getPhase() === "menu" && !startMenu.isSubpanelOpen()) startRace();
    },
  });

  input.attachTouchControls({
    leftBtn: document.getElementById("btn-left"),
    rightBtn: document.getElementById("btn-right"),
    brakeBtn: document.getElementById("btn-brake"),
    boostBtn: document.getElementById("btn-boost"),
    aeroBtn: document.getElementById("btn-aero"),
  });

  pauseBtn?.addEventListener("click", handlePauseToggle);
  resumeBtn?.addEventListener("click", handlePauseToggle);
  camBtn?.addEventListener("click", handleCameraToggle);
  resetBtn?.addEventListener("click", startRace);
  muteBtn?.addEventListener("click", handleMuteToggle);
  backMenuBtn?.addEventListener("click", returnToMenu);
  resultsMenuBtn?.addEventListener("click", returnToMenu);

  const loop = createGameLoop({
    onFixedUpdate: (dt) => session.stepFixed(input.read(), dt),
    onRender: ({ rawDt, fps, alpha }) => {
      const race = session.getRace();
      const countdown = session.getCountdownView();
      const showcaseRect = startMenu.getShowcaseRect();
      renderer.render(race, rawDt, countdown, showcaseRect, alpha);
      startMenu.drawMinimap(race.cars);
      audio.update(race.player);
      hud.update(
        race,
        `${fps} FPS · ${renderer.getDrawCalls()} DC`,
        rawDt,
        countdown,
        session.getLastSaveResult(),
      );
    },
  });

  loop.start();

  return function destroy() {
    loop.stop();
    input.destroy();
    hud.destroy();
    startMenu.destroy();
    audio.destroy();
    renderer.dispose();
    pauseBtn?.removeEventListener("click", handlePauseToggle);
    resumeBtn?.removeEventListener("click", handlePauseToggle);
    camBtn?.removeEventListener("click", handleCameraToggle);
    resetBtn?.removeEventListener("click", startRace);
    muteBtn?.removeEventListener("click", handleMuteToggle);
    backMenuBtn?.removeEventListener("click", returnToMenu);
    resultsMenuBtn?.removeEventListener("click", returnToMenu);
  };
}

globalThis.window?.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("proto-canvas");
  if (canvas) mountPrototypeApp(canvas);
});
