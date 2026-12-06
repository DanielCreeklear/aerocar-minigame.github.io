import { CENTRIFUGAL_FACTOR } from "../constants/index.js";

function getCorneringLoad(curvature, speed, factor = CENTRIFUGAL_FACTOR) {
  return curvature * speed * speed * factor;
}

export { getCorneringLoad };
