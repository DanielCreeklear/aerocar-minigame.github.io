import { projectTrackPosition } from "./project-track-position.js";
const FADE_NEAR_RATIO = 0.35;
const CONE_ORANGE = "#FF6600";
const CONE_ORANGE_LIGHT = "#FF9A3D";
const CONE_ORANGE_DARK = "#9F3500";
const CONE_WHITE = "#F0F0F0";
const CONE_BASE = "#AA4400";
function drawObstacles(ctx, gameState, track, metrics) {
  const obstacles = gameState.obstacles;
  if (!obstacles || obstacles.length === 0) return;
  const cameraX = (gameState.currentTrackPoint || track.getTrackPoint(gameState.currentZ)).x;
  const visible = [];
  for (const obs of obstacles) {
    if (obs.hitTimer > 0) continue;
    const projected = projectTrackPosition(
      gameState,
      track,
      metrics,
      cameraX,
      obs.lapZ,
      obs.lateralOffset,
    );
    const { x, y, perspective, dZ } = projected;
    if (dZ <= 0 || perspective <= 0 || perspective >= 1) continue;
    const alpha = Math.min(1, perspective / FADE_NEAR_RATIO);
    visible.push({ x, y, scale: perspective, alpha });
  }
  visible.sort((a, b) => a.y - b.y);
  for (const { x, y, scale, alpha } of visible) {
    ctx.save();
    ctx.globalAlpha = alpha;
    _drawCone(ctx, x, y, scale);
    ctx.restore();
  }
}
function _drawCone(ctx, cx, cy, scale) {
  const baseW = 24 * scale;
  const coneH = 36 * scale;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = "rgba(0,0,0,0.38)";
  ctx.beginPath();
  ctx.ellipse(0, coneH * 0.28, baseW * 0.68, 4.5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = CONE_BASE;
  ctx.beginPath();
  ctx.ellipse(0, coneH * 0.18, baseW * 0.58, coneH * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = CONE_ORANGE;
  ctx.beginPath();
  ctx.moveTo(-baseW * 0.08, -coneH * 0.68);
  ctx.lineTo(-baseW * 0.42, coneH * 0.12);
  ctx.quadraticCurveTo(0, coneH * 0.29, baseW * 0.42, coneH * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = CONE_ORANGE_LIGHT;
  ctx.beginPath();
  ctx.moveTo(-baseW * 0.08, -coneH * 0.68);
  ctx.lineTo(-baseW * 0.4, coneH * 0.1);
  ctx.lineTo(0, coneH * 0.16);
  ctx.lineTo(0, -coneH * 0.65);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = CONE_ORANGE_DARK;
  ctx.beginPath();
  ctx.moveTo(-baseW * 0.08, -coneH * 0.68);
  ctx.lineTo(baseW * 0.42, coneH * 0.12);
  ctx.quadraticCurveTo(0, coneH * 0.29, 0, coneH * 0.16);
  ctx.closePath();
  ctx.fill();

  const stripeTop = -coneH * 0.24;
  const stripeBottom = -coneH * 0.04;
  ctx.fillStyle = CONE_WHITE;
  ctx.beginPath();
  ctx.moveTo(-baseW * 0.19, stripeTop);
  ctx.lineTo(baseW * 0.12, stripeTop);
  ctx.lineTo(baseW * 0.24, stripeBottom);
  ctx.lineTo(-baseW * 0.28, stripeBottom);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.ellipse(-baseW * 0.08, -coneH * 0.65, baseW * 0.1, coneH * 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
export { drawObstacles };
