import { clamp } from "../../utils/math.js";
import { responsiveSize } from "../../utils/canvas.js";
import { HUD_COLORS, HUD_FONTS, HUD_LAYOUT } from "../../constants/index.js";
import { shouldBrakeForCurve } from "../../systems/corner-guidance.js";
function drawCurveIndicator(ctx, gameState, width) {
  const curve = gameState.upcomingCurvature || 0;
  const absCurve = Math.abs(curve);
  if (absCurve < 0.0005) return;
  const intensity = clamp(absCurve / 12, 0, 1);
  const speed = gameState.speed || 0;
  const distance = gameState.distanceToUpcomingCurve || 0;
  const brakeNow =
    distance < 1600 &&
    shouldBrakeForCurve(speed, absCurve, gameState.aeroMode);
  const arrow = curve > 0 ? ">>" : "<<";
  let color;
  if (brakeNow || intensity > 0.6) {
    color = HUD_COLORS.curveHard;
  } else if (intensity > 0.3) {
    color = HUD_COLORS.curveMild;
  } else {
    color = HUD_COLORS.curveNormal;
  }
  const fontSize = responsiveSize(width, HUD_FONTS.curveArrow);
  ctx.save();
  
  const tutorialHighlight = gameState && gameState._tutorialHighlight;
  if (tutorialHighlight === "curve-indicator") {
    ctx.shadowColor = "rgba(255,255,255,0.9)";
    ctx.shadowBlur = 16;
  } else {
    ctx.shadowColor = color;
    ctx.shadowBlur = intensity > 0.5 ? 12 : 6;
  }
  ctx.font = `${HUD_FONTS.bold} ${Math.round(fontSize)}px ${HUD_FONTS.family}`;
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.88;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(arrow, width * 0.5, HUD_LAYOUT.curveIndicatorY);
  ctx.font = `700 ${Math.max(10, Math.round(fontSize * 0.32))}px ${HUD_FONTS.family}`;
  ctx.fillStyle = brakeNow ? HUD_COLORS.curveHard : "rgba(255,255,255,0.78)";
  const distanceCue = Number.isFinite(distance)
    ? `CURVA ${Math.round(distance / 100) * 100}`
    : "CURVA";
  ctx.fillText(
    brakeNow ? "FREAR AGORA" : distanceCue,
    width * 0.5,
    HUD_LAYOUT.curveIndicatorY + fontSize * 0.62,
  );
  ctx.restore();
  if (gameState && gameState._tutorialHighlight) delete gameState._tutorialHighlight;
}
export { drawCurveIndicator };
