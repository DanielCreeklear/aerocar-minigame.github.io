import { RIVAL_COUNT, TARGET_LAPS } from "../../constants/index.js";
import { R } from "./theme.js";
import { drawMinimap } from "./track-map.js";
import {
  bottomBar,
  csz,
  drawButton,
  drawControlHint,
  drawGyroscopeWarning,
  drawIOSPermissionButton,
  drawRaceStartButton,
  drawRankList,
  drawSegmentedSelector,
  drawSlider,
  drawSmallButton,
  sectionHeader,
} from "./components.js";

function getSettingsLayout(w, h) {
  if (h < 420 && w > h) {
    const pad = Math.max(12, Math.min(20, w * 0.03));
    const btnW = Math.min(w - pad * 2, 460);
    const btnH = 36;
    const titleSz = csz(w, 0.04, 16, 24);
    const sectionGap = 8;
    const diffY = pad + titleSz + 38;
    const diffH = 34;
    const gyroY = diffY + diffH + sectionGap + 14;
    const sliderY = gyroY + btnH + 24;
    return {
      pad, btnW, btnH, btnGap: 8, titleSz, sectionGap,
      diffY, diffH, gyroY, gyroH: btnH, sliderY, sliderH: 36,
    };
  }
  const pad = Math.max(20, w * 0.05);
  const btnW = Math.min(w - pad * 2, 380);
  const btnH = Math.max(44, Math.round(h * 0.075));
  const btnGap = Math.max(10, Math.round(h * 0.018));
  const titleSz = csz(w, 0.055, 18, 30);
  const sectionGap = Math.max(22, Math.round(h * 0.04));
  let curY = pad + titleSz + 24;

  const diffY = curY + 14;
  const diffH = btnH;
  curY = diffY + diffH + sectionGap;

  const gyroY = curY + 14;
  const gyroH = btnH;
  curY = gyroY + gyroH;

  const sliderY = curY + sectionGap + 14 + 16;
  const sliderH = Math.max(36, Math.round(h * 0.06));
  return { pad, btnW, btnH, btnGap, titleSz, sectionGap, diffY, diffH, gyroY, gyroH, sliderY, sliderH };
}

function getSettingsGyroButtonRect(w, h) {
  const l = getSettingsLayout(w, h);
  return { x: l.pad, y: l.gyroY, w: l.btnW, h: l.gyroH };
}

function getSettingsDiffButtonRects(w, h) {
  const l = getSettingsLayout(w, h);
  const segW = Math.floor(l.btnW / 3);
  return ["FÁCIL", "NORMAL", "DIFÍCIL"].map((_, i) => ({
    x: l.pad + i * segW, y: l.diffY, w: segW - 1, h: l.diffH,
  }));
}

function getSettingsSliderRect(w, h) {
  const l = getSettingsLayout(w, h);
  return { x: l.pad, y: l.sliderY, w: l.btnW, h: l.sliderH };
}

