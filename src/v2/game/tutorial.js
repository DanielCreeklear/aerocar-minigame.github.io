import { clamp, wrapAngle } from "../../utils/math.js";
import { getBrakeWarning, getUpcomingCurveSamples } from "../simulation/curve-warning.js";
import { trackCoordsToWorld } from "../tracks/geometry.js";

export const TARGET_LANE = 2.4;

const goals = [
  (input, car) => input.steering > 0.2 && car.d > TARGET_LANE / 2,
  (input, car, startEnergy) => input.boost && car.ersEnergy < startEnergy - 0.05,
  (input, car, startEnergy) =>
    input.brake > 0 && car.speed * 3.6 <= 125 && (car.ersEnergy > startEnergy || startEnergy >= 0.99),
  (input) => input.aeroMode === "X",
  (input) => input.aeroMode === "Z",
];

// Keep the car moving smoothly at real racing speed while slowing naturally for tight hairpins.
function guidedControls(input, car, track, step) {
  const offset = clamp(input.steering * 4, -TARGET_LANE, TARGET_LANE);
  const lookahead = clamp(car.speed * 0.42, 14, 24);
  const target = trackCoordsToWorld(track, car.s + lookahead, offset);
  const heading = Math.atan2(target.x - car.x, car.z - target.z);
  const steering = clamp(wrapAngle(heading - car.yaw) * 1.9, -1, 1);

  const upcoming = getUpcomingCurveSamples(track, car.s);
  const curvePlan = getBrakeWarning(upcoming, car.speed, "Z", 12);
  const safeBrake = curvePlan ? clamp((car.speed - curvePlan.targetSpeed) / 14, 0.25, 0.85) : 0;
  const targetCruise = step >= 3 ? 52 : step === 2 ? 46 : 42;
  const boost = step === 1 && input.boost && !input.brake && !curvePlan && car.speed < 66;
  const brake = Math.max(input.brake * (step === 2 ? 1 : 0.7), safeBrake);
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
  let success = false;
  let startEnergy = null;
  onStep(step, false, false);
  return function advance(input, race, dt) {
    if (startEnergy === null) startEnergy = race.player.ersEnergy;
    elapsed += dt;

    if (success && elapsed >= 1.4) {
      step++;
      if (step === goals.length) {
        onFinish();
        return null;
      }
      elapsed = 0;
      success = false;
      startEnergy = race.player.ersEnergy;
      onStep(step, false, false);
    }

    if (!success && goals[step](input, race.player, startEnergy)) {
      success = true;
      elapsed = 0;
      onStep(step, true, false);
    }

    race.lesson = step;
    race.lessonPassed = success;
    race.lessonWaiting = false;
    return guidedControls(input, race.player, race.track, step);
  };
}

