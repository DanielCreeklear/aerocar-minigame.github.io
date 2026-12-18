import { formatTime } from "../../utils/math.js";
import { R } from "./theme.js";

function csz(ref, ratio, lo, hi) {
  return Math.max(lo, Math.min(hi, ref * ratio));
}

function drawButton(ctx, x, y, w, h, label, isSelected) {
  const shadow = 4;
  ctx.fillStyle = R.buttonShadow;
  ctx.fillRect(x + shadow, y + shadow, w, h);
  const bx = isSelected ? x + shadow : x;
  const by = isSelected ? y + shadow : y;
  ctx.fillStyle = R.buttonBody;
  ctx.fillRect(bx, by, w, h);
  const sz = Math.max(12, Math.min(18, h * 0.45));
  const pad = Math.round(h * 0.35);
  ctx.fillStyle = R.text;
  ctx.font = `700 ${sz}px ${R.font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, bx + pad, by + h * 0.5);
  const cbSize = Math.max(10, Math.round(h * 0.38));
  const cbX = bx + w - pad - cbSize;
  const cbY = by + (h - cbSize) * 0.5;
  ctx.strokeStyle = isSelected ? R.gold : "rgba(255,255,255,0.45)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cbX, cbY, cbSize, cbSize);
  if (isSelected) {
    ctx.fillStyle = R.gold;
    ctx.fillRect(cbX + 3, cbY + 3, cbSize - 6, cbSize - 6);
  }
}

function drawRaceStartButton(ctx, x, y, w, h) {
  const shadow = 4;
  ctx.fillStyle = R.buttonShadow;
  ctx.fillRect(x + shadow, y + shadow, w, h);
  ctx.fillStyle = R.gold;
  ctx.fillRect(x, y, w, h);

  const size = Math.max(12, Math.min(18, h * 0.45));
  ctx.fillStyle = R.bg;
  ctx.font = `700 ${size}px ${R.font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("INICIAR CORRIDA", x + 16, y + h * 0.5);
  ctx.textAlign = "right";
  ctx.fillText("▶", x + w - 16, y + h * 0.5);
}

function drawSmallButton(ctx, x, y, w, h, label, isSelected) {

  ctx.save();
  const shadow = 2;

  ctx.fillStyle = R.buttonShadow;
  ctx.fillRect(x + shadow, y + shadow, w, h);

  ctx.fillStyle = isSelected ? R.gold : R.buttonBody;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = R.textHeader;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);

  const sz = Math.max(10, Math.min(12, h * 0.45));
  ctx.font = `700 ${sz}px ${R.font}`;

  ctx.fillStyle = R.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + w * 0.5, y + h * 0.5);
  ctx.restore();
}

function sectionHeader(ctx, x, y, w, text, color) {
  const sz = Math.max(11, Math.min(15, w * 0.038));
  ctx.save();
  ctx.font = `700 ${sz}px ${R.font}`;
  ctx.fillStyle = color || R.textHeader;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(`* ${text}`, x, y);
  ctx.strokeStyle = color || R.textHeader;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y + 5);
  ctx.lineTo(x + w, y + 5);
  ctx.stroke();
  ctx.restore();
}

function bottomBar(ctx, w, h, actions) {
  const bh = 40;
  const by = h - bh;
  ctx.save();
  ctx.fillStyle = R.bg;
  ctx.fillRect(0, by, w, bh);
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, by);
  ctx.lineTo(w, by);
  ctx.stroke();
  const sz = Math.max(12, Math.min(15, w * 0.032));
  ctx.font = `700 ${sz}px ${R.font}`;
  ctx.textBaseline = "middle";
  const cy = by + bh * 0.5;

  const startX = 20;
  let curX = startX;
  ctx.fillStyle = R.textHeader;
  for (const action of actions) {
    const txt = `${action.icon} ${action.label}`;
    ctx.textAlign = "left";
    ctx.fillText(txt, curX, cy);
    curX += ctx.measureText(txt).width + 28;
  }
  ctx.restore();
}

function topStripe(ctx, w, leftTxt, rightTxt) {
  const sh = 32;
  ctx.save();
  ctx.fillStyle = R.barBg;
  ctx.fillRect(0, 0, w, sh);
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, sh);
  ctx.lineTo(w, sh);
  ctx.stroke();
  ctx.textBaseline = "middle";
  ctx.fillStyle = R.steel;
  ctx.font = `700 ${csz(w, 0.016, 11, 15)}px ${R.font}`;
  ctx.textAlign = "left";
  ctx.fillText(leftTxt, 20, sh * 0.5);
  ctx.fillStyle = R.steelDim;
  ctx.textAlign = "right";
  ctx.fillText(rightTxt, w - 20, sh * 0.5);
  ctx.restore();
}

