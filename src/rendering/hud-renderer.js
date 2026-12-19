import { drawSpeedometer } from "./hud/speedometer.js";
import { drawBatteryBar } from "./hud/battery-bar.js";
import { drawAeroBadge } from "./hud/aero-badge.js";
import { drawLapPanel } from "./hud/lap-panel.js";
import { drawGripWarning } from "./hud/grip-warning.js";
import { createWindState, drawWindStreaks } from "./hud/wind-streaks.js";
import { drawCentrifugalSlideEffect } from "./hud/centrifugal-slide.js";
import { SPEED_KMH_SCALE } from "../constants/rendering.js";
import { isMobile } from "../utils/platform.js";
const SPEEDOMETER_SCALE_TO_KMH = SPEED_KMH_SCALE;
const SPEEDOMETER_MAX_KMH = 399;
const SPEEDOMETER_SMOOTHING = 0.18;
const TOUCH_BRAKE_RATIO = 0.35;
const TOUCH_BOOST_RATIO = 0.65;
const R4_FONT = "'Archivo Narrow','Barlow Condensed','Roboto Condensed',sans-serif";

function drawScanlines(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.04;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function drawContactFlash(ctx, gameState, width, height) {
  const timer = gameState.collisionFlashTimer || 0;
  if (timer <= 0) return;
  ctx.save();
  ctx.globalAlpha = timer / 10;
  ctx.strokeStyle = "#FDB80B";
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, width - 4, height - 4);
  ctx.restore();
}

