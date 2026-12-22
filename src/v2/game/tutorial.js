import { clamp, wrapAngle } from "../../utils/math.js";
import { trackCoordsToWorld } from "../tracks/geometry.js";

export const TARGET_LANE = 2.4;

const goals = [
  (input, car) => input.steering > 0.2 && car.d > TARGET_LANE / 2,
  (input, car, startEnergy) => input.boost && car.ersEnergy < startEnergy - 0.05,
  (input, car, startEnergy) =>
    input.brake > 0 && car.speed * 3.6 <= 35 && (car.ersEnergy > startEnergy || startEnergy >= 0.99),
  (input) => input.aeroMode === "X",
  (input) => input.aeroMode === "Z",
];

// Keep the car on the road while the player learns one control at a time.
function guidedControls(input, car, track, step) {
  const offset = clamp(input.steering * 4, -TARGET_LANE, TARGET_LANE);
  const target = trackCoordsToWorld(track, car.s + 12, offset);
  const heading = Math.atan2(target.x - car.x, car.z - target.z);
  const steering = clamp(wrapAngle(heading - car.yaw) * 1.1, -1, 1);
  const boost = step === 1 && input.boost && !input.brake && car.speed < 20;
  const cruiseSpeed = step >= 3 ? 18 : 15;
  return {
    steering,
    throttle: boost ? 0.4 : clamp((cruiseSpeed - car.speed) / 6, 0, 0.46),
    boost,
    brake: input.brake * (step === 2 ? 1 : 0.55),
    aeroMode: input.aeroMode,
  };
}

export function createTutorial(onStep, onFinish) {
  let step = 0;
  let elapsed = 0;
  let success = false;
  let startEnergy = null;
  onStep(step, false);
  return function advance(input, race, dt) {
    if (startEnergy === null) startEnergy = race.player.ersEnergy;
    elapsed += dt;
    if (success && elapsed >= 1.5) {
      step++;
      if (step === goals.length) {
        onFinish();
        return null;
      }
      elapsed = 0;
      success = false;
      startEnergy = race.player.ersEnergy;
      onStep(step, false);
    }
    if (!success && goals[step](input, race.player, startEnergy)) {
      success = true;
      elapsed = 0;
      onStep(step, true);
    }
    race.lesson = step;
    race.lessonPassed = success;
    return guidedControls(input, race.player, race.track, step);
  };
}

