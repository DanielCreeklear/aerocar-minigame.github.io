import { createTrack } from "../tracks/index.js";
import { sampleTrackAtS } from "../tracks/geometry.js";
import { TRACK_ID } from "./event.js";

export function createEventMap(canvas) {
  const track = createTrack(TRACK_ID);
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  const points = track.samples.map(({ position }) => position);
  const xs = points.map(({ x }) => x);
  const zs = points.map(({ z }) => z);
  const midX = (Math.max(...xs) + Math.min(...xs)) / 2;
  const midZ = (Math.max(...zs) + Math.min(...zs)) / 2;
  const scale = Math.min(
    (width - 104) / (Math.max(...xs) - Math.min(...xs)),
    (height - 62) / (Math.max(...zs) - Math.min(...zs)),
  );
  const project = ({ x, z }) => [width / 2 + (x - midX) * scale, height / 2 - (z - midZ) * scale];
  const path = new Path2D();
  points.forEach((point, index) => {
    const [x, y] = project(point);
    if (index === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  path.closePath();
  const boundaries = [0, 0.33, 0.58, 1];

  return function draw(entries, paint) {
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = "round";
    ctx.lineWidth = 14;
    ctx.strokeStyle = "#4a4e4d";
    ctx.stroke(path);
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#303432";
    ctx.stroke(path);

    const [startX, startY] = project(points[0]);
    ctx.fillStyle = "#f4edda";
    ctx.fillRect(startX - 5, startY - 5, 10, 10);

    for (const { entrant, progress } of entries) {
      const sector = Math.floor(progress) % 3;
      const fraction =
        boundaries[sector] + (boundaries[sector + 1] - boundaries[sector]) * (progress % 1);
      const sample = sampleTrackAtS(
        track,
        fraction * track.length + (progress === 0 ? -entrant.grid * 9 : 0),
      );
      const [x, y] = project(sample.position);
      ctx.beginPath();
      ctx.arc(x, y, entrant.own ? 10 : 5, 0, Math.PI * 2);
      ctx.fillStyle =
        entrant.own && paint ? paint : `#${entrant.team.primary.toString(16).padStart(6, "0")}`;
      ctx.fill();
      ctx.lineWidth = entrant.own ? 3 : 1;
      ctx.strokeStyle = entrant.own ? "#fff5df" : "#111613";
      ctx.stroke();
      if (entrant.own) {
        ctx.font = "bold 14px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.strokeStyle = "#171819";
        ctx.lineWidth = 3;
        ctx.strokeText(String(entrant.grid), x, y);
        ctx.fillStyle = "#fff5df";
        ctx.fillText(String(entrant.grid), x, y);
      }
    }
  };
}
