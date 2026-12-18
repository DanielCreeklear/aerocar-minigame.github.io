import { AERO_MODES, HUD_COLORS, HUD_FONTS } from "../../constants/index.js";
function drawAeroBadge(ctx, gameState, width, height, touchReserve = 0) {
  const isX = gameState.aeroMode === AERO_MODES.X;
  const badgeW = Math.max(150, Math.min(178, width * 0.17));
  const badgeH = 38;
  const bottomMargin = Math.max(12, Math.min(20, height * 0.022));
  const x = height < 520 && width >= 540 ? 14 : (width - badgeW) / 2;
  const y = height - badgeH - bottomMargin - touchReserve;
  const modeColor = isX ? HUD_COLORS.badgeModeXBorder : "#5CB8FF";

  ctx.save();
  ctx.fillStyle = "rgba(12, 14, 20, 0.72)";
  ctx.fillRect(x, y, badgeW, badgeH);
  ctx.fillStyle = modeColor;
  ctx.fillRect(x, y, 3, badgeH);
  ctx.font = `${HUD_FONTS.bold} 9px ${HUD_FONTS.family}`;
  ctx.fillStyle = "rgba(255,255,255,0.66)";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("MODO AERO", x + 13, y + 11);
  ctx.font = `${HUD_FONTS.bold} 12px ${HUD_FONTS.family}`;
  ctx.fillStyle = "#fff";
  ctx.fillText(isX ? "BAIXO ARRASTO" : "MAIS ADERÊNCIA", x + 13, y + 27);
  ctx.font = `italic ${HUD_FONTS.bold} 22px ${HUD_FONTS.family}`;
  ctx.fillStyle = modeColor;
  ctx.textAlign = "right";
  ctx.fillText(isX ? "X" : "Z", x + badgeW - 12, y + badgeH * 0.5);

  if (gameState && gameState._tutorialHighlight === "aero-badge") {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 2, y - 2, badgeW + 4, badgeH + 4);
    delete gameState._tutorialHighlight;
  }
  ctx.restore();
}
export { drawAeroBadge };
