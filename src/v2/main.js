import { LocalStorageRankingRepository } from "../ranking/LocalStorageRankingRepository.js";
import { createEngineAudio } from "./audio/engine-audio.js";
import { RACE_DEFAULTS } from "./config/rules.js";
import { createGameLoop } from "./game/game-loop.js";
import { createRaceSession } from "./game/session.js";
import { createInputController } from "./input/input.js";
import { createRenderer3D } from "./rendering/renderer-3d.js";
import {
  EASY_BRAKE_ASSIST_MARGIN,
  applyCornerBrakeAssist,
  getBrakeWarning,
  getUpcomingCurveSamples,
} from "./simulation/curve-warning.js";
import { createRecordsRepository, createSettingsRepository } from "./storage/repositories.js";
import { createTrack } from "./tracks/index.js";
import { createHud } from "./ui/hud.js";
import { createRaceOverlays } from "./ui/overlays.js";
import { createStartMenu } from "./ui/start-menu.js";

/**
 * Composition root for the SECTOR 26 3D prototype.
 * Wires storage, track catalog, deterministic race session, renderer, audio, input, and UI.
 */
export function mountPrototypeApp(canvas) {
  const settingsRepo = createSettingsRepository();
  const recordsRepo = createRecordsRepository();
  const rankingRepo = new LocalStorageRankingRepository();
  const settings = settingsRepo.load().data;
  let inputController = null;

  const track = createTrack(RACE_DEFAULTS.trackId);
  const session = createRaceSession({
    track,
    initialTeamId: settings.teamId,
    rivalCount: RACE_DEFAULTS.rivalCount,
    totalLaps: RACE_DEFAULTS.totalLaps,
    seed: RACE_DEFAULTS.seed,
    recordsRepo,
  });

  const renderer = createRenderer3D(canvas, track, session.getRace().cars, {
    cameraMode: settings.cameraMode,
  });
  const audio = createEngineAudio({ initialMuted: settings.muted });
  const hud = createHud({
    track,
    initialDifficulty: settings.difficulty,
    onRematch: () => startRace(),
    onEventSound: (kind) => audio.playChime(kind),
  });

  function startRace() {
    audio.unlock();
    if (settings.steeringMode === "tilt") {
      inputController?.requestGyroPermission();
      inputController?.calibrateGyro?.();
    }
    session.startCountdown();
  }

  function returnToMenu() {
    session.returnToMenu();
  }

  function openTeamFromResults() {
    session.returnToMenu();
    startMenu.openSubpanel("team");
  }

  function handleCalibrateGyro() {
    const ok = inputController?.calibrateGyro?.();
    overlays.setCalibrateFeedback(ok ? "CALIBRADO" : "SEM SENSOR");
  }

  function handlePauseToggle() {
    if (session.getPhase() === "menu") {
      if (startMenu.isSubpanelOpen()) startMenu.closeSubpanel();
      return;
    }
    session.togglePause();
  }

  function handleMuteToggle() {
    audio.unlock();
    const muted = audio.toggleMute();
    settingsRepo.save({ muted });
    overlays.setMuted(muted);
    return muted;
  }

  function handleCameraToggle() {
    const cameraMode = renderer.toggleCamera();
    settingsRepo.save({ cameraMode });
    return cameraMode;
  }

  const overlays = createRaceOverlays({
    initialMuted: settings.muted,
    onTogglePause: handlePauseToggle,
    onToggleCamera: handleCameraToggle,
    onCalibrateGyro: handleCalibrateGyro,
    onRestartRace: startRace,
    onToggleMute: handleMuteToggle,
    onReturnToMenu: returnToMenu,
    onOpenTeamSelect: openTeamFromResults,
  });

  const TOUCH_ORDER = ["auto", "on", "off"];
  let touchMode = settings.touchControls || "auto";

  function applyTouchMode(mode) {
    touchMode = mode;
    if (globalThis.document?.body) {
      globalThis.document.body.dataset.touchControls = mode;
    }
    inputController?.setTouchControlsEnabled(mode !== "off");
  }

  function handleCycleTouchControls() {
    const next = TOUCH_ORDER[(TOUCH_ORDER.indexOf(touchMode) + 1) % TOUCH_ORDER.length];
    applyTouchMode(next);
    settingsRepo.save({ touchControls: next });
    return next;
  }

  function handleToggleSteeringMode() {
    settings.steeringMode = settings.steeringMode === "tilt" ? "touch" : "tilt";
    settingsRepo.save({ steeringMode: settings.steeringMode });
    inputController?.setSteeringMode(settings.steeringMode);
    if (settings.steeringMode === "tilt") inputController?.requestGyroPermission();
    return settings.steeringMode;
  }

  function handleToggleDifficulty() {
    const next = settings.difficulty === "pro" ? "easy" : "pro";
    settings.difficulty = next;
    settingsRepo.save({ difficulty: next });
    hud.setDifficulty(next);
    return next;
  }

  let brakeAssistHold = 0;

  applyTouchMode(touchMode);

  const startMenu = createStartMenu({
    track,
    initialTeamId: session.getTeamId(),
    initialSettings: settings,
    recordsRepo,
    rankingRepo,
    onStartRace: startRace,
    onSelectTeam: (teamId) => {
      settingsRepo.save({ teamId });
      session.selectTeam(teamId);
    },
    onToggleMute: handleMuteToggle,
    onToggleCamera: handleCameraToggle,
    onCycleTouchControls: handleCycleTouchControls,
    onToggleSteeringMode: handleToggleSteeringMode,
    onToggleDifficulty: handleToggleDifficulty,
  });

  inputController = createInputController({
    canvas,
    isRaceActive: () => session.getPhase() === "racing",
    initialSteeringMode: settings.steeringMode,
    onReset: () => {
      if (session.getPhase() !== "menu") startRace();
    },
    onToggleCamera: handleCameraToggle,
    onToggleMute: handleMuteToggle,
    onTogglePause: handlePauseToggle,
    onToggleDebug: () => hud.toggleDebug(),
    onUserGesture: () => audio.unlock(),
    onStartMenuConfirm: (code) => {
      if (session.getPhase() === "menu" && !startMenu.isSubpanelOpen()) {
        if (code === "Space" || startMenu.isPrimaryFocused()) startRace();
      }
    },
  });
  inputController.setTouchControlsEnabled(touchMode !== "off");

  const input = inputController;
  input.attachTouchControls(overlays.getTouchElements());

  // Centralize UI/renderer reactions to lifecycle phase and team changes.
  const unsubscribeSession = session.subscribe((event) => {
    if (event.type === "team_selected") {
      renderer.syncCars(session.getRace().cars);
      return;
    }
    if (event.type !== "phase_changed") return;

    if (event.phase === "countdown") {
      startMenu.hide();
      overlays.hideRaceModals();
      renderer.syncCars(session.getRace().cars);
      input.resetAero();
      hud.resetTrackers();
    } else if (event.phase === "menu") {
      overlays.hideRaceModals();
      input.releaseAllInputs();
      renderer.syncCars(session.getRace().cars);
      hud.resetTrackers();
      startMenu.show();
    } else if (event.phase === "paused") {
      overlays.setPaused(true);
      input.releaseAllInputs();
    } else if (event.phase === "racing" && event.prevPhase === "paused") {
      overlays.setPaused(false);
    }
  });

  const loop = createGameLoop({
    onFixedUpdate: (dt) => {
      const controls = input.read();
      const race = session.getRace();
      const player = race.player;
      const warning =
        settings.difficulty === "easy" && session.getPhase() === "racing"
          ? getBrakeWarning(
              getUpcomingCurveSamples(track, player.s),
              player.speed,
              player.aeroMode,
              EASY_BRAKE_ASSIST_MARGIN,
            )
          : null;
      brakeAssistHold = warning ? 0.4 : Math.max(0, brakeAssistHold - dt);
      session.stepFixed(
        applyCornerBrakeAssist(controls, Boolean(warning) || brakeAssistHold > 0),
        dt,
      );
    },
    onRender: ({ rawDt, fps, alpha }) => {
      const race = session.getRace();
      const countdown = session.getCountdownView();
      const showcaseRect = startMenu.getShowcaseRect();
      renderer.render(race, rawDt, countdown, showcaseRect, alpha);
      startMenu.drawMinimap(race.cars);
      audio.update(race.player, countdown);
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
    unsubscribeSession();
    overlays.destroy();
    input.destroy();
    hud.destroy();
    startMenu.destroy();
    audio.destroy();
    renderer.dispose();
  };
}

globalThis.window?.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("proto-canvas");
  if (canvas) mountPrototypeApp(canvas);
});
