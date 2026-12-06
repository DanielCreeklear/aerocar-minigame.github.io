import { AERO_MODES } from "../constants/index.js";

const BRAKE_THRESHOLD = 65;
const HIGH_DOWNFORCE_BONUS = 1.2;

function shouldBrakeForCurve(speed, curvature, aeroMode) {
  const gripBonus = aeroMode === AERO_MODES.Z ? HIGH_DOWNFORCE_BONUS : 1;
  return speed * Math.abs(curvature) > BRAKE_THRESHOLD * gripBonus;
}

export { shouldBrakeForCurve };
