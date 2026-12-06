import { HALF_RATIO, LATERAL_RENDER_SCALE } from "../constants/index.js";
import {
  CAMERA_DISTANCE,
  getCameraSpaceX,
  MAX_PROJECTION_DISTANCE,
  projectDepth,
} from "./project-track-position.js";
const MAX_SEGMENTS = 600;
const MAX_Z_AGE = 8000;

function createSkidLayer() {
  const _segs = new Array(MAX_SEGMENTS);
  let _head = 0;
  let _count = 0;

  function addSkid(z1, lat1, z2, lat2, intensity = 1, color = 'rgba(20,20,20,0.9)') {
    _segs[_head] = { z1, lat1, z2, lat2, intensity, color };
    _head = (_head + 1) % MAX_SEGMENTS;
    if (_count < MAX_SEGMENTS) _count++;
  }

  function drawTo(ctx, gameState, track, metrics, cameraX) {
    if (_count === 0) return;

    const { width } = metrics;
    const currentZ = gameState.currentZ || 0;
    const halfW = width * HALF_RATIO;
    const cameraYaw = (gameState.currentTrackPoint || track.getTrackPoint(currentZ)).yaw || 0;
    const zMin = currentZ - MAX_Z_AGE;
    const zMax = currentZ + MAX_Z_AGE;

    ctx.save();
    ctx.lineCap = 'round';

    for (let i = 0; i < _count; i++) {
      const idx = (_head - 1 - i + MAX_SEGMENTS) % MAX_SEGMENTS;
      const s = _segs[idx];
      if (!s) continue;

      if (s.z2 < currentZ - MAX_Z_AGE) continue;

      const inView1 = s.z1 >= zMin && s.z1 <= zMax;
      const inView2 = s.z2 >= zMin && s.z2 <= zMax;
      if (!inView1 && !inView2) continue;

      const tp1 = track.getTrackPoint(s.z1);
      const dZ1 = s.z1 - currentZ;
      const dZ2 = s.z2 - currentZ;
      if (
        dZ1 <= -CAMERA_DISTANCE + 1 ||
        dZ2 <= -CAMERA_DISTANCE + 1 ||
        dZ1 > MAX_PROJECTION_DISTANCE ||
        dZ2 > MAX_PROJECTION_DISTANCE
      ) continue;
      const projection1 = projectDepth(dZ1, metrics);
      const localX1 =
        getCameraSpaceX(tp1.x, cameraX, dZ1, cameraYaw) +
        s.lat1 * LATERAL_RENDER_SCALE;
      const sx1 = halfW + localX1 * projection1.perspective;
      const sy1 = projection1.y;
      const tp2 = track.getTrackPoint(s.z2);
      const projection2 = projectDepth(dZ2, metrics);
      const localX2 =
        getCameraSpaceX(tp2.x, cameraX, dZ2, cameraYaw) +
        s.lat2 * LATERAL_RENDER_SCALE;
      const sx2 = halfW + localX2 * projection2.perspective;
      const sy2 = projection2.y;

      ctx.globalAlpha = Math.max(0.30, Math.min(1, s.intensity * 1.0));
      const perspective = (projection1.perspective + projection2.perspective) / 2;
      ctx.lineWidth = Math.max(1, Math.min(8, (2 + s.intensity * 5) * perspective));
      ctx.strokeStyle = s.color;
      ctx.beginPath();
      ctx.moveTo(sx1, sy1);
      ctx.lineTo(sx2, sy2);
      ctx.stroke();
    }

    ctx.restore();
  }
  function clear() {
    _head = 0;
    _count = 0;
  }

  function resize() {}

  return {
    resize,
    addSkid,
    drawTo,
    clear,
  };
}

export { createSkidLayer };
