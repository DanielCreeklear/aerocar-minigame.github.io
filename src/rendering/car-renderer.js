import {
  AERO_MODES,
  BOOST_FLAME_HEIGHT_MIN,
  BOOST_FLAME_HEIGHT_RANDOM,
  BOOST_FLAME_WIDTH,
  BOOST_FLAME_X_OFFSET,
  CAR_SLIP_ALPHA_FACTOR,
  CAR_Y_RATIO,
  HALF_RATIO,
  LATERAL_RENDER_SCALE,
  MIN_CAR_ALPHA,
  RENDER_COLORS,
  CAR_HEADING_VISUAL_SCALE,
} from "../constants/index.js";
import { drawProjectedCar } from "./projected-car.js";

const TRAIL_MAX = 10;
const TRAIL_SPEED_THRESHOLD = 250 / 17;
const SPRAY_SPEED_THRESHOLD = 100 / 17;

function createTrailState() {
  return { buf: new Array(TRAIL_MAX), head: 0, len: 0 };
}

function _pushTrail(trailState, x, y, angle) {
  const buf = trailState.buf;
  let head = trailState.head;
  let len = trailState.len;
  let slot = buf[head];
  if (!slot) {
    slot = { x: 0, y: 0, angle: 0 };
    buf[head] = slot;
  }
  slot.x = x;
  slot.y = y;
  slot.angle = angle;
  head = (head + 1) % TRAIL_MAX;
  if (len < TRAIL_MAX) len++;
  trailState.head = head;
  trailState.len = len;
}

function _drawMotionTrail(ctx, trailState, carWidth, carHeight) {
  const bw = carWidth * 0.72;
  const bh = carHeight * 0.88;
  const len = trailState.len;
  if (len <= 0) return;
  const head = trailState.head;
  const buf = trailState.buf;
  for (let idx = 0; idx < len - 1; idx++) {
    const i = (head + TRAIL_MAX - len + idx) % TRAIL_MAX;
    const t = buf[i];
    if (!t) continue;
    const alpha = ((idx + 1) / len) * 0.055;
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate(t.angle);
    ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
    ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
    ctx.restore();
  }
}

