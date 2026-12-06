import { Z_RESOLUTION } from "../constants/index.js";
import { projectDepth, projectTrackPosition } from "./project-track-position.js";
import { drawFormulaCar } from "./formula-car.js";
const SCALE_MAX = 1;
const RIVAL_VISIBLE_DZ = 380;
const RIVAL_VISIBLE_DZ_BEHIND = 300;
const RIVAL_FADE_RANGE_PX = 70;
function drawRivals(ctx, gameState, track, metrics) {
  const rivals = gameState.rivals;
  if (!rivals || rivals.length === 0) return;
  const cameraPoint = gameState.currentTrackPoint || track.getTrackPoint(gameState.currentZ);
  const cameraX = cameraPoint.x;
  const cameraYaw = cameraPoint.yaw ?? 0;
  const visible = [];
  for (const rival of rivals) {
    const projected = projectTrackPosition(
      gameState, track, metrics, cameraX, rival.currentZ, rival.lateralOffset,
    );
    const { x, y, perspective, dZ, trackPoint } = projected;
    if (dZ >= RIVAL_VISIBLE_DZ || dZ < -RIVAL_VISIBLE_DZ_BEHIND) continue;
    const scale = Math.max(0.08, Math.min(SCALE_MAX, perspective));
    const roadAngle = Math.atan2((trackPoint.yaw ?? 0) - cameraYaw, Z_RESOLUTION);
    const appearScreenY = projectDepth(RIVAL_VISIBLE_DZ, metrics).y;
    const alpha = Math.min(1, (y - appearScreenY) / RIVAL_FADE_RANGE_PX);
    visible.push({ rival, screenX: x, screenY: y, scale, alpha, roadAngle });
  }
  visible.sort((a, b) => a.screenY - b.screenY);
  for (const { rival, screenX, screenY, scale, alpha, roadAngle } of visible) {
    _drawRivalCar(
      ctx,
      rival,
      screenX,
      screenY,
      scale,
      alpha,
      roadAngle,
      metrics,
    );
  }
}
function _drawRivalCar(ctx, rival, x, y, scale, alpha, roadAngle, metrics) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(roadAngle);
  drawFormulaCar(
    ctx,
    metrics.carWidth * scale,
    metrics.carHeight * scale,
    rival.livery.body,
    rival.livery.accent,
    scale > 0.45 ? rival.number : null,
  );
  ctx.restore();
}
export { drawRivals };
