
import { formatTime } from "../../utils/math.js";

const R4_ACCENT = "#FDB80B";
const R4_BG = "rgba(12,14,20,0.72)";
const R4_SHADOW = "rgba(0,0,0,0.50)";
const R4_FONT =
  "'Archivo Narrow','Barlow Condensed','Roboto Condensed',sans-serif";
const R4_MONO = "'Courier New',monospace";

function drawLapPanel(ctx, gameState, width, height) {
  const margin = Math.max(8, Math.min(14, width * 0.022));
  const panelW = Math.max(130, Math.min(200, width * 0.32));
  const panelH = Math.max(78, Math.min(94, height * 0.11));
  const x = width - panelW - margin;
  const y = margin;

  ctx.save();

  ctx.fillStyle = "rgba(12,14,20,0.72)";
  ctx.fillRect(x, y, panelW, panelH);

  ctx.fillStyle = R4_ACCENT;
  ctx.fillRect(x, y, 3, panelH);

  const padX = x + 10;
  const right = x + panelW - 8;

  const lapLabelSz = Math.max(8, Math.min(11, width * 0.018));
  ctx.font = `italic bold ${lapLabelSz}px ${R4_FONT}`;
  ctx.fillStyle = R4_ACCENT;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const lapNumber = `${gameState.lapCount + 1}/${gameState.targetLaps}`;
  ctx.fillText(`LAP ${lapNumber}`, padX, y + 6);

  const lapCountSz = Math.max(14, Math.min(20, width * 0.033));
  ctx.font = `italic bold ${lapCountSz}px ${R4_FONT}`;
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "right";
  const fieldSize = (gameState.rivals?.length || 0) + 1;
  const positionLabel = gameState.isTutorial
    ? "TREINO"
    : `POS ${gameState.racePosition || 1}/${fieldSize}`;
  ctx.fillText(positionLabel, right, y + 5);

  const timeSz = Math.max(18, Math.min(25, panelH * 0.29));
  ctx.font = `italic bold ${timeSz}px ${R4_MONO}`;
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "right";
  ctx.textBaseline = "top";
  ctx.fillText(
    formatTime(gameState.currentTime),
    right,
    y + 6 + lapLabelSz + 4,
  );

  const divY = y + 6 + lapLabelSz + 4 + timeSz + 4;
  ctx.strokeStyle = "rgba(253,184,11,0.25)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 6, divY);
  ctx.lineTo(x + panelW - 6, divY);
  ctx.stroke();

  const recLabelSz = Math.max(7, Math.min(9, width * 0.015));
  const recTimeSz = Math.max(10, Math.min(14, panelH * 0.15));
  const recY = divY + 3;

  ctx.font = `italic bold ${recLabelSz}px ${R4_FONT}`;
  ctx.fillStyle = "rgba(180,180,180,0.70)";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("RECORD", padX, recY);

  const bestTxt =
    gameState.bestLapTime < Infinity
      ? formatTime(gameState.bestLapTime)
      : "--:--.---";
  ctx.font = `italic bold ${recTimeSz}px ${R4_MONO}`;
  ctx.fillStyle =
    gameState.bestLapTime < Infinity
      ? "rgba(253,184,11,0.85)"
      : "rgba(255,255,255,0.30)";
  ctx.textAlign = "right";
  ctx.fillText(bestTxt, right, recY);

  const gapY = recY + recLabelSz + 2;
  const gap = gameState.gapToAheadSeconds ?? gameState.gapBehind;
  const label = gameState.inSlipstream ? "VÁCUO" : gameState.racePosition === 1 ? "ATRÁS" : "À FRENTE";
  const gapLabel = gap == null ? "" : `#${gameState.rivalNumber}  ${label}  ${gap.toFixed(2)} s`;
  ctx.font = `italic bold ${Math.max(10, recLabelSz + 2)}px ${R4_FONT}`;
  ctx.fillStyle = R4_ACCENT;
  ctx.textAlign = "left";
  ctx.fillText(gapLabel, padX, gapY, panelW - 16);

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
    ctx.fillStyle = R4_ACCENT;
    ctx.fillRect(x, flashY, 3, flashH);
    ctx.font = `italic bold ${Math.max(9, recLabelSz)}px ${R4_FONT}`;
    ctx.fillStyle = R4_ACCENT;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(
      gameState.splitLabel,
      x + 10,
      flashY + flashH * 0.5, panelW - 16,
    );
    ctx.restore();
  }

  ctx.restore();
}

export { drawLapPanel };
