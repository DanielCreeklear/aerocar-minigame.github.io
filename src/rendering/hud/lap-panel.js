import { formatTime } from "../../utils/math.js";

const R4_ACCENT = "#FDB80B";
const R4_BG = "rgba(12,14,20,0.72)";
const R4_SHADOW = "rgba(0,0,0,0.50)";
const R4_FONT = "'Archivo Narrow','Barlow Condensed','Roboto Condensed',sans-serif";
const R4_MONO = "'Courier New',monospace";

function drawLapPanel(ctx, gameState, width, height) {
  const isCompact = height > width || width < 560 || height < 500;
  const hasBest = gameState.bestLapTime < Infinity;
  const margin = Math.max(8, Math.min(14, width * 0.022));
  const panelW = isCompact
    ? Math.max(134, Math.min(168, width * 0.36))
    : Math.max(130, Math.min(200, width * 0.32));
  const showRecord = !isCompact || hasBest;
  const lapLabelSz = isCompact ? 11 : Math.max(9, Math.min(12, width * 0.018));
  const timeSz = isCompact
    ? Math.max(19, Math.min(23, width * 0.056))
    : Math.max(18, Math.min(25, Math.min(94, height * 0.11) * 0.29));
  const recLabelSz = isCompact ? 10 : Math.max(8, Math.min(10, width * 0.015));
  const recTimeSz = isCompact
    ? Math.max(11, Math.min(13, width * 0.03))
    : Math.max(10, Math.min(14, 13));
  const gapSz = isCompact ? 12 : Math.max(11, recLabelSz + 2);
  const gap = gameState.gapToAheadSeconds ?? gameState.gapBehind;
  const hasGap = gap != null;

  const baseTopH = 6 + lapLabelSz + 3 + timeSz + 4;
  const recordH = showRecord ? recLabelSz + 5 : 0;
  const gapH = hasGap ? gapSz + 5 : 0;
  const footerH = recordH + gapH;
  const panelH = footerH > 0 ? baseTopH + 4 + footerH : baseTopH + 3;

  const x = width - panelW - margin;
  const y = margin;

  ctx.save();

  ctx.fillStyle = "rgba(14,15,19,0.78)";
  ctx.fillRect(x, y, panelW, panelH);

  ctx.fillStyle = "rgba(243,238,220,0.45)";
  ctx.fillRect(x, y, panelW, 1);

  const padX = x + 8;
  const right = x + panelW - 8;

  ctx.font = `italic bold ${lapLabelSz}px ${R4_FONT}`;
  ctx.fillStyle = "rgba(243,238,220,0.78)";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const lapNumber = `${gameState.lapCount + 1}/${gameState.targetLaps}`;
  ctx.fillText(`LAP ${lapNumber}`, padX, y + 5);

  if (!isCompact || gameState.isTutorial) {
    const lapCountSz = Math.max(12, Math.min(20, width * 0.033));
    ctx.font = `italic bold ${lapCountSz}px ${R4_FONT}`;
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "right";
    const fieldSize = (gameState.rivals?.length || 0) + 1;
    const positionLabel = gameState.isTutorial
      ? "TREINO"
      : `POS ${gameState.racePosition || 1}/${fieldSize}`;
    ctx.fillText(positionLabel, right, y + 4);
  }

  ctx.font = `italic bold ${timeSz}px ${R4_MONO}`;
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "right";
  ctx.textBaseline = "top";
  ctx.fillText(formatTime(gameState.currentTime), right, y + 5 + lapLabelSz + 3);

  let nextY = y + baseTopH;
  if (footerH > 0) {
    ctx.strokeStyle = "rgba(253,184,11,0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 6, nextY);
    ctx.lineTo(x + panelW - 6, nextY);
    ctx.stroke();
    nextY += 4;
  }

  if (showRecord) {
    ctx.font = `italic bold ${recLabelSz}px ${R4_FONT}`;
    ctx.fillStyle = "rgba(180,180,180,0.70)";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(isCompact ? "BEST" : "RECORD", padX, nextY);

    const bestTxt = hasBest ? formatTime(gameState.bestLapTime) : "--:--.---";
    ctx.font = `italic bold ${recTimeSz}px ${R4_MONO}`;
    ctx.fillStyle = hasBest ? "rgba(253,184,11,0.88)" : "rgba(255,255,255,0.30)";
    ctx.textAlign = "right";
    ctx.fillText(bestTxt, right, nextY);
    nextY += recordH;
  }

  if (hasGap) {
    let gapLabel;
    if (isCompact) {
      if (gameState.inSlipstream) gapLabel = `VÁCUO ${gap.toFixed(2)}s`;
      else if (gameState.racePosition === 1) gapLabel = `-${gap.toFixed(2)}s`;
      else gapLabel = `+${gap.toFixed(2)}s`;
    } else {
      const label = gameState.inSlipstream
        ? "VÁCUO"
        : gameState.racePosition === 1
          ? "ATRÁS"
          : "À FRENTE";
      gapLabel = `#${gameState.rivalNumber}  ${label}  ${gap.toFixed(2)} s`;
    }
    ctx.font = `italic bold ${gapSz}px ${R4_FONT}`;
    ctx.fillStyle = R4_ACCENT;
    ctx.textAlign = isCompact ? "right" : "left";
    ctx.fillText(gapLabel, isCompact ? right : padX, nextY, panelW - 16);
  }

  if (gameState.lastLapFlashTimer > 0 && gameState.splitLabel) {
    const alpha = Math.min(1, gameState.lastLapFlashTimer / 16);
    const flashH = 20;
    const flashY = y + panelH + 4;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = R4_SHADOW;
    ctx.fillRect(x + 4, flashY + 4, panelW, flashH);
    ctx.fillStyle = R4_BG;
    ctx.fillRect(x, flashY, panelW, flashH);
    ctx.fillStyle = "rgba(243,238,220,0.45)";
    ctx.fillRect(x, flashY, panelW, 1);
    ctx.font = `italic bold ${Math.max(9, recLabelSz)}px ${R4_FONT}`;
    ctx.fillStyle = R4_ACCENT;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(gameState.splitLabel, x + 8, flashY + flashH * 0.5, panelW - 16);
    ctx.restore();
  }

  ctx.restore();
  return { x, y, w: panelW, h: panelH };
}

export { drawLapPanel };
