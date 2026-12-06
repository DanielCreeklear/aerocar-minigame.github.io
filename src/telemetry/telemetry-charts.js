const ACCEL_REF = 5;

function drawInputCharts(ctx, history, x, y, width) {
  const chartData = history;
  const CX = x;
  const CHART_W = width;
  const n = chartData.length;
  const LH = 16;
  let cy = y;
  const CHART_H1 = 36;
  const CHART_H2 = 24;
  const midY1 = cy + CHART_H1 * 0.5;
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(CX, cy, CHART_W, CHART_H1);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
  ctx.lineWidth = 0.5;
  [0.25, 0.75].forEach((f) => {
    ctx.beginPath();
    ctx.moveTo(CX, cy + CHART_H1 * f);
    ctx.lineTo(CX + CHART_W, cy + CHART_H1 * f);
    ctx.stroke();
  });
  if (n > 1) {
    const mapSy = (s) =>
      midY1 -
      Math.max(-1, Math.min(1, s.accel / ACCEL_REF)) * (CHART_H1 * 0.5 - 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(CX, cy, CHART_W, CHART_H1 * 0.5);
    ctx.clip();
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      i === 0
        ? ctx.moveTo(sx, mapSy(chartData[i]))
        : ctx.lineTo(sx, mapSy(chartData[i]));
    }
    ctx.lineTo(CX + CHART_W, midY1);
    ctx.lineTo(CX, midY1);
    ctx.closePath();
    ctx.fillStyle = "rgba(39, 174, 96, 0.30)";
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(CX, midY1, CHART_W, CHART_H1 * 0.5 + 1);
    ctx.clip();
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      i === 0
        ? ctx.moveTo(sx, mapSy(chartData[i]))
        : ctx.lineTo(sx, mapSy(chartData[i]));
    }
    ctx.lineTo(CX + CHART_W, midY1);
    ctx.lineTo(CX, midY1);
    ctx.closePath();
    ctx.fillStyle = "rgba(192, 57, 43, 0.30)";
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.strokeStyle = "#ecf0f1";
    ctx.lineWidth = 1.2;
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      i === 0
        ? ctx.moveTo(sx, mapSy(chartData[i]))
        : ctx.lineTo(sx, mapSy(chartData[i]));
    }
    ctx.stroke();
    ctx.lineWidth = 1;
  }
  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(CX, midY1);
  ctx.lineTo(CX + CHART_W, midY1);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(39, 174, 96, 0.85)";
  ctx.fillText("ACEL", CX + 3, cy + 2);
  ctx.fillStyle = "rgba(192, 57, 43, 0.85)";
  ctx.fillText("FREIN", CX + 3, cy + CHART_H1 - LH + 2);
  cy += CHART_H1 + 4;
  const midY2 = cy + CHART_H2 * 0.5;
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(CX, cy, CHART_W, CHART_H2);
  if (n > 1) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      const sy = midY2 - chartData[i].steer * (CHART_H2 * 0.5 - 2);
      i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
    }
    ctx.lineTo(CX + CHART_W, midY2);
    ctx.lineTo(CX, midY2);
    ctx.closePath();
    ctx.fillStyle = "rgba(86, 180, 233, 0.18)";
    ctx.fill();
    ctx.beginPath();
    ctx.strokeStyle = "rgba(86, 180, 233, 0.9)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      const sy = midY2 - chartData[i].steer * (CHART_H2 * 0.5 - 2);
      i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.lineWidth = 1;
  }
  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(CX, midY2);
  ctx.lineTo(CX + CHART_W, midY2);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(86, 180, 233, 0.85)";
  ctx.fillText("STR", CX + 3, cy + 2);
  cy += CHART_H2 + 4;
  const CHART_H3 = 22;
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(CX, cy, CHART_W, CHART_H3);
  if (n > 1) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      const sy = cy + CHART_H3 * (1 - chartData[i].throttle);
      i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
    }
    ctx.lineTo(CX + CHART_W, cy + CHART_H3);
    ctx.lineTo(CX, cy + CHART_H3);
    ctx.closePath();
    ctx.fillStyle = "rgba(39, 174, 96, 0.28)";
    ctx.fill();
    ctx.beginPath();
    ctx.strokeStyle = "#27ae60";
    ctx.lineWidth = 1.2;
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      const sy = cy + CHART_H3 * (1 - chartData[i].throttle);
      i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.lineWidth = 1;
  }
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(39, 174, 96, 0.85)";
  ctx.fillText("ERS", CX + 3, cy + 2);
  cy += CHART_H3 + 4;

  const CHART_H4 = 40;
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(CX, cy, CHART_W, CHART_H4);
  if (n > 1) {

    let maxVx = 0;
    let maxGrip = 0;
    let maxVOD = 0;
    for (let i = 0; i < n; i++) {
      const s = chartData[i];
      maxVx = Math.max(maxVx, Math.abs(s.vxDemand || 0));
      maxGrip = Math.max(maxGrip, Math.abs(s.gripRatio || 0));
      maxVOD = Math.max(maxVOD, Math.abs(s.visualOverDrive || s.overDriveGame || 0));
    }
    maxVx = Math.max(1e-3, maxVx);
    maxGrip = Math.max(1e-3, maxGrip);
    maxVOD = Math.max(1e-3, maxVOD);
    const midY4 = cy + CHART_H4 * 0.5;

    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      const v = (chartData[i].gripRatio || 0) / maxGrip;
      const sy = midY4 - Math.max(-1, Math.min(1, v)) * (CHART_H4 * 0.45);
      i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
    }
    ctx.strokeStyle = "#f1c40f";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      const v = (chartData[i].vxDemand || 0) / maxVx;
      const sy = midY4 - Math.max(-1, Math.min(1, v)) * (CHART_H4 * 0.45);
      i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
    }
    ctx.strokeStyle = "#3498db";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      const v = (chartData[i].visualOverDrive || chartData[i].overDriveGame || 0) / maxVOD;
      const sy = midY4 - Math.max(-1, Math.min(1, v)) * (CHART_H4 * 0.45);
      i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
    }
    ctx.strokeStyle = "#9b59b6";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#f1c40f";
    ctx.fillRect(CX + 4, cy + 4, 8, 8);
    ctx.fillStyle = "#fff";
    ctx.font = '10px monospace';
    ctx.fillText('gripRatio', CX + 18, cy + 2);
    ctx.fillStyle = "#3498db";
    ctx.fillRect(CX + 86, cy + 4, 8, 8);
    ctx.fillStyle = "#fff";
    ctx.fillText('vxDemand', CX + 100, cy + 2);
    ctx.fillStyle = "#9b59b6";
    ctx.fillRect(CX + 160, cy + 4, 8, 8);
    ctx.fillStyle = "#fff";
    ctx.fillText('visualOD', CX + 174, cy + 2);
  }
  cy += CHART_H4 + 6;
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(CX, cy, CHART_W, CHART_H3);
  if (n > 1) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      const sy = cy + CHART_H3 * (1 - chartData[i].brake);
      i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
    }
    ctx.lineTo(CX + CHART_W, cy + CHART_H3);
    ctx.lineTo(CX, cy + CHART_H3);
    ctx.closePath();
    ctx.fillStyle = "rgba(192, 57, 43, 0.28)";
    ctx.fill();
    ctx.beginPath();
    ctx.strokeStyle = "#c0392b";
    ctx.lineWidth = 1.2;
    for (let i = 0; i < n; i++) {
      const sx = CX + (i / (n - 1)) * CHART_W;
      const sy = cy + CHART_H3 * (1 - chartData[i].brake);
      i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.lineWidth = 1;
  }
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(192, 57, 43, 0.85)";
  ctx.fillText("BRK", CX + 3, cy + 2);
  cy += CHART_H3 + 4;
  return cy;
}

export { drawInputCharts };
