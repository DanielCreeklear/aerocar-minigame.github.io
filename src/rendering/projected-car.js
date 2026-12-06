import { HALF_RATIO, LATERAL_RENDER_SCALE, Z_RESOLUTION } from "../constants/index.js";
import { CAMERA_DISTANCE, HORIZON_RATIO } from "./project-track-position.js";
import { drawFormulaCar } from "./formula-car.js";

const SPRITE_SLICES = 32;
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
  const carScreenHeight = metrics.carHeight * 0.88;
  const worldLength =
    (carScreenHeight * CAMERA_DISTANCE) /
    (metrics.carY - metrics.height * HORIZON_RATIO);
  const cameraDistanceToCar = carZ - gameState.currentZ;

  ctx.save();
  ctx.globalAlpha *= alpha;
  for (let i = 0; i < SPRITE_SLICES; i += 1) {
    const sourceY = (i / SPRITE_SLICES) * sprite.height;
    const sourceHeight = sprite.height / SPRITE_SLICES + 1;
    const localZ = worldLength * (0.5 - (i + 0.5) / SPRITE_SLICES);
    const cameraZ = cameraDistanceToCar + localZ;
    const trackZ = carZ + localZ;
    const roadPoint = track.getTrackPoint(trackZ);
    const perspective = CAMERA_DISTANCE / (CAMERA_DISTANCE + cameraZ);
    const steerOffset = Math.tan(heading) * localZ;
    const localX =
      roadPoint.x -
      cameraX -
      cameraZ * (cameraYaw / Z_RESOLUTION) +
      (lateralOffset + steerOffset) * LATERAL_RENDER_SCALE;
    const centerX = metrics.width * HALF_RATIO + localX * perspective;
    const screenY =
      metrics.height * HORIZON_RATIO +
      (metrics.carY - metrics.height * HORIZON_RATIO) * perspective;
    const sliceDepth = worldLength / SPRITE_SLICES;
    const yAhead = CAMERA_DISTANCE / (CAMERA_DISTANCE + cameraZ + sliceDepth / 2);
    const yBehind = CAMERA_DISTANCE / (CAMERA_DISTANCE + cameraZ - sliceDepth / 2);
    const sliceHeight =
      (metrics.carY - metrics.height * HORIZON_RATIO) * (yBehind - yAhead);
    const width = sprite.width * perspective;

    if (!Number.isFinite(centerX + screenY + sliceHeight) || sliceHeight <= 0) continue;
    ctx.drawImage(
      sprite,
      0,
      sourceY,
      sprite.width,
      sourceHeight,
      centerX - width * HALF_RATIO + screenOffsetX,
      screenY - sliceHeight * HALF_RATIO + screenOffsetY,
      width,
      sliceHeight + 1,
    );
  }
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
