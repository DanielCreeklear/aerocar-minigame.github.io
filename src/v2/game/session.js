import { RACE_DEFAULTS } from "../config/rules.js";
import { createRace, stepRace } from "../simulation/race.js";

/**
 * Coordinates the race lifecycle (`menu -> countdown -> racing -> paused -> finished`),
 * fixed-step simulation dispatch, record persistence, and subscriber notifications.
 */
export function createRaceSession({
  track,
  initialTeamId = RACE_DEFAULTS.teamId,
  rivalCount = RACE_DEFAULTS.rivalCount,
  totalLaps = RACE_DEFAULTS.totalLaps,
  seed = RACE_DEFAULTS.seed,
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
  const listeners = new Set();

  function emit(event) {
    for (const listener of listeners) {
      listener(event);
    }
  }

  function setPhase(nextPhase) {
    if (phase === nextPhase) return;
    const prevPhase = phase;
    phase = nextPhase;
    emit({ type: "phase_changed", phase: nextPhase, prevPhase });
  }

  function subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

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
    emit({ type: "team_selected", teamId });
    return race;
  }

  function startCountdown() {
    resetRaceData();
    countdownTimer = RACE_DEFAULTS.countdownDuration;
    litCount = 1;
    displayNumber = 3;
    goFlashTimer = 0;
    setPhase("countdown");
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
      litCount = 0;
      goFlashTimer = 0.7;
      setPhase("racing");
    }
  }

  function togglePause() {
    if (phase === "racing") {
      setPhase("paused");
      return true;
    }
    if (phase === "paused") {
      setPhase("racing");
      return false;
    }
    return false;
  }

  function returnToMenu() {
    resetRaceData();
    countdownTimer = 0;
    litCount = 0;
    goFlashTimer = 0;
    setPhase("menu");
    return race;
  }

  function stepFixed(controls, fixedDt) {
    if (phase === "paused") return;
    updateCountdown(fixedDt);
    if (phase !== "racing") return;

    stepRace(race, controls, fixedDt);

    if (race.events.length > 0 && listeners.size > 0) {
      emit({ type: "simulation_events", events: race.events });
    }

    if (race.player.finished && !finishRecorded) {
      finishRecorded = true;
      setPhase("finished");
      if (recordsRepo) {
        lastSaveResult = recordsRepo.recordFinish({
          bestLapSeconds: race.player.bestLapTime,
          won: race.player.positionRank === 1,
        });
      }
      emit({
        type: "race_finished",
        positionRank: race.player.positionRank,
        totalTime: race.player.totalTime,
        bestLapTime: race.player.bestLapTime,
        saveResult: lastSaveResult,
      });
    }
  }

  return {
    selectTeam,
    startCountdown,
    togglePause,
    returnToMenu,
    stepFixed,
    subscribe,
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
