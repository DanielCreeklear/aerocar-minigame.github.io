import { drawGridArt } from "./grid-art.js";
import { isMobile } from "../../utils/platform.js";
import { RIVAL_COUNT, TARGET_LAPS } from "../../constants/index.js";
import { R } from "./theme.js";
import { drawMinimap } from "./track-map.js";
import {
  bottomBar,
  csz,
  drawButton,
  drawGyroscopeWarning,
  drawSegmentedSelector,
  drawSlider,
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
      pad,
      btnW,
      btnH,
      btnGap: 8,
      titleSz,
      sectionGap,
      diffY,
      diffH,
      gyroY,
      gyroH: btnH,
      sliderY,
      sliderH: 36,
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
  return {
    pad,
    btnW,
    btnH,
    btnGap,
    titleSz,
    sectionGap,
    diffY,
    diffH,
    gyroY,
    gyroH,
    sliderY,
    sliderH,
  };
}

function getSettingsGyroButtonRect(w, h) {
  const l = getSettingsLayout(w, h);
  return { x: l.pad, y: l.gyroY, w: l.btnW, h: l.gyroH };
}

function getSettingsDiffButtonRects(w, h) {
  const l = getSettingsLayout(w, h);
  const segW = Math.floor(l.btnW / 3);
  return ["FÁCIL", "NORMAL", "DIFÍCIL"].map((_, i) => ({
    x: l.pad + i * segW,
    y: l.diffY,
    w: segW - 1,
    h: l.diffH,
  }));
}

function getSettingsSliderRect(w, h) {
  const l = getSettingsLayout(w, h);
  return { x: l.pad, y: l.sliderY, w: l.btnW, h: l.sliderH };
}

