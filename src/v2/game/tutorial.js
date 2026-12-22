import { clamp, wrapAngle } from "../../utils/math.js";
import { getBrakeWarning, getUpcomingCurveSamples } from "../simulation/curve-warning.js";
import { trackCoordsToWorld } from "../tracks/geometry.js";

export const TARGET_LANE = 2.4;

// Contextual order: learn steering & high-speed tools on straights, braking & grip on curves.
// 0: steer, 1: Aero X (straight), 2: ERS (straight), 3: Brake (curve), 4: Aero Z (curve)
const triggers = [
  (input) => input.steering > 0.2,
  (input) => input.aeroMode === "X",
  (input) => Boolean(input.boost),
  (input) => input.brake > 0.1,
  (input) => input.aeroMode === "Z",
];

const goals = [
  (input, car) => input.steering > 0.2 && car.d > TARGET_LANE / 2,
  (input) => input.aeroMode === "X",
  (input, car, startEnergy) => input.boost && car.ersEnergy < startEnergy - 0.05,
  (input, car, startEnergy) =>
    input.brake > 0 &&
    car.speed * 3.6 <= 125 &&
    (car.ersEnergy > startEnergy || startEnergy >= 0.99),
  (input) => input.aeroMode === "Z",
];

function isStraightContext(upcoming) {
  return upcoming.slice(0, 4).every((s) => Math.abs(s.curvature || 0) < 0.01);
}

function isCurveContext(upcoming, curvePlan) {
  if (curvePlan) return true;
  return upcoming.slice(0, 5).some((s) => Math.abs(s.curvature || 0) >= 0.01);
}

/**
 * Gives the player real steering freedom across the track while gently keeping them off barriers.
 */
function guidedControls(input, car, track, step, upcoming, curvePlan) {
  const playerSteer = clamp(input.steering || 0, -1, 1);
  // Let the player roam freely across a wide lane (~±3.4m) while keeping walls unreachable.
  const targetOffset = clamp(car.d + playerSteer * 3.4, -3.4, 3.4);
  const lookahead = clamp(car.speed * 0.42, 14, 24);
  const guardTarget = trackCoordsToWorld(track, car.s + lookahead, targetOffset);
  const guardYaw = Math.atan2(guardTarget.x - car.x, car.z - guardTarget.z);
  const steering = clamp(wrapAngle(guardYaw - car.yaw) * 2.0, -1, 1);

  const safeBrake = curvePlan ? clamp((car.speed - curvePlan.targetSpeed) / 14, 0.25, 0.85) : 0;
  const targetCruise = step === 1 || step === 2 ? 54 : step === 3 ? 46 : 42;
  const boost = step === 2 && input.boost && !input.brake && !curvePlan && car.speed < 66;
  const brake = Math.max(input.brake * (step === 3 ? 1 : 0.7), safeBrake);

  return {
    steering,
    throttle: brake > 0.05 ? 0 : boost ? 0.92 : clamp((targetCruise - car.speed) / 8, 0, 0.88),
    boost,
    brake,
    aeroMode: curvePlan ? "Z" : input.aeroMode,
  };
}

export function createTutorial(onStep, onFinish) {
  let step = 0;
  let elapsed = 0;
  let stepTime = 0;
  let success = false;
  let waitingForInput = false;
  let promptArmed = false;
  let startEnergy = null;
  let lastAeroAction = null;
  let zPrepared = false;
  onStep(step, false, false);
  return function advance(input, race, dt) {
    if (startEnergy === null) startEnergy = race.player.ersEnergy;
    elapsed += dt;
    stepTime += dt;

    const upcoming = getUpcomingCurveSamples(race.track, race.player.s);
    const curvePlan = getBrakeWarning(upcoming, race.player.speed, "Z", 12);

    if (success && elapsed >= 1.35) {
      step++;
      if (step === goals.length) {
        onFinish();
        return null;
      }
      elapsed = 0;
      stepTime = 0;
      success = false;
      waitingForInput = false;
      promptArmed = false;
      startEnergy = race.player.ersEnergy;
      lastAeroAction = input.aeroActionCount ?? null;
      onStep(step, false, step === 4, step === 4 ? "prepare-x" : null);
    }

    // Braking selects Z automatically. Briefly select X first so the player can
    // see the wing and HUD change when they select Z themselves.
    if (step === 4 && !zPrepared) {
      race.lesson = step;
      race.lessonPassed = false;
      race.lessonWaiting = true;
      if (
        input.aeroMode !== "X" ||
        (input.aeroActionCount != null && input.aeroActionCount <= lastAeroAction)
      ) {
        return null;
      }
      zPrepared = true;
      lastAeroAction = input.aeroActionCount ?? null;
      promptArmed = true;
      waitingForInput = true;
      onStep(step, false, true);
      return {
        ...guidedControls(input, race.player, race.track, step, upcoming, curvePlan),
        brake: 0,
        aeroMode: "X",
      };
    }

    // Arm the contextual cue once the car reaches the right kind of track section (straight vs curve),
    // with a gentle timeout fallback so no lesson ever hangs forever.
    const rightContext =
      step === 0
        ? stepTime >= 0.7
        : step === 1 || step === 2
          ? stepTime >= 0.5 && isStraightContext(upcoming)
          : stepTime >= 0.5 && (isCurveContext(upcoming, curvePlan) || stepTime >= 3.2);

    const explicitZ =
      step !== 4 || input.aeroActionCount == null || input.aeroActionCount > lastAeroAction;
    if (!success && !waitingForInput && !promptArmed && rightContext) {
      promptArmed = true;
      if (!triggers[step](input) || !explicitZ) {
        waitingForInput = true;
        onStep(step, false, true);
      }
    }

    if (waitingForInput) {
      if (triggers[step](input) && explicitZ) {
        waitingForInput = false;
        elapsed = 0;
        onStep(step, false, false);
      } else {
        race.lesson = step;
        race.lessonPassed = false;
        race.lessonWaiting = true;
        return null;
      }
    }

    if (!success && explicitZ && goals[step](input, race.player, startEnergy)) {
      success = true;
      elapsed = 0;
      waitingForInput = false;
      onStep(step, true, false);
    }

    race.lesson = step;
    race.lessonPassed = success;
    race.lessonWaiting = false;
    return guidedControls(input, race.player, race.track, step, upcoming, curvePlan);
  };
}
