
function getTutorialLayout(step, w, h) {
  const pad = Math.max(14, Math.round(w * 0.035));
  const panelW = Math.min(400, w - pad * 2);
  const requiresConfirmation = step.requiresConfirmation;
  const baseH = requiresConfirmation ? 155 : 135;
  const panelH = h < 420
    ? Math.min(h - 20, Math.max(baseH, h * 0.58))
    : Math.min(baseH, h * 0.26);
  const x = Math.round((w - panelW) / 2);
  const y = h < 420 ? 10 : Math.round(h * 0.08);
  const skipW = 58;
  const skipH = 20;
  const skipX = x + panelW - skipW - 10;
  const skipY = y + 10;
  const btnW = Math.min(140, panelW * 0.42);
  const btnH = 32;
  const btnX = x + Math.round((panelW - btnW) / 2);
  const btnY = y + panelH - btnH - 10;
  return { pad, panelW, panelH, x, y, skipW, skipH, skipX, skipY, btnW, btnH, btnX, btnY };
}

export function drawTutorialOverlay(ctx, step, w, h, highlightCallback) {
  if (!step) return;
  const layout = getTutorialLayout(step, w, h);
  const { pad, panelW, panelH, x, y, skipW, skipH, skipX, skipY, btnW, btnH, btnX, btnY } = layout;
  const requiresConfirmation = step.requiresConfirmation;

  ctx.save();

  ctx.fillStyle = "rgba(10,16,24,0.96)";
  ctx.fillRect(x, y, panelW, panelH);
  ctx.strokeStyle = "rgba(255,200,0,0.75)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, panelW, panelH);
  ctx.fillStyle = "#FDB80B";
  ctx.fillRect(x, y, panelW, 3);

  ctx.fillStyle = "#FFD700";
  const titleSz = Math.max(13, Math.min(18, w * 0.036));
  ctx.font = `700 ${titleSz}px 'Barlow Condensed', monospace`;
  ctx.textAlign = "left";
  const titleX = x + pad;
  const titleY = y + pad + titleSz + 6;
  ctx.fillText(step.title || "", titleX, titleY);

  const instrSz = Math.max(11, Math.min(15, w * 0.030));
  ctx.font = `${instrSz}px 'Segoe UI', sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  const instrY = titleY + 16;
  const instrMaxW = panelW - pad * 2;
  wrapText(ctx, step.instruction || "", x + pad, instrY, instrMaxW, instrSz + 6);

  ctx.fillStyle = "#252c33";
  ctx.fillRect(skipX, skipY, skipW, skipH);
  ctx.strokeStyle = "rgba(255,255,255,0.15)";
  ctx.lineWidth = 1;
  ctx.strokeRect(skipX, skipY, skipW, skipH);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = `600 10px 'Segoe UI', sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("PULAR", skipX + skipW / 2, skipY + skipH / 2 + 4);

  if (requiresConfirmation) {
    ctx.fillStyle = "#FDB80B";
    ctx.fillRect(btnX, btnY, btnW, btnH);
    ctx.fillStyle = "#1a1a1a";
    ctx.font = `700 ${Math.max(11, Math.min(14, w * 0.029))}px 'Barlow Condensed', monospace`;
    ctx.textAlign = "center";
    ctx.fillText("CONTINUAR ▶", btnX + btnW / 2, btnY + btnH / 2 + 5);
  }

  ctx.restore();

  if (highlightCallback && typeof highlightCallback === "function") {
    try { highlightCallback(step.highlight); } catch (e) {}
  }
}


export function getContinuarButtonRect(step, w, h) {
  if (!step || !step.requiresConfirmation) return null;
  const { btnX, btnY, btnW, btnH } = getTutorialLayout(step, w, h);
  return { x: btnX, y: btnY, w: btnW, h: btnH };
}


export function getSkipButtonRect(w, h) {
  const { skipX, skipY, skipW, skipH } = getTutorialLayout({}, w, h);
  const touchPadding = 12;
  return {
    x: skipX - touchPadding,
    y: skipY - touchPadding,
    w: skipW + touchPadding * 2,
    h: skipH + touchPadding * 2,
  };
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + ' ';
    if (ctx.measureText(testLine).width > maxWidth && n > 0) {
      ctx.fillText(line, x, y);
      line = words[n] + ' ';
      y += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line, x, y);
}