function drawStartScreen(ctx, w, h, state, track) {
  const portrait = h > w;
  const pad = csz(Math.min(w, h), 0.06, 14, 62);
  const top = csz(h, 0.1, 38, 84);
  const bottom = h - csz(h, 0.09, 32, 72);
  const available = w - 2 * pad;
  const menuW = portrait ? available : Math.min(available * 0.35, 390);
  const row = Math.min(62, (bottom - top) / (portrait ? 8.8 : 5.9));
  const menuY = portrait ? bottom - row * 4.4 : top + row * 0.45;
  const artX = portrait ? pad : pad + menuW + pad;
  const artW = w - pad - artX;
  const artH = (portrait ? menuY : bottom) - top;
  const ink = "#201d18";
  ctx.save();
  ctx.fillStyle = "#ffb808";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = ink;
  ctx.fillRect(pad, top, available, 2);
  ctx.fillRect(pad, bottom, available, 2);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `italic 900 ${top * 0.5}px Arial`;
  ctx.fillText("APEX TYPE Z", pad, top * 0.57, available * 0.59);
  ctx.textAlign = "right";
  ctx.font = `bold ${csz(w, 0.018, 12, 21)}px Arial`;
  ctx.fillText(
    "COPA AURORA   /   " + ((state.cup?.round ?? 0) + 1) + " DE 3",
    w - pad,
    top * 0.61,
    available * 0.36,
  );

  const size = Math.min(artW, artH * 2.1);
  const cx = artX + artW / 2;
  const cy = top + artH * 0.41;
  ctx.fillStyle = "rgba(87,50,6,0.29)";
  const pitch = size / 52;
  ctx.beginPath();
  for (let j = -11; j <= 11; j++) {
    const span = 24 - 2 * Math.abs(j);
    for (let i = -span; i <= span; i++) {
      const x = cx + (i + (j % 2) / 2) * pitch;
      const y = cy + j * pitch;
      ctx.moveTo(x + pitch * 0.39, y);
      ctx.arc(x, y, pitch * 0.39, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  const enter = Math.max(0, 1 - (state.screenAge ?? 1) * 3);
  drawGridArt(ctx, cx - size / 2 + enter * enter * w, cy - size * 0.14, size);

  const infoH = Math.min(artH * 0.24, 96);
  const infoY = top + artH * 0.94 - infoH;
  ctx.fillStyle = "#403f3d";
  ctx.fillRect(artX, infoY, artW, infoH);
  ctx.strokeStyle = "#fff4d9";
  ctx.lineWidth = 2;
  ctx.strokeRect(artX, infoY, artW, infoH);
  ctx.fillStyle = "#fff4d9";
  ctx.textAlign = "left";
  ctx.font = `bold ${csz(infoH, 0.28, 12, 22)}px Arial`;
  ctx.fillText("Circuito Aurora", artX + 10, infoY + infoH * 0.33, artW * 0.49);
  ctx.font = `bold ${csz(infoH, 0.21, 10, 16)}px Arial`;
  ctx.fillText(
    `${RIVAL_COUNT + 1} pilotos  /  ${TARGET_LAPS} voltas`,
    artX + 10,
    infoY + infoH * 0.71,
    artW * 0.48,
  );
  drawMinimap(ctx, artX + artW * 0.53, infoY, artW * 0.47, infoH, track);

  const actions = [];
  function action(name, label) {
    const y = menuY + actions.length * row;
    const height = row * 0.85;
    const primary = actions.length === 0;
    actions.push({ name, x: pad, y, width: menuW, height });
    ctx.fillStyle = primary ? "#211f1d" : "#494848";
    ctx.fillRect(pad, y, menuW, height);
    ctx.fillStyle = "#d8d4cb";
    ctx.fillRect(pad + menuW - height, y, height, height);
    ctx.strokeRect(pad, y, menuW, height);
    ctx.fillStyle = primary ? R.gold : "#fff";
    ctx.font = `bold ${Math.min(23, height * 0.52)}px Arial`;
    ctx.fillText(label, pad + 12, y + height / 2, menuW - height - 20);
    ctx.fillStyle = primary ? ink : "#77736d";
    ctx.fillRect(pad + menuW - height * 0.64, y + height * 0.36, height * 0.28, height * 0.28);
  }
  action("startRace", "Correr");
  action("openLeaderboard", "Ranking");
  action("openTutorial", "Tutorial");
  action("openSettings", "Ajustes");
  ctx.fillStyle = ink;
  ctx.font = `bold ${csz(w, 0.016, 12, 18)}px Arial`;
  const hint =
    isMobile || portrait
      ? "Arraste no centro para virar   /   Freio à esquerda   /   ERS à direita"
      : "A D  Direção     S  Freio     Espaço  ERS     X  Modo";
  ctx.fillText(hint, pad, (bottom + h) / 2, available);
  ctx.restore();
  return actions;
}

function drawSettingsScreen(ctx, w, h, gameState) {
  const age = gameState ? gameState.screenAge || 0 : 0;
  const fade = Math.min(1, age / 0.5);
  const isPortrait = h > w;
  const difficultyIndex =
    gameState && gameState.settingsDifficulty != null ? gameState.settingsDifficulty : 1;
  const gyroSensitivity =
    gameState && gameState.settingsGyroSensitivity != null ? gameState.settingsGyroSensitivity : 17;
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
  drawSegmentedSelector(
    ctx,
    pad,
    l.diffY,
    btnW,
    l.diffH,
    ["FÁCIL", "NORMAL", "DIFÍCIL"],
    difficultyIndex,
  );

  const sectionGap = l.sectionGap;
  sectionHeader(ctx, pad, l.diffY + l.diffH + sectionGap * 0.6, btnW, "SENSOR DE MOVIMENTO");
  const gyroLabel = gyroActive ? "SENSOR ATIVO ✓" : "ATIVAR SENSOR DE MOVIMENTO";
  drawButton(ctx, pad, l.gyroY, btnW, btnH, gyroLabel, gyroActive);
  if (gameState && gameState.gyroscopeWarning) {
    drawGyroscopeWarning(ctx, pad, l.gyroY + btnH + 6, btnW);
  }

  sectionHeader(ctx, pad, l.sliderY - 14 - sectionGap * 0.5, btnW, "SENSIBILIDADE DO GIRO");
  drawSlider(
    ctx,
    pad,
    l.sliderY,
    btnW,
    l.sliderH,
    gyroSensitivity,
    8,
    28,
    "ÂNGULO MÁX. DE INCLINAÇÃO",
    "°",
  );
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
