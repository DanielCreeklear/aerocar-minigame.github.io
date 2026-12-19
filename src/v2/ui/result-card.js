import { formatTime, hexToCss } from "../../utils/math.js";
import { COMMUNITY_LINKS } from "../config/community.js";
import { TEAMS } from "../config/palette.js";

const CARD_W = 1080;
const CARD_H = 1350;
const SPLIT_Y = 812;

export function buildResultCardData({
  mode = "race",
  track,
  teamId = "apex",
  playerName = "",
  positionRank = 1,
  totalCars = 6,
  timeMs = 0,
  bestLapMs = null,
  s1Ms = null,
  s2Ms = null,
  s3Ms = null,
  verified = false,
  weeklyRank = null,
  weekKey = "",
} = {}) {
  const team = TEAMS.find((t) => t.id === teamId) ?? TEAMS[0];
  const isTimeTrial = mode === "time_trial";
  const primaryTimeMs = Math.max(0, Math.round(isTimeTrial ? (bestLapMs ?? timeMs) : timeMs));
  const safeName = String(playerName || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);

  const hookLine = isTimeTrial
    ? weeklyRank === 1
      ? "P1 NA SEMANA · BATE ESSE?"
      : weeklyRank
        ? `P${weeklyRank} NA SEMANA · BATE ESSE?`
        : "CONSEGUE BATER?"
    : positionRank === 1
      ? "VITÓRIA · P01 / 06"
      : `${String(positionRank).padStart(2, "0")}º LUGAR · ${String(totalCars).padStart(2, "0")} PILOTOS`;

  return {
    mode: isTimeTrial ? "time_trial" : "race",
    modeLabel: isTimeTrial ? "TIME TRIAL" : "COPA AURORA",
    hookLine,
    trackName: String(track?.name ?? "CIRCUITO AURORA").toUpperCase(),
    trackId: String(track?.id ?? "aurora-prototype"),
    teamNumber: String(team.number).padStart(2, "0"),
    teamName: team.name.toUpperCase(),
    teamColor: hexToCss(team.primary),
    hasCustomName: Boolean(safeName),
    playerName: safeName || team.name.toUpperCase(),
    positionBadge: isTimeTrial
      ? weeklyRank
        ? `P${weeklyRank}`
        : "TT"
      : `P${String(positionRank).padStart(2, "0")}`,
    primaryTimeMs,
    primaryTimeText: formatTime(primaryTimeMs),
    bestLapText:
      !isTimeTrial && Number.isFinite(bestLapMs) && bestLapMs > 0
        ? formatTime(Math.round(bestLapMs))
        : null,
    sectors: [
      ["S1", s1Ms],
      ["S2", s2Ms],
      ["S3", s3Ms],
    ].filter(([, val]) => Number.isFinite(val) && val > 0),
    verified: Boolean(verified),
    weekKey: String(weekKey || ""),
    hostLabel: COMMUNITY_LINKS.displayHost,
  };
}

export function formatResultCardFilename(data) {
  const safeTrack = String(data?.trackId ?? "aurora").replace(/[^a-z0-9-]/gi, "");
  const safeTime = String(data?.primaryTimeText ?? "00-00-000").replace(/[^0-9]/g, "-");
  return `sector26-${safeTrack}-${safeTime}.png`;
}

