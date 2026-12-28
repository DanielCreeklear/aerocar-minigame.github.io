import {
  applyCornerBrakeAssist,
  getArcadeAeroPlan,
  getAssistCornerWarning,
  getUpcomingCurveSamples,
} from "../simulation/curve-warning.js";
import { F1_2026_RULES } from "../config/rules.js";
import { applyDrivingAssist } from "../simulation/driving-assist.js";
import { packInput, unpackInput } from "../simulation/replay.js";

// Keep competitive inputs on the same quantized path as the replay verifier.
export function createDrivingController({
  input,
  session,
  settings,
  replayRecorder,
  onAssistedAero,
}) {
  let autoClosedAero = false;
  let safeAeroTime = 0;
  let assistedBrake = 0;
  let lastAeroAction = 0;

  function step(dt) {
    const phase = session.getPhase();
    if (phase !== "racing" && phase !== "countdown") return;
    const controls = input.read();
    const race = session.getRace();
    const player = race.player;
    const track = race.track;
    const isTimeTrial = session.getMode() === "time_trial";
    if (isTimeTrial) {
      assistedBrake = 0;
      const packed = packInput(controls);
      const quantized = unpackInput(packed.steer, packed.flags);
      if (session.getPhase() === "racing") {
        replayRecorder.record(controls);
      }
      session.stepFixed(quantized, dt);
      return;
    }
    if (race.tutorial) {
      session.stepFixed(controls, dt);
      return;
    }

    if ((controls.aeroActionCount ?? 0) !== lastAeroAction) {
      autoClosedAero = false;
      safeAeroTime = 0;
      lastAeroAction = controls.aeroActionCount ?? 0;
    }
    const isAssisted = settings.difficulty === "easy" || settings.difficulty === "guided";
    const upcoming =
      isAssisted && session.getPhase() === "racing"
        ? getUpcomingCurveSamples(track, player.s)
        : null;
    const overdriveActive = player.overdriveTimer > 0;
    const boostThrust =
      (controls.boost || overdriveActive) && player.ersEnergy > 0.02
        ? F1_2026_RULES.boostThrust *
          (overdriveActive ? F1_2026_RULES.overdriveThrustMultiplier : 1)
        : 0;
    const warning = upcoming
      ? getAssistCornerWarning(
          upcoming,
          player.speed,
          controls.aeroMode,
          settings.difficulty,
          boostThrust,
        )
      : null;
    race.cornerAssistWarning = warning;
    const targetBrake = warning?.autoBrake ?? 0;
    const response = targetBrake > assistedBrake ? 11 : 16;
    assistedBrake = isAssisted
      ? assistedBrake + (targetBrake - assistedBrake) * (1 - Math.exp(-response * dt))
      : 0;
    if (assistedBrake < 0.02) assistedBrake = 0;
    const brakeAssistedControls = applyCornerBrakeAssist(
      controls,
      warning || assistedBrake > 0
        ? { closeAero: warning?.closeAero, autoBrake: assistedBrake }
        : null,
    );
    const nextControls = applyDrivingAssist(
      brakeAssistedControls,
      player,
      track,
      settings.difficulty,
    );

    // Require a stable opening before restoring X after an automatic closure.
    if (settings.difficulty === "easy" && upcoming && warning?.closeAero && !controls.brake) {
      autoClosedAero = true;
      safeAeroTime = 0;
      input.setAeroMode?.("Z");
    } else if (
      settings.difficulty === "easy" &&
      upcoming &&
      autoClosedAero &&
      !warning &&
      !controls.brake &&
      player.aeroMode === "Z" &&
      !getArcadeAeroPlan(upcoming, player.speed, boostThrust, true)
    ) {
      safeAeroTime += dt;
      if (safeAeroTime >= 0.2) {
        autoClosedAero = false;
        input.setAeroMode?.("X");
        nextControls.aeroMode = "X";
      }
    } else {
      safeAeroTime = 0;
      if (settings.difficulty !== "easy" || !upcoming) autoClosedAero = false;
    }

    if (
      phase === "racing" &&
      !controls.brake &&
      nextControls.aeroMode !== controls.aeroMode &&
      nextControls.aeroMode !== player.aeroMode
    ) {
      onAssistedAero?.(nextControls.aeroMode);
    }
    session.stepFixed(nextControls, dt);
  }
  function reset() {
    autoClosedAero = false;
    assistedBrake = 0;
    lastAeroAction = 0;
    safeAeroTime = 0;
    input.resetAero();
  }
  return { step, reset };
}
