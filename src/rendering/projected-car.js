import { HALF_RATIO, LATERAL_RENDER_SCALE, Z_RESOLUTION } from "../constants/index.js";
import { CAMERA_DISTANCE, HORIZON_RATIO } from "./project-track-position.js";
import { drawFormulaCar } from "./formula-car.js";

const SPRITE_CACHE_LIMIT = 24;
const sprites = new Map();

function drawProjectedCar(ctx, options) {
  const {
    gameState,
    track,
    metrics,
    cameraX,
    cameraYaw,
    carZ,
    lateralOffset,
    heading = 0,
    bodyColor,
    accentColor,
    number = null,
    alpha = 1,
    screenOffsetX = 0,
    screenOffsetY = 0,
  } = options;
  const sprite = getCarSprite(
    metrics.carWidth,
    metrics.carHeight,
    bodyColor,
    accentColor,
    number,
  );
  const distance = carZ - gameState.currentZ;
  const scale = CAMERA_DISTANCE / (CAMERA_DISTANCE + distance);
  const point = track.getTrackPoint(carZ);
  const offset = point.x - cameraX - distance * cameraYaw / Z_RESOLUTION + lateralOffset * LATERAL_RENDER_SCALE;
  const x = metrics.width * HALF_RATIO + offset * scale;
  const horizon = metrics.height * HORIZON_RATIO;
  const y = horizon + (metrics.carY - horizon) * scale;
  // Keep the chassis rigid. Only the ground plane bends with the track.
  const slope = (point.yaw - cameraYaw) / Z_RESOLUTION;
  const angle = Math.atan2(CAMERA_DISTANCE * slope - offset * scale, metrics.carY - horizon);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x + screenOffsetX, y + screenOffsetY);
  ctx.rotate(heading + Math.max(-0.52, Math.min(0.52, angle)));
  ctx.scale(scale, scale * (0.76 + 0.24 * scale));
  ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
  ctx.restore();
}

function getCarSprite(width, height, bodyColor, accentColor, number) {
  const key = `${width}x${height}:${bodyColor}:${accentColor}:${number ?? ""}`;
  const cached = sprites.get(key);
  if (cached) return cached;

  const useOffscreenCanvas = typeof OffscreenCanvas === "function";
  const canvas = useOffscreenCanvas
    ? new OffscreenCanvas(Math.ceil(width), Math.ceil(height))
    : document.createElement("canvas");
  if (!useOffscreenCanvas) {
    canvas.width = Math.ceil(width);
    canvas.height = Math.ceil(height);
  }
  const spriteContext = canvas.getContext("2d");
  spriteContext.translate(canvas.width * HALF_RATIO, canvas.height * HALF_RATIO);
  drawFormulaCar(spriteContext, width, height, bodyColor, accentColor, number);
  sprites.set(key, canvas);
  if (sprites.size > SPRITE_CACHE_LIMIT) {
    sprites.delete(sprites.keys().next().value);
  }
  return canvas;
}

export { drawProjectedCar };
