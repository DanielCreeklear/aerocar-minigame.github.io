import { R } from "./theme.js";

function calculateTrackBounds(points) {
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < points.length; i++) {
    if (points[i].x < minX) minX = points[i].x;
    if (points[i].x > maxX) maxX = points[i].x;
  }
  return { minX, xRange: Math.max(1, maxX - minX) };
}

function projectTrackPoint(points, index, bounds, map) {
  const t = points.length > 1 ? index / (points.length - 1) : 0;
  const nx = (points[index].x - bounds.minX) / bounds.xRange;
  return {
    x: map.mapX + map.drawPad + nx * map.usableW,
    y: map.mapY + map.drawPad + t * map.usableH,
  };
}

function sampleTrackPointIndexes(pointsLength) {
  const step = Math.max(1, Math.floor(pointsLength / 800));
  const out = [];
  for (let i = 0; i < pointsLength; i += step) out.push(i);
  if (out[out.length - 1] !== pointsLength - 1) out.push(pointsLength - 1);
  return out;
}

function drawMinimap(ctx, mapX, mapY, mapW, mapH, track) {
  ctx.fillStyle = R.buttonBody;
  ctx.fillRect(mapX, mapY, mapW, mapH);
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 1;
  ctx.strokeRect(mapX, mapY, mapW, mapH);
  const points = track.trackData;
  if (!points || points.length < 2) return;
  const pad = 16;
  const map = {
    mapX,
    mapY,
    drawPad: pad,
    usableW: mapW - pad * 2,
    usableH: mapH - pad * 2,
  };
  const bnd = calculateTrackBounds(points);
  const idx = sampleTrackPointIndexes(points.length);
  const path = idx.map((i) => projectTrackPoint(points, i, bnd, map));
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(path[0].x, path[0].y);
  for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
  ctx.strokeStyle = R.gold;
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.fillStyle = R.gold;
  ctx.beginPath();
  ctx.arc(path[0].x, path[0].y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = R.gold;
  ctx.beginPath();
  ctx.arc(path[path.length - 1].x, path[path.length - 1].y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = R.steel;
  ctx.font = `700 10px ${R.font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("START", path[0].x + 8, path[0].y);
  ctx.restore();
}

export { drawMinimap };
