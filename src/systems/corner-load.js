import { CENTRIFUGAL_FACTOR } from "../constants/index.js";

function getCorneringLoad(curvature, speed, factor = CENTRIFUGAL_FACTOR) {
  // Ease into the load on sweepers. Tight bends still require slowing down.
  const severity = Math.min(1, Math.abs(curvature) / 10);
  return curvature * speed * speed * factor * (0.22 + 0.78 * severity);
}

export { getCorneringLoad };
