import { AERO_MODES, HUD_COLORS, HUD_FONTS } from "../../constants/index.js";
function drawAeroBadge(ctx, gameState, width, height, touchReserve = 0) {
  const isX = gameState.aeroMode === AERO_MODES.X;
  const isCompact = height > width || width < 540 || height < 520;
  const badgeW = isCompact
    ? Math.max(128, Math.min(152, width * 0.36))
    : Math.max(150, Math.min(178, width * 0.17));
  const badgeH = isCompact ? 42 : 40;
  const sideMargin = Math.max(10, Math.min(14, width * 0.025));
  const bottomMargin = Math.max(10, Math.min(20, height * 0.022));
  const x = isCompact ? sideMargin : (width - badgeW) / 2;
  const y = height - badgeH - bottomMargin - touchReserve;
  const modeColor = isX ? "#E52222" : "#17675E";
  const capW = isCompact ? 38 : 40;

  ctx.save();
  ctx.fillStyle = isX ? "rgba(28, 12, 12, 0.92)" : "rgba(16, 18, 22, 0.92)";
  ctx.fillRect(x, y, badgeW, badgeH);
  ctx.strokeStyle = isX ? "rgba(229, 34, 34, 0.85)" : "rgba(243, 238, 220, 0.48)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, badgeW - 1, badgeH - 1);

  ctx.fillStyle = modeColor;
  ctx.fillRect(x + badgeW - capW, y, capW, badgeH);
  ctx.fillStyle = "rgba(243, 238, 220, 0.32)";
  ctx.fillRect(x + badgeW - capW, y, 1, badgeH);

  ctx.font = `${HUD_FONTS.bold} ${isCompact ? 10 : 10}px ${HUD_FONTS.family}`;
  ctx.fillStyle = "rgba(243, 238, 220, 0.84)";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(isCompact ? "AERO" : "MODO AERO", x + 10, y + (isCompact ? 12 : 12));
  ctx.font = `${HUD_FONTS.bold} ${isCompact ? 12 : 13}px ${HUD_FONTS.family}`;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(
    isCompact
      ? isX
        ? "LOW DRAG"
        : "DOWNFORCE"
      : isX
        ? "BAIXO ARRASTO"
        : "MAIS ADERÊNCIA",
    x + 10,
    y + (isCompact ? 29 : 28),
  );
  ctx.font = `italic ${HUD_FONTS.bold} ${isCompact ? 24 : 24}px ${HUD_FONTS.family}`;
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.fillText(isX ? "X" : "Z", x + badgeW - capW * 0.5, y + badgeH * 0.5 + 1);

  if (gameState && gameState._tutorialHighlight === "aero-badge") {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 2, y - 2, badgeW + 4, badgeH + 4);
    delete gameState._tutorialHighlight;
  }
  ctx.restore();
}
export { drawAeroBadge };
