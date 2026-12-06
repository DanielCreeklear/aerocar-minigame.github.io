import { projectDepth, projectTrackPosition } from "./project-track-position.js";
import { drawProjectedCar } from "./projected-car.js";
const RIVAL_VISIBLE_DZ = 380;
const RIVAL_VISIBLE_DZ_BEHIND = 70;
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
    const { y, dZ } = projected;
    if (dZ >= RIVAL_VISIBLE_DZ || dZ < -RIVAL_VISIBLE_DZ_BEHIND) continue;
    const appearScreenY = projectDepth(RIVAL_VISIBLE_DZ, metrics).y;
    const alpha = Math.min(1, (y - appearScreenY) / RIVAL_FADE_RANGE_PX);
    visible.push({ rival, dZ, screenY: y, alpha });
  }
  visible.sort((a, b) => a.screenY - b.screenY);
  for (const { rival, dZ, alpha } of visible) {
    drawProjectedCar(ctx, {
      gameState,
      track,
      metrics,
      cameraX,
      cameraYaw,
      carZ: gameState.currentZ + dZ,
      lateralOffset: rival.lateralOffset,
      bodyColor: rival.livery.body,
      accentColor: rival.livery.accent,
      number: Math.abs(dZ) < 210 ? rival.number : null,
      alpha,
    });
  }
}
export { drawRivals };
