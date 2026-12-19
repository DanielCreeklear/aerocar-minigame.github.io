const R4_ACCENT = "#FDB80B";
const R4_BG = "rgba(26,26,26,0.80)";
const R4_SHADOW = "rgba(0,0,0,0.50)";
const R4_FONT = "'Archivo Narrow','Barlow Condensed','Roboto Condensed',sans-serif";
const ERS_SEGMENTS = 10;
function drawBatteryBar(ctx, gameState, width, height) {
  const tutorialHighlight = gameState && gameState._tutorialHighlight;
  const battery = Math.max(0, Math.min(100, gameState.battery || 0));
  const { isBoosting, isBraking } = gameState;
  const rank = gameState.racePosition ?? 1;
  const isCompact = height > width || width < 560 || height < 500;
  const margin = Math.max(8, Math.min(14, width * 0.022));
  const rankSz = isCompact
    ? Math.max(40, Math.min(46, width * 0.1))
    : Math.max(36, Math.min(52, width * 0.085));
  const rx = margin;
  const ry = margin;
  ctx.save();

  if (tutorialHighlight === "battery-bar") {
    ctx.shadowColor = "rgba(255,200,80,0.9)";
    ctx.shadowBlur = 14;
  }
  ctx.fillStyle = R4_SHADOW;
  ctx.fillRect(rx + 3, ry + 3, rankSz, rankSz);
  ctx.fillStyle = R4_ACCENT;
  ctx.fillRect(rx, ry, rankSz, rankSz);
  const rankFontSz = Math.max(18, Math.min(26, rankSz * 0.56));
  ctx.font = `italic bold ${rankFontSz}px ${R4_FONT}`;
  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(gameState.isTutorial ? "T" : `P${rank}`, rx + rankSz / 2, ry + rankSz / 2);
  ctx.restore();
  const ersGap = isCompact ? 6 : 6;
  const ersX = isCompact && height < 500 ? rx + rankSz + 10 : margin;
  const ersY = isCompact && height < 500 ? ry + 5 : ry + rankSz + ersGap;
  const ersBarW = isCompact
    ? Math.max(108, Math.min(136, width * 0.3))
    : Math.max(80, Math.min(140, width * 0.22));
  const ersBarH = isCompact
    ? Math.max(13, Math.min(16, height * 0.032))
    : Math.max(12, Math.min(18, height * 0.028));
  const segGap = 2;
  const segW = (ersBarW - segGap * (ERS_SEGMENTS - 1)) / ERS_SEGMENTS;
  const filledSegments = Math.round((battery / 100) * ERS_SEGMENTS);
  ctx.save();
  ctx.fillStyle = "rgba(14,15,19,0.72)";
  ctx.fillRect(ersX, ersY, ersBarW, ersBarH);
  let fillColor;
  if (isBraking && !isBoosting) {
    fillColor = "#38BDF8";
  } else if (battery < 25) {
    fillColor = "#E52222";
  } else {
    fillColor = R4_ACCENT;
  }
  const now = performance.now();
  for (let i = 0; i < ERS_SEGMENTS; i++) {
    const sx = ersX + i * (segW + segGap) + 1;
    const sw = segW - 1;
    if (i < filledSegments) {
      const isActiveSegment = i === filledSegments - 1 && isBoosting;
      if (isActiveSegment && Math.floor(now / 100) % 2 === 0) {
        ctx.fillStyle = "#FFFFFF";
      } else {
        ctx.fillStyle = fillColor;
      }
    } else {
      ctx.fillStyle = "rgba(42,44,50,0.85)";
    }
    ctx.fillRect(sx, ersY + 1, sw, ersBarH - 2);
  }
  ctx.strokeStyle = "rgba(243,238,220,0.28)";
  ctx.lineWidth = 1;
  ctx.strokeRect(ersX, ersY, ersBarW, ersBarH);
  const lblSz = isCompact ? Math.max(11, Math.min(13, width * 0.028)) : Math.max(9, Math.min(12, width * 0.018));
  ctx.font = `bold ${lblSz}px ${R4_FONT}`;
  ctx.fillStyle = "#F3EEDC";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const tag =
    isBraking && !isBoosting
      ? "ERS  REGEN"
      : isBoosting
        ? "ERS  BOOST"
        : `ERS  ${Math.floor(battery)}%`;
  ctx.fillText(tag, ersX + 1, ersY + ersBarH + 3);
  ctx.restore();

  if (gameState && gameState._tutorialHighlight) delete gameState._tutorialHighlight;
}
export { drawBatteryBar };
