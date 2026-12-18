export function drawSpeedometer(ctx, speed, width, height) {
  const radius = Math.min(78, width * 0.105, height * 0.15);
  const start = Math.PI * 0.79;
  const sweep = Math.PI * 1.42;
  ctx.save();
  ctx.translate(width - radius - 16, height - radius - 18);
  ctx.fillStyle = "rgba(14,15,21,0.65)";
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i <= 40; i++) {
    ctx.save();
    ctx.rotate(start + (sweep * i) / 40);
    ctx.fillStyle = i >= 34 ? "#fa5030" : "#fff7ed";
    ctx.fillRect(radius * (i % 5 ? 0.88 : 0.76), -1, radius * (i % 5 ? 0.1 : 0.22), 2);
    ctx.restore();
  }
  ctx.save();
  ctx.rotate(start + (sweep * speed) / 400);
  ctx.fillStyle = "#ff3929";
  ctx.fillRect(-4, -1.5, radius * 0.91, 3);
  ctx.restore();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  ctx.shadowColor = "#000";
  ctx.shadowBlur = 4;
  ctx.font = `italic 900 ${radius * 0.53}px Arial`;
  ctx.fillText(Math.round(speed), 0, radius * 0.36);
  ctx.font = `bold ${Math.max(10, radius * 0.2)}px Arial`;
  ctx.fillText("km/h", 0, radius * 0.8);
  ctx.restore();
}
