import { MAX_PROJECTION_DISTANCE, projectTrackPosition } from "./project-track-position.js";
import { drawProjectedCar } from "./projected-car.js";
const RIVAL_VISIBLE_DZ_BEHIND = 70;
function drawRivals(ctx, gameState, track, metrics) {
  const rivals = gameState.rivals;
  if (!rivals || rivals.length === 0) return;
  const cameraPoint = gameState.currentTrackPoint || track.getTrackPoint(gameState.currentZ);
  const cameraX = cameraPoint.x;
  const cameraYaw = cameraPoint.yaw ?? 0;
  const ghost = gameState.ghost;
  if (ghost) {
    const carZ = gameState.lapCount * track.lapLength + ghost.z;
    const gap = carZ - gameState.currentZ;
    if (gap > 70 && gap < MAX_PROJECTION_DISTANCE) {
      drawProjectedCar(ctx, {
        gameState,
        track,
        metrics,
        cameraX,
        cameraYaw,
        carZ,
        lateralOffset: ghost.x,
        bodyColor: "#90eaff",
        accentColor: "#ffffff",
        alpha: 0.28,
      });
    }
  }
  const visible = [];
  for (const rival of rivals) {
    const projected = projectTrackPosition(
      gameState,
      track,
      metrics,
      cameraX,
      rival.currentZ,
      rival.lateralOffset,
    );
    const { y, dZ } = projected;
    if (dZ >= MAX_PROJECTION_DISTANCE || dZ < -RIVAL_VISIBLE_DZ_BEHIND) continue;
    visible.push({ rival, dZ, screenY: y });
  }
  visible.sort((a, b) => a.screenY - b.screenY);
  for (const { rival, dZ } of visible) {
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
      alpha: Math.min(1, (MAX_PROJECTION_DISTANCE - dZ) / 600),
    });
  }
}
export { drawRivals };
