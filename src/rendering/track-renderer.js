import {
  CURB_HALF,
  HALF_RATIO,
  LATERAL_RENDER_SCALE,
  PHYSICS_TRACK_HALF,
  RENDER_COLORS,
} from "../constants/index.js";
import {
  HORIZON_RATIO,
  MAX_PROJECTION_DISTANCE,
  projectTrackPosition,
  getCameraSpaceX,
  getDistanceAtScreenY,
  getRoadPerspective,
} from "./project-track-position.js";

const BARRIER_WIDTH = 14;
const GRAVEL_WIDTH = 22;
const CURB_WIDTH = (CURB_HALF - PHYSICS_TRACK_HALF) * LATERAL_RENDER_SCALE;
const CURB_STRIPE_LENGTH = 48;

function drawDuskBackdrop(ctx, width, height) {
  const horizonY = Math.round(height * HORIZON_RATIO);
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, "#342845");
  sky.addColorStop(1, "#ffb078");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, horizonY);
  const infield = ctx.createLinearGradient(0, horizonY, 0, height);
  infield.addColorStop(0, "#493947");
  infield.addColorStop(1, "#29232d");
  ctx.fillStyle = infield;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  ctx.fillStyle = "#67475a";
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.quadraticCurveTo(
    width * 0.2,
    horizonY - height * 0.06,
    width * 0.38,
    horizonY - height * 0.015,
  );
  ctx.quadraticCurveTo(
    width * 0.56,
    horizonY - height * 0.08,
    width * 0.72,
    horizonY - height * 0.025,
  );
  ctx.quadraticCurveTo(width * 0.88, horizonY - height * 0.07, width, horizonY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#191629";
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(0, horizonY - height * 0.035);
  ctx.lineTo(width * 0.08, horizonY - height * 0.052);
  ctx.lineTo(width * 0.13, horizonY - height * 0.035);
  ctx.lineTo(width * 0.19, horizonY - height * 0.06);
  ctx.lineTo(width * 0.24, horizonY);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(width, horizonY);
  ctx.lineTo(width, horizonY - height * 0.045);
  ctx.lineTo(width * 0.92, horizonY - height * 0.065);
  ctx.lineTo(width * 0.87, horizonY - height * 0.038);
  ctx.lineTo(width * 0.82, horizonY - height * 0.058);
  ctx.lineTo(width * 0.76, horizonY);
  ctx.closePath();
  ctx.fill();

  // The bridge sits behind the stands, silhouetted against the last light.
  const tower = width * 0.61;
  const rise = horizonY * 0.54;
  ctx.fillStyle = "#2e263a";
  ctx.fillRect(tower, horizonY - rise, rise * 0.075, rise);
  ctx.strokeStyle = "#382d42";
  ctx.lineWidth = 1.4;
  for (let i = -5; i <= 5; i++) {
    ctx.beginPath();
    ctx.moveTo(tower + rise * 0.04, horizonY - rise * 0.94);
    ctx.lineTo(tower + i * rise * 0.36, horizonY - 6);
    ctx.stroke();
  }
  ctx.fillRect(tower - rise * 1.9, horizonY - 7, rise * 3.8, 7);
  drawGrandstand(ctx, width * 0.08, horizonY, width * 0.18, height * 0.075);
  drawGrandstand(ctx, width * 0.74, horizonY, width * 0.17, height * 0.085);
  drawFloodlight(ctx, width * 0.32, horizonY, height * 0.14);
  drawFloodlight(ctx, width * 0.68, horizonY, height * 0.13);

  ctx.fillStyle = "rgba(253, 184, 11, 0.65)";
  ctx.fillRect(0, horizonY - 1, width, 1);
}

