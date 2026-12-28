import {
  applyCornerBrakeAssist,
  getAssistCornerWarning,
  getUpcomingCurveSamples,
} from "../simulation/curve-warning.js";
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
      lastAeroAction = controls.aeroActionCount ?? 0;
    }
    const isAssisted = settings.difficulty === "easy" || settings.difficulty === "guided";
    const upcoming =
      isAssisted && session.getPhase() === "racing"
        ? getUpcomingCurveSamples(track, player.s)
        : null;
    const warning = upcoming
      ? getAssistCornerWarning(upcoming, player.speed, controls.aeroMode, settings.difficulty)
      : null;
    const targetBrake = warning?.autoBrake ?? 0;
    const response = targetBrake > assistedBrake ? 11 : 8;
    assistedBrake = isAssisted
      ? assistedBrake + (targetBrake - assistedBrake) * (1 - Math.exp(-response * dt))
      : 0;
    if (assistedBrake < 0.005) assistedBrake = 0;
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

    // In ARCADE (easy) mode, only close Aero X on genuine tight corners and reopen cleanly on exits.
    if (settings.difficulty === "easy" && upcoming) {
      if (warning?.closeAero && !controls.brake) {
        autoClosedAero = true;
        input.setAeroMode?.("Z");
      } else if (
        autoClosedAero &&
        !warning &&
        !controls.brake &&
        Math.abs(controls.steering) < 0.3 &&
        player.aeroMode === "Z"
      ) {
        let maxCurv = 0;
        for (const s of upcoming) {
          if (s.distance <= 74) maxCurv = Math.max(maxCurv, Math.abs(s.curvature || 0));
        }
        if (maxCurv < 0.0056) {
          autoClosedAero = false;
          input.setAeroMode?.("X");
          nextControls.aeroMode = "X";
        }
      }
    } else {
      autoClosedAero = false;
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
    input.resetAero();
  }
  return { step, reset };
}