function drawRankList(ctx, x, y, w, rowH, rankings, slotCount, offset = 0) {
  if (!(rankings || []).length && offset === 0) {
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.fillRect(x, y, w, rowH);
    ctx.fillStyle = R.textDim;
    ctx.font = `500 ${Math.max(11, Math.min(14, rowH * 0.4))}px ${R.font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("Sem tempos ainda. Termine uma corrida.", x + 10, y + rowH * 0.5, w - 20);
    return;
  }
  for (let i = 0; i < slotCount; i++) {
    const ry = y + i * (rowH + 4);
    const entry = (rankings || [])[offset + i];
    ctx.fillStyle = i % 2 === 0 ? "rgba(0,0,0,0.12)" : "rgba(0,0,0,0.04)";
    ctx.fillRect(x, ry, w, rowH);
    const mid = ry + rowH * 0.5;
    const sz = Math.max(11, Math.min(16, rowH * 0.45));
    ctx.save();
    ctx.font = `700 ${sz}px ${R.font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = R.textHeader;
    ctx.fillText(`${(offset + i + 1).toString().padStart(2, "0")}`, x + 6, mid);
    if (entry) {
      ctx.fillText(entry.name.substring(0, 8), x + 34, mid);
      ctx.font = `700 ${sz}px monospace`;
      ctx.textAlign = "right";
      ctx.fillText(formatTime(entry.time), x + w - 10, mid);
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillText("---", x + 34, mid);
      ctx.font = `700 ${sz}px monospace`;
      ctx.textAlign = "right";
      ctx.fillText("--:--.---", x + w - 10, mid);
    }
    ctx.restore();
  }
}

function drawResultRows(ctx, x, y, w, rowH, rankings, slotCount, hlIdx) {
  const accentW = 4;
  for (let i = 0; i < slotCount; i++) {
    const ry = y + i * (rowH + 4);
    const isHL = i === hlIdx;
    const entry = rankings && rankings[i];

    if (isHL) {
      ctx.fillStyle = R.buttonBody;
      ctx.fillRect(x, ry, w, rowH);

      ctx.fillStyle = R.gold;
      ctx.fillRect(x, ry, accentW, rowH);
    } else {
      ctx.fillStyle = i % 2 === 0 ? "rgba(0,0,0,0.12)" : "rgba(0,0,0,0.04)";
      ctx.fillRect(x, ry, w, rowH);
    }
    const mid = ry + rowH * 0.5;
    const sz = Math.max(11, Math.min(16, rowH * 0.45));

    ctx.save();
    ctx.font = `700 ${sz}px ${R.font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const textX = x + (isHL ? accentW + 6 : 6);
    ctx.fillStyle = isHL ? R.gold : R.textHeader;
    ctx.fillText(`${(i + 1).toString().padStart(2, "0")}`, textX, mid);
    if (entry) {
      ctx.fillStyle = isHL ? R.steel : R.textHeader;
      ctx.fillText(entry.name.substring(0, 8), textX + 28, mid);
      ctx.font = `700 ${sz}px monospace`;
      ctx.fillStyle = isHL ? R.gold : R.textHeader;
      ctx.textAlign = "right";
      ctx.fillText(formatTime(entry.time), x + w - 10, mid);
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillText("---", textX + 28, mid);
      ctx.font = `700 ${sz}px monospace`;
      ctx.textAlign = "right";
      ctx.fillText("--:--.---", x + w - 10, mid);
    }
    ctx.restore();
  }
}

function drawNewEntryRow(ctx, x, y, w, rowH, entryTime, pending, blink) {
  const mid = y + rowH * 0.5;
  const sz = Math.max(11, Math.min(16, rowH * 0.45));
  ctx.fillStyle = R.bg;
  ctx.fillRect(x, y, w + 4, rowH + 4);
  ctx.fillStyle = R.buttonShadow;
  ctx.fillRect(x + 4, y + 4, w, rowH);
  ctx.fillStyle = R.buttonBody;
  ctx.fillRect(x, y, w, rowH);
  ctx.fillStyle = R.gold;
  ctx.fillRect(x, y, 4, rowH);
  ctx.save();
  ctx.font = `700 ${sz}px ${R.font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = R.gold;
  ctx.fillText(">", x + 6, mid);
  const cursor = blink ? "\u25AE" : "\u25AF";
  const display = (pending + cursor).substring(0, 9);
  ctx.fillStyle = R.steel;
  ctx.fillText(display, x + 4 + 28, mid);
  ctx.font = `700 ${sz}px monospace`;
  ctx.textAlign = "right";
  ctx.fillText(formatTime(entryTime), x + w - 10, mid);
  ctx.restore();
}

function drawIOSPermissionButton(ctx, x, y, w, blink) {
  const btnH = 44;
  drawButton(
    ctx,
    x,
    y,
    Math.min(w, w * 0.9),
    btnH,
    "ATIVAR SENSOR DE MOVIMENTO",
    blink,
  );
}

function drawGyroscopeWarning(ctx, x, y, w) {
  const sz = Math.max(10, Math.min(13, w * 0.028));
  ctx.save();
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillStyle = R.textHeader;
  ctx.font = `700 ${sz}px ${R.font}`;

  ctx.fillText("[!] ATIVE O SENSOR DE MOVIMENTO / GIROSCÓPIO NO NAVEGADOR", x, y);
  ctx.restore();
}

function drawControlHint(ctx, x, y, isPortrait) {
  ctx.save();
  ctx.font = `600 ${isPortrait ? 11 : 12}px ${R.font}`;
  ctx.fillStyle = R.textDim;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  if (isPortrait) {
    ctx.fillText("ARRASTE O CENTRO PARA VIRAR", x, y);
    ctx.fillText("SEGURE ESQ.: FREIO · DIR.: ERS", x, y + 17);
    ctx.fillText("TOQUE NO MODO PARA TROCAR", x, y + 34);
  } else {
    ctx.fillText("← → / A D  VIRAR", x, y);
    ctx.fillText("↑ / ESPAÇO  ERS", x, y + 18);
    ctx.fillText("↓ / S  FREAR    X / Z  MODO", x, y + 36);
  }
  ctx.restore();
}

function drawSegmentedSelector(ctx, x, y, w, h, options, selectedIndex) {
  const shadow = 3;
  const segW = Math.floor(w / options.length);
  const sz = Math.max(10, Math.min(14, h * 0.42));
  options.forEach((opt, i) => {
    const sx = x + i * segW;
    const isSelected = i === selectedIndex;
    ctx.fillStyle = R.buttonShadow;
    ctx.fillRect(sx + shadow, y + shadow, segW - 1, h);
    ctx.fillStyle = isSelected ? R.gold : R.buttonBody;
    ctx.fillRect(sx, y, segW - 1, h);
    ctx.font = `700 ${sz}px ${R.font}`;
    ctx.fillStyle = isSelected ? R.textHeader : R.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(opt, sx + (segW - 1) * 0.5, y + h * 0.5);
  });
}

function drawSlider(ctx, x, y, w, h, value, minVal, maxVal, label, unit) {
  const trackH = Math.max(4, Math.round(h * 0.18));
  const trackY = y + h * 0.5 - trackH * 0.5;
  const thumbR = Math.max(8, Math.round(h * 0.38));
  const t = (value - minVal) / (maxVal - minVal);
  const trackLeft = x + thumbR;
  const trackRight = x + w - thumbR;
  const thumbX = trackLeft + t * (trackRight - trackLeft);

  const labelSz = Math.max(10, Math.min(13, h * 0.32));
  ctx.font = `700 ${labelSz}px ${R.font}`;
  ctx.fillStyle = R.textHeader;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(label, x, y - 4);
  const valStr = `${Math.round(value)}${unit}`;
  ctx.textAlign = "right";
  ctx.fillText(valStr, x + w, y - 4);

  ctx.fillStyle = R.buttonBody;
  ctx.fillRect(trackLeft - thumbR, trackY, trackRight - trackLeft + thumbR * 2, trackH);

  ctx.fillStyle = R.gold;
  ctx.fillRect(trackLeft - thumbR, trackY, (thumbX - trackLeft + thumbR), trackH);

  ctx.fillStyle = R.buttonShadow;
  ctx.beginPath();
  ctx.arc(thumbX + 2, trackY + trackH * 0.5 + 2, thumbR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = R.buttonBody;
  ctx.beginPath();
  ctx.arc(thumbX, trackY + trackH * 0.5, thumbR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = R.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(thumbX, trackY + trackH * 0.5, thumbR, 0, Math.PI * 2);
  ctx.stroke();
}

export { csz, drawButton, drawRaceStartButton, drawSmallButton, sectionHeader, bottomBar, topStripe, drawRankList, drawResultRows, drawNewEntryRow, drawIOSPermissionButton, drawGyroscopeWarning, drawControlHint, drawSegmentedSelector, drawSlider };
