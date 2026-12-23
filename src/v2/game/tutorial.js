import { clamp, wrapAngle } from "../../utils/math.js";
import { VEHICLE_SPEC } from "../config/rules.js";
import { getBrakeWarning, getUpcomingCurveSamples } from "../simulation/curve-warning.js";
import { classifyLateralSurface, sampleTrackAtS } from "../tracks/geometry.js";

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
  (_input, car) => car.d > TARGET_LANE / 2,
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

const LESSON_CRUISE_SPEEDS = [20, 42, 54, 46, 36];

function protectTrackEdge(steering, car, track) {
  const previewTime = 0.8;
  const ahead = sampleTrackAtS(track, car.s + car.speed * previewTime);
  const x = car.x + car.vx * previewTime - ahead.position.x;
  const z = car.z + car.vz * previewTime - ahead.position.z;
  // Include the turn the driver is requesting, before the car builds lateral speed.
  const turnOffset = (steering + car.steerInput) * Math.min(car.speed * 0.1, 2);
  const predictedOffset = x * ahead.right.x + z * ahead.right.z + turnOffset;
  const side = Math.sign(predictedOffset);
  const { wallHalfLeft, wallHalfRight } = classifyLateralSurface(ahead, predictedOffset);
  const wall = side < 0 ? wallHalfLeft : wallHalfRight;
  const safeOffset = wall - VEHICLE_SPEC.halfWidth - 2.4;
  const risk = Math.abs(predictedOffset) - safeOffset;
  if (risk <= 0) return { steering, brake: 0 };

  // Aim along the track edge with a small inward angle, never at the center.
  const trackYaw = Math.atan2(ahead.tangent.x, -ahead.tangent.z);
  const recoveryYaw = trackYaw - side * 0.24;
  const recovery = clamp(wrapAngle(recoveryYaw - car.yaw) * 3, -1, 1);
  const blend = clamp(risk / 1.5, 0, 1);
  return {
    steering: side * steering <= side * recovery
      ? steering
      : steering + (recovery - steering) * blend,
    brake: car.speed > 15 ? clamp((risk - 1) / 5, 0, 0.7) : 0,
  };
}

function lessonControls(input, car, track, step, curvePlan) {
  const edge = protectTrackEdge(clamp(input.steering || 0, -1, 1), car, track);
  const safetyBrake = curvePlan ? clamp((car.speed - curvePlan.targetSpeed) / 14, 0, 0.85) : 0;
  const targetCruise = LESSON_CRUISE_SPEEDS[step];
  const boost = step === 2 && input.boost && !input.brake && !curvePlan && car.speed < 66;
  const brake = Math.max(input.brake, safetyBrake, edge.brake);

  return {
    steering: edge.steering,
    throttle: brake > 0.05 ? 0 : boost ? 0.92 : clamp((targetCruise - car.speed) / 8, 0, 0.88),
    boost,
    brake,
    aeroMode: input.aeroMode,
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
        ...lessonControls(input, race.player, race.track, step, curvePlan),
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
    return lessonControls(input, race.player, race.track, step, curvePlan);
  };
}
