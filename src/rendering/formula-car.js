import { RENDER_COLORS } from "../constants/index.js";

function drawFormulaCar(ctx, width, height, bodyColor, accentColor, number = null) {
  const bodyH = height * 0.88;
  const noseY = -bodyH * 0.5;
  const rearY = bodyH * 0.42;
  const darkColor = bodyColor === RENDER_COLORS.modeZ
    ? RENDER_COLORS.modeZDark
    : RENDER_COLORS.redDark;
  const highlightColor = bodyColor === RENDER_COLORS.modeZ ? "#6588dc" : "#ff6262";

  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(0, height * 0.28, width * 0.46, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const wheelW = width * 0.2;
  const wheelH = height * 0.17;
  const wheelX = width * 0.34;
  for (const wheelY of [-bodyH * 0.13, bodyH * 0.24]) {
    for (const side of [-1, 1]) {
      const x = side * wheelX - wheelW / 2;
      ctx.fillStyle = RENDER_COLORS.wheel;
      ctx.fillRect(x, wheelY - wheelH / 2, wheelW, wheelH);
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fillRect(x + 2, wheelY - wheelH / 2, 1, wheelH);
    }
  }

  const frontWingY = noseY + height * 0.08;
  ctx.fillStyle = accentColor;
  ctx.fillRect(-width * 0.48, frontWingY, width * 0.96, height * 0.045);
  ctx.fillRect(-width * 0.48, frontWingY + height * 0.055, width * 0.18, height * 0.025);
  ctx.fillRect(width * 0.3, frontWingY + height * 0.055, width * 0.18, height * 0.025);

  const bodyGradient = ctx.createLinearGradient(-width * 0.35, 0, width * 0.35, 0);
  bodyGradient.addColorStop(0, darkColor);
  bodyGradient.addColorStop(0.28, bodyColor);
  bodyGradient.addColorStop(0.5, highlightColor);
  bodyGradient.addColorStop(0.72, bodyColor);
  bodyGradient.addColorStop(1, darkColor);
  ctx.fillStyle = bodyGradient;
  ctx.beginPath();
  ctx.moveTo(0, noseY);
  ctx.lineTo(width * 0.13, noseY + bodyH * 0.22);
  ctx.lineTo(width * 0.18, noseY + bodyH * 0.48);
  ctx.lineTo(width * 0.35, noseY + bodyH * 0.58);
  ctx.lineTo(width * 0.31, rearY - height * 0.02);
  ctx.lineTo(width * 0.24, rearY + height * 0.035);
  ctx.lineTo(-width * 0.24, rearY + height * 0.035);
  ctx.lineTo(-width * 0.31, rearY - height * 0.02);
  ctx.lineTo(-width * 0.35, noseY + bodyH * 0.58);
  ctx.lineTo(-width * 0.18, noseY + bodyH * 0.48);
  ctx.lineTo(-width * 0.13, noseY + bodyH * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = Math.max(1, width * 0.018);
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.moveTo(0, noseY + height * 0.04);
  ctx.lineTo(width * 0.075, noseY + bodyH * 0.43);
  ctx.lineTo(width * 0.045, rearY - height * 0.02);
  ctx.lineTo(-width * 0.045, rearY - height * 0.02);
  ctx.lineTo(-width * 0.075, noseY + bodyH * 0.43);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#101923";
  ctx.beginPath();
  ctx.ellipse(0, noseY + bodyH * 0.49, width * 0.12, height * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = Math.max(1, width * 0.022);
  ctx.beginPath();
  ctx.moveTo(-width * 0.13, noseY + bodyH * 0.48);
  ctx.lineTo(-width * 0.08, noseY + bodyH * 0.39);
  ctx.lineTo(width * 0.08, noseY + bodyH * 0.39);
  ctx.lineTo(width * 0.13, noseY + bodyH * 0.48);
  ctx.stroke();
  ctx.fillStyle = "rgba(170,220,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(-width * 0.025, noseY + bodyH * 0.46, width * 0.045, height * 0.032, -0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = accentColor;
  ctx.fillRect(-width * 0.47, rearY, width * 0.94, height * 0.045);
  ctx.fillRect(-width * 0.43, rearY + height * 0.06, width * 0.12, height * 0.022);
  ctx.fillRect(width * 0.31, rearY + height * 0.06, width * 0.12, height * 0.022);

  ctx.fillStyle = darkColor;
  ctx.fillRect(-width * 0.29, noseY + bodyH * 0.58, width * 0.16, height * 0.12);
  ctx.fillRect(width * 0.13, noseY + bodyH * 0.58, width * 0.16, height * 0.12);
  ctx.fillStyle = "rgba(180,220,255,0.8)";
  ctx.beginPath();
  ctx.ellipse(0, noseY + bodyH * 0.43, width * 0.065, height * 0.045, 0, 0, Math.PI * 2);
  ctx.fill();

  if (number !== null) {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = `bold ${Math.max(8, Math.round(10 * width / 50))}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(number, 0, height * 0.02);
  }
}

export { drawFormulaCar };
