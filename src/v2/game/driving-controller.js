import {
  applyCornerBrakeAssist,
  getAssistCornerWarning,
  getUpcomingCurveSamples,
} from "../simulation/curve-warning.js";
import { applyDrivingAssist } from "../simulation/driving-assist.js";
import { packInput, unpackInput } from "../simulation/replay.js";

// Keep competitive inputs on the same quantized path as the replay verifier.
export function createDrivingController({ input, session, settings, replayRecorder }) {
  let autoClosedAero = false;

  function step(dt) {
    const phase = session.getPhase();
    if (phase !== "racing" && phase !== "countdown") return;
    const controls = input.read();
    const race = session.getRace();
    const player = race.player;
    const track = race.track;
    const isTimeTrial = session.getMode() === "time_trial";
    if (isTimeTrial) {
      const packed = packInput(controls);
      const quantized = unpackInput(packed.steer, packed.flags);
      if (session.getPhase() === "racing") {
        replayRecorder.record(controls);
      }
      session.stepFixed(quantized, dt);
      return;
    }
    const isAssisted = settings.difficulty === "easy" || settings.difficulty === "guided";
    const upcoming =
      isAssisted && session.getPhase() === "racing"
        ? getUpcomingCurveSamples(track, player.s)
        : null;
    const warning = upcoming
      ? getAssistCornerWarning(upcoming, player.speed, controls.aeroMode, settings.difficulty)
      : null;
    const brakeAssistedControls = applyCornerBrakeAssist(controls, warning);
    const nextControls = applyDrivingAssist(
      brakeAssistedControls,
      player,
      track,
      settings.difficulty,
    );

    // In ARCADE (easy) mode, only close Aero X on genuine tight corners and reopen cleanly on exits.
    if (settings.difficulty === "easy" && upcoming) {
      if (warning?.closeAero) {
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

    session.stepFixed(nextControls, dt);
  }
  function reset() {
    autoClosedAero = false;
    input.resetAero();
  }
  return { step, reset };
}
