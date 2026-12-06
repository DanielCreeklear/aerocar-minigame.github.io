import { CENTRIFUGAL_FACTOR } from "../constants/physics.js";
import { getPhysicsValue } from "../constants/physics-overrides.js";
import { getAeroStrategy } from "./aero.js";
import { getCorneringLoad } from "./corner-load.js";

const BRAKE_GRIP_MARGIN = 0.82;

function shouldBrakeForCurve(speed, curvature, aeroMode) {
  const strategy = getAeroStrategy(aeroMode);
  const availableGrip = strategy.lateralFriction + strategy.aeroGripFactor * speed;
  const cornerLoad = getCorneringLoad(
    curvature,
    speed,
    getPhysicsValue("CENTRIFUGAL_FACTOR", CENTRIFUGAL_FACTOR),
  );
  return Math.abs(cornerLoad) > availableGrip * BRAKE_GRIP_MARGIN;
}

export { shouldBrakeForCurve };
