import { HALF_RATIO, LATERAL_RENDER_SCALE } from "../constants/index.js";
import { wrapDelta } from "../utils/math.js";

const HORIZON_RATIO = 0.22;

function getRoadPerspective(y, height, carY) {
  const horizonY = height * HORIZON_RATIO;
  const depth = Math.max(0, Math.min(1, (y - horizonY) / (carY - horizonY)));
  return Math.pow(depth, 0.72);
}

function projectTrackPosition(gameState, track, metrics, cameraX, lapZ, lateralOffset = 0) {
  const carY = metrics.carY;
  const dZ = wrapDelta(gameState.currentZ % track.lapLength, lapZ, track.lapLength);
  const y = carY - dZ;
  const perspective = getRoadPerspective(y, metrics.height, carY);
  const trackPoint = track.getTrackPoint(lapZ);
  const centerX = metrics.width * HALF_RATIO + (trackPoint.x - cameraX) * perspective;

  return {
    x: centerX + lateralOffset * LATERAL_RENDER_SCALE * perspective,
    y,
    perspective,
    dZ,
    trackPoint,
  };
}

export { HORIZON_RATIO, getRoadPerspective, projectTrackPosition };
