import { enableAdaptivePace } from "../ai/adaptive-pace.js";
import { stepVehicle } from "../simulation/vehicle.js";
import { COUNTDOWN_BEAT_SEC, F1_2026_RULES, RACE_DEFAULTS } from "../config/rules.js";
import { createRace, stepRace } from "../simulation/race.js";

/**
 * Coordinates the race lifecycle (`menu -> countdown -> racing -> paused -> finished`),
 * fixed-step simulation dispatch, record persistence, and subscriber notifications.
 */
export function createRaceSession({
  track: initialTrack,
  initialTeamId = RACE_DEFAULTS.teamId,
  playerIdentity = null,
  rivalCount = RACE_DEFAULTS.rivalCount,
  totalLaps = RACE_DEFAULTS.totalLaps,
  seed: initialSeed = RACE_DEFAULTS.seed,
  initialMode = "race",
  initialDifficulty = "pro",
  recordsRepo = null,
  adaptivePaceRepo = null,
} = {}) {
  let track = initialTrack;
  let difficulty = initialDifficulty;
  let teamId = initialTeamId;
  function normalizeMode(value) {
    return value === "time_trial" ||
      value === "practice" ||
      value === "live_cut" ||
      value === "volta8"
      ? value
      : "race";
  }
  let mode = normalizeMode(initialMode);
  let seed = initialSeed;
  let externalGhost = null;
  let legacySurfacePhysics = false;
  let phase = "menu";
  let countdownTimer = 0;
  let countdownDuration = RACE_DEFAULTS.countdownDuration;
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
    const isSolo = mode === "time_trial" || mode === "practice";
    const isNewMode = mode === "live_cut" || mode === "volta8";
    const nextRace = createRace({
      track,
      playerTeamId: teamId,
      rivalCount: isSolo ? 0 : rivalCount,
      totalLaps: isSolo ? 1 : isNewMode ? 16 : totalLaps,
      seed,
      legacySurfacePhysics,
      liveCut: mode === "live_cut",
    });
    if (nextRace.player.teamId === playerIdentity?.teamId)
      nextRace.player.name = playerIdentity.name;
    nextRace.mode = mode;
    nextRace.difficulty = difficulty;
    if (mode === "time_trial" && externalGhost?.samples?.length) {
      if (
        nextRace.ghostTracker.loadExternalSamples(externalGhost.samples, externalGhost.lapSeconds)
      ) {
        nextRace.challenge = {
          name: externalGhost.name || "Rival",
          seconds: nextRace.ghostTracker.getBestLapTime(),
        };
      }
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
    launchEvaluated = mode !== "race" && mode !== "live_cut";
    launchResult = null;
    launchBannerTimer = 0;
    return race;
  }

  function setMode(nextMode) {
    mode = normalizeMode(nextMode);
    emit({ type: "mode_changed", mode });
    return mode;
  }

  function setSeed(nextSeed) {
    if (Number.isInteger(nextSeed)) seed = nextSeed;
  }

  function setLegacySurfacePhysics(enabled) {
    legacySurfacePhysics = enabled;
  }

  function setExternalGhost(ghost) {
    externalGhost =
      ghost && Array.isArray(ghost.samples) && ghost.samples.length >= 2 ? ghost : null;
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

  function startCountdown({ tutorial = false, quick = false } = {}) {
    resetRaceData();
    race.tutorial = tutorial && mode === "practice";
    if (mode === "race") {
      race.paceProfileDifficulty = difficulty;
      enableAdaptivePace(race, adaptivePaceRepo?.load(track.id, difficulty));
    }
    countdownDuration =
      quick && mode === "time_trial" ? COUNTDOWN_BEAT_SEC : RACE_DEFAULTS.countdownDuration;
    countdownTimer = race.tutorial ? 0 : countdownDuration;
    litCount = race.tutorial ? 0 : 1;
    displayNumber = 3;
    goFlashTimer = 0;
    setPhase("countdown");
    if (race.tutorial) setPhase("racing");
    return race;
  }

  function updateCountdown(dt, controls) {
    if (phase !== "countdown") {
      if (goFlashTimer > 0) goFlashTimer = Math.max(0, goFlashTimer - dt);
      if (launchBannerTimer > 0) launchBannerTimer = Math.max(0, launchBannerTimer - dt);
      return;
    }

    countdownTimer -= dt;
    if (countdownTimer < COUNTDOWN_BEAT_SEC * 1.4 && controls?.boost) {
      boostHeldBeforeGo = true;
    }

    // Exact 144 BPM beat-locked sequence: 1 light per beat (0..4), beat 5 = tension hold, beat 6 = DROP / GO!
    const elapsed = Math.max(0, countdownDuration - countdownTimer);
    const beatIndex = Math.floor(elapsed / COUNTDOWN_BEAT_SEC);
    if (countdownTimer > 0) {
      litCount = Math.min(5, beatIndex + 1);
      displayNumber = Math.max(1, 5 - Math.min(4, beatIndex));
    } else {
      litCount = 0;
      goFlashTimer = COUNTDOWN_BEAT_SEC * 2.2;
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

    // Driving school has no lap limit, standings, ghosts or recorded results.
    if (race.tutorial) {
      race.elapsedTime += fixedDt;
      stepVehicle(race.player, controls, race.track, fixedDt, race.elapsedTime);
      return;
    }
    evaluateLaunchTiming(controls, fixedDt);
    stepRace(race, controls, fixedDt);

    if (race.events.length > 0 && listeners.size > 0) {
      emit({ type: "simulation_events", events: race.events });
    }

    if (race.player.finished && !finishRecorded && mode !== "live_cut" && mode !== "volta8") {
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
      if (race.adaptivePace && race.paceProfileDifficulty === difficulty) {
        adaptivePaceRepo?.record(track.id, difficulty, race.adaptivePace.samples);
      }
      if (recordsRepo && mode !== "practice") {
        lastSaveResult = recordsRepo.recordFinish({
          bestLapSeconds: race.player.bestLapTime,
          won: mode !== "time_trial" && race.player.positionRank === 1,
          trackId: track.id,
          mode,
          difficulty,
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
    setLegacySurfacePhysics,
    setDifficulty(next) {
      if (next !== difficulty && race.adaptivePace) race.paceProfileDifficulty = null;
      difficulty = next;
      race.difficulty = next;
    },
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
    getCountdownView: () => {
      const elapsed = phase === "countdown" ? Math.max(0, countdownDuration - countdownTimer) : 0;
      const rawBeat = elapsed / COUNTDOWN_BEAT_SEC;
      const beatIndex = phase === "countdown" ? Math.min(5, Math.floor(rawBeat)) : 0;
      const beatPhase = phase === "countdown" ? rawBeat - Math.floor(rawBeat) : 0;
      const beatPulse = phase === "countdown" ? Math.pow(1 - beatPhase, 2.6) : 0;
      const progress =
        phase === "countdown"
          ? Math.min(1, elapsed / countdownDuration)
          : phase === "racing"
            ? 1
            : 0;
      return {
        phase,
        litCount,
        displayNumber,
        isGo: phase === "racing" && goFlashTimer > 0,
        goFlashTimer,
        launchResult,
        launchBannerTimer,
        beatIndex,
        beatPhase,
        beatPulse,
        progress,
      };
    },
  };
}
