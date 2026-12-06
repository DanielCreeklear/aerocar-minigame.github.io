import {
  HALF_RATIO,
  RENDER_COLORS,
} from "../constants/index.js";
import { HORIZON_RATIO, getRoadPerspective } from "./project-track-position.js";

const BARRIER_WIDTH = 14;
const GRAVEL_WIDTH = 22;
const CURB_WIDTH = 18;
const CURB_STRIPE_LENGTH = 72;

function drawNightBackdrop(ctx, width, height) {
  const horizonY = Math.round(height * HORIZON_RATIO);
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, "#080d20");
  sky.addColorStop(1, "#3a2450");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, horizonY);
  ctx.fillStyle = "#31213f";
  ctx.fillRect(0, horizonY, width, height - horizonY);

  ctx.fillStyle = "#211833";
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.quadraticCurveTo(width * 0.2, horizonY - height * 0.06, width * 0.38, horizonY - height * 0.015);
  ctx.quadraticCurveTo(width * 0.56, horizonY - height * 0.08, width * 0.72, horizonY - height * 0.025);
  ctx.quadraticCurveTo(width * 0.88, horizonY - height * 0.07, width, horizonY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(253, 184, 11, 0.4)";
  for (const position of [0.12, 0.27, 0.79, 0.91]) {
    ctx.fillRect(Math.round(width * position), horizonY - 3, 2, 2);
  }
  ctx.fillStyle = "rgba(253, 184, 11, 0.65)";
  ctx.fillRect(0, horizonY - 1, width, 1);
}

function drawBarrier(ctx, innerEdgeX, side, y, rowHeight, perspective, sliceZ, trackWidth) {
  const barrierWidth = BARRIER_WIDTH * perspective;
  const gravelWidth = GRAVEL_WIDTH * perspective;
  const shadowWidth = Math.max(1, trackWidth * 0.07);
  const barrierX = side < 0 ? innerEdgeX - barrierWidth : innerEdgeX;
  const gravelX = side < 0
    ? innerEdgeX - barrierWidth - gravelWidth
    : innerEdgeX + barrierWidth;
  const shadowX = side < 0 ? barrierX - shadowWidth : barrierX + barrierWidth;

  ctx.fillStyle = "#806b89";
  ctx.fillRect(gravelX, y, gravelWidth, rowHeight);
  ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
  ctx.fillRect(shadowX, y, shadowWidth, rowHeight);
  ctx.fillStyle = Math.floor(sliceZ / 6) % 2 === 0 ? "#6a6a6a" : "#626262";
  ctx.fillRect(barrierX, y, barrierWidth, rowHeight);
  if (Math.floor(sliceZ / 24) % 2 === 0) {
    ctx.fillStyle = "#fdb80b";
    ctx.fillRect(barrierX, y, barrierWidth, Math.max(1, rowHeight * 0.3));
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

  drawNightBackdrop(ctx, width, height);

  for (let y = Math.ceil(horizonY / metrics.roadSampleStep) * metrics.roadSampleStep;
    y < height;
    y += metrics.roadSampleStep) {
    const isForeground = y > carY;
    // Rows below the car show the track that has just passed underneath it.
    const sliceZ = gameState.currentZ + carY - y;
    const info = track.getTrackPoint(sliceZ, scanInfo);
    const perspective = getRoadPerspective(y, height, carY);
    const centerX = width * HALF_RATIO + (info.x - cameraX) * perspective;
    const roadWidth = metrics.trackWidth * perspective;
    const halfRoad = roadWidth * HALF_RATIO;
    const curbWidth = CURB_WIDTH * perspective;
    const shoulderWidth = Math.max(1, metrics.borderWidth * 0.8 * perspective);
    const left = centerX - halfRoad;
    const right = centerX + halfRoad;
    const rowHeight = metrics.roadSampleStep;

    drawBarrier(ctx, left - curbWidth - shoulderWidth, -1, y, rowHeight, perspective, sliceZ, roadWidth);
    drawBarrier(ctx, right + curbWidth + shoulderWidth, 1, y, rowHeight, perspective, sliceZ, roadWidth);

    ctx.fillStyle = RENDER_COLORS.runoff;
    ctx.fillRect(left - curbWidth - shoulderWidth, y, shoulderWidth, rowHeight);
    ctx.fillRect(right + curbWidth, y, shoulderWidth, rowHeight);

    ctx.fillStyle = RENDER_COLORS.asphaltStraight;
    ctx.fillRect(left, y, roadWidth, rowHeight);

    drawCurb(ctx, left, y, curbWidth, rowHeight, sliceZ, perspective);
    drawCurb(ctx, right - curbWidth, y, curbWidth, rowHeight, sliceZ, perspective);

    if (!isForeground && info.marker === "start-finish") {
      const cellWidth = roadWidth / 8;
      for (let col = 0; col < 8; col++) {
        ctx.fillStyle = (Math.floor(info.z / 10) + col) % 2 === 0
          ? RENDER_COLORS.finishWhite
          : RENDER_COLORS.finishBlack;
        ctx.fillRect(left + col * cellWidth, y, cellWidth, rowHeight);
      }
    }
  }
}

export { drawTrack };