function _drawSpray(ctx, drawX, drawY, carWidth, carHeight) {
  const dropletOffsets = [-0.29, -0.18, -0.06, 0.08, 0.21, 0.3];
  for (let i = 0; i < 6; i++) {
    const px = drawX + dropletOffsets[i] * carWidth;
    const py = drawY + carHeight * (0.4 + i * 0.012);
    const w = 2 + (i % 3);
    const h = 1 + (i % 2);
    ctx.fillStyle = `rgba(160,190,220,${0.2 + (i % 3) * 0.04})`;
    ctx.fillRect(Math.round(px), Math.round(py), Math.ceil(w), Math.ceil(h));
  }
}
function computeCarDrawPosition(gameState, width, height) {
  const carY = height * CAR_Y_RATIO;
  let drawX =
    width * HALF_RATIO + (gameState.lateralOffset || 0) * LATERAL_RENDER_SCALE;
  let drawY = carY;
  if (!gameState.isGameOver && gameState.isOffTrack) {
    const slip = gameState.currentSlip || 0;
    const slipShake = Math.min(1.5, slip * 0.3);
    const inertiaShake = Math.min(
      1.8,
      Math.abs(gameState.lateralVelocity || 0) * 0.04,
    );
    const speedShake = Math.min(1.3, (gameState.speed || 0) / 35);
    const shakeScale = 1 + slipShake + inertiaShake + speedShake;
    const time = (gameState.currentTime || 0) * 0.012;
    drawX += (Math.sin(time * 1.7) * 0.72 + Math.sin(time * 3.1) * 0.28) * 6 * shakeScale;
    drawY += (Math.sin(time * 2.3 + 0.9) * 0.7 + Math.sin(time * 4.2) * 0.3) * 2.5 * shakeScale;
  }
  return { drawX: Math.round(drawX), drawY: Math.round(drawY) };
}
function drawDustCloud(ctx, gameState, drawX, drawY, carWidth, carHeight) {
  if (
    gameState.isGameOver ||
    !gameState.isOffTrack ||
    gameState.offTrackDustTimer <= 0
  )
    return;
  const dustAlpha = Math.min(0.72, gameState.offTrackDustTimer / 24);
  const sprayWidth = carWidth + 110;
  const dustColors = ["255,215,0", "245,232,190", "255,215,0", "214,205,184"];
  for (let i = 0; i < 16; i += 1) {
    const spread = ((i * 37) % 17) / 16 - 0.5;
    const phase = (gameState.currentTime || 0) * 0.0015 + i * 1.7;
    const px = drawX + spread * sprayWidth + Math.sin(phase) * 5;
    const py = drawY + carHeight * 0.38 + ((i * 23) % 43) + Math.cos(phase) * 3;
    const size = 8 + ((i * 13) % 24);
    ctx.fillStyle = `rgba(${dustColors[i % dustColors.length]}, ${dustAlpha * (0.58 + (i % 3) * 0.1)})`;
    ctx.globalAlpha = 0.76;
    ctx.beginPath();
    ctx.ellipse(px, py, size, size * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    if (i % 3 === 0) {
      const shard = 4 + (i % 4) * 1.7;
      const angle = (i * Math.PI * 2) / 7;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(angle) * shard, py + Math.sin(angle) * shard);
      ctx.lineTo(
        px + Math.cos(angle + 1.8) * shard * 0.8,
        py + Math.sin(angle + 1.8) * shard * 0.8,
      );
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1.0;
  }
}
function drawBoostFlame(ctx, gameState, metrics, caches = null) {
  if (!gameState.isBoosting || gameState.battery <= 0) return;
  const { carWidth, carHeight } = metrics;
  const bodyW = carWidth * 0.72;
  const bodyH = carHeight * 0.88;
  const pulse = 0.94 + 0.06 * Math.sin((gameState.currentTime || 0) * 0.018);
  const glowRadius = Math.round(bodyW * 0.67 * pulse);
  
  let gcache = null;
  if (caches && caches.boostGradCache) gcache = caches.boostGradCache;
  else {
    if (!drawBoostFlame._gradCache) drawBoostFlame._gradCache = {};
    gcache = drawBoostFlame._gradCache;
  }
  const cacheKey = `${glowRadius}@${ctx.canvas.width}x${ctx.canvas.height}`;
  let grad = gcache[cacheKey];
  if (!grad) {
    grad = ctx.createRadialGradient(0, 0, bodyW * 0.1, 0, 0, glowRadius);
    grad.addColorStop(0, `rgba(0,220,255,0.22)`);
    grad.addColorStop(0.5, `rgba(0,140,255,0.14)`);
    grad.addColorStop(1, `rgba(0,80,200,0)`);
    gcache[cacheKey] = grad;
  }
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, glowRadius, bodyH * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();

  const arcCount = 4;
  const rearY = bodyH / 2;
  const time = (gameState.currentTime || 0) * 0.025;
  for (let i = 0; i < arcCount; i++) {
    const wave = Math.sin(time + i * 1.8);
    const sx = (i / (arcCount - 1) - 0.5) * bodyW * 0.58;
    const len = 9 + (wave + 1) * 3;
    ctx.strokeStyle = `rgba(${155 + i * 24},230,255,${0.58 + (wave + 1) * 0.12})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx, rearY);
    ctx.lineTo(sx + Math.sin(time + i) * 2, rearY + len * 0.5);
    ctx.lineTo(sx + Math.cos(time * 0.7 + i) * 1.5, rearY + len);
    ctx.stroke();
  }
  ctx.restore();
}
function drawCar(ctx, gameState, track, metrics, trailState, caches = null) {
  const { width, height, carWidth, carHeight } = metrics;
  const carTrackInfo =
    gameState.currentTrackPoint || track.getTrackPoint(gameState.currentZ);
  const { drawX, drawY } = computeCarDrawPosition(gameState, width, height);

  const speed = gameState.speed || 0;
  
  
  
  // The view follows the road tangent, so the player car is already aligned
  // with the camera's forward axis. Only steering and slip rotate the body.
  const roadAngle = 0;
  const visualHeading = (gameState.carVisualHeading || 0) * CAR_HEADING_VISUAL_SCALE;
  const steerFactor = Math.min(1, Math.abs(gameState.steerInput || 0) * 1.8);
  const playerInfluence = 0.25 + 0.75 * steerFactor; 
  const totalAngle = roadAngle + visualHeading * playerInfluence + (gameState.spinRotation || 0);

  
  
  
  if (!trailState) {
    if (!drawCar._defaultTrail) drawCar._defaultTrail = createTrailState();
    trailState = drawCar._defaultTrail;
  }
  if (speed >= TRAIL_SPEED_THRESHOLD) {
    _pushTrail(trailState, drawX, drawY, totalAngle);
    _drawMotionTrail(ctx, trailState, carWidth, carHeight);
  } else if ((trailState.buf && trailState.buf.length > 0) || trailState.len > 0) {
    trailState.buf.length = 0;
    trailState.head = 0;
    trailState.len = 0;
  }

  drawDustCloud(ctx, gameState, drawX, drawY, carWidth, carHeight);

  if (speed >= SPRAY_SPEED_THRESHOLD) {
    _drawSpray(ctx, drawX, drawY, carWidth, carHeight);
  }

  const isModeZ = gameState.aeroMode === AERO_MODES.Z;
  const lateralOffset = gameState.lateralOffset || 0;
  const bodyAlpha = gameState.isGameOver
    ? 1
    : Math.max(MIN_CAR_ALPHA, 1 - (gameState.currentSlip || 0) * CAR_SLIP_ALPHA_FACTOR);
  drawProjectedCar(ctx, {
    gameState,
    track,
    metrics,
    cameraX: carTrackInfo.x,
    cameraYaw: carTrackInfo.yaw ?? 0,
    carZ: gameState.currentZ,
    lateralOffset,
    heading: totalAngle,
    bodyColor: isModeZ ? RENDER_COLORS.modeZ : RENDER_COLORS.red,
    accentColor: isModeZ ? RENDER_COLORS.modeZLight : RENDER_COLORS.white,
    alpha: bodyAlpha,
    screenOffsetX:
      drawX - (width * HALF_RATIO + lateralOffset * LATERAL_RENDER_SCALE),
    screenOffsetY: drawY - height * CAR_Y_RATIO,
  });

  ctx.save();
  ctx.translate(drawX, drawY);
  ctx.rotate(totalAngle);
  drawBoostFlame(ctx, gameState, { carWidth, carHeight }, caches);
  ctx.restore();
}
export { drawCar, computeCarDrawPosition, createTrailState };
