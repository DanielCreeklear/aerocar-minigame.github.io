import { R } from "./theme.js";
import { drawMinimap } from "./track-map.js";
import { bottomBar, csz, sectionHeader, topStripe } from "./components.js";

function drawTrackPreviewScreen(ctx, w, h, track, gameState) {
  const isPortrait = h > w;
  const age = gameState ? gameState.screenAge || 0 : 0;
  const fade = Math.min(1, age / 0.5);
  const blink = Math.sin(age * Math.PI * 1.4) > 0;
  const km = ((track.lapLength || 0) / 1000).toFixed(2);
  const segs = track.segments ? track.segments.length : "?";
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = R.bg;
  ctx.fillRect(0, 0, w, h);
  topStripe(ctx, w, "CIRCUIT SELECT", "CIRCUIT 01");
  const stripeH = 32;
  const barH = 40;
  const pad = Math.max(12, w * 0.03);
  const infoRows = [
    ["SEED", String(track.seed)],
    ["SEGS", String(segs)],
    ["VOLTA", `${km} km`],
    ["VOLTAS", "3"],
  ];
  if (isPortrait) {
    const mapH = Math.round((h - stripeH - barH) * 0.48);
    drawMinimap(ctx, pad, stripeH + 6, w - pad * 2, mapH, track);
    const infoX = pad;
    const infoW = w - pad * 2;
    const infoY = stripeH + 6 + mapH + 18;
    const rowSz = csz(w, 0.034, 13, 18);
    sectionHeader(ctx, infoX, infoY, infoW, "CIRCUITO", R.textHeader);
    ctx.save();
    ctx.font = `700 ${rowSz}px ${R.font}`;
    infoRows.forEach(([label, value], i) => {
      const ry = infoY + 18 + i * (rowSz + 8);
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = R.textHeader;
      ctx.textAlign = "left";
      ctx.fillText(label, infoX, ry);
      ctx.textAlign = "right";
      ctx.fillText(value, infoX + infoW, ry);
    });
    ctx.restore();
  } else {
    const mapW = Math.round(w * 0.52);
    const mapH = Math.round((h - stripeH - barH) * 0.9);
    drawMinimap(ctx, pad, stripeH + 6, mapW - pad - 4, mapH, track);
    ctx.strokeStyle = R.textHeader;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mapW + 8, stripeH + 14);
    ctx.lineTo(mapW + 8, h - barH - 10);
    ctx.stroke();
    const infoX = mapW + 20;
    const infoW = w - infoX - pad;
    const infoY = stripeH + 20;
    const rowSz = csz(w, 0.026, 13, 20);
    sectionHeader(ctx, infoX, infoY, infoW, "CIRCUITO", R.textHeader);
    ctx.save();
    ctx.font = `700 ${rowSz}px ${R.font}`;
    infoRows.forEach(([label, value], i) => {
      const ry = infoY + 18 + i * (rowSz + 14);
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = R.textHeader;
      ctx.textAlign = "left";
      ctx.fillText(label, infoX, ry);
      ctx.textAlign = "right";
      ctx.fillText(value, infoX + infoW, ry);
    });
    ctx.restore();
  }
  bottomBar(ctx, w, h, [{ icon: "OK", label: "CONTINUAR" }]);
  ctx.restore();
}

export { drawTrackPreviewScreen };
