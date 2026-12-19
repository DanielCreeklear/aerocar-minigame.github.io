import { hexToCss } from "../../utils/math.js";
import { TEAMS } from "../config/palette.js";

export function createTrackMinimap(canvas, initialTrack) {
  if (!canvas || !initialTrack?.samples?.length) {
    return { draw: () => {}, setTrack: () => {} };
  }

  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const pad = 8;

  let minX = 0;
  let maxX = 1;
  let minZ = 0;
  let maxZ = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let pathPoints = [];
  let startPt = { x: 0, y: 0 };

  function toCanvas(x, z) {
    return {
      x: offsetX + (x - minX) * scale,
      y: offsetY + (z - minZ) * scale,
    };
  }

  function setTrack(nextTrack) {
    if (!nextTrack?.samples?.length) return;
    minX = Infinity;
    maxX = -Infinity;
    minZ = Infinity;
    maxZ = -Infinity;
    for (const s of nextTrack.samples) {
      minX = Math.min(minX, s.position.x);
      maxX = Math.max(maxX, s.position.x);
      minZ = Math.min(minZ, s.position.z);
      maxZ = Math.max(maxZ, s.position.z);
    }

    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    offsetX = (w - spanX * scale) * 0.5;
    offsetY = (h - spanZ * scale) * 0.5;

    pathPoints = [];
    for (let i = 0; i < nextTrack.samples.length; i += 4) {
      const p = nextTrack.samples[i].position;
      pathPoints.push(toCanvas(p.x, p.z));
    }
    startPt = toCanvas(nextTrack.samples[0].position.x, nextTrack.samples[0].position.z);
  }

  setTrack(initialTrack);

  function draw(cars) {
    ctx.clearRect(0, 0, w, h);

    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i < pathPoints.length; i++) {
      const pt = pathPoints[i];
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();

    ctx.strokeStyle = "rgba(12, 14, 20, 0.86)";
    ctx.lineWidth = 8.2;
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 192, 24, 0.96)";
    ctx.lineWidth = 3.8;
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

  return { draw, setTrack };
}