function drawGrandstand(ctx, x, baseline, width, height) {
  const y = baseline - height;
  ctx.fillStyle = "#171725";
  ctx.beginPath();
  ctx.moveTo(x, baseline);
  ctx.lineTo(x + width * 0.08, y + height * 0.34);
  ctx.lineTo(x + width * 0.92, y + height * 0.34);
  ctx.lineTo(x + width, baseline);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#30283b";
  ctx.beginPath();
  ctx.moveTo(x - width * 0.04, y + height * 0.3);
  ctx.lineTo(x + width * 0.12, y);
  ctx.lineTo(x + width * 0.9, y);
  ctx.lineTo(x + width * 1.04, y + height * 0.3);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(253, 184, 11, 0.72)";
  for (let i = 0; i < 11; i += 1) {
    const lightX = x + width * (0.12 + i * 0.075);
    ctx.fillRect(lightX, y + height * (0.47 + (i % 2) * 0.11), 2, 2);
  }
}

function drawFloodlight(ctx, x, baseline, height) {
  const poleTop = baseline - height;
  ctx.strokeStyle = "#454055";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, baseline);
  ctx.lineTo(x, poleTop);
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 220, 150, 0.22)";
  ctx.beginPath();
  ctx.ellipse(x, poleTop + 2, height * 0.12, height * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffe4a8";
  ctx.fillRect(x - 5, poleTop - 2, 10, 4);
}

function drawBarrier(ctx, innerEdgeX, side, y, rowHeight, perspective, sliceZ, trackWidth) {
  const barrierWidth = BARRIER_WIDTH * perspective;
  const gravelWidth = GRAVEL_WIDTH * perspective;
  const shadowWidth = Math.max(1, trackWidth * 0.07);
  const barrierX = side < 0 ? innerEdgeX - barrierWidth : innerEdgeX;
  const gravelX = side < 0 ? innerEdgeX - barrierWidth - gravelWidth : innerEdgeX + barrierWidth;
  const shadowX = side < 0 ? barrierX - shadowWidth : barrierX + barrierWidth;

  ctx.fillStyle = "#806b89";
  ctx.fillRect(gravelX, y, gravelWidth, rowHeight);
  ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
  ctx.fillRect(shadowX, y, shadowWidth, rowHeight);
  ctx.fillStyle = Math.floor(sliceZ / 6) % 2 === 0 ? "#6a6a6a" : "#626262";
  ctx.fillRect(barrierX, y, barrierWidth, rowHeight);
  if (Math.floor(sliceZ / 180) % 3 === 0) {
    ctx.fillStyle = "#d6a52d";
    ctx.fillRect(barrierX, y, barrierWidth, Math.max(1, rowHeight * 0.16));
  }
}

function drawCurb(ctx, x, y, width, rowHeight, sliceZ, perspective) {
  const stripe = Math.floor(sliceZ / CURB_STRIPE_LENGTH) % 2 === 0;
  ctx.fillStyle = stripe ? RENDER_COLORS.red : RENDER_COLORS.white;
  ctx.fillRect(x, y, width, rowHeight);
  ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
  ctx.fillRect(x, y, Math.max(1, perspective), rowHeight);
}

