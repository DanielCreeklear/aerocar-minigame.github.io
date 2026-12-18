import { createRace, stepRace } from "../simulation/race.js";

const COUNTDOWN_DURATION = 1.65;

export function createRaceSession({
  track,
  initialTeamId = "apex",
  rivalCount = 5,
  totalLaps = 3,
  seed = 42,
  recordsRepo = null,
} = {}) {
  let teamId = initialTeamId;
  let phase = "menu";
  let countdownTimer = 0;
  let litCount = 0;
  let displayNumber = 3;
  let goFlashTimer = 0;
  let finishRecorded = false;
  let lastSaveResult = null;
  let race = createRace({ track, playerTeamId: teamId, rivalCount, totalLaps, seed });

  function resetRaceData() {
    race = createRace({ track, playerTeamId: teamId, rivalCount, totalLaps, seed });
    finishRecorded = false;
    lastSaveResult = null;
    return race;
  }

  function selectTeam(nextTeamId) {
    teamId = nextTeamId;
    if (phase === "menu") {
      resetRaceData();
    }
    return race;
  }

  function startCountdown() {
    resetRaceData();
    phase = "countdown";
    countdownTimer = COUNTDOWN_DURATION;
    litCount = 1;
    displayNumber = 3;
    goFlashTimer = 0;
    return race;
  }

  function updateCountdown(dt) {
    if (phase !== "countdown") {
      if (goFlashTimer > 0) goFlashTimer = Math.max(0, goFlashTimer - dt);
      return;
    }

    countdownTimer -= dt;
    if (countdownTimer > 1.1) {
      displayNumber = 3;
      litCount = 2;
    } else if (countdownTimer > 0.55) {
      displayNumber = 2;
      litCount = 4;
    } else if (countdownTimer > 0) {
      displayNumber = 1;
      litCount = 5;
    } else {
      phase = "racing";
      litCount = 0;
      goFlashTimer = 0.7;
    }
  }

  function togglePause() {
    if (phase === "racing") {
      phase = "paused";
      return true;
    }
    if (phase === "paused") {
      phase = "racing";
      return false;
    }
    return false;
  }

  function returnToMenu() {
    resetRaceData();
    phase = "menu";
    countdownTimer = 0;
    litCount = 0;
    goFlashTimer = 0;
    return race;
  }

  function stepFixed(controls, fixedDt) {
    if (phase === "paused") return;
    updateCountdown(fixedDt);
    if (phase !== "racing") return;

    stepRace(race, controls, fixedDt);

    if (race.player.finished && !finishRecorded) {
      finishRecorded = true;
      phase = "finished";
      if (recordsRepo) {
        lastSaveResult = recordsRepo.recordFinish({
          bestLapSeconds: race.player.bestLapTime,
          won: race.player.positionRank === 1,
        });
      }
    }
  }

  return {
    selectTeam,
    startCountdown,
    togglePause,
    returnToMenu,
    stepFixed,
    getPhase: () => phase,
    getRace: () => race,
    getTeamId: () => teamId,
    getLastSaveResult: () => lastSaveResult,
    getCountdownView: () => ({
      phase,
      litCount,
      displayNumber,
      goFlashTimer,
    }),
  };
}
