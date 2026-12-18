import { hexToCss } from "../../utils/math.js";
import { TEAMS } from "../config/palette.js";

export function createTrackMinimap(canvas, track) {
  if (!canvas || !track?.samples?.length) {
    return { draw: () => {} };
  }

  const ctx = canvas.getContext("2d");
  const size = canvas.width;
  const pad = 10;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of track.samples) {
    minX = Math.min(minX, s.position.x);
    maxX = Math.max(maxX, s.position.x);
    minZ = Math.min(minZ, s.position.z);
    maxZ = Math.max(maxZ, s.position.z);
  }

  const span = Math.max(1, maxX - minX, maxZ - minZ);
  const scale = (size - pad * 2) / span;
  const offsetX = (size - (maxX - minX) * scale) * 0.5;
  const offsetY = (size - (maxZ - minZ) * scale) * 0.5;

  const toCanvas = (x, z) => ({
    x: offsetX + (x - minX) * scale,
    y: offsetY + (z - minZ) * scale,
  });

  const pathPoints = [];
  for (let i = 0; i < track.samples.length; i += 4) {
    const p = track.samples[i].position;
    pathPoints.push(toCanvas(p.x, p.z));
  }
  const startPt = toCanvas(track.samples[0].position.x, track.samples[0].position.z);

  function draw(cars) {
    ctx.clearRect(0, 0, size, size);

    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i < pathPoints.length; i++) {
      const pt = pathPoints[i];
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();

    ctx.strokeStyle = "rgba(12, 14, 20, 0.52)";
    ctx.lineWidth = 7;
    ctx.stroke();

    ctx.strokeStyle = "rgba(243, 238, 220, 0.42)";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = "#ffb900";
    ctx.fillRect(startPt.x - 2, startPt.y - 2, 4, 4);

    for (const car of cars) {
      if (car.isPlayer) continue;
      const pt = toCanvas(car.x, car.z);
      const team = TEAMS.find((t) => t.id === car.teamId);
      ctx.fillStyle = team ? hexToCss(team.primary) : "#f3eedc";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const player = cars.find((c) => c.isPlayer);
    if (player) {
      const pt = toCanvas(player.x, player.z);
      ctx.fillStyle = "#ffb900";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#18181d";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  return { draw };
}
