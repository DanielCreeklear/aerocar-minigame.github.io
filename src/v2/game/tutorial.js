import { clamp, wrapAngle } from "../../utils/math.js";
import { trackCoordsToWorld } from "../tracks/geometry.js";

export const TARGET_LANE = 2.4;

// Distance/time of smooth rolling approach before the tutorial freezes for each prompt.
const APPROACH_TIME = [0.65, 0.75, 0.85, 0.75, 0.75];

const triggers = [
  (input) => input.steering > 0.2,
  (input) => Boolean(input.boost),
  (input) => input.brake > 0.1,
  (input) => input.aeroMode === "X",
  (input) => input.aeroMode === "Z",
];

const goals = [
  (input, car) => input.steering > 0.2 && car.d > TARGET_LANE / 2,
  (input, car, startEnergy) => input.boost && car.ersEnergy < startEnergy - 0.05,
  (input, car, startEnergy) =>
    input.brake > 0 && car.speed * 3.6 <= 75 && (car.ersEnergy > startEnergy || startEnergy >= 0.99),
  (input) => input.aeroMode === "X",
  (input) => input.aeroMode === "Z",
];

// Keep the car on the road at an exciting, safe speed while learning one control at a time.
function guidedControls(input, car, track, step) {
  const offset = clamp(input.steering * 4, -TARGET_LANE, TARGET_LANE);
  const target = trackCoordsToWorld(track, car.s + 18, offset);
  const heading = Math.atan2(target.x - car.x, car.z - target.z);
  const steering = clamp(wrapAngle(heading - car.yaw) * 1.45, -1, 1);
  const boost = step === 1 && input.boost && !input.brake && car.speed < 48;
  const cruiseSpeed = step >= 3 ? 38 : step === 2 ? 32 : 28;
  return {
    steering,
    throttle: boost ? 0.85 : clamp((cruiseSpeed - car.speed) / 8, 0, 0.78),
    boost,
    brake: input.brake * (step === 2 ? 1 : 0.65),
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
  onStep(step, false, false);
  return function advance(input, race, dt) {
    if (startEnergy === null) startEnergy = race.player.ersEnergy;
    elapsed += dt;
    stepTime += dt;

    if (success && elapsed >= 1.5) {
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
      onStep(step, false, false);
    }

    // Roll briefly so the player sees the track moving, then freeze-frame right on cue.
    if (!success && !waitingForInput && !promptArmed && stepTime >= APPROACH_TIME[step]) {
      promptArmed = true;
      if (!triggers[step](input)) {
        waitingForInput = true;
        onStep(step, false, true);
      }
    }

    if (waitingForInput) {
      if (triggers[step](input)) {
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

    if (!success && goals[step](input, race.player, startEnergy)) {
      success = true;
      elapsed = 0;
      waitingForInput = false;
      onStep(step, true, false);
    }

    race.lesson = step;
    race.lessonPassed = success;
    race.lessonWaiting = false;
    return guidedControls(input, race.player, race.track, step);
  };
}