function drawTrack(ctx, gameState, track, metrics, cameraXOpt) {
  const { width, height, carY } = metrics;
  const carTrackPoint = gameState.currentTrackPoint || track.getTrackPoint(gameState.currentZ);
  const cameraX = typeof cameraXOpt === "number" ? cameraXOpt : carTrackPoint.x;
  const horizonY = height * HORIZON_RATIO;
  const scanInfo = {};
  const farthestDistance = Math.min(track.lapLength * 0.42, MAX_PROJECTION_DISTANCE);

  for (let y = Math.ceil(horizonY); y < height; y += 1) {
    const isForeground = y > carY;
    const dZ = Math.min(farthestDistance, getDistanceAtScreenY(y, height, carY));
    // Rows below the car show the track that has just passed underneath it.
    const sliceZ = gameState.currentZ + dZ;
    const info = track.getTrackPoint(sliceZ, scanInfo);
    const perspective = getRoadPerspective(y, height, carY);
    const localX = getCameraSpaceX(info.x, cameraX, dZ, carTrackPoint.yaw ?? 0);
    const centerX = width * HALF_RATIO + localX * perspective;
    const roadWidth = metrics.trackWidth * perspective;
    const halfRoad = roadWidth * HALF_RATIO;
    const curbWidth = CURB_WIDTH * perspective;
    const shoulderWidth = Math.max(1, metrics.borderWidth * 0.8 * perspective);
    const left = centerX - halfRoad;
    const right = centerX + halfRoad;
    const rowHeight = 1;

    drawBarrier(
      ctx,
      left - curbWidth - shoulderWidth,
      -1,
      y,
      rowHeight,
      perspective,
      sliceZ,
      roadWidth,
    );
    drawBarrier(
      ctx,
      right + curbWidth + shoulderWidth,
      1,
      y,
      rowHeight,
      perspective,
      sliceZ,
      roadWidth,
    );

    ctx.fillStyle = RENDER_COLORS.runoff;
    ctx.fillRect(left - curbWidth - shoulderWidth, y, shoulderWidth, rowHeight);
    ctx.fillRect(right + curbWidth, y, shoulderWidth, rowHeight);

    ctx.fillStyle = Math.floor(sliceZ / 180) % 2 === 0 ? RENDER_COLORS.asphaltStraight : "#21232d";
    ctx.fillRect(left, y, roadWidth, rowHeight);

    const curve = info.rawCurve;
    const line = track.getRacingLineTarget(sliceZ) / PHYSICS_TRACK_HALF;
    const rubberX = centerX + line * halfRoad;
    ctx.fillStyle = "rgba(5, 8, 17, 0.24)";
    for (const side of [-1, 1]) {
      ctx.fillRect(rubberX + (side * 0.095 - 0.04) * halfRoad, y, halfRoad * 0.08, 1);
    }
    ctx.fillStyle = "#dcd9ce";
    const edge = 3 * perspective;
    ctx.fillRect(left, y, edge, 1);
    ctx.fillRect(right - edge, y, edge, 1);
    if (Math.abs(curve) > 0.001) {
      const inside = curve > 0 ? right : left - curbWidth;
      drawCurb(ctx, inside, y, curbWidth, rowHeight, sliceZ, perspective);
      if (Math.abs(line) > 0.48) {
        ctx.fillStyle = "#ffba10";
        ctx.fillRect(curve > 0 ? right + curbWidth : left - curbWidth - edge * 3, y, edge * 3, 1);
      }
    }

    if (!isForeground && info.marker === "start-finish") {
      const cellWidth = roadWidth / 8;
      for (let col = 0; col < 8; col++) {
        ctx.fillStyle =
          (Math.floor(info.z / 10) + col) % 2 === 0
            ? RENDER_COLORS.finishWhite
            : RENDER_COLORS.finishBlack;
        ctx.fillRect(left + col * cellWidth, y, cellWidth, rowHeight);
      }
    }
  }
  drawSectorPosts(ctx, gameState, track, metrics, cameraX);
}

// Paired lights mark each timing line. Their spacing tightens on approach.
function drawSectorPosts(ctx, state, track, metrics, cameraX) {
  const colors = ["#ffb910", "#85dedb", "#ff644a"];
  for (let sector = 0; sector < 3; sector++) {
    const line = (sector * track.lapLength) / 3;
    for (const distance of [0, 140, 360, 660]) {
      const z = (line - distance + track.lapLength) % track.lapLength;
      const { x, y, dZ, perspective } = projectTrackPosition(state, track, metrics, cameraX, z);
      if (dZ < -100 || dZ > 3000) continue;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(x + side * (metrics.trackWidth / 2 + 99) * perspective, y);
        ctx.scale(side * perspective, perspective);
        const height = distance ? 68 : 155;
        ctx.fillStyle = "#171723";
        ctx.fillRect(-6, -height, 14, height);
        ctx.fillStyle = colors[sector];
        ctx.fillRect(-5, -height, 4, height * 0.8);
        if (!distance) {
          ctx.fillRect(0, -height, 72, 38);
          ctx.scale(side, 1);
          ctx.fillStyle = "#191624";
          ctx.font = "italic 900 26px monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(sector ? "S" + (sector + 1) : "LAP", side * 36, -135);
        }
        ctx.restore();
      }
    }
  }
}

export { drawTrack, drawDuskBackdrop };
