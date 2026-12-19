import { F1_2026_RULES, RACE_DEFAULTS } from "../config/rules.js";
import { createRace, stepRace } from "../simulation/race.js";

/**
 * Coordinates the race lifecycle (`menu -> countdown -> racing -> paused -> finished`),
 * fixed-step simulation dispatch, record persistence, and subscriber notifications.
 */
export function createRaceSession({
  track: initialTrack,
  initialTeamId = RACE_DEFAULTS.teamId,
  rivalCount = RACE_DEFAULTS.rivalCount,
  totalLaps = RACE_DEFAULTS.totalLaps,
  seed: initialSeed = RACE_DEFAULTS.seed,
  initialMode = "race",
  recordsRepo = null,
} = {}) {
  let track = initialTrack;
  let teamId = initialTeamId;
  let mode = initialMode === "time_trial" ? "time_trial" : "race";
  let seed = initialSeed;
  let externalGhost = null;
  let phase = "menu";
  let countdownTimer = 0;
  let litCount = 0;
  let displayNumber = 3;
  let goFlashTimer = 0;
  let boostHeldBeforeGo = false;
  let launchWindowElapsed = 0;
  let launchEvaluated = false;
  let launchResult = null;
  let launchBannerTimer = 0;
  let finishRecorded = false;
  let lastSaveResult = null;

  function buildRace() {
    const isTT = mode === "time_trial";
    const nextRace = createRace({
      track,
      playerTeamId: teamId,
      rivalCount: isTT ? 0 : rivalCount,
      totalLaps: isTT ? 1 : totalLaps,
      seed,
    });
    if (isTT && externalGhost?.samples?.length) {
      nextRace.ghostTracker.loadExternalSamples(externalGhost.samples, externalGhost.lapSeconds);
    }
    return nextRace;
  }

  let race = buildRace();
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
    race = buildRace();
    finishRecorded = false;
    lastSaveResult = null;
    boostHeldBeforeGo = false;
    launchWindowElapsed = 0;
    launchEvaluated = mode === "time_trial";
    launchResult = null;
    launchBannerTimer = 0;
    return race;
  }

  function setMode(nextMode) {
    const normalized = nextMode === "time_trial" ? "time_trial" : "race";
    mode = normalized;
    emit({ type: "mode_changed", mode });
    return mode;
  }

  function setSeed(nextSeed) {
    if (Number.isInteger(nextSeed)) seed = nextSeed;
  }

  function setExternalGhost(ghost) {
    externalGhost =
      ghost && Array.isArray(ghost.samples) && ghost.samples.length >= 2 ? ghost : null;
    if (mode === "time_trial" && externalGhost) {
      race.ghostTracker.loadExternalSamples(externalGhost.samples, externalGhost.lapSeconds);
    }
  }

  function selectTeam(nextTeamId) {
    teamId = nextTeamId;
    if (phase === "menu") {
      resetRaceData();
    }
    emit({ type: "team_selected", teamId });
    return race;
  }

  function setTrack(nextTrack) {
    if (!nextTrack || nextTrack === track) return race;
    track = nextTrack;
    resetRaceData();
    emit({ type: "track_selected", trackId: track.id, track });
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

  function updateCountdown(dt, controls) {
    if (phase !== "countdown") {
      if (goFlashTimer > 0) goFlashTimer = Math.max(0, goFlashTimer - dt);
      if (launchBannerTimer > 0) launchBannerTimer = Math.max(0, launchBannerTimer - dt);
      return;
    }

    countdownTimer -= dt;
    if (countdownTimer < 0.65 && controls?.boost) {
      boostHeldBeforeGo = true;
    }

    // Authentic F1 5-light sequence: 1 -> 2 -> 3 -> 4 -> 5 red lights, dramatic hold, then lights out!
    if (countdownTimer > 2.2) {
      displayNumber = 5;
      litCount = 1;
    } else if (countdownTimer > 1.78) {
      displayNumber = 4;
      litCount = 2;
    } else if (countdownTimer > 1.36) {
      displayNumber = 3;
      litCount = 3;
    } else if (countdownTimer > 0.94) {
      displayNumber = 2;
      litCount = 4;
    } else if (countdownTimer > 0) {
      displayNumber = 1;
      litCount = 5;
    } else {
      litCount = 0;
      goFlashTimer = 0.95;
      launchWindowElapsed = 0;
      setPhase("racing");
    }
  }

  function evaluateLaunchTiming(controls, dt) {
    if (launchEvaluated) return;
    launchWindowElapsed += dt;
    const p = race.player;
    if (boostHeldBeforeGo && controls?.boost) {
      launchEvaluated = true;
      launchResult = "bogged";
      launchBannerTimer = 1.6;
      p.ersEnergy = Math.max(0, p.ersEnergy - F1_2026_RULES.launchBogErsPenalty);
      emit({ type: "launch_result", result: "bogged" });
      return;
    }
    if (launchWindowElapsed <= F1_2026_RULES.launchPerfectWindow && controls?.boost) {
      launchEvaluated = true;
      launchResult = "perfect";
      launchBannerTimer = 2.0;
      p.launchFlashTimer = 0.9;
      const fwdX = Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      p.vx += fwdX * F1_2026_RULES.launchPerfectImpulse;
      p.vz += fwdZ * F1_2026_RULES.launchPerfectImpulse;
      p.speed = Math.hypot(p.vx, p.vz);
      emit({ type: "launch_result", result: "perfect" });
      return;
    }
    if (launchWindowElapsed > F1_2026_RULES.launchPerfectWindow) {
      launchEvaluated = true;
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
    const wasCountdown = phase === "countdown";
    updateCountdown(fixedDt, controls);
    if (wasCountdown || phase !== "racing") return;

    evaluateLaunchTiming(controls, fixedDt);
    stepRace(race, controls, fixedDt);

    if (race.events.length > 0 && listeners.size > 0) {
      emit({ type: "simulation_events", events: race.events });
    }

    if (race.player.finished && !finishRecorded) {
      finishRecorded = true;
      // Snap previous poses and clear vibration timers so the finish view never jitters.
      for (const car of race.cars) {
        car.prevX = car.x;
        car.prevY = car.y;
        car.prevZ = car.z;
        car.prevYaw = car.yaw;
        car.prevPitch = car.pitch;
        car.prevRoll = car.roll;
        car.prevWheelSpin = car.wheelSpin;
        car.wallHitTimer = 0;
        car.carHitTimer = 0;
        car.hitRollImpulse = 0;
        car.hitPitchImpulse = 0;
        car.kerbIntensity = 0;
        car.isBoosting = false;
      }
      race.player.nearMissTimer = 0;
      setPhase("finished");
      if (recordsRepo) {
        lastSaveResult = recordsRepo.recordFinish({
          bestLapSeconds: race.player.bestLapTime,
          won: mode !== "time_trial" && race.player.positionRank === 1,
        });
      }
      emit({
        type: "race_finished",
        mode,
        positionRank: race.player.positionRank,
        totalTime: race.player.totalTime,
        bestLapTime: race.player.bestLapTime,
        saveResult: lastSaveResult,
      });
    }
  }

  return {
    selectTeam,
    setTrack,
    setMode,
    setSeed,
    setExternalGhost,
    startCountdown,
    togglePause,
    returnToMenu,
    stepFixed,
    subscribe,
    getPhase: () => phase,
    getMode: () => mode,
    getSeed: () => seed,
    getExternalGhost: () => externalGhost,
    getRace: () => race,
    getTrack: () => track,
    getTeamId: () => teamId,
    getLastSaveResult: () => lastSaveResult,
    getCountdownView: () => ({
      phase,
      litCount,
      displayNumber,
      isGo: phase === "racing" && goFlashTimer > 0,
      goFlashTimer,
      launchResult,
      launchBannerTimer,
    }),
  };
}
