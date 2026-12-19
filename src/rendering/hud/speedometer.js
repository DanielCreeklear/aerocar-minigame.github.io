import { HUD_FONTS } from "../../constants/index.js";

export function drawSpeedometer(ctx, speed, width, height) {
  const isCompact = height > width || width < 540 || height < 500;
  const radius = isCompact
    ? Math.max(38, Math.min(54, width * 0.125, height * 0.135))
    : Math.min(78, width * 0.105, height * 0.15);
  const margin = isCompact ? 10 : 16;
  const start = Math.PI * 0.79;
  const sweep = Math.PI * 1.42;
  ctx.save();
  ctx.translate(width - radius - margin, height - radius - (isCompact ? 10 : 18));
  ctx.fillStyle = "rgba(14,15,19,0.72)";
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(243,238,220,0.22)";
  ctx.lineWidth = 1;
  ctx.stroke();
  for (let i = 0; i <= 20; i++) {
    ctx.save();
    ctx.rotate(start + (sweep * i) / 20);
    ctx.fillStyle = i >= 17 ? "#E52222" : "rgba(243,238,220,0.9)";
    ctx.fillRect(radius * (i % 5 ? 0.85 : 0.74), -1, radius * (i % 5 ? 0.12 : 0.23), 2);
    ctx.restore();
  }
  ctx.save();
  ctx.rotate(start + (sweep * speed) / 400);
  ctx.fillStyle = "#E52222";
  ctx.fillRect(-4, -1.5, radius * 0.9, 3);
  ctx.restore();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `italic ${HUD_FONTS.bold} ${Math.round(radius * 0.62)}px ${HUD_FONTS.family}`;
  ctx.fillStyle = "rgba(0,0,0,0.75)";
  ctx.fillText(Math.round(speed), 1.5, radius * 0.36 + 1.5);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(Math.round(speed), 0, radius * 0.36);
  ctx.font = `${HUD_FONTS.bold} ${Math.max(10, Math.round(radius * 0.2))}px ${HUD_FONTS.family}`;
  ctx.fillStyle = "rgba(243,238,220,0.75)";
  ctx.fillText("KM/H", 0, radius * 0.78);
  ctx.restore();
}
