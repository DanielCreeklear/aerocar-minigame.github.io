import { drawRoundedRect } from "../utils/canvas.js";
import { drawInputCharts } from "./telemetry-charts.js";

function drawTelemetryHud(ctx, width, height, d, history) {
  if (!d) return;
  const PX = 10;
  const PY = 62;
  const PW = 256;
  const PH = 368;
  const COL = PX + 10;
  const LH = 16;
  let cy = PY + 8;
  ctx.save();
  drawRoundedRect(ctx, PX, PY, PW, PH, 8);
  ctx.fillStyle = "rgba(4, 10, 18, 0.88)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = '700 10px Consolas,"Courier New",monospace';
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(241, 196, 15, 0.95)";
  ctx.fillText("\u25A0 TELEMETRIA", COL, cy);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(149, 165, 166, 0.8)";
  ctx.fillText("[H] fechar", PX + PW - 8, cy);
  ctx.textAlign = "left";
  cy += LH + 2;
  drawSeparator(ctx, PX, PX + PW, cy);
  cy += 5;
  ctx.fillStyle = "#ecf0f1";
  ctx.fillText(
    `Vz: ${d.vz.toFixed(1).padStart(5)} m/s   Vx: ${sign(d.vx)}${d.vx.toFixed(2)}`,
    COL,
    cy,
  );
  cy += LH;
  ctx.fillText(
    `\u03BA: ${sign(d.curvature)}${d.curvature.toFixed(4)}   slip: ${d.slip.toFixed(3)}`,
    COL,
    cy,
  );
  cy += LH + 4;
  ctx.fillStyle = "rgba(241, 196, 15, 0.85)";
  ctx.fillText("CENTRIF vs GRIP", COL, cy);
  cy += LH;
  const BAR_W = PW - 20;
  const BAR_H = 14;
  const BX = PX + 10;
  const scale = Math.max(
    Math.abs(d.centrifugalForce),
    d.effectiveGrip,
    0.001,
  );
  const cfPct =
    d.effectiveGrip > 0.001
      ? Math.round((Math.abs(d.centrifugalForce) / d.effectiveGrip) * 100)
      : 0;
  ctx.fillStyle = "rgba(20, 45, 20, 0.8)";
  ctx.fillRect(BX, cy, BAR_W, BAR_H);
  const gFill = Math.min(d.effectiveGrip / scale, 1) * BAR_W;
  if (gFill > 0) {
    ctx.fillStyle = "#27ae60";
    ctx.fillRect(BX, cy, gFill, BAR_H);
  }
  ctx.fillStyle = "#ecf0f1";
  ctx.textBaseline = "middle";
  ctx.fillText(
    `GRIP  ${d.effectiveGrip.toFixed(2)}`,
    BX + 4,
    cy + BAR_H * 0.5,
  );
  ctx.textBaseline = "top";
  cy += BAR_H + 3;
  ctx.fillStyle = "rgba(45, 20, 20, 0.8)";
  ctx.fillRect(BX, cy, BAR_W, BAR_H);
  const cFill = Math.min(Math.abs(d.centrifugalForce) / scale, 1) * BAR_W;
  if (cFill > 0) {
    ctx.fillStyle = d.slip > 0.15 ? "#c0392b" : "#e08b2e";
    ctx.fillRect(BX, cy, cFill, BAR_H);
  }
  ctx.fillStyle = "#ecf0f1";
  ctx.textBaseline = "middle";
  ctx.fillText(
    `CF    ${Math.abs(d.centrifugalForce).toFixed(2)}  (${cfPct}%)`,
    BX + 4,
    cy + BAR_H * 0.5,
  );
  ctx.textBaseline = "top";
  cy += BAR_H + 6;
  drawSeparator(ctx, PX, PX + PW, cy);
  cy += 5;
  ctx.fillStyle = "rgba(86, 180, 233, 0.9)";
  ctx.fillText("STEER", COL, cy);
  cy += LH;
  ctx.fillStyle = "#ecf0f1";
  ctx.fillText(
    `steer: ${sign(d.steer)}${(d.steer ?? 0).toFixed(3)}`,
    COL,
    cy,
  );
  cy += LH + 4;
  drawSeparator(ctx, PX, PX + PW, cy);
  cy += 5;
  ctx.fillStyle = d.isOffTrack ? "#e74c3c" : "#b2bec3";
  ctx.fillText(
    `MODO: ${d.aeroMode}   ERS: ${Math.floor(d.battery)}%${d.isOffTrack ? "  [!] OFF-TRACK" : ""}`,
    COL,
    cy,
  );
  cy += LH + 3;
  drawSeparator(ctx, PX, PX + PW, cy);
  cy += 5;
  ctx.fillStyle = "rgba(86, 180, 233, 0.9)";
  ctx.fillText("INPUTS", COL, cy);
  cy += LH;
  cy = drawInputCharts(ctx, history, BX, cy, PW - 20);
  ctx.fillStyle = "rgba(127, 140, 141, 0.65)";
  ctx.fillText("[T] Export JSON  [C] Export CSV", COL, cy);
  ctx.restore();
}

function drawSeparator(ctx, x1, x2, y) {
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.10)";
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(x1 + 4, y);
  ctx.lineTo(x2 - 4, y);
  ctx.stroke();
  ctx.restore();
}

function sign(value) {
  return value >= 0 ? "+" : "";
}

export { drawTelemetryHud };
