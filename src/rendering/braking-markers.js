import { PHYSICS_TRACK_HALF } from "../constants/index.js";
import { shouldBrakeForCurve } from "../systems/corner-guidance.js";
import { projectTrackPosition } from "./project-track-position.js";

const BRAKING_MARKERS = [
  { distance: 1700, label: "150" },
  { distance: 1100, label: "100" },
  { distance: 550, label: "50" },
];
const MARKER_OFFSET = PHYSICS_TRACK_HALF + 42;

function drawBrakingMarkers(ctx, gameState, track, metrics) {
  const curveDistance = gameState.distanceToUpcomingCurve;
  const curve = gameState.upcomingCurvature || 0;
  if (
    !Number.isFinite(curveDistance) ||
    !shouldBrakeForCurve(gameState.speed || 0, curve, gameState.aeroMode)
  ) return;

  const cameraPoint = gameState.currentTrackPoint || track.getTrackPoint(gameState.currentZ);
  const cameraSide = curve > 0 ? -1 : 1;

  for (const marker of BRAKING_MARKERS) {
    const distanceAhead = curveDistance - marker.distance;
    if (distanceAhead <= 0) continue;

    const projected = projectTrackPosition(
      gameState,
      track,
      metrics,
      cameraPoint.x,
      gameState.currentZ + distanceAhead,
      cameraSide * MARKER_OFFSET,
    );
    if (projected.perspective < 0.12 || projected.perspective > 1.2) continue;

    drawMarker(ctx, projected.x, projected.y, projected.perspective, marker.label);
  }
}

function drawMarker(ctx, x, roadY, perspective, label) {
  const width = Math.max(18, 42 * perspective);
  const height = Math.max(13, 28 * perspective);
  const postHeight = Math.max(12, 34 * perspective);
  const boardY = -postHeight - height;

  ctx.save();
  ctx.globalAlpha = Math.min(1, perspective * 4);
  ctx.translate(x, roadY);
  ctx.fillStyle = "#96928b";
  ctx.fillRect(-Math.max(1, perspective), -postHeight, Math.max(2, perspective * 2), postHeight);
  ctx.fillStyle = "#fdb80b";
  ctx.fillRect(-width / 2, boardY, width, height);
  ctx.fillStyle = "#181820";
  ctx.fillRect(-width / 2 + 2, boardY + 2, width - 4, height - 4);
  ctx.fillStyle = "#f5f2e8";
  ctx.font = `800 ${Math.max(8, 14 * perspective)}px 'Barlow Condensed', sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, boardY + height / 2);
  ctx.restore();
}

export { drawBrakingMarkers };