function drawHalftoneBand(ctx, x, y, w, h, step, radius, color) {
  ctx.fillStyle = color;
  for (let py = y; py < y + h; py += step) {
    const progress = (py - y) / Math.max(1, h);
    const r = radius * (0.35 + progress * 0.65);
    const rowShift = ((Math.round((py - y) / step) % 2) * step) / 2;
    for (let px = x + rowShift; px < x + w; px += step) {
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTrackSilhouette(ctx, track, x, y, w, h) {
  const samples = track?.samples;
  if (!Array.isArray(samples) || samples.length < 4) return;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of samples) {
    const px = s.position?.x ?? s.x;
    const pz = s.position?.z ?? s.z;
    if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  if (!Number.isFinite(minX)) return;

  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const scale = Math.min(w / spanX, h / spanZ);
  const offsetX = x + (w - spanX * scale) * 0.5 - minX * scale;
  const offsetY = y + (h - spanZ * scale) * 0.5 - minZ * scale;

  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  samples.forEach((s, idx) => {
    const px = (s.position?.x ?? s.x) * scale + offsetX;
    const py = (s.position?.z ?? s.z) * scale + offsetY;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();

  // Offset hard drop shadow in dark amber (printed poster look)
  ctx.translate(8, 8);
  ctx.strokeStyle = "rgba(32, 29, 24, 0.2)";
  ctx.lineWidth = 18;
  ctx.stroke();

  ctx.translate(-8, -8);
  ctx.strokeStyle = "#181512";
  ctx.lineWidth = 14;
  ctx.stroke();

  const start = samples[0];
  const sx = (start.position?.x ?? start.x) * scale + offsetX;
  const sy = (start.position?.z ?? start.z) * scale + offsetY;
  ctx.fillStyle = "#e52222";
  ctx.beginPath();
  ctx.arc(sx, sy, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#f3eedc";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

function drawArcadeBarcode(ctx, x, y, width, height, seedInt) {
  let state = (seedInt || 2607) >>> 0;
  ctx.fillStyle = "#f3eedc";
  let cursor = x;
  while (cursor < x + width) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const barW = 2 + (state % 5);
    const gapW = 2 + ((state >>> 4) % 4);
    if (cursor + barW <= x + width) {
      ctx.fillRect(cursor, y, barW, height);
    }
    cursor += barW + gapW;
  }
}

/**
 * Draws an authentic R4: Ridge Racer Type 4 (1998) printed poster card (flat colors,
 * hard rules, halftone dots, zero gradients, zero SaaS pills/boxes).
 */
export function drawResultCard(ctx, data, track) {
  // Top poster zone: pure solid RRT4 gold
  ctx.fillStyle = "#ffb808";
  ctx.fillRect(0, 0, CARD_W, SPLIT_Y);

  // Subtle printed halftone texture along top-right corner
  drawHalftoneBand(ctx, 0, 560, CARD_W, SPLIT_Y - 560, 18, 4.2, "rgba(87, 50, 6, 0.17)");

  // Cropped giant car number watermark behind track/time (classic RRT4 graphic motif)
  ctx.save();
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(32, 29, 24, 0.085)";
  ctx.font = 'italic 700 440px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.teamNumber, CARD_W + 30, 560);
  ctx.restore();

  // Top hairline editorial header
  ctx.fillStyle = "#181512";
  ctx.fillRect(64, 58, CARD_W - 128, 4);

  ctx.textAlign = "left";
  ctx.fillStyle = "#181512";
  ctx.font = 'italic 700 58px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText("SECTOR 26", 64, 128);

  ctx.textAlign = "right";
  ctx.font = '700 30px "IBM Plex Mono", ui-monospace, monospace';
  const topRightMeta = data.weekKey ? `${data.modeLabel} / ${data.weekKey}` : data.modeLabel;
  ctx.fillText(topRightMeta, CARD_W - 64, 118);

  ctx.fillStyle = "#181512";
  ctx.fillRect(64, 152, CARD_W - 128, 2);

  // Free-floating black ink track silhouette on the yellow poster
  drawTrackSilhouette(ctx, track, 636, 194, 370, 290);

  // Track name + curiosity hook
  ctx.textAlign = "left";
  ctx.fillStyle = "#181512";
  ctx.font = 'italic 700 54px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.trackName, 64, 248);

  // Curiosity trigger bar (solid ink block)
  ctx.fillStyle = "#181512";
  ctx.fillRect(64, 480, 500, 64);
  ctx.fillStyle = "#ffb808";
  ctx.font = 'italic 700 40px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.hookLine, 84, 526);

  // Giant stark black time — instant scroll-stopper in WhatsApp / Stories
  ctx.fillStyle = "#181512";
  ctx.font = 'italic 700 206px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.primaryTimeText, 56, 742);

  // Solid team accent separator stripe (no gradients)
  ctx.fillStyle = data.teamColor;
  ctx.fillRect(0, SPLIT_Y, CARD_W, 16);
  ctx.fillStyle = "#181512";
  ctx.fillRect(0, SPLIT_Y + 16, CARD_W, 4);

  // Bottom solid graphite block (1998 Namco sleeve reverse)
  ctx.fillStyle = "#18181d";
  ctx.fillRect(0, SPLIT_Y + 20, CARD_W, CARD_H - SPLIT_Y - 20);

  // Driver name & team code
  ctx.textAlign = "left";
  ctx.fillStyle = "#f3eedc";
  ctx.font = 'italic 700 94px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.playerName, 64, 944);

  ctx.fillStyle = "#ffb808";
  ctx.font = '700 32px "IBM Plex Mono", ui-monospace, monospace';
  const teamSub = data.hasCustomName
    ? `#${data.teamNumber} ${data.teamName}`
    : `#${data.teamNumber} · ${data.modeLabel}`;
  ctx.fillText(teamSub, 68, 994);

  // Right-side rank / verified stamp (pure typography, zero pill)
  ctx.textAlign = "right";
  ctx.fillStyle = "#f3eedc";
  ctx.font = 'italic 700 76px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.positionBadge, CARD_W - 64, 940);
  if (data.verified) {
    ctx.fillStyle = "#ffb808";
    ctx.font = '700 24px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText("REPLAY VERIFICADO", CARD_W - 64, 990);
  } else if (data.bestLapText) {
    ctx.fillStyle = "rgba(243, 238, 220, 0.72)";
    ctx.font = '700 24px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(`MELHOR ${data.bestLapText}`, CARD_W - 64, 990);
  }

  // Hairline rule + single horizontal sector line (zero nested boxes)
  ctx.fillStyle = "rgba(243, 238, 220, 0.28)";
  ctx.fillRect(64, 1044, CARD_W - 128, 2);

  if (data.sectors.length > 0) {
    ctx.textAlign = "left";
    ctx.fillStyle = "#f3eedc";
    ctx.font = '700 30px "IBM Plex Mono", ui-monospace, monospace';
    const sectorLine = data.sectors
      .map(([lbl, ms]) => `${lbl} ${(ms / 1000).toFixed(2)}s`)
      .join("   /   ");
    ctx.fillText(sectorLine, 64, 1106);
  } else {
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(243, 238, 220, 0.7)";
    ctx.font = '700 28px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText("AERO X/Z  /  ERS  /  OVERTAKE", 64, 1106);
  }

  ctx.fillStyle = "rgba(243, 238, 220, 0.28)";
  ctx.fillRect(64, 1144, CARD_W - 128, 2);

  // Arcade ticket barcode footer
  drawArcadeBarcode(ctx, 64, 1188, 224, 74, data.primaryTimeMs);

  ctx.textAlign = "left";
  ctx.fillStyle = "#ffb808";
  ctx.font = 'italic 700 42px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText("JOGUE GRÁTIS NO NAVEGADOR", 314, 1222);

  ctx.fillStyle = "#f3eedc";
  ctx.font = '700 23px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(data.hostLabel, 314, 1260);

  // Subtle corner square cap (RRT4 key motif)
  ctx.fillStyle = "#d8d4cb";
  ctx.fillRect(CARD_W - 114, 1196, 50, 50);
  ctx.fillStyle = "#181512";
  ctx.fillRect(CARD_W - 97, 1213, 16, 16);
}

export function renderResultCardToCanvas(canvasEl, options) {
  if (!canvasEl) return null;
  canvasEl.width = CARD_W;
  canvasEl.height = CARD_H;
  const ctx = canvasEl.getContext("2d");
  if (!ctx) return null;
  const data = buildResultCardData(options);
  drawResultCard(ctx, data, options?.track);
  return data;
}

export async function generateResultCardBlob(options) {
  const canvas = document.createElement("canvas");
  const data = renderResultCardToCanvas(canvas, options);
  if (!data) throw new Error("canvas_unavailable");
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("png_export_failed");
  return { blob, filename: formatResultCardFilename(data), data };
}

export async function shareOrDownloadResultCard(options) {
  const { blob, filename, data } = await generateResultCardBlob(options);
  const shareText = `SECTOR 26 · ${data.trackName} — ${data.primaryTimeText} (${data.hookLine})`;
  const shareUrl = options?.challengeUrl || COMMUNITY_LINKS.gameUrl;

  if (typeof File !== "undefined" && typeof navigator !== "undefined" && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: "SECTOR 26",
          text: shareText,
          url: shareUrl,
          files: [file],
        });
        return { method: "shared", filename };
      }
    } catch (err) {
      if (err?.name === "AbortError") {
        return { method: "cancelled", filename };
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { method: "downloaded", filename };
}
