import { clamp, wrapAngle } from "../../utils/math.js";
import { trackCoordsToWorld } from "../tracks/geometry.js";

const goals = [
  (input) => Math.abs(input.steering) > 0.2,
  (input) => input.boost && !input.brake,
  (input) => input.brake > 0,
  (input) => input.aeroMode === "X",
  (input) => input.aeroMode === "Z",
];

// Keep the car on the road while the player learns one control at a time.
function guidedControls(input, car, track, step) {
  const offset = clamp(input.steering * 2.4, -2.4, 2.4);
  const target = trackCoordsToWorld(track, car.s + 12, offset);
  const heading = Math.atan2(target.x - car.x, car.z - target.z);
  const steering = clamp(wrapAngle(heading - car.yaw) * 1.1, -1, 1);
  return {
    steering,
    throttle: clamp((15 - car.speed) / 6, 0, 0.46),
    boost: step === 1 && input.boost && car.speed < 21,
    brake: input.brake * 0.55,
    aeroMode: input.aeroMode,
  };
}

export function createTutorial(onStep, onFinish) {
  let step = 0;
  let elapsed = 0;
  let success = false;
  onStep(step, false);
  return function advance(input, race, dt) {
    elapsed += dt;
    if (success && elapsed >= 1.5) {
      step++;
      if (step === goals.length) {
        onFinish();
        return null;
      }
      elapsed = 0;
      success = false;
      onStep(step, false);
    }
    if (!success && goals[step](input)) {
      success = true;
      elapsed = 0;
      onStep(step, true);
    }
    return guidedControls(input, race.player, race.track, step);
  };
}
