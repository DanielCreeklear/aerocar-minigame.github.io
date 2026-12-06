import { getAeroStrategy } from "./aero.js";
import { getCorneringLoad } from "./corner-load.js";

const BRAKE_GRIP_MARGIN = 0.82;

function shouldBrakeForCurve(speed, curvature, aeroMode) {
  const strategy = getAeroStrategy(aeroMode);
  const availableGrip = strategy.lateralFriction + strategy.aeroGripFactor * speed;
  return Math.abs(getCorneringLoad(curvature, speed)) > availableGrip * BRAKE_GRIP_MARGIN;
}

export { shouldBrakeForCurve };
