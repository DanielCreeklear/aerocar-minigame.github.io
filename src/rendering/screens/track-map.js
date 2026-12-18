import { R } from "./theme.js";

// Distance runs left to right. Lateral displacement is exaggerated for readability.
export function drawMinimap(ctx, x, y, w, h, track) {
  const points = track.trackData;
  if (!points?.length || w < 60 || h < 28) return;
  let min = Infinity;
  let max = -Infinity;
  for (const point of points) {
    min = Math.min(min, point.x);
    max = Math.max(max, point.x);
  }
  const px = (i) => x + 18 + ((w - 36) * i) / (points.length - 1);
  const py = (i) => y + 10 + ((h - 20) * (points[i].x - min)) / Math.max(1, max - min);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < points.length; i++) ctx.lineTo(px(i), py(i));
  ctx.lineWidth = 12;
  ctx.strokeStyle = "#302f38";
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = R.gold;
  ctx.stroke();
  for (const segment of track.segments) {
    if (!segment.curveStrength) continue;
    const i = Math.round((segment.apexZ / track.lapLength) * (points.length - 1));
    ctx.beginPath();
    ctx.arc(px(i), py(i), 4, 0, Math.PI * 2);
    ctx.fillStyle = "#fff7df";
    ctx.fill();
  }
  ctx.fillStyle = R.gold;
  ctx.fillRect(px(0) - 5, py(0) - 5, 10, 10);
  const end = points.length - 1;
  for (let i = 0; i < 16; i++) {
    const row = Math.floor(i / 4);
    ctx.fillStyle = (row + i) % 2 ? "#fff" : "#111";
    ctx.fillRect(px(end) - 8 + (i % 4) * 4, py(end) - 8 + row * 4, 4, 4);
  }
  ctx.restore();
}
