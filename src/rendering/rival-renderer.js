import { Z_RESOLUTION } from "../constants/index.js";
import { projectTrackPosition } from "./project-track-position.js";
const SCALE_MAX = 1.0;
const RIVAL_VISIBLE_DZ = 380;
const RIVAL_VISIBLE_DZ_BEHIND = 300;
const RIVAL_FADE_RANGE_PX = 70;
function drawRivals(ctx, gameState, track, metrics) {
  const rivals = gameState.rivals;
  if (!rivals || rivals.length === 0) return;
  const carY = metrics.carY;
  const cameraX = (
    gameState.currentTrackPoint || track.getTrackPoint(gameState.currentZ)
  ).x;
  const visible = [];
  for (const rival of rivals) {
    const projected = projectTrackPosition(
      gameState, track, metrics, cameraX, rival.currentZ, rival.lateralOffset,
    );
    const { x, y, perspective, dZ, trackPoint } = projected;
    if (dZ >= RIVAL_VISIBLE_DZ || dZ < -RIVAL_VISIBLE_DZ_BEHIND) continue;
    const scale = Math.max(0.08, Math.min(SCALE_MAX, perspective));
    const roadAngle = Math.atan2(trackPoint.yaw ?? 0, Z_RESOLUTION);
    const appearScreenY = carY - RIVAL_VISIBLE_DZ;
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
function _drawRivalCar(
  ctx,
  rival,
  screenX,
  screenY,
  scale,
  alpha,
  roadAngle,
  metrics,
) {
  const w = metrics.carWidth * scale;
  const h = metrics.carHeight * scale;
  const x = screenX;
  const y = screenY;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(roadAngle);
  const bodyW = w * 0.46;
  const bodyH = h * 0.86;
  const noseY = -bodyH * 0.5;
  const rearY = bodyH * 0.42;

  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(0, h * 0.3, w * 0.48, 5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const wingW = w * 0.94;
  const wingH = h * 0.045;
  ctx.fillStyle = rival.livery.accent;
  ctx.fillRect(-wingW / 2, noseY + h * 0.08, wingW, wingH);

  const wheelW = w * 0.2;
  const wheelH = h * 0.17;
  const wheelX = w * 0.34;
  const wheelRows = [-bodyH * 0.13, bodyH * 0.25];
  ctx.fillStyle = "#141418";
  for (const wheelY of wheelRows) {
    for (const side of [-1, 1]) {
      ctx.fillRect(side * wheelX - wheelW / 2, wheelY - wheelH / 2, wheelW, wheelH);
    }
  }

  ctx.fillStyle = rival.livery.body;
  ctx.beginPath();
  ctx.moveTo(0, noseY);
  ctx.lineTo(w * 0.13, noseY + bodyH * 0.22);
  ctx.lineTo(w * 0.18, noseY + bodyH * 0.48);
  ctx.lineTo(w * 0.34, noseY + bodyH * 0.59);
  ctx.lineTo(w * 0.31, rearY - h * 0.02);
  ctx.lineTo(w * 0.24, rearY + h * 0.035);
  ctx.lineTo(-w * 0.24, rearY + h * 0.035);
  ctx.lineTo(-w * 0.31, rearY - h * 0.02);
  ctx.lineTo(-w * 0.34, noseY + bodyH * 0.59);
  ctx.lineTo(-w * 0.18, noseY + bodyH * 0.48);
  ctx.lineTo(-w * 0.13, noseY + bodyH * 0.22);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rival.livery.accent;
  ctx.beginPath();
  ctx.moveTo(-w * 0.11, noseY + bodyH * 0.34);
  ctx.lineTo(w * 0.11, noseY + bodyH * 0.34);
  ctx.lineTo(w * 0.16, rearY - h * 0.08);
  ctx.lineTo(-w * 0.16, rearY - h * 0.08);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(180,220,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(0, noseY + bodyH * 0.43, w * 0.065, h * 0.04, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = rival.livery.accent;
  ctx.fillRect(-wingW * 0.42, rearY, wingW * 0.84, wingH);
  if (scale > 0.45) {
    const fontSize = Math.max(8, Math.round(10 * scale));
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(rival.number, 0, 0);
  }
  ctx.restore();
}
export { drawRivals };