function drawStartScreen(ctx, w, h, gameState, track) {
  const isPortrait = h > w;
  const age = gameState ? gameState.screenAge || 0 : 0;
  const fade = Math.min(1, age / 0.5);
  const blink = Math.sin(age * Math.PI * 1.4) > 0;
  const rankings = (gameState && gameState.rankings) || [];
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = R.bg;
  ctx.fillRect(0, 0, w, h);
  const pad = Math.max(20, w * 0.05);
  const btnW = Math.min(w - pad * 2, 380);
  const btnH = Math.max(44, Math.round(h * 0.075));
  const btnGap = Math.max(10, Math.round(h * 0.018));
  if (isPortrait) {
    const titleSz = csz(w, 0.16, 40, 72);
    ctx.fillStyle = R.textHeader;
    ctx.font = `700 ${titleSz}px ${R.font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("APEX", pad, h * 0.14);
    ctx.fillText("TYPE Z", pad, h * 0.14 + titleSz * 1.1);
    const subSz = csz(w, 0.03, 11, 14);
    ctx.font = `700 ${subSz}px ${R.font}`;
    ctx.fillStyle = R.textHeader;
    ctx.fillText(`${RIVAL_COUNT + 1} PILOTOS · ${TARGET_LAPS} VOLTAS`, pad, h * 0.14 + titleSz * 2.4);
    ctx.strokeStyle = R.textHeader;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, h * 0.14 + titleSz * 2.7);
    ctx.lineTo(w - pad, h * 0.14 + titleSz * 2.7);
    ctx.stroke();

    const btnStartY = h * 0.42;
    drawRaceStartButton(ctx, pad, btnStartY, btnW, btnH);
    if (gameState && gameState.iosPermissionStatus === "prompt") {
      drawIOSPermissionButton(
        ctx,
        pad,
        btnStartY + btnH + btnGap + 4,
        btnW,
        blink,
      );
    } else if (gameState && gameState.gyroscopeWarning) {
      drawGyroscopeWarning(ctx, pad, btnStartY + btnH + btnGap + 4, btnW);
    }
    const gyroExtra = gameState?.iosPermissionStatus === "prompt"
      ? btnH + btnGap
      : gameState?.gyroscopeWarning ? 20 : 0;
    drawControlHint(ctx, pad, btnStartY + btnH + gyroExtra + 18, true);
    const rkY = Math.max(h * 0.63, btnStartY + btnH + gyroExtra + 88);

    if (rkY < h - 60) {
      sectionHeader(ctx, pad, rkY, w - pad * 2, "RANKING");
      const hdrBtnW = Math.min(72, Math.round(w * 0.14));
      const hdrBtnH = 20;
      const hdrBtnX = w - pad - hdrBtnW;
      const hdrBtnY = rkY - hdrBtnH - 2;
      drawSmallButton(ctx, hdrBtnX, hdrBtnY, hdrBtnW, hdrBtnH, "VER TUDO", false);
      const rkAvail = h - 40 - (rkY + 14) - 8;
      const rowH = Math.max(24, Math.min(34, rkAvail / 5 - 4));
      const visibleRows = Math.max(1, Math.min(5, Math.floor((rkAvail + 4) / (rowH + 4))));
      drawRankList(ctx, pad, rkY + 14, w - pad * 2, rowH, rankings, visibleRows);
    }
  } else {
    const divX = Math.round(w * 0.5);
    const leftW = divX - pad - 16;
    const rightX = divX + 20;
    const rightW = w - rightX - pad;
    ctx.strokeStyle = R.textHeader;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(divX, pad);
    ctx.lineTo(divX, h - 48);
    ctx.stroke();
    const compactLandscape = h < 460;
    const titleSz = compactLandscape
      ? csz(leftW, 0.10, 28, 40)
      : csz(leftW, 0.22, 36, 80);
    ctx.fillStyle = R.textHeader;
    ctx.font = `700 ${titleSz}px ${R.font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    const titleY = compactLandscape ? h * 0.16 : h * 0.28;
    ctx.fillText("APEX", pad, titleY);
    ctx.fillText("TYPE Z", pad, titleY + titleSz * 1.1);
    const subSz = csz(w, 0.02, 10, 13);
    ctx.font = `700 ${subSz}px ${R.font}`;
    ctx.fillText(`${RIVAL_COUNT + 1} PILOTOS · ${TARGET_LAPS} VOLTAS`, pad, titleY + titleSz * 2.3);

    const hasPermissionPrompt = gameState?.iosPermissionStatus === "prompt";
    const btnStartY = compactLandscape
      ? h * (hasPermissionPrompt ? 0.47 : 0.53)
      : h * 0.60;
    drawRaceStartButton(
      ctx,
      pad,
      btnStartY,
      Math.min(leftW, btnW),
      btnH
    );
    if (gameState && gameState.iosPermissionStatus === "prompt") {
      drawIOSPermissionButton(
        ctx,
        pad,
        btnStartY + btnH + btnGap,
        Math.min(leftW, btnW),
        blink,
      );
    } else if (gameState && gameState.gyroscopeWarning) {
      drawGyroscopeWarning(ctx, pad, btnStartY + btnH + btnGap, leftW);
    }
    const gyroExtra = gameState?.iosPermissionStatus === "prompt"
      ? btnH + btnGap
      : gameState?.gyroscopeWarning ? 20 : 0;
    drawControlHint(ctx, pad, btnStartY + btnH + gyroExtra + 20, false);
    sectionHeader(ctx, rightX, pad + 8, rightW, "RANKING");

    const hdrBtnW = Math.min(72, Math.round(w * 0.12));
    const hdrBtnH = 18;
    const hdrBtnX = rightX + rightW - hdrBtnW;
    const hdrBtnY = pad + 8 - hdrBtnH - 4;
    drawSmallButton(ctx, hdrBtnX, hdrBtnY, hdrBtnW, hdrBtnH, "VER TUDO", false);
    const rkAvail = h - 40 - (pad + 22) - 8;
    const rowH = Math.max(24, Math.min(42, rkAvail / 5 - 4));
    drawRankList(ctx, rightX, pad + 22, rightW, rowH, rankings, 5);

    if (!compactLandscape) {
      const rankRows = rankings.length ? 5 : 1;
      const lastRankRowY = pad + 22 + (rankRows - 1) * (rowH + 4);
      const rankBottom = lastRankRowY + rowH;
      const mapY = Math.max(pad + (rankings.length ? 230 : 122), rankBottom + 24);
      const mapH = Math.max(120, h - mapY - 74);
      sectionHeader(ctx, rightX, mapY, rightW, "CIRCUITO");
      drawMinimap(ctx, rightX, mapY + 12, rightW, mapH, track);
    }
  }
  bottomBar(ctx, w, h, [
    { icon: "△", label: "CONFIG" },
    { icon: "◉", label: "TUTORIAL" },
  ]);
  ctx.restore();
}

function drawSettingsScreen(ctx, w, h, gameState) {
  const age = gameState ? gameState.screenAge || 0 : 0;
  const fade = Math.min(1, age / 0.5);
  const isPortrait = h > w;
  const difficultyIndex = (gameState && gameState.settingsDifficulty != null) ? gameState.settingsDifficulty : 1;
  const gyroSensitivity = (gameState && gameState.settingsGyroSensitivity != null) ? gameState.settingsGyroSensitivity : 17;
  const gyroActive = gameState && gameState.settingsGyroActive;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = R.bg;
  ctx.fillRect(0, 0, w, h);
  const l = getSettingsLayout(w, h);
  const { pad, btnW, btnH, titleSz } = l;

  ctx.fillStyle = R.textHeader;
  ctx.font = `700 ${titleSz}px ${R.font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("* CONFIG", pad, pad + titleSz);
  ctx.strokeStyle = R.textHeader;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, pad + titleSz + 5);
  ctx.lineTo(isPortrait ? w - pad : Math.min(w - pad, pad + btnW + 4), pad + titleSz + 5);
  ctx.stroke();

  sectionHeader(ctx, pad, pad + titleSz + 24, btnW, "DIFICULDADE");
  drawSegmentedSelector(ctx, pad, l.diffY, btnW, l.diffH, ["FÁCIL", "NORMAL", "DIFÍCIL"], difficultyIndex);

  const sectionGap = l.sectionGap;
  sectionHeader(ctx, pad, l.diffY + l.diffH + sectionGap * 0.6, btnW, "SENSOR DE MOVIMENTO");
  const gyroLabel = gyroActive ? "SENSOR ATIVO ✓" : "ATIVAR SENSOR DE MOVIMENTO";
  drawButton(ctx, pad, l.gyroY, btnW, btnH, gyroLabel, gyroActive);
  if (gameState && gameState.gyroscopeWarning) {
    drawGyroscopeWarning(ctx, pad, l.gyroY + btnH + 6, btnW);
  }

  sectionHeader(ctx, pad, l.sliderY - 14 - sectionGap * 0.5, btnW, "SENSIBILIDADE DO GIRO");
  drawSlider(ctx, pad, l.sliderY, btnW, l.sliderH, gyroSensitivity, 8, 28, "ÂNGULO MÁX. DE INCLINAÇÃO", "°");
  bottomBar(ctx, w, h, [{ icon: "✕", label: "VOLTAR" }]);
  ctx.restore();
}

export {
  drawStartScreen,
  drawSettingsScreen,
  getSettingsGyroButtonRect,
  getSettingsDiffButtonRects,
  getSettingsSliderRect,
};
