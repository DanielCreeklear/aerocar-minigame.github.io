import { createEngineAudio } from "./audio/engine-audio.js";
import { TEAMS } from "./config/palette.js";
import { createGameLoop } from "./game/game-loop.js";
import { createRaceSession } from "./game/session.js";
import { createInputController } from "./input/input.js";
import { createRenderer3D } from "./rendering/renderer-3d.js";
import { createRecordsRepository, createSettingsRepository } from "./storage/repositories.js";
import { createAuroraPrototypeTrack } from "./tracks/aurora-prototype.js";
import { createHud } from "./ui/hud.js";

function hexCss(hexNum) {
  return `#${hexNum.toString(16).padStart(6, "0")}`;
}

export function mountPrototypeApp(canvas) {
  const settingsRepo = createSettingsRepository();
  const recordsRepo = createRecordsRepository();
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
  const hud = createHud({ onRematch: () => startRace() });

  const startOverlay = document.getElementById("start-overlay");
  const startBtn = document.getElementById("btn-start-race");
  const teamPicker = document.getElementById("team-picker");
  const camBtn = document.getElementById("btn-cam");
  const resetBtn = document.getElementById("btn-reset");
  const muteBtn = document.getElementById("btn-mute");

  if (muteBtn) muteBtn.textContent = settings.muted ? "SOM OFF" : "SOM ON";

  function syncTeamPicker() {
    if (!teamPicker) return;
    teamPicker.innerHTML = TEAMS.map(
      (
        t,
      ) => `<button class="team-chip${t.id === session.getTeamId() ? " selected" : ""}" data-team="${t.id}" type="button">
        <span class="team-swatch" style="background:${hexCss(t.primary)}"></span>
        <span>${t.name.toUpperCase()}</span>
      </button>`,
    ).join("");
  }

  function startRace() {
    audio.unlock();
    startOverlay?.classList.add("hidden");
    const nextRace = session.startCountdown();
    renderer.syncCars(nextRace.cars);
    input.resetAero();
    hud.resetTrackers();
  }

  function handleMuteToggle() {
    audio.unlock();
    const muted = audio.toggleMute();
    settingsRepo.save({ muted });
    if (muteBtn) muteBtn.textContent = muted ? "SOM OFF" : "SOM ON";
  }

  function handleCameraToggle() {
    const cameraMode = renderer.toggleCamera();
    settingsRepo.save({ cameraMode });
  }

  const input = createInputController({
    onReset: startRace,
    onToggleCamera: handleCameraToggle,
    onToggleMute: handleMuteToggle,
    onUserGesture: () => audio.unlock(),
    onStartMenuConfirm: () => {
      if (session.getPhase() === "menu") startRace();
    },
  });

  input.attachTouchControls({
    leftBtn: document.getElementById("btn-left"),
    rightBtn: document.getElementById("btn-right"),
    brakeBtn: document.getElementById("btn-brake"),
    boostBtn: document.getElementById("btn-boost"),
    aeroBtn: document.getElementById("btn-aero"),
  });

  function onTeamClick(e) {
    const btn = e.target.closest("[data-team]");
    if (!btn) return;
    const teamId = btn.dataset.team;
    const nextRace = session.selectTeam(teamId);
    settingsRepo.save({ teamId });
    renderer.syncCars(nextRace.cars);
    syncTeamPicker();
  }

  syncTeamPicker();
  teamPicker?.addEventListener("click", onTeamClick);
  startBtn?.addEventListener("click", startRace);
  camBtn?.addEventListener("click", handleCameraToggle);
  resetBtn?.addEventListener("click", startRace);
  muteBtn?.addEventListener("click", handleMuteToggle);

  const loop = createGameLoop({
    onFixedUpdate: (dt) => session.stepFixed(input.read(), dt),
    onRender: ({ rawDt, fps }) => {
      const race = session.getRace();
      const countdown = session.getCountdownView();
      renderer.render(race, rawDt, countdown);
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
    audio.destroy();
    renderer.dispose();
    teamPicker?.removeEventListener("click", onTeamClick);
    startBtn?.removeEventListener("click", startRace);
    camBtn?.removeEventListener("click", handleCameraToggle);
    resetBtn?.removeEventListener("click", startRace);
    muteBtn?.removeEventListener("click", handleMuteToggle);
  };
}

globalThis.window?.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("proto-canvas");
  if (canvas) mountPrototypeApp(canvas);
});