const BACK_BTN_LABEL = "MENU";
function _backBtnRect(width, height, lapRect = null) {
  const isCompact = height > width || width < 560 || height < 500;
  const sz = isCompact ? 10 : Math.max(10, Math.min(13, width * 0.028));
  const padX = isCompact ? 8 : Math.max(6, Math.min(10, width * 0.018));
  const padY = isCompact ? 5 : Math.max(6, Math.min(8, width * 0.015));
  const bh = sz + padY * 2;
  const bw = isCompact ? Math.max(54, Math.min(70, width * 0.16)) : Math.round(width * 0.18);
  const edgePad = Math.max(8, Math.min(14, width * 0.022));
  const bx = width - bw - edgePad;
  const panelBottom = lapRect
    ? lapRect.y + lapRect.h
    : edgePad + Math.max(78, Math.min(94, height * 0.11));
  const by = panelBottom + 6;
  return { bx, by, bw, bh, sz, padX };
}
function drawBackButton(ctx, gameState, width, height, pressed, lapRect = null) {
  const { bx, by, bw, bh, sz } = _backBtnRect(width, height, lapRect);
  const lapFlashOffset = gameState.lastLapFlashTimer > 0 ? 26 : 0;
  const buttonY = by + lapFlashOffset;
  ctx.save();
  ctx.globalAlpha = pressed ? 0.92 : 0.62;
  ctx.fillStyle = pressed ? "#CC0000" : "rgba(16, 18, 24, 0.85)";
  const r = 3;
  ctx.beginPath();
  ctx.moveTo(bx + r, buttonY);
  ctx.lineTo(bx + bw - r, buttonY);
  ctx.quadraticCurveTo(bx + bw, buttonY, bx + bw, buttonY + r);
  ctx.lineTo(bx + bw, buttonY + bh - r);
  ctx.quadraticCurveTo(bx + bw, buttonY + bh, bx + bw - r, buttonY + bh);
  ctx.lineTo(bx + r, buttonY + bh);
  ctx.quadraticCurveTo(bx, buttonY + bh, bx, buttonY + bh - r);
  ctx.lineTo(bx, buttonY + r);
  ctx.quadraticCurveTo(bx, buttonY, bx + r, buttonY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = pressed ? "#FF4444" : "rgba(253, 184, 11, 0.65)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.globalAlpha = pressed ? 1.0 : 0.88;
  ctx.fillStyle = pressed ? "#FFFFFF" : "#FDB80B";
  ctx.font = `bold ${sz}px ${R4_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(BACK_BTN_LABEL, bx + bw / 2, buttonY + bh / 2);
  ctx.restore();
  return { x: bx, y: buttonY, w: bw, h: bh };
}

function drawInputBars(ctx, gameState, width, height) {
  const { isBoosting, isBraking } = gameState;
  const barW = Math.max(4, Math.min(6, width * 0.012));
  const barH = Math.max(52, Math.min(78, height * 0.11));
  const margin = Math.max(6, Math.min(10, width * 0.016));
  const barY = Math.max(margin + 96, height * 0.5 - barH * 0.5);
  const lblSz = Math.max(10, Math.min(12, width * 0.026));

  ctx.save();

  const brkX = margin;
  ctx.globalAlpha = isBraking ? 1 : 0.72;
  ctx.fillStyle = isBraking ? "rgba(18,12,12,0.82)" : "rgba(14,16,20,0.5)";
  ctx.fillRect(brkX - 3, barY - 4, 24, barH + lblSz + 10);
  ctx.fillStyle = isBraking ? "#E52222" : "rgba(243,238,220,0.9)";
  ctx.fillRect(brkX, barY, isBraking ? barW : 3, barH);
  ctx.font = `bold ${lblSz}px ${R4_FONT}`;
  ctx.fillStyle = isBraking ? "#FF4444" : "#F3EEDC";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("BRK", brkX, barY + barH + 3);

  const bstX = width - margin - (isBoosting ? barW : 3);
  ctx.globalAlpha = isBoosting ? 1 : 0.72;
  ctx.fillStyle = isBoosting ? "rgba(20,16,10,0.82)" : "rgba(14,16,20,0.5)";
  ctx.fillRect(width - margin - 21, barY - 4, 24, barH + lblSz + 10);
  ctx.fillStyle = isBoosting ? "#FDB80B" : "rgba(243,238,220,0.9)";
  ctx.fillRect(bstX, barY, isBoosting ? barW : 3, barH);
  ctx.fillStyle = isBoosting ? "#FDB80B" : "#F3EEDC";
  ctx.textAlign = "right";
  ctx.textBaseline = "top";
  ctx.fillText("ERS", width - margin, barY + barH + 3);

  ctx.restore();
}
const RESCUE_FONT = R4_FONT;
function drawRescueBanner(ctx, gameState, width, height) {
  const timer = gameState.rescueFlashTimer || 0;
  if (timer <= 0) return;
  const alpha = Math.min(1, timer / 1.5);
  ctx.save();
  if (timer > 10.85) {
    ctx.globalAlpha = 0.35 * Math.min(1, (timer - 10.85) / 0.1);
    ctx.fillStyle = "#E60000";
    ctx.fillRect(0, 0, width, height);
  }
  const bh = Math.max(48, height * 0.1);
  const by = height * 0.38;
  ctx.globalAlpha = alpha * 0.92;
  ctx.fillStyle = "#1C1C1C";
  ctx.fillRect(0, by, width, bh);
  ctx.strokeStyle = "#E60000";
  ctx.lineWidth = 2;
  ctx.strokeRect(0, by, width, bh);
  const sz = Math.max(18, Math.min(32, width * 0.055));
  ctx.globalAlpha = alpha;
  ctx.font = `italic bold ${sz}px ${RESCUE_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const tx = width * 0.5;
  const ty = by + bh * 0.5;
  const msg = "!!  PENALIDADE — RESGATE  !!";

  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "rgba(255,0,0,0.55)";
  ctx.fillText(msg, tx - 2, ty);
  ctx.fillStyle = "rgba(0,180,255,0.55)";
  ctx.fillText(msg, tx + 2, ty);
  ctx.fillStyle = "#FF2244";
  ctx.fillText(msg, tx, ty);
  ctx.restore();
}

class HudRenderer {
  constructor() {
    this.displayedSpeedKmh = 0;
    this._warningTick = 0;
    this._windState = createWindState();
    this._backBtnPressed = false;
    this._backBtnRect = null;

    this._caches = {
      gripWarningCache: new Map(),
      windVignetteCache: {},
      centrifugalGradCache: {},
    };
  }
  reset() {
    this.displayedSpeedKmh = 0;
    this._warningTick = 0;
    this._windState = createWindState();
    this._backBtnPressed = false;
    this._backBtnRect = null;

    this._caches.gripWarningCache.clear();
    this._caches.windVignetteCache = {};
    this._caches.centrifugalGradCache = {};
  }
  isBackBtnHit(x, y) {
    const r = this._backBtnRect;
    if (!r) return false;
    const ex = r.w * 0.1;
    const ey = r.h * 0.1;
    return x >= r.x - ex && x <= r.x + r.w + ex && y >= r.y - ey && y <= r.y + r.h + ey;
  }
  draw(ctx, gameState, width, height, dt = 1 / 60) {
    const rawSpeed = Math.max(0, gameState.speed || 0);
    const targetSpeedKmh = Math.min(SPEEDOMETER_MAX_KMH, rawSpeed * SPEEDOMETER_SCALE_TO_KMH);
    this.displayedSpeedKmh += (targetSpeedKmh - this.displayedSpeedKmh) * SPEEDOMETER_SMOOTHING;
    const isPortrait = height > width;
    if (isPortrait) {
      drawInputBars(ctx, gameState, width, height);
    }
    drawWindStreaks(ctx, gameState, width, height, this._windState, dt, this._caches);
    drawCentrifugalSlideEffect(ctx, gameState, width, height, this._caches);
    this._warningTick = drawGripWarning(
      ctx,
      gameState,
      width,
      height,
      this._warningTick,
      this._caches,
    );
    drawContactFlash(ctx, gameState, width, height);
    const lapRect = drawLapPanel(ctx, gameState, width, height);
    drawBatteryBar(ctx, gameState, width, height);
    drawSpeedometer(ctx, this.displayedSpeedKmh, width, height, isPortrait, 0);
    drawAeroBadge(ctx, gameState, width, height);
    drawRescueBanner(ctx, gameState, width, height);
    if (isMobile) {
      this._backBtnRect = drawBackButton(ctx, gameState, width, height, this._backBtnPressed, lapRect);
    }
    drawScanlines(ctx, width, height);
  }
}
export { HudRenderer };
