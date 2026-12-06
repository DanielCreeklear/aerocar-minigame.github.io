import {
  HALF_RATIO,
  LATERAL_RENDER_SCALE,
  Z_RESOLUTION,
} from "../constants/index.js";
import { wrapDelta } from "../utils/math.js";

const HORIZON_RATIO = 0.22;
const CAMERA_DISTANCE = 460;
const MAX_PROJECTION_DISTANCE = 5000;

function getRoadPerspective(y, height, carY) {
  const horizonY = height * HORIZON_RATIO;
  return Math.max(0, (y - horizonY) / (carY - horizonY));
}

function projectDepth(dZ, metrics) {
  const horizonY = metrics.height * HORIZON_RATIO;
  const perspective = CAMERA_DISTANCE / (CAMERA_DISTANCE + dZ);

  return {
    y: horizonY + (metrics.carY - horizonY) * perspective,
    perspective,
  };
}

function getDistanceAtScreenY(y, height, carY) {
  const perspective = getRoadPerspective(y, height, carY);
  if (perspective <= 0) return Infinity;
  return CAMERA_DISTANCE * (1 / perspective - 1);
}

function getCameraSpaceX(trackX, cameraX, dZ, cameraYaw) {
  const cameraSlope = cameraYaw / Z_RESOLUTION;
  return trackX - cameraX - dZ * cameraSlope;
}

function projectTrackPosition(gameState, track, metrics, cameraX, lapZ, lateralOffset = 0) {
  const dZ = wrapDelta(gameState.currentZ % track.lapLength, lapZ, track.lapLength);
  const { y, perspective } = projectDepth(dZ, metrics);
  const trackPoint = track.getTrackPoint(lapZ);
  const localX = getCameraSpaceX(
    trackPoint.x,
    cameraX,
    dZ,
    gameState.currentTrackPoint?.yaw ?? 0,
  );
  const centerX = metrics.width * HALF_RATIO + localX * perspective;

  return {
    x: centerX + lateralOffset * LATERAL_RENDER_SCALE * perspective,
    y,
    perspective,
    dZ,
    trackPoint,
  };
}

export {
  CAMERA_DISTANCE,
  HORIZON_RATIO,
  MAX_PROJECTION_DISTANCE,
  getRoadPerspective,
  getDistanceAtScreenY,
  getCameraSpaceX,
  projectDepth,
  projectTrackPosition,
};
